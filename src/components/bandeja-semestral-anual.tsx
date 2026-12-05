import { useMemo, useState } from "react";
import { BannerPendientes, EnCamino, ResueltosPorMi } from "@/components/bandeja-complementos";
import type { TipoReporte } from "@/lib/no-objecion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, MessageSquareWarning, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { fetchPasosPendientesTipos, fetchTraza, observarPaso, visarPaso, type PasoPendiente } from "@/lib/no-objecion";
import { formatFechaHora } from "@/lib/fecha";
import { PERFIL_PELDANO_LABEL } from "@/lib/reporte-shared";

/**
 * FE-C3 / FE-D2 — Bandeja de no objeción del SEMESTRAL y del ANUAL sobre el
 * motor (P73/P75). Lee `v_reporte_paso_pendiente` (tipo_reporte 'semestral' |
 * 'anual', un peldaño accionable por reporte para el perfil) y actúa con
 * `fn_visar_reporte_paso` / `fn_observar_reporte_paso`, como el mensual y el
 * trimestral. Cadenas (8-nov-2026): Mec B CORE → cadenas → MEL → Dirección;
 * Mec A asesora → MEL → Dirección. El alcance lo da la RLS.
 *
 * El detalle muestra en lectura lo que la entidad envió: la matriz de
 * indicadores con su avance (semestral) o las secciones del informe (anual).
 */

type Tipo = "semestral" | "anual";

const TIPO_LABEL: Record<Tipo, string> = { semestral: "Semestral", anual: "Anual" };

const ACCION_LABEL: Record<string, string> = {
  enviado: "Enviado",
  visado: "No objeción",
  observado: "Observado / devuelto",
  aprobado: "No objeción final",
};

function periodoLegible(tipo: string, periodo: string) {
  if (tipo === "semestral") {
    const [y, s] = periodo.split("-");
    return s === "S1" ? `1.er semestre ${y}` : s === "S2" ? `2.º semestre ${y}` : periodo;
  }
  return periodo;
}

