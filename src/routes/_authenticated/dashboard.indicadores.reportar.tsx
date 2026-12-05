/**
 * IND-06 — Reporte de indicadores de programa por rol responsable.
 *
 * Según la Leyenda de reporte (rol_responsable en el catálogo): la asesora
 * reporta los R1.*, el coordinador de cadenas los R2.*, y MEL los de impacto,
 * externos y cualquier huérfano (rol_responsable NULL). Se reporta el valor
 * por entidad asignada (indicador_entidad_asignacion) y período; el flujo de
 * estados es el existente (borrador → enviado → aprobado por MEL vía su panel).
 * RLS: políticas contrib_responsable_inserta/actualiza (IND-06, canal Lovable).
 */
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Save, Send } from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/reportar")({
  component: Page,
  head: () => ({ meta: [{ title: "Reportar indicadores · Monitoreo demo" }] }),
});

type TipoPeriodo = "trimestral" | "semestral" | "anual";
type CatRow = { codigo: string; denominacion: string; frecuencia_tipo: TipoPeriodo; rol_responsable: string | null; unidad_medida: string | null };
type Contrib = { id: string; entidad_id: string; valor_numerico: number | null; descripcion_avance: string | null; estado: string };

const ROLES_REPORTE = ["responsable_mel", "admin", "asesora_politicas_publicas", "coordinador_cadenas_valor", "gestor_mecanismo_a"];

function Page() {
  const { usuario } = useAuth();
  if (!usuario || !ROLES_REPORTE.includes(usuario.perfil)) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        El reporte de indicadores de programa corresponde a los roles definidos en la Leyenda de reporte.
      </div>
    );
  }
  return <Reporte perfil={usuario.perfil} userId={usuario.id} />;
}

