/**
 * IND-11 — Revisión / no objeción de indicadores de programa (MEL).
 *
 * Bandeja donde MEL revisa las contribuciones que los roles responsables
 * enviaron (IND-06): puede dar NO OBJECIÓN (estado → 'aprobado') u OBSERVAR
 * (estado → 'observado' con un motivo). Opera sobre la tabla base
 * `contribucion_indicador_programa` (la RLS ya permite a MEL/admin actualizar).
 *
 * Requiere la columna `observacion_mel` (agregada por canal Lovable, IND-11).
 * El cast `as any` en la mutación es porque esa columna aún no está en types.ts.
 *
 * Los estados 'aprobado'/'observado' ya están en el CHECK de la tabla; acá se
 * escriben por primera vez desde el frontend (antes solo existía "Aprobar" en
 * el panel anual).
 */
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Check, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFechaNumerica } from "@/lib/fecha";
import { CicloIndicadores, PuertasRecoger } from "@/components/indicadores-programa/ciclo-indicadores";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/revision")({
  component: Page,
  head: () => ({ meta: [{ title: "Contribuciones de las entidades · Monitoreo demo" }] }),
});

type Estado = "enviado" | "observado" | "aprobado" | "borrador" | "en_revision";
type Fila = {
  id: string;
  indicador_codigo: string;
  entidad_id: string;
  tipo_periodo: "trimestral" | "semestral" | "anual";
  anio: number;
  numero_periodo: number | null;
  valor_numerico: number | null;
  descripcion_avance: string | null;
  estado: Estado;
  fecha_envio: string | null;
  observacion_mel: string | null;
  entidades: { nombre: string; mecanismo: "A" | "B" } | null;
};
type CatRow = { codigo: string; denominacion: string; unidad_medida: string | null };

const FILTROS = [
  { k: "enviado", label: "Por revisar" },
  { k: "observado", label: "Observadas" },
  { k: "aprobado", label: "Con no objeción" },
  { k: "borrador", label: "Por enviar" },
] as const;
type Filtro = (typeof FILTROS)[number]["k"];

const ESTADO_BADGE: Record<string, string> = {
  enviado: "bg-amber-100 text-amber-800",
  observado: "bg-red-100 text-red-800",
  aprobado: "bg-emerald-100 text-emerald-800",
  borrador: "bg-muted text-muted-foreground",
  en_revision: "bg-blue-100 text-blue-800",
};
const ESTADO_LABEL: Record<string, string> = {
  enviado: "Enviado",
  observado: "Observado",
  aprobado: "Con no objeción",
  borrador: "Borrador",
  en_revision: "En revisión",
};

const nf = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });
const periodoLabel = (r: Fila) =>
  r.tipo_periodo === "anual"
    ? `Anual ${r.anio}`
    : `${r.tipo_periodo === "trimestral" ? "T" : "S"}${r.numero_periodo ?? "?"} ${r.anio}`;

function Page() {
  const { usuario } = useAuth();
  if (!usuario || (usuario.perfil !== "responsable_mel" && usuario.perfil !== "admin")) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        La revisión de indicadores de programa corresponde al equipo de MEL.
      </div>
    );
  }
  return <Revision userId={usuario.id} />;
}