function DetalleSemestral({ entidadId, periodo }: { entidadId: string; periodo: string }) {
  const q = useQuery({
    queryKey: ["bsa-semestral", entidadId, periodo],
    queryFn: async () => {
      const { data: matriz, error } = await supabase
        .from("v_matriz_indicadores")
        .select("*")
        .eq("entidad_id", entidadId)
        .order("nivel_orden", { ascending: true })
        .order("codigo_indicador", { ascending: true });
      if (error) throw error;
      const filas = (matriz ?? []) as Record<string, unknown>[];
      const ids = filas.map((m) => String(m.indicador_id));
      const { data: av, error: e2 } = ids.length
        ? await supabase
            .from("avance_indicador")
            .select("indicador_id, avance, acciones, avance_valor")
            .in("indicador_id", ids)
            .eq("periodo", periodo)
        : { data: [], error: null };
      if (e2) throw e2;
      const porId = new Map(((av ?? []) as Record<string, unknown>[]).map((a) => [String(a.indicador_id), a]));
      return filas.map((m) => ({ m, a: porId.get(String(m.indicador_id)) }));
    },
  });
  if (q.isLoading)
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
      </div>
    );
  if (q.isError) return <div className="text-xs text-red-700">No se pudo cargar el reporte.</div>;
  return (
    <div className="overflow-x-auto rounded border border-border">
      <table className="w-full text-xs">
        <thead className="bg-muted/40 text-muted-foreground">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Indicador</th>
            <th className="px-2 py-1.5 text-left font-medium">Meta</th>
            <th className="px-2 py-1.5 text-left font-medium">Avance</th>
            <th className="px-2 py-1.5 text-left font-medium">Valor</th>
            <th className="px-2 py-1.5 text-left font-medium">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {(q.data ?? []).map(({ m, a }) => (
            <tr key={String(m.indicador_id)} className="border-t border-border/50 align-top">
              <td className="px-2 py-1.5">
                <span className="font-mono">{String(m.codigo_indicador ?? "")}</span> {String(m.descripcion ?? "")}
              </td>
              <td className="px-2 py-1.5">{String(m.meta ?? "—")}</td>
              <td className="whitespace-pre-wrap px-2 py-1.5">{a?.avance ? String(a.avance) : "—"}</td>
              <td className="px-2 py-1.5 tabular-nums">{a?.avance_valor != null ? String(a.avance_valor) : "—"}</td>
              <td className="whitespace-pre-wrap px-2 py-1.5">{a?.acciones ? String(a.acciones) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DetalleAnual({ entidadId, periodo }: { entidadId: string; periodo: string }) {
  const q = useQuery({
    queryKey: ["bsa-anual", entidadId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("informe_anual")
        .select("*")
        .eq("entidad_id", entidadId)
        .eq("anio", Number(periodo))
        .maybeSingle();
      if (error) throw error;
      return data as Record<string, unknown> | null;
    },
  });
  if (q.isLoading)
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
      </div>
    );
  if (q.isError) return <div className="text-xs text-red-700">No se pudo cargar el informe.</div>;
  const inf = q.data;
  if (!inf) return <div className="text-xs text-muted-foreground">Sin informe registrado.</div>;
  const secs = (inf.secciones as Record<string, string> | null) ?? {};
  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 gap-1 md:grid-cols-2">
        <div><span className="text-muted-foreground">Proyecto:</span> {String(inf.proyecto_titulo ?? "—")}</div>
        <div><span className="text-muted-foreground">Período:</span> {String(inf.periodo_informe ?? "—")}</div>
        <div><span className="text-muted-foreground">Gerente:</span> {String(inf.gerente_nombre ?? "—")}</div>
        <div><span className="text-muted-foreground">Cargo:</span> {String(inf.gerente_cargo ?? "—")}</div>
      </div>
      {Object.entries(secs)
        .filter(([, v]) => v && String(v).trim())
        .sort(([a], [b]) => a.localeCompare(b, "es", { numeric: true }))
        .map(([k, v]) => (
          <div key={k} className="rounded border border-border p-2">
            <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">{k}</div>
            <div className="whitespace-pre-wrap">{String(v)}</div>
          </div>
        ))}
    </div>
  );
}

export function BandejaSemestralAnual({
  perfil,
  tipos,
  titulo,
  descripcion,
}: {
  perfil: string;
  tipos: Tipo[];
  titulo: string;
  descripcion: string;
}) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<PasoPendiente | null>(null);
  const [obs, setObs] = useState("");

  const pasosQ = useQuery({
    queryKey: ["bandeja-semestral-anual", perfil, tipos.join(",")],
    queryFn: () => fetchPasosPendientesTipos(tipos, perfil),
  });
  const pasos = pasosQ.data ?? [];

  const trazaQ = useQuery({
    queryKey: ["bsa-traza", sel?.cabecera_id],
    enabled: !!sel,
    queryFn: () => fetchTraza(sel!.cabecera_id),
  });

  const cerrar = () => {
    setSel(null);
    setObs("");
    qc.invalidateQueries({ queryKey: ["bandeja-semestral-anual"] });
  };

  const visar = useMutation({
    mutationFn: () => visarPaso(sel!.paso_id, obs.trim() || null),
    onSuccess: () => {
      toast.success(sel!.es_paso_final ? "No objeción final registrada" : "No objeción registrada");
      cerrar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });
  const observar = useMutation({
    mutationFn: () => {
      if (!obs.trim()) throw new Error("Escribe la observación para devolver el reporte.");
      return observarPaso(sel!.paso_id, obs.trim());
    },
    onSuccess: () => {
      toast.success("Reporte observado y devuelto a la entidad");
      cerrar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });

  const ordenados = useMemo(
    () => [...pasos].sort((a, b) => (a.entidad ?? "").localeCompare(b.entidad ?? "", "es")),
    [pasos],
  );

  if (sel) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setSel(null)}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Volver
          </Button>
          <div>
            <div className="font-semibold">{sel.entidad ?? "Entidad"}</div>
            <div className="text-xs text-muted-foreground">
              {TIPO_LABEL[sel.tipo_reporte as Tipo] ?? sel.tipo_reporte} · {periodoLegible(sel.tipo_reporte, sel.periodo)}
              {sel.enviado_at ? ` · enviado el ${formatFechaHora(sel.enviado_at)}` : ""}
              {sel.autor_nombre ? ` por ${sel.autor_nombre}` : ""}
            </div>
          </div>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lo enviado (solo lectura)</CardTitle>
          </CardHeader>
          <CardContent>
            {sel.tipo_reporte === "anual" ? (
              <DetalleAnual entidadId={sel.entidad_id} periodo={sel.periodo} />
            ) : (
              <DetalleSemestral entidadId={sel.entidad_id} periodo={sel.periodo} />
            )}
          </CardContent>
        </Card>
        {(trazaQ.data ?? []).length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Historial</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              {(trazaQ.data ?? []).map((t) => (
                <div key={t.id}>
                  <span className="font-medium">{ACCION_LABEL[t.accion] ?? t.accion}</span>
                  {t.perfil ? ` · ${PERFIL_PELDANO_LABEL[t.perfil] ?? t.perfil}` : ""}
                  {t.actor_nombre ? ` · ${t.actor_nombre}` : ""} · {formatFechaHora(t.created_at)}
                  {t.comentarios ? <div className="text-muted-foreground">“{t.comentarios}”</div> : null}
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Decisión</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={3}
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Comentario (obligatorio para observar; opcional para la no objeción)"
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={observar.isPending || visar.isPending} onClick={() => observar.mutate()}>
                <MessageSquareWarning className="mr-1 h-4 w-4" /> Observar y devolver
              </Button>
              <Button disabled={observar.isPending || visar.isPending} onClick={() => visar.mutate()}>
                <ShieldCheck className="mr-1 h-4 w-4" /> {sel.es_paso_final ? "Dar no objeción final" : "Dar no objeción"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-3">
    {!pasosQ.isLoading && !pasosQ.isError && <BannerPendientes n={ordenados.length} decision="no objeción" />}
    <Card className={ordenados.length > 0 ? "border-2 border-amber-400" : undefined}>
      <CardHeader>
        <CardTitle className="text-base">{titulo}</CardTitle>
        <p className="text-xs text-muted-foreground">{descripcion}</p>
      </CardHeader>
      <CardContent>
        {pasosQ.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
          </div>
        ) : pasosQ.isError ? (
          <div className="text-xs text-red-700">
            No se pudo leer la bandeja ({pasosQ.error instanceof Error ? pasosQ.error.message : "error"}).
          </div>
        ) : ordenados.length === 0 ? (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
            No hay reportes esperando tu no objeción.
          </p>
        ) : (
          <div className="divide-y divide-border rounded border border-border">
            {ordenados.map((p) => (
              <button
                key={p.paso_id}
                type="button"
                onClick={() => {
                  setSel(p);
                  setObs("");
                }}
                className="flex w-full flex-wrap items-center justify-between gap-2 border-l-4 border-l-amber-400 px-3 py-2 text-left text-sm hover:bg-amber-50 dark:hover:bg-amber-950/20"
              >
                <span className="font-medium">{p.entidad ?? "Entidad"}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{TIPO_LABEL[p.tipo_reporte as Tipo] ?? p.tipo_reporte}</Badge>
                  {periodoLegible(p.tipo_reporte, p.periodo)}
                  {p.mecanismo ? ` · Mec ${p.mecanismo}` : ""}
                  {p.enviado_at ? ` · ${formatFechaHora(p.enviado_at)}` : ""}
                  {p.es_paso_final ? <Badge variant="secondary">Peldaño final</Badge> : null}
                </span>
              </button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
    <div className="grid gap-3 md:grid-cols-2">
      <EnCamino tipos={tipos as TipoReporte[]} perfil={perfil} />
      <ResueltosPorMi tipos={tipos as TipoReporte[]} />
    </div>
    </div>
  );
}