function Reporte({ perfil, userId }: { perfil: string; userId: string }) {
  const qc = useQueryClient();
  const now = new Date();
  const esMel = perfil === "responsable_mel" || perfil === "admin";
  const [codigo, setCodigo] = useState("");
  const [anio, setAnio] = useState(now.getFullYear());
  const [numero, setNumero] = useState(1);
  const [edits, setEdits] = useState<Record<string, { v?: string; d?: string }>>({});

  const { data: indicadores = [] } = useQuery({
    queryKey: ["rep-cat", perfil],
    queryFn: async () => {
      let q = (supabase as any)
        .from("indicadores_programa_catalogo")
        .select("codigo, denominacion, frecuencia_tipo, rol_responsable, unidad_medida")
        .eq("ficha_activa", true)
        .order("codigo");
      q = esMel ? q : q.eq("rol_responsable", perfil);
      const { data, error } = await q;
      if (error) throw error;
      // MEL: los suyos + huérfanos (y puede corregir cualquiera si hace falta).
      return (data ?? []) as CatRow[];
    },
  });
  const ind = indicadores.find((i) => i.codigo === codigo) ?? null;
  const tipoPeriodo: TipoPeriodo = ind?.frecuencia_tipo ?? "anual";
  const numeroForDb = tipoPeriodo === "anual" ? null : numero;

  const { data: entidades = [] } = useQuery({
    queryKey: ["rep-ent", codigo],
    enabled: !!codigo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_entidad_asignacion")
        .select("entidad_id, entidades!inner(id, nombre, mecanismo)")
        .eq("indicador_codigo", codigo)
        .eq("aplica", true);
      if (error) throw error;
      return (data ?? []).map((r: any) => r.entidades as { id: string; nombre: string; mecanismo: "A" | "B" });
    },
  });

  const { data: contribs = [] } = useQuery({
    queryKey: ["rep-contribs", codigo, tipoPeriodo, anio, numeroForDb],
    enabled: !!codigo,
    queryFn: async () => {
      let q = supabase
        .from("contribucion_indicador_programa")
        .select("id, entidad_id, valor_numerico, descripcion_avance, estado")
        .eq("indicador_codigo", codigo)
        .eq("tipo_periodo", tipoPeriodo)
        .eq("anio", anio);
      q = numeroForDb === null ? q.is("numero_periodo", null) : q.eq("numero_periodo", numeroForDb);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Contrib[];
    },
  });
  const porEntidad = useMemo(() => new Map(contribs.map((c) => [c.entidad_id, c])), [contribs]);

  const guardar = useMutation({
    mutationFn: async ({ enviar }: { enviar: boolean }) => {
      const rows = entidades
        .map((e) => {
          const c = porEntidad.get(e.id);
          const ed = edits[e.id] ?? {};
          const valor = ed.v ?? (c?.valor_numerico != null ? String(c.valor_numerico) : "");
          const desc = ed.d ?? c?.descripcion_avance ?? "";
          if (valor === "" && !desc) return null;
          if (c && c.estado === "aprobado") return null; // aprobado: solo MEL lo reabre
          const num = valor === "" ? null : Number(valor);
          return {
            indicador_codigo: codigo,
            entidad_id: e.id,
            tipo_periodo: tipoPeriodo,
            anio,
            numero_periodo: numeroForDb,
            valor_numerico: Number.isFinite(num as number) ? num : null,
            descripcion_avance: desc || null,
            estado: enviar ? "enviado" : "borrador",
            creado_por: userId,
            fecha_envio: enviar ? new Date().toISOString() : null,
          };
        })
        .filter(Boolean);
      if (rows.length === 0) throw new Error("No hay valores para guardar.");
      const { error } = await supabase
        .from("contribucion_indicador_programa")
        .upsert(rows as any[], { onConflict: "indicador_codigo,entidad_id,tipo_periodo,anio,numero_periodo" });
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n, vars) => {
      toast.success(vars.enviar ? `${n} contribuciones enviadas a MEL` : `${n} borradores guardados`);
      setEdits({});
      qc.invalidateQueries({ queryKey: ["rep-contribs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const periodOptions = tipoPeriodo === "trimestral" ? [1, 2, 3, 4] : [1, 2];

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-2 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Reportar indicadores de programa</h1>
          <p className="text-sm text-muted-foreground">
            Indicadores a tu cargo según la Leyenda de reporte. El valor se reporta por entidad y
            período; MEL da la no objeción final.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/indicadores">
            <ArrowLeft className="h-4 w-4" /> Tablero de Indicadores
          </Link>
        </Button>
      </header>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex min-w-[320px] flex-1 flex-col gap-1">
            <label className="text-xs text-muted-foreground">Indicador</label>
            <Select value={codigo} onValueChange={(v) => { setCodigo(v); setEdits({}); }}>
              <SelectTrigger><SelectValue placeholder="Selecciona un indicador…" /></SelectTrigger>
              <SelectContent>
                {indicadores.map((i) => (
                  <SelectItem key={i.codigo} value={i.codigo}>
                    {i.codigo} — {i.denominacion.slice(0, 70)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {ind && (
            <>
              <Badge variant="outline" className="capitalize">{tipoPeriodo}</Badge>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-muted-foreground">Año</label>
                <Select value={String(anio)} onValueChange={(v) => setAnio(Number(v))}>
                  <SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[now.getFullYear() + 1, now.getFullYear(), now.getFullYear() - 1].map((y) => (
                      <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {tipoPeriodo !== "anual" && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-muted-foreground">N°</label>
                  <Select value={String(numero)} onValueChange={(v) => setNumero(Number(v))}>
                    <SelectTrigger className="w-[80px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {periodOptions.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {tipoPeriodo === "trimestral" ? `T${n}` : `S${n}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {ind && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 py-3">
            <CardTitle className="text-base">
              Contribución por entidad {ind.unidad_medida ? `· ${ind.unidad_medida.slice(0, 60)}` : ""}
            </CardTitle>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={guardar.isPending} onClick={() => guardar.mutate({ enviar: false })}>
                <Save className="h-4 w-4" /> Guardar borrador
              </Button>
              <Button size="sm" disabled={guardar.isPending} onClick={() => guardar.mutate({ enviar: true })}>
                <Send className="h-4 w-4" /> Enviar a MEL
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {entidades.length === 0 ? (
              <div className="rounded-lg border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
                Este indicador no tiene entidades asignadas (indicador_entidad_asignacion).
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="p-2">Entidad</th>
                    <th className="p-2 w-36">Valor del período</th>
                    <th className="p-2 min-w-[240px]">Descripción del avance</th>
                    <th className="p-2 w-28">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {entidades.map((e) => {
                    const c = porEntidad.get(e.id);
                    const bloq = c?.estado === "aprobado";
                    const ed = edits[e.id] ?? {};
                    return (
                      <tr key={e.id} className="border-b align-top">
                        <td className="p-2">
                          <span className="font-medium">{e.nombre}</span>{" "}
                          <span className="text-xs text-muted-foreground">Mec. {e.mecanismo}</span>
                        </td>
                        <td className="p-2">
                          <Input
                            type="number"
                            step="any"
                            disabled={bloq}
                            value={ed.v ?? (c?.valor_numerico != null ? String(c.valor_numerico) : "")}
                            onChange={(ev) => setEdits((s) => ({ ...s, [e.id]: { ...s[e.id], v: ev.target.value } }))}
                          />
                        </td>
                        <td className="p-2">
                          <Textarea
                            rows={2}
                            disabled={bloq}
                            value={ed.d ?? c?.descripcion_avance ?? ""}
                            onChange={(ev) => setEdits((s) => ({ ...s, [e.id]: { ...s[e.id], d: ev.target.value } }))}
                          />
                        </td>
                        <td className="p-2">
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {c?.estado ?? "sin registro"}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