function Revision({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>("enviado");
  const [observando, setObservando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  const { data: filas = [], isLoading } = useQuery({
    queryKey: ["mel-revision", filtro],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("contribucion_indicador_programa")
        .select(
          "id, indicador_codigo, entidad_id, tipo_periodo, anio, numero_periodo, valor_numerico, descripcion_avance, estado, fecha_envio, observacion_mel, entidades!inner(nombre, mecanismo)",
        )
        .in("estado", filtro === "enviado" ? ["enviado", "en_revision"] : [filtro])
        .order("fecha_envio", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Fila[];
    },
  });

  const { data: conteos = {} } = useQuery({
    queryKey: ["mel-revision-conteos"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("contribucion_indicador_programa").select("estado");
      if (error) throw error;
      const c: Record<string, number> = {};
      for (const r of (data ?? []) as { estado: string }[]) {
        const k = r.estado === "en_revision" ? "enviado" : r.estado;
        c[k] = (c[k] ?? 0) + 1;
      }
      return c;
    },
  });

  // DEMO-54: cuántas filas de trama respaldan cada contribución (origen del número).
  const { data: filasTrama = new Map<string, number>() } = useQuery({
    queryKey: ["revision-filas-trama"],
    queryFn: async () => {
      const m = new Map<string, number>();
      // Se pagina de a 1000 (tope de filas por consulta).
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await (supabase as any)
          .from("contribucion_indicador_detalle")
          .select("contribucion_id")
          .range(desde, desde + 999);
        if (error) throw error;
        for (const r of (data ?? []) as { contribucion_id: string }[]) m.set(r.contribucion_id, (m.get(r.contribucion_id) ?? 0) + 1);
        if (!data || data.length < 1000) break;
      }
      return m;
    },
    staleTime: 60_000,
  });

  const { data: catalogo = [] } = useQuery({
    queryKey: ["mel-revision-cat"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, denominacion, unidad_medida");
      if (error) throw error;
      return (data ?? []) as CatRow[];
    },
  });
  const catMap = useMemo(() => new Map(catalogo.map((c) => [c.codigo, c])), [catalogo]);

  const aprobar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("contribucion_indicador_programa")
        .update({
          estado: "aprobado",
          validado_por: userId,
          fecha_validacion: new Date().toISOString(),
          observacion_mel: null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mel-revision"] });
      qc.invalidateQueries({ queryKey: ["mel-revision-conteos"] });
      qc.invalidateQueries({ queryKey: ["ciclo-indicadores-conteos"] });
      toast.success("Contribución con no objeción.");
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo aprobar."),
  });

  const observar = useMutation({
    mutationFn: async ({ id, texto }: { id: string; texto: string }) => {
      if (!texto.trim()) throw new Error("Escribe el motivo de la observación.");
      const { error } = await (supabase as any)
        .from("contribucion_indicador_programa")
        .update({
          estado: "observado",
          observacion_mel: texto.trim(),
          validado_por: userId,
          fecha_validacion: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mel-revision"] });
      qc.invalidateQueries({ queryKey: ["mel-revision-conteos"] });
      qc.invalidateQueries({ queryKey: ["ciclo-indicadores-conteos"] });
      setObservando(null);
      setMotivo("");
      toast.success("Contribución devuelta con observación.");
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo observar."),
  });

  const trabajando = aprobar.isPending || observar.isPending;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-2 sm:p-4">
      <CicloIndicadores paso="recoger" />
      <PuertasRecoger activa="reportes" />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Recoger · lo que aportan las entidades</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Cada entidad envía cuánto aportó a un indicador en el período, con su sustento. Da la no objeción si el
          sustento alcanza o devuélvela con una observación escrita. Solo lo que tiene no objeción pasa al paso 3.
        </p>
        <p className="max-w-3xl text-xs text-muted-foreground">
          En la demo estos reportes se llenan solos con datos ficticios, para que siempre haya algo que revisar.
        </p>
      </header>

      <div className="inline-flex overflow-hidden rounded-md border border-border">
        {FILTROS.map((f) => (
          <button
            key={f.k}
            type="button"
            onClick={() => setFiltro(f.k)}
            className={cn(
              "px-3 py-1.5 text-xs font-medium",
              filtro === f.k ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-muted",
            )}
          >
            {f.label}
            {conteos[f.k] ? <span className="ml-1.5 tabular-nums opacity-70">{conteos[f.k]}</span> : null}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Cargando…
        </div>
      ) : filas.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          {filtro === "enviado" ? "No hay contribuciones por revisar." : "Sin contribuciones en este estado."}
        </div>
      ) : (
        <div className="space-y-2">
          {filas.map((r) => {
            const cat = catMap.get(r.indicador_codigo);
            const abierto = observando === r.id;
            const accionable = r.estado === "enviado" || r.estado === "en_revision" || r.estado === "observado";
            return (
              <Card key={r.id}>
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{r.indicador_codigo}</span>
                        <Badge className={cn("text-[10px]", ESTADO_BADGE[r.estado])}>{ESTADO_LABEL[r.estado] ?? r.estado}</Badge>
                        <span className="text-xs text-muted-foreground">{periodoLabel(r)}</span>
                      </div>
                      <div className="font-medium leading-snug">{cat?.denominacion ?? r.indicador_codigo}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.entidades?.nombre ?? "—"} · Modalidad {r.entidades?.mecanismo === "A" ? "Institucional" : r.entidades?.mecanismo === "B" ? "Productiva" : "—"}
                        {r.fecha_envio ? ` · enviado ${formatFechaNumerica(r.fecha_envio)}` : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-semibold tabular-nums">
                        {r.valor_numerico != null ? nf.format(r.valor_numerico) : "—"}
                        {cat?.unidad_medida ? <span className="ml-1 text-xs font-normal text-muted-foreground">{cat.unidad_medida}</span> : null}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 rounded bg-muted/40 p-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {filasTrama.get(r.id) ? `Entró por trama · ${nf.format(filasTrama.get(r.id)!)} filas` : "Reporte de la entidad"}
                    </span>
                    {r.descripcion_avance ? <> · Sustento: {r.descripcion_avance}</> : null}
                  </div>
                  {r.estado === "observado" && r.observacion_mel && (
                    <p className="mt-2 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                      <span className="font-medium">Observación: </span>{r.observacion_mel}
                    </p>
                  )}

                  {accionable && (
                    <div className="mt-3">
                      {abierto ? (
                        <div className="space-y-2">
                          <Textarea
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            placeholder="Motivo de la observación (qué debe corregir el reportante)…"
                            rows={2}
                            className="text-sm"
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={trabajando || !motivo.trim()}
                              onClick={() => observar.mutate({ id: r.id, texto: motivo })}
                            >
                              Devolver con observación
                            </Button>
                            <Button size="sm" variant="outline" disabled={trabajando} onClick={() => { setObservando(null); setMotivo(""); }}>
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <Button size="sm" disabled={trabajando} onClick={() => aprobar.mutate(r.id)}>
                            <Check className="h-4 w-4" /> No objeción
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={trabajando}
                            onClick={() => { setObservando(r.id); setMotivo(r.observacion_mel ?? ""); }}
                          >
                            <Undo2 className="h-4 w-4" /> Observar
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
