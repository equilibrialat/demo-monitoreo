import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_LABEL } from "@/lib/perfiles";
import {
  BANDEJA_PASOS_KEY,
  etiquetaFeed,
  usePasosPendientes,
  visaReasignaciones,
  type PasoPendiente,
} from "@/lib/reasignaciones-bandeja";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  MessageSquareWarning,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { MontoMovimientoCell } from "@/components/reasignacion-movimientos";
import { formatFechaHora, formatFechaNumerica } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/aprobacion/reasignaciones")({
  component: Page,
  head: () => ({ meta: [{ title: "Reasignaciones · Monitoreo demo" }] }),
});

const ESTADO_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  enviada: "secondary",
  aprobada: "default",
  observada: "secondary",
  rechazada: "destructive",
  anulada: "destructive",
  borrador: "outline",
};

const fmtUSD = (n: number | null | undefined) =>
  Number(n ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const perfilLabel = (p: string | null | undefined) =>
  p ? (PERFIL_LABEL[p as keyof typeof PERFIL_LABEL] ?? p) : "—";

const lineaLabel = (l: {
  tipo_gasto?: string | null;
  nombre_socio?: string | null;
  desc_recurso?: string | null;
}) => [l.tipo_gasto, l.nombre_socio, l.desc_recurso].filter(Boolean).join(" · ") || "—";

/** Movimiento tal como lo entrega `v_reasignacion_historial.movimientos`. */
type MovimientoHist = {
  recurso_ppto_id: string;
  actividad_codigo: string | null;
  actividad_descripcion: string | null;
  resultado_codigo: string | null;
  monto_usd: number;
  sentido: "sale" | "entra";
  justificacion: string | null;
};

type HistRow = {
  reasignacion_id: string;
  entidad_id: string | null;
  entidad_nombre: string | null;
  mecanismo: "A" | "B" | null;
  anio: number | null;
  num_solicitud: number | null;
  titulo: string | null;
  estado: string | null;
  fuente: string | null;
  monto_movido_usd: number | null;
  solicitante_nombre: string | null;
  aprobador_nombre: string | null;
  fecha_envio: string | null;
  fecha_decision: string | null;
  comentarios_decision: string | null;
  justificacion: string | null;
  movimientos: MovimientoHist[] | null;
};

type FiltroMec = "todos" | "A" | "B";
const TODAS = "__todas__";

/**
 * Rótulo de la acción positiva sobre un peldaño. El paso FINAL de Dirección
 * General es, en efecto, su no objeción; el resto de peldaños se visan. Solo
 * cambia la etiqueta: la RPC es la misma (fn_visar_paso).
 */
function etiquetaVisto(
  paso: Pick<PasoPendiente, "perfil_requerido" | "es_paso_final"> | null | undefined,
) {
  return paso?.es_paso_final &&
    (paso.perfil_requerido === "direccion_general" || paso.perfil_requerido === "responsable_mel")
    ? "Dar no objeción"
    : "Visar";
}

// ───────── BANDEJA (cualquier perfil de la cadena) ─────────
// Un solo código para todos los roles: la Sección A se filtra por el perfil
// del usuario logueado (nunca por entidad) y la Sección B muestra el lote del
// año en curso para que la cadena vea todo, sea o no su turno.
export function Page() {
  const { usuario } = useAuth();
  const perfil = usuario?.perfil;
  const [selected, setSelected] = useState<string | null>(null);
  const [accionRapida, setAccionRapida] = useState<{
    paso: PasoPendiente;
    accion: "visar" | "observar";
  } | null>(null);

  const [filtroMec, setFiltroMec] = useState<FiltroMec>("todos");
  const [filtroEntidad, setFiltroEntidad] = useState<string>(TODAS);

  const { data: pasosTodos = [], isLoading, error } = usePasosPendientes(perfil);
  const visa = visaReasignaciones(perfil);
  const feed = useFeedInformativo();

  // Filtro de front sobre lo ya leído: por nombre de entidad, porque
  // v_paso_pendiente solo trae `entidad` (nombre) y no su id.
  const entidades = useMemo(() => {
    const set = new Set<string>();
    for (const p of pasosTodos) if (p.entidad) set.add(p.entidad);
    for (const r of feed.data?.rows ?? []) if (r.entidad_nombre) set.add(r.entidad_nombre);
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
  }, [pasosTodos, feed.data]);

  const { pasos, filas } = useMemo(() => {
    const pasa = (mecanismo: string | null, entidad: string | null) =>
      (filtroMec === "todos" || mecanismo === filtroMec) &&
      (filtroEntidad === TODAS || entidad === filtroEntidad);
    return {
      pasos: pasosTodos.filter((p) => pasa(p.mecanismo, p.entidad)),
      filas: (feed.data?.rows ?? []).filter((r) => pasa(r.mecanismo, r.entidad_nombre)),
    };
  }, [pasosTodos, feed.data, filtroMec, filtroEntidad]);

  if (!perfil) return null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-2">
      <div>
        <h1 className="text-2xl font-bold">Reasignaciones</h1>
        <p className="text-sm text-muted-foreground">
          {visa
            ? `Arriba, las solicitudes que esperan tu visto (${perfilLabel(perfil)}). Abajo, toda la actividad de reasignaciones del año, incluidas las que no pasan por tu peldaño.`
            : `Toda la actividad de reasignaciones del año, en lectura. ${perfilLabel(perfil)} no da visto a las reasignaciones.`}
        </p>
      </div>

      {/* Filtros: aplican a las dos secciones */}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filtroMec} onValueChange={(v) => setFiltroMec(v as FiltroMec)}>
          <SelectTrigger className="h-8 w-[180px]" aria-label="Filtrar por mecanismo">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Ambos mecanismos</SelectItem>
            <SelectItem value="A">Mecanismo A</SelectItem>
            <SelectItem value="B">Mecanismo B</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filtroEntidad} onValueChange={setFiltroEntidad}>
          <SelectTrigger className="h-8 w-[260px]" aria-label="Filtrar por entidad">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODAS}>Todas las entidades</SelectItem>
            {entidades.map((e) => (
              <SelectItem key={e} value={e}>
                {e}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(filtroMec !== "todos" || filtroEntidad !== TODAS) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFiltroMec("todos");
              setFiltroEntidad(TODAS);
            }}
          >
            Limpiar filtros
          </Button>
        )}
      </div>

      {/* Sección A — accionable (solo perfiles con peldaño en la cadena) */}
      {visa && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wide text-muted-foreground">
            <ShieldCheck className="h-4 w-4" /> Pendientes de tu visto ({pasos.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : error ? (
            <p className="py-4 text-sm text-destructive">
              No se pudo leer la bandeja: {(error as Error).message}
            </p>
          ) : !pasos.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {pasosTodos.length
                ? "Ninguna solicitud pendiente coincide con el filtro."
                : "No tienes solicitudes pendientes de tu visto."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background z-10">
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 px-2">N°</th>
                    <th className="py-2 px-2">Título</th>
                    <th className="py-2 px-2">Entidad</th>
                    <th className="py-2 px-2">Mec</th>
                    <th className="py-2 px-2">Solicitante</th>
                    <th className="py-2 px-2">Nivel</th>
                    <th className="py-2 px-2 text-right">%</th>
                    <th className="py-2 px-2 text-right">Monto USD</th>
                    <th className="py-2 px-2 text-center">Paso</th>
                    <th className="py-2 px-2 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {pasos.map((p) => (
                    <tr
                      key={p.paso_id}
                      onClick={() => setSelected(p.reasignacion_id)}
                      className={
                        "border-b last:border-0 cursor-pointer hover:bg-muted/50 " +
                        (p.bloqueado_por_seco ? "bg-amber-50/40 dark:bg-amber-950/10" : "")
                      }
                    >
                      <td className="py-3 px-2 font-medium">#{p.num_solicitud ?? "—"}</td>
                      <td className="py-3 px-2">{p.titulo ?? "—"}</td>
                      <td className="py-3 px-2">{p.entidad ?? "—"}</td>
                      <td className="py-3 px-2">
                        <Badge variant="outline">{p.mecanismo ?? "—"}</Badge>
                      </td>
                      <td className="py-3 px-2 text-xs">{p.solicitante_nombre ?? "—"}</td>
                      <td className="py-3 px-2 text-xs">{p.nivel ?? "—"}</td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {p.pct != null ? `${Number(p.pct).toFixed(2)}%` : "—"}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {fmtUSD(p.monto_movido_usd)}
                      </td>
                      <td className="py-3 px-2 text-center">
                        {p.orden}
                        {p.es_paso_final ? " ★" : ""}
                      </td>
                      <td className="py-3 px-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            disabled={!!p.bloqueado_por_seco}
                            title={p.bloqueado_por_seco ? "No Objeción SECO pendiente" : undefined}
                            onClick={() => setAccionRapida({ paso: p, accion: "visar" })}
                          >
                            <CheckCircle2 className="h-4 w-4" /> {etiquetaVisto(p)}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setAccionRapida({ paso: p, accion: "observar" })}
                          >
                            <MessageSquareWarning className="h-4 w-4" /> Observar
                          </Button>
                        </div>
                        {p.bloqueado_por_seco && (
                          <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-amber-700">
                            <AlertTriangle className="h-3 w-3" /> No Objeción SECO pendiente
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {/* Sección B — informativa */}
      <FeedInformativo
        filas={filas}
        hayAlguna={!!feed.data?.rows.length}
        procedimiento={feed.data?.procedimiento}
        pendiente={feed.data?.pendiente}
        isLoading={feed.isLoading}
        error={feed.error}
        onOpen={setSelected}
      />

      <DetalleDialog id={selected} mode="inbox" onClose={() => setSelected(null)} />

      <AccionPasoDialog
        paso={accionRapida?.paso ?? null}
        accion={accionRapida?.accion ?? null}
        onClose={() => setAccionRapida(null)}
      />
    </div>
  );
}

// ───────── SECCIÓN B: actividad del lote (solo lectura) ─────────
// Borde del lote: año en curso (la tabla se organiza por `anio` y el tope de
// solicitudes es anual). Cambiar el borde es cambiar solo este filtro.
function useFeedInformativo() {
  const anio = new Date().getFullYear();
  return useQuery({
    queryKey: [BANDEJA_PASOS_KEY, "feed", anio],
    queryFn: async () => {
      // Nota 13 (prueba 8-nov): el feed lee v_avisos_reasignacion (P94), una vista
      // liviana sobre reasignaciones, en vez de v_reasignacion_historial +
      // v_reasignacion_clasificada + v_paso_pendiente, que calculaban presupuestos
      // y agotaban el tiempo para MEL. El procedimiento sale de procedimiento_final
      // (lo fija la base al aplicarse) y el peldaño en curso de peldano_pendiente.
      const { data, error } = await supabase
        .from("v_avisos_reasignacion" as never)
        .select(
          "reasignacion_id, entidad_id, entidad, mecanismo, anio, num_solicitud, titulo, estado, fuente, procedimiento_final, monto_movido_usd, solicitante_nombre, aprobador_nombre, fecha_envio, fecha_decision, peldano_pendiente",
        )
        .eq("anio", anio)
        .order("fecha_envio", { ascending: false, nullsFirst: false });
      if (error) throw error;
      type Aviso = {
        reasignacion_id: string;
        entidad_id: string | null;
        entidad: string | null;
        mecanismo: "A" | "B" | null;
        anio: number | null;
        num_solicitud: number | null;
        titulo: string | null;
        estado: string | null;
        fuente: string | null;
        procedimiento_final: string | null;
        monto_movido_usd: number | null;
        solicitante_nombre: string | null;
        aprobador_nombre: string | null;
        fecha_envio: string | null;
        fecha_decision: string | null;
        peldano_pendiente: string | null;
      };
      const avisos = (data ?? []) as unknown as Aviso[];
      const procedimiento = new Map<string, string | null>();
      const pendiente = new Map<string, Pick<PasoPendiente, "orden" | "perfil_requerido">>();
      for (const a of avisos) {
        procedimiento.set(a.reasignacion_id, a.fuente === "CNM" ? "monitoreo" : a.procedimiento_final);
        if (a.peldano_pendiente) {
          pendiente.set(a.reasignacion_id, {
            orden: undefined as unknown as number,
            perfil_requerido: a.peldano_pendiente,
          } as Pick<PasoPendiente, "orden" | "perfil_requerido">);
        }
      }
      const rows: HistRow[] = avisos.map((a) => ({
        reasignacion_id: a.reasignacion_id,
        entidad_id: a.entidad_id,
        entidad_nombre: a.entidad,
        mecanismo: a.mecanismo,
        anio: a.anio,
        num_solicitud: a.num_solicitud,
        titulo: a.titulo,
        estado: a.estado,
        fuente: a.fuente,
        monto_movido_usd: a.monto_movido_usd,
        solicitante_nombre: a.solicitante_nombre,
        aprobador_nombre: a.aprobador_nombre,
        fecha_envio: a.fecha_envio,
        fecha_decision: a.fecha_decision,
        comentarios_decision: null,
        justificacion: null,
        movimientos: null,
      }));
      return { rows, procedimiento, pendiente };
    },
  });
}

function FeedInformativo({
  filas,
  hayAlguna,
  procedimiento,
  pendiente,
  isLoading,
  error,
  onOpen,
}: {
  filas: HistRow[];
  hayAlguna: boolean;
  procedimiento?: Map<string, string | null>;
  pendiente?: Map<string, Pick<PasoPendiente, "orden" | "perfil_requerido">>;
  isLoading: boolean;
  error: unknown;
  onOpen: (id: string) => void;
}) {
  const anio = new Date().getFullYear();
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wide text-muted-foreground">
            <Info className="h-4 w-4" /> Actividad de reasignaciones · {anio} (informativo) (
            {filas.length})
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Solo lectura. Incluye las de monitoreo que se aplican directo y las que están en cadena
            aunque el paso no sea tuyo.
          </p>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : error ? (
          <p className="py-4 text-sm text-destructive">
            No se pudo leer la actividad: {(error as Error).message}
          </p>
        ) : !filas.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {hayAlguna
              ? "Ninguna reasignación coincide con el filtro."
              : `Sin reasignaciones registradas en ${anio}.`}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background z-10">
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">N°</th>
                  <th className="py-2 px-2">Entidad</th>
                  <th className="py-2 px-2">Mec</th>
                  <th className="py-2 px-2">Título</th>
                  <th className="py-2 px-2">Estado</th>
                  <th className="py-2 px-2 text-right">Monto USD</th>
                  <th className="py-2 px-2">Solicitante</th>
                  <th className="py-2 px-2">Decisor</th>
                  <th className="py-2 px-2">Enviada</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((r) => {
                  const et = etiquetaFeed(
                    r.estado,
                    procedimiento?.get(r.reasignacion_id),
                    pendiente?.get(r.reasignacion_id),
                  );
                  return (
                    <tr
                      key={r.reasignacion_id}
                      onClick={() => onOpen(r.reasignacion_id)}
                      className="border-b last:border-0 cursor-pointer hover:bg-muted/50"
                    >
                      <td className="py-3 px-2 font-medium">#{r.num_solicitud ?? "—"}</td>
                      <td className="py-3 px-2">{r.entidad_nombre ?? "—"}</td>
                      <td className="py-3 px-2">
                        <Badge variant="outline">{r.mecanismo ?? "—"}</Badge>
                      </td>
                      <td className="py-3 px-2">{r.titulo ?? "—"}</td>
                      <td className="py-3 px-2">
                        <Badge variant={et.variant} className={et.className}>
                          {et.texto}
                        </Badge>
                        {et.detalle && (
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {et.detalle}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">
                        {fmtUSD(r.monto_movido_usd)}
                      </td>
                      <td className="py-3 px-2 text-xs">{r.solicitante_nombre ?? "—"}</td>
                      <td className="py-3 px-2 text-xs">{r.aprobador_nombre ?? "—"}</td>
                      <td className="py-3 px-2 text-xs text-muted-foreground">
                        {r.fecha_envio ? formatFechaNumerica(r.fecha_envio) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ───────── ACCIÓN SOBRE UN PELDAÑO (Visar / Observar) ─────────
// Llama a las RPC existentes con su firma generada en types.ts:
// fn_visar_paso / fn_observar_paso (p_paso_id, p_actor_id?, p_actor_nombre?,
// p_comentarios?). El peldaño final dispara fn_aplicar_reasignacion en la BD;
// el front no aplica nada. "Dar no objeción" es solo el rótulo del paso final
// de Dirección General: la RPC es la misma fn_visar_paso.
export function AccionPasoDialog({
  paso,
  accion,
  onClose,
  onDone,
}: {
  paso: Pick<
    PasoPendiente,
    "paso_id" | "bloqueado_por_seco" | "perfil_requerido" | "es_paso_final"
  > | null;
  accion: "visar" | "observar" | null;
  onClose: () => void;
  onDone?: () => void | Promise<void>;
}) {
  const approvalLabel = etiquetaVisto(paso);
  const approvalDescription = paso?.es_paso_final
    ? `Al ${approvalLabel === "Visar" ? "visar" : "dar la no objeción"}, por ser el paso final, la solicitud se aplica al presupuesto vigente automáticamente. Comentario opcional.`
    : "Al visar, el peldaño queda visado y la solicitud pasa al siguiente peldaño de la cadena. Comentario opcional.";
  const rejectLabel = "Observar";
  const rejectDescription =
    "Observar devuelve la solicitud a la entidad para que la corrija y la reenvíe. El comentario es obligatorio y queda visible para el solicitante.";
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const [comentario, setComentario] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const open = !!paso && !!accion;
  const comentarioRequerido = accion === "observar";
  function cerrar() {
    setComentario("");
    onClose();
  }

  async function ejecutar() {
    if (!paso || !accion) return;
    if (accion === "visar" && paso.bloqueado_por_seco) return;
    setSubmitting(true);
    try {
      const fn = accion === "visar" ? "fn_visar_paso" : "fn_observar_paso";
      const { error: e } = await supabase.rpc(
        fn as never,
        {
          p_paso_id: paso.paso_id,
          p_actor_id: usuario?.id ?? null,
          p_actor_nombre: usuario?.nombre ?? usuario?.email ?? null,
          p_comentarios: comentario.trim() || null,
        } as never,
      );
      if (e) throw e;
      toast.success(
        accion === "observar"
          ? "Solicitud observada"
          : approvalLabel === "Visar"
            ? "Peldaño visado"
            : "No objeción registrada",
      );
      await onDone?.();
      // Refresca Sección A, Sección B y el contador del menú.
      await qc.invalidateQueries({ queryKey: [BANDEJA_PASOS_KEY] });
      await qc.invalidateQueries({ queryKey: ["detalle-reas"] });
      cerrar();
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !submitting && cerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{accion === "visar" ? approvalLabel : rejectLabel}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {accion === "visar" ? approvalDescription : rejectDescription}
          </p>
          <Textarea
            placeholder={
              comentarioRequerido ? "Comentario (obligatorio)" : "Comentarios (opcional)"
            }
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            rows={4}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={cerrar} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            onClick={ejecutar}
            disabled={
              submitting ||
              (comentarioRequerido && !comentario.trim()) ||
              (accion === "visar" && !!paso?.bloqueado_por_seco)
            }
          >
            {submitting ? "Procesando…" : "Confirmar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ───────── DETALLE ─────────
export function DetalleDialog({
  id,
  mode,
  onClose,
}: {
  id: string | null;
  mode: "inbox" | "observer";
  onClose: () => void;
}) {
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Detalle de la solicitud</DialogTitle>
        </DialogHeader>
        {id && <Detalle id={id} mode={mode} />}
      </DialogContent>
    </Dialog>
  );
}

function Detalle({ id, mode }: { id: string; mode: "inbox" | "observer" }) {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const [verTodas, setVerTodas] = useState(true);
  const [accion, setAccion] = useState<null | "visar" | "observar">(null);
  const [secoSubmitting, setSecoSubmitting] = useState(false);

  // Sustento: no está en v_reasignacion_historial; se lee puntual de la
  // solicitud abierta (reasignaciones.sustento_url), sin recargar la lista.
  const { data: sustentoUrl } = useQuery({
    queryKey: ["detalle-reas-sustento", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reasignaciones")
        .select("sustento_url")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data?.sustento_url?.trim() || null;
    },
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["detalle-reas", id],
    queryFn: async () => {
      // Cabecera y movimientos desde la vista (no desde la tabla base): los
      // roles de cadena no tienen entidad y la vista es la que la RLS les abre.
      const cabRes = await supabase
        .from("v_reasignacion_historial" as never)
        .select("*")
        .eq("reasignacion_id", id)
        .maybeSingle();
      if (cabRes.error) throw cabRes.error;
      const cab = cabRes.data as unknown as HistRow | null;
      if (!cab) throw new Error("No encontrada o sin acceso");

      const [lineasRes, clasRes, pasosRes, pendRes] = await Promise.all([
        supabase
          .from("v_linea_reasignacion" as never)
          .select(
            "recurso_ppto_id, resultado_codigo, producto_codigo, actividad_codigo, tipo_gasto, nombre_socio, desc_recurso, ppto_actualizado_usd",
          )
          .eq("entidad_id", cab.entidad_id ?? "")
          .eq("fuente", cab.fuente ?? "")
          .order("resultado_codigo")
          .order("producto_codigo")
          .order("actividad_codigo"),
        supabase
          .from("v_reasignacion_clasificada" as never)
          .select(
            "nivel, pct, denominador_base, denominador_monto_usd, procedimiento, monto_movido_usd, modo_remision, requiere_justificacion, requiere_matriz, aprobable_en_plataforma",
          )
          .eq("reasignacion_id", id)
          .maybeSingle(),
        supabase
          .from("reasignacion_paso")
          .select(
            "id, orden, es_paso_final, perfil_requerido, estado, actor_nombre, fecha_decision, comentarios",
          )
          .eq("reasignacion_id", id)
          .order("orden"),
        supabase
          .from("v_paso_pendiente" as never)
          .select("paso_id, perfil_requerido, bloqueado_por_seco, orden, es_paso_final")
          .eq("reasignacion_id", id)
          .maybeSingle(),
      ]);
      for (const r of [lineasRes, clasRes, pasosRes, pendRes]) if (r.error) throw r.error;

      return {
        cab,
        movs: cab.movimientos ?? [],
        lineas: (lineasRes.data ?? []) as any[],
        clas: clasRes.data as any,
        pasos: (pasosRes.data ?? []) as any[],
        pendiente: pendRes.data as any,
      };
    },
  });

  if (error)
    return (
      <p className="text-sm text-destructive">
        No se pudo leer la solicitud: {(error as Error).message}
      </p>
    );
  if (isLoading || !data) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  const { cab, movs, lineas, clas, pasos, pendiente } = data;
  const estado = cab.estado ?? "";

  // Mi peldaño actuable: viene de v_paso_pendiente y debe coincidir con mi perfil
  const miPaso =
    mode === "inbox" && pendiente && pendiente.perfil_requerido === usuario?.perfil
      ? pendiente
      : null;

  const movByLinea = new Map<string, { monto: number; justif: string | null }>();
  for (const m of movs) {
    const prev = movByLinea.get(m.recurso_ppto_id) ?? { monto: 0, justif: null };
    // La vista entrega el monto en positivo con su sentido (sale/entra).
    const delta =
      m.sentido === "sale" ? -Math.abs(Number(m.monto_usd)) : Math.abs(Number(m.monto_usd));
    movByLinea.set(m.recurso_ppto_id, {
      monto: prev.monto + delta,
      justif: prev.justif ?? m.justificacion ?? null,
    });
  }
  const rows = lineas.map((l) => {
    const mv = movByLinea.get(l.recurso_ppto_id);
    const movimiento = mv?.monto ?? 0;
    const actual = Number(l.ppto_actualizado_usd ?? 0);
    let antes = actual,
      despues = actual;
    if (estado === "enviada" || estado === "observada") {
      despues = actual + movimiento;
    } else if (estado === "aprobada") {
      antes = actual - movimiento;
    }
    return { ...l, movimiento, justif: mv?.justif ?? null, antes, despues };
  });
  const conMov = rows.filter((r) => Math.abs(r.movimiento) > 0.005);
  const sinMov = rows.filter((r) => Math.abs(r.movimiento) <= 0.005);
  const sumMov = conMov.reduce((s, r) => s + r.movimiento, 0);
  const visibles = verTodas ? [...conMov, ...sinMov] : conMov;
  const proyectado = estado === "enviada" || estado === "observada";

  // ZOOM-78: presupuesto vigente de la actividad = suma de "antes" (ppto
  // vigente por línea) para todas las líneas con el mismo actividad_codigo
  // dentro de esta reasignación. `rows` ya incluye todas las líneas de la
  // entidad+fuente, así que la sumatoria es actividad-completa.
  const pptoBaseByAct = new Map<string, number>();
  for (const r of rows) {
    const k = r.actividad_codigo ?? "";
    if (!k) continue;
    pptoBaseByAct.set(k, (pptoBaseByAct.get(k) ?? 0) + Number(r.antes ?? 0));
  }

  async function marcarSeco() {
    setSecoSubmitting(true);
    try {
      const { error: e } = await supabase.rpc(
        "fn_marcar_no_objecion_seco" as never,
        {
          p_id: id,
          p_actor_id: usuario?.id ?? null,
        } as never,
      );
      if (e) throw e;
      await refetch();
      await qc.invalidateQueries({ queryKey: [BANDEJA_PASOS_KEY] });
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      setSecoSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div>
          <div className="text-xs uppercase text-muted-foreground">Entidad</div>
          {cab.entidad_nombre ?? "—"}
          {cab.mecanismo && (
            <Badge variant="outline" className="ml-1">
              Mec {cab.mecanismo}
            </Badge>
          )}
        </div>
        <div>
          <div className="text-xs uppercase text-muted-foreground">N°</div>
          {cab.num_solicitud ?? "—"}
        </div>
        <div>
          <div className="text-xs uppercase text-muted-foreground">Estado</div>
          <Badge variant={ESTADO_VARIANT[estado] ?? "outline"}>{estado}</Badge>
        </div>
        <div>
          <div className="text-xs uppercase text-muted-foreground">Fuente · Año</div>
          {cab.fuente} · {cab.anio}
        </div>
        <div className="col-span-2 sm:col-span-4">
          <div className="text-xs uppercase text-muted-foreground">Título</div>
          {cab.titulo ?? "—"}
        </div>
        <div className="col-span-2 sm:col-span-4">
          <div className="text-xs uppercase text-muted-foreground">Justificación</div>
          <div className="whitespace-pre-wrap">{cab.justificacion ?? "—"}</div>
        </div>
        <div className="col-span-2 sm:col-span-4">
          <div className="text-xs uppercase text-muted-foreground">Sustento</div>
          {sustentoUrl ? (
            <a
              href={sustentoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Ver sustento
            </a>
          ) : (
            <span className="text-muted-foreground">Sin enlace de sustento</span>
          )}
        </div>
        <div>
          <div className="text-xs uppercase text-muted-foreground">Solicitante</div>
          {cab.solicitante_nombre ?? "—"}
          <div className="text-xs text-muted-foreground">
            {cab.fecha_envio ? formatFechaHora(cab.fecha_envio) : ""}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase text-muted-foreground">Decisor</div>
          {cab.aprobador_nombre ?? "—"}
          <div className="text-xs text-muted-foreground">
            {cab.fecha_decision ? formatFechaHora(cab.fecha_decision) : ""}
          </div>
        </div>
        {cab.comentarios_decision && (
          <div className="col-span-2">
            <div className="text-xs uppercase text-muted-foreground">Comentario de la decisión</div>
            <div className="whitespace-pre-wrap">{cab.comentarios_decision}</div>
          </div>
        )}
      </div>

      {/* Movimientos origen → destino (v_reasignacion_historial.movimientos) */}
      <section>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide">
          Movimientos (origen → destino)
        </h3>
        {!movs.length ? (
          <p className="text-sm text-muted-foreground">Sin movimientos registrados.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {(["sale", "entra"] as const).map((sentido) => {
              const lista = movs.filter((m) => m.sentido === sentido);
              const total = lista.reduce((t, m) => t + Math.abs(Number(m.monto_usd)), 0);
              return (
                <div key={sentido} className="rounded-md border">
                  <div
                    className={
                      "flex items-center justify-between border-b px-3 py-2 text-xs font-semibold uppercase tracking-wide " +
                      (sentido === "sale" ? "text-rose-600" : "text-emerald-600")
                    }
                  >
                    <span>{sentido === "sale" ? "Origen (sale)" : "Destino (entra)"}</span>
                    <span className="tabular-nums">USD {fmtUSD(total)}</span>
                  </div>
                  <ul className="divide-y text-sm">
                    {lista.map((m, i) => (
                      <li key={i} className="flex items-start justify-between gap-3 px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-xs">
                            <span className="font-mono">
                              {[m.resultado_codigo, m.actividad_codigo]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </span>
                          </div>
                          {m.actividad_descripcion && (
                            <div className="text-xs text-muted-foreground">
                              {m.actividad_descripcion}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 tabular-nums">
                          {fmtUSD(Math.abs(Number(m.monto_usd)))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* B.1 Parámetros */}
      <section className="rounded-lg border-2 border-primary/30 bg-primary/5 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide">
            Parámetros de evaluación
          </h3>
          <span className="text-xs text-muted-foreground">Clasificación viva</span>
        </div>
        <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <div className="text-xs uppercase text-muted-foreground">Nivel</div>
            <div className="font-medium">{clas?.nivel ?? "—"}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">% de variación</div>
            <div className="font-medium">
              {clas?.pct != null ? `${Number(clas.pct).toFixed(2)} %` : "—"}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-xs uppercase text-muted-foreground">Denominador</div>
            <div className="font-medium">
              {clas?.denominador_base ?? "—"} · USD {fmtUSD(clas?.denominador_monto_usd)}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-xs uppercase text-muted-foreground">Procedimiento</div>
            <div className="font-medium">{clas?.procedimiento ?? "—"}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Monto reasignado</div>
            <div className="font-medium tabular-nums">USD {fmtUSD(clas?.monto_movido_usd)}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Modo de remisión</div>
            {clas?.modo_remision ?? "—"}
          </div>
          <div className="col-span-2 sm:col-span-4 flex flex-wrap gap-2">
            {clas?.requiere_justificacion && (
              <Badge variant="outline">Requiere justificación</Badge>
            )}
            {clas?.requiere_matriz && <Badge variant="outline">Requiere matriz</Badge>}
            {clas?.aprobable_en_plataforma === false && (
              <Badge variant="outline" className="border-amber-500 text-amber-700">
                No aprobable en plataforma
              </Badge>
            )}
          </div>
        </div>
      </section>

      {/* Candado SECO */}
      {miPaso?.bloqueado_por_seco && (
        <div className="rounded-md border border-amber-400 bg-amber-50 p-4 dark:bg-amber-950/30">
          <div className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-100">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <div className="flex-1">
              <div className="font-semibold">No Objeción SECO pendiente</div>
              <div>
                No se puede visar el peldaño final hasta marcar la No Objeción SECO como recibida.
              </div>
            </div>
            {usuario?.perfil === "responsable_administracion" && (
              <Button size="sm" variant="outline" onClick={marcarSeco} disabled={secoSubmitting}>
                <ShieldCheck className="h-4 w-4" />{" "}
                {secoSubmitting ? "Marcando…" : "Marcar No Objeción SECO recibida"}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* B.2 Antes / Movimiento / Monto actualizado (rótulo 2.5, aviso A→B) */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide">
              Antes / Movimiento / Monto actualizado
            </h3>
            <p className="text-xs text-muted-foreground">
              {conMov.length} líneas afectadas de {rows.length} totales
              {proyectado
                ? " · proyección (aún no aplicado)"
                : estado === "aprobada"
                  ? " · aplicado"
                  : ""}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setVerTodas((v) => !v)}>
            {verTodas ? "Ver solo las que cambian" : "Ver todas"}
          </Button>
        </div>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 sticky top-0 z-10">
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 px-2">Resultado</th>
                <th className="py-2 px-2">Producto</th>
                <th className="py-2 px-2">Actividad</th>
                <th className="py-2 px-2">Tipo de gasto</th>
                <th className="py-2 px-2 text-right">Antes</th>
                <th className="py-2 px-2 text-right">Movimiento</th>
                <th className="py-2 px-2 text-right">Monto actualizado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((r, i) => {
                const cambia = Math.abs(r.movimiento) > 0.005;
                return (
                  <tr
                    key={r.recurso_ppto_id ?? i}
                    className={
                      "border-t " +
                      (cambia ? "bg-amber-50/30 dark:bg-amber-950/10" : "text-muted-foreground")
                    }
                  >
                    <td className="py-2 px-2 text-xs">{r.resultado_codigo}</td>
                    <td className="py-2 px-2 text-xs">{r.producto_codigo}</td>
                    <td className="py-2 px-2 text-xs">{r.actividad_codigo}</td>
                    <td className="py-2 px-2 text-xs">
                      {lineaLabel(r)}
                      {cambia && r.justif && (
                        <div className="text-[11px] text-muted-foreground italic mt-0.5 line-clamp-2">
                          “{r.justif}”
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(r.antes)}</td>
                    {/* 2.10 (aviso A→B): celda compartida — color por sentido
                        (origen sale=rose, destino entra=emerald), igual que el
                        historial de la entidad. */}
                    <MontoMovimientoCell
                      delta={cambia ? r.movimiento : 0}
                      pptoBase={pptoBaseByAct.get(r.actividad_codigo ?? "")}
                      sinAvisoUmbral
                      className="py-2 px-2"
                    />
                    <td className="py-2 px-2 text-right tabular-nums font-medium">
                      {fmtUSD(r.despues)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/60 font-medium">
                <td colSpan={5} className="py-2 px-2 text-right text-xs uppercase tracking-wide">
                  Σ movimiento (debe = 0)
                </td>
                <td className="py-2 px-2 text-right tabular-nums">
                  {Math.abs(sumMov) < 0.005 ? (
                    <span className="text-emerald-600">0.00 ✓</span>
                  ) : (
                    <span className="text-rose-600">{fmtUSD(sumMov)}</span>
                  )}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Historial de pasos */}
      <section>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide">Historial de pasos</h3>
        {!pasos.length ? (
          <p className="text-sm text-muted-foreground">Sin cadena de aprobación registrada.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 sticky top-0 z-10">
                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2 text-center">#</th>
                  <th className="py-2 px-2">Perfil</th>
                  <th className="py-2 px-2">Estado</th>
                  <th className="py-2 px-2">Actor</th>
                  <th className="py-2 px-2">Fecha</th>
                  <th className="py-2 px-2">Comentarios</th>
                </tr>
              </thead>
              <tbody>
                {pasos.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-2 px-2 text-center">
                      {p.orden}
                      {p.es_paso_final ? " ★" : ""}
                    </td>
                    <td className="py-2 px-2 text-xs">
                      {PERFIL_LABEL[p.perfil_requerido as keyof typeof PERFIL_LABEL] ??
                        p.perfil_requerido}
                    </td>
                    <td className="py-2 px-2">
                      <Badge variant="outline">{p.estado}</Badge>
                    </td>
                    <td className="py-2 px-2 text-xs">{p.actor_nombre ?? "—"}</td>
                    <td className="py-2 px-2 text-xs text-muted-foreground">
                      {p.fecha_decision ? formatFechaHora(p.fecha_decision) : "—"}
                    </td>
                    <td className="py-2 px-2 text-xs whitespace-pre-wrap">
                      {p.comentarios ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Acciones */}
      {miPaso && (
        <section className="rounded-lg border p-4">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide">
            Mi acción (peldaño #{miPaso.orden})
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setAccion("visar")} disabled={!!miPaso.bloqueado_por_seco}>
              <CheckCircle2 className="h-4 w-4" /> {etiquetaVisto(miPaso)}
            </Button>
            <Button variant="secondary" onClick={() => setAccion("observar")}>
              <MessageSquareWarning className="h-4 w-4" /> Observar
            </Button>
          </div>
          {miPaso.bloqueado_por_seco && (
            <p className="mt-2 text-xs text-amber-700">
              {etiquetaVisto(miPaso)} está deshabilitado hasta marcar la No Objeción SECO recibida.
            </p>
          )}
        </section>
      )}

      <AccionPasoDialog
        paso={miPaso}
        accion={accion}
        onClose={() => setAccion(null)}
        onDone={async () => {
          await refetch();
        }}
      />
    </div>
  );
}
