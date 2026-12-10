import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import * as XLSX from "xlsx";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ChevronRight, Download, ExternalLink, Loader2, Pencil, MessageSquareWarning } from "lucide-react";
import { toast } from "sonner";
import { MontoMovimientoCell } from "@/components/reasignacion-movimientos";
import { useEtiquetaTipoGasto } from "@/lib/tipo-gasto-etiqueta";
import { formatFechaHora, formatFechaNumerica, hoyLima } from "@/lib/fecha";
import { montoUSD } from "@/lib/moneda";
import { demoWb } from "@/lib/demo-renombrar";

// REAS-F3b-10: rótulo de un recurso (actividad · tipo · socio; socio solo en CM/CNM).
type LineaDe = (recursoPptoId: string) => string | null;
// Datos del recurso para la descarga: socio (vacío en SECO) y rótulo del tipo.
type RecursoInfoDe = (recursoPptoId: string) => { socio: string; tipo: string };

export const Route = createFileRoute("/_authenticated/dashboard/entidad/reasignaciones/historial")({
  component: HistorialReasignacionesEntidad,
  head: () => ({ meta: [{ title: "Historial de reasignaciones · Socio implementador · Monitoreo demo" }] }),
});

const ESTADO_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  borrador: "outline",
  enviada: "secondary",
  aprobada: "default",
  observada: "secondary",
  rechazada: "destructive",
  anulada: "destructive",
};

type Movimiento = {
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
  entidad_id: string;
  titulo: string | null;
  num_solicitud: number | null;
  estado: string;
  fuente: string;
  monto_movido_usd: number | null;
  fecha_envio: string | null;
  fecha_decision: string | null;
  comentarios_decision: string | null;
  tiene_foto: boolean;
  movimientos: Movimiento[];
};

// REAS-OBS-01: una reasignación observada se corrige sobre el MISMO registro y con
// el MISMO formulario con que se creó. fn_reabrir_reasignacion la pasa de
// 'observada' a 'borrador' (borra la cadena vieja y conserva comentarios_decision)
// y el formulario /nueva?id= la carga completa; al reenviar, fn_enviar_reasignacion
// arma la cadena de nuevo desde el paso 1. Antes esta acción solo existía en el
// listado /reasignaciones, que no está en el menú; por eso se trae aquí.
function useCorregirReasignacion() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [abriendoId, setAbriendoId] = useState<string | null>(null);
  const corregir = async (row: HistRow) => {
    if (row.estado === "borrador") {
      navigate({ to: "/dashboard/entidad/reasignaciones/nueva", search: { id: row.reasignacion_id } });
      return;
    }
    setAbriendoId(row.reasignacion_id);
    try {
      const { error } = await supabase.rpc(
        "fn_reabrir_reasignacion" as never,
        { p_id: row.reasignacion_id } as never,
      );
      if (error) {
        console.error(error);
        toast.error("Ocurrió un error al procesar la información.");
        return;
      }
      await qc.invalidateQueries({ queryKey: ["entidad-reas"] });
      await qc.invalidateQueries({ queryKey: ["entidad-reas-hist"] });
      navigate({ to: "/dashboard/entidad/reasignaciones/nueva", search: { id: row.reasignacion_id } });
    } finally {
      setAbriendoId(null);
    }
  };
  return { corregir, abriendoId };
}

const esCorregible = (estado: string) => estado === "observada" || estado === "borrador";

// Fila 33: cabecera de cada ficha. "Reasignación N · {título}" con N =
// num_solicitud; sin título, solo "Reasignación N". Los borradores todavía no
// tienen número (lo pone la base al enviar).
function tituloReasignacion(row: { num_solicitud: number | null; titulo: string | null }): string {
  const base = row.num_solicitud != null ? `Reasignación ${row.num_solicitud}` : "Reasignación sin número";
  const titulo = (row.titulo ?? "").trim();
  return titulo ? `${base} · ${titulo}` : base;
}

// Etiqueta legible del estado para la descarga (no cambia el valor guardado).
const ESTADO_LABEL: Record<string, string> = {
  borrador: "Borrador",
  enviada: "Enviada",
  aprobada: "Aprobada",
  observada: "Observada",
  rechazada: "Rechazada",
  anulada: "Anulada",
};

// LOTE E1: la fecha del descargable sale de fecha_decision/fecha_envio (ambas
// TIMESTAMPTZ). dd/mm/aaaa con el día en hora de Lima, igual que la pantalla
// ("mostrado = descargado"). Si es null/ inválida → "".
const fechaDDMMYYYY = (iso: string | null | undefined): string => formatFechaNumerica(iso, "");

// Fila 33: cómo quedó cada recurso CON esa reasignación. Sale de
// reasignacion_snapshot de la misma reasignación, cruzando por
// recurso_ppto_id; se piden solo los recursos que la reasignación movió.
type FotoRecurso = {
  recurso_ppto_id: string;
  ppto_original_usd: number | null;
  ppto_actualizado_usd: number | null;
  saldo_usd: number | null;
  avance_acumulado_usd: number | null;
};

const fotoQueryKey = (reasignacionId: string) => ["reas-foto-movidos", reasignacionId] as const;

async function fetchFotoMovidos(row: HistRow): Promise<Map<string, FotoRecurso>> {
  const ids = Array.from(new Set((row.movimientos ?? []).map((m) => m.recurso_ppto_id).filter(Boolean)));
  if (!row.tiene_foto || ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("reasignacion_snapshot" as never)
    .select("recurso_ppto_id, ppto_original_usd, ppto_actualizado_usd, saldo_usd, avance_acumulado_usd")
    .eq("reasignacion_id" as never, row.reasignacion_id as never)
    .in("recurso_ppto_id" as never, ids as never);
  if (error) throw error;
  return new Map(((data ?? []) as unknown as FotoRecurso[]).map((r) => [r.recurso_ppto_id, r]));
}

const numeroOVacio = (n: number | null | undefined): number | string =>
  n === null || n === undefined ? "" : Number(n);

// Fila 35: descarga en Excel, una fila por movimiento, 18 columnas.
function downloadHistorialXlsx(opts: {
  rows: HistRow[];
  fotos: Map<string, Map<string, FotoRecurso>>;
  entidad: string;
  mecanismo: string | null | undefined;
  justificaciones: Record<string, string>;
  sustentos: Record<string, string>;
  recursoInfoDe: RecursoInfoDe;
}) {
  const { rows, fotos, entidad, mecanismo, justificaciones, sustentos, recursoInfoDe } = opts;
  const mec = (mecanismo ?? "").trim().toUpperCase();
  const tipoRotulo = mec === "A" ? "Tipo de recurso" : mec === "B" ? "Tipo de gasto" : "Tipo de recurso/gasto";
  const header = [
    "N.º de reasignación", "Descripción", "Fecha", "Estado", "Fuente", "Socio", "Resultado",
    "Código de actividad", "Descripción de la actividad", tipoRotulo, "Sentido",
    "Monto reasignado (USD)", "Planif. original", "Planif. vigente", "Saldo", "Avance",
    "Justificación", "Enlace de sustento",
  ];
  const aoa: (string | number)[][] = [header];
  for (const row of rows) {
    const base: (string | number)[] = [
      row.num_solicitud ?? "",
      row.titulo ?? "",
      fechaDDMMYYYY(row.fecha_decision ?? row.fecha_envio),
      ESTADO_LABEL[row.estado] ?? row.estado,
      row.fuente,
    ];
    const sustento = sustentos[row.reasignacion_id] ?? "";
    const movs = row.movimientos ?? [];
    if (movs.length === 0) {
      aoa.push([...base, "", "", "", "", "", "", "", "", "", "", "", justificaciones[row.reasignacion_id] ?? "", sustento]);
      continue;
    }
    const foto = fotos.get(row.reasignacion_id);
    for (const m of movs) {
      const info = recursoInfoDe(m.recurso_ppto_id);
      const f = foto?.get(m.recurso_ppto_id);
      aoa.push([
        ...base,
        info.socio,
        m.resultado_codigo ?? "",
        m.actividad_codigo ?? "",
        m.actividad_descripcion ?? "",
        info.tipo,
        m.sentido === "sale" ? "sale" : "entra",
        Math.abs(Number(m.monto_usd)),
        numeroOVacio(f?.ppto_original_usd),
        numeroOVacio(f?.ppto_actualizado_usd),
        numeroOVacio(f?.saldo_usd),
        numeroOVacio(f?.avance_acumulado_usd),
        m.justificacion || justificaciones[row.reasignacion_id] || "",
        sustento,
      ]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Anchos suficientes para leer sin estirar columnas; letra por defecto (11).
  ws["!cols"] = [
    { wch: 12 }, { wch: 40 }, { wch: 12 }, { wch: 12 }, { wch: 9 }, { wch: 28 }, { wch: 11 },
    { wch: 14 }, { wch: 50 }, { wch: 30 }, { wch: 9 },
    { wch: 18 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 14 },
    { wch: 60 }, { wch: 50 },
  ];
  // Montos con miles y dos decimales (columnas 12 a 16).
  for (let r = 1; r < aoa.length; r++) {
    for (let c = 11; c <= 15; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === "number") cell.z = "#,##0.00";
    }
  }
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: header.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Historial");

  const slug = (entidad || "entidad")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").toLowerCase();
  XLSX.writeFile(demoWb(wb), `historial_reasignaciones_${slug}_${hoyLima()}.xlsx`);
  toast.success("Excel descargado");
}

// ML-02: exportada para "Ver como entidad". La entidad sale de useEntidadActiva();
// en modo lectura no se corrige ni se edita nada (descarga e historial quedan).
export function HistorialReasignacionesEntidad() {
  const { entidadId, soloLectura } = useEntidadActiva();
  const { corregir, abriendoId } = useCorregirReasignacion();
  const qc = useQueryClient();
  const [descargando, setDescargando] = useState(false);

  const { data = [], isLoading } = useQuery({
    queryKey: ["entidad-reas-hist", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_reasignacion_historial" as never)
        .select("*")
        .eq("entidad_id", entidadId!)
        .order("fecha_decision", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as unknown as HistRow[];
    },
  });

  // ZOOM-78: presupuesto vigente por actividad (suma de ppto_actualizado_usd
  // de todas las líneas de la entidad con ese actividad_codigo). Sirve para
  // computar el % de variación (|delta| / ppto vigente) al lado del monto.
  // Nota: usa el vigente actual, no el vigente al momento de la reasignación
  // histórica; es coherente con lo que se muestra en pantalla y con el aviso
  // del manual operativo que se evalúa contra el vigente.
  const { data: pptoByAct = new Map<string, number>() } = useQuery({
    queryKey: ["entidad-ppto-por-actividad", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_linea_reasignacion" as never)
        .select("actividad_codigo, ppto_actualizado_usd")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      const m = new Map<string, number>();
      for (const r of (data ?? []) as { actividad_codigo: string | null; ppto_actualizado_usd: number | null }[]) {
        const k = r.actividad_codigo ?? "";
        if (!k) continue;
        m.set(k, (m.get(k) ?? 0) + Number(r.ppto_actualizado_usd ?? 0));
      }
      return m;
    },
  });

  // sustento_url no está en v_reasignacion_historial → se lee de la tabla base.
  // (supabase as any): la columna no está en los tipos generados; no se regeneran.
  // REAS-F3b-11: la justificación se captura y guarda en la cabecera
  // (reasignaciones.justificacion); reasignacion_movimiento.justificacion no
  // se llena desde la pantalla, así que se lee también de la tabla base.
  const { data: cabeceras = { sustentos: {}, justificaciones: {} } } = useQuery({
    queryKey: ["entidad-reas-sustentos", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("reasignaciones")
        .select("id, sustento_url, justificacion")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      const sustentos: Record<string, string> = {};
      const justificaciones: Record<string, string> = {};
      for (const r of (data ?? []) as { id: string; sustento_url: string | null; justificacion: string | null }[]) {
        if (r.sustento_url) sustentos[r.id] = r.sustento_url;
        if (r.justificacion && r.justificacion.trim() !== "") justificaciones[r.id] = r.justificacion;
      }
      return { sustentos, justificaciones } as { sustentos: Record<string, string>; justificaciones: Record<string, string> };
    },
  });
  const { sustentos, justificaciones } = cabeceras;

  const { data: entidadNombre } = useQuery({
    queryKey: ["entidad-nombre", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("nombre")
        .eq("id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return (data?.nombre ?? "") as string;
    },
  });

  // REAS-F3b-10: identificar cada línea por actividad · tipo · socio.
  const { data: mecanismo } = useQuery({
    queryKey: ["entidad-mecanismo-hist", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("mecanismo")
        .eq("id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return (data?.mecanismo ?? null) as string | null;
    },
  });
  const etiquetaTipo = useEtiquetaTipoGasto(mecanismo);
  const { data: lineasInfo } = useQuery({
    queryKey: ["entidad-lineas-rotulo", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_linea_reasignacion" as never)
        .select("recurso_ppto_id, actividad_codigo, tipo_gasto, tipo_gasto_cat, nombre_socio, fuente")
        .eq("entidad_id" as never, entidadId! as never);
      if (error) throw error;
      type R = {
        recurso_ppto_id: string;
        actividad_codigo: string | null;
        tipo_gasto: string | null;
        tipo_gasto_cat: string | null;
        nombre_socio: string | null;
        fuente: string | null;
      };
      return new Map(((data ?? []) as R[]).map((r) => [r.recurso_ppto_id, r]));
    },
  });
  const lineaDe: LineaDe = (id) => {
    const r = lineasInfo?.get(id);
    if (!r) return null;
    const socio = r.fuente === "CM" || r.fuente === "CNM" ? r.nombre_socio || null : null;
    return [r.actividad_codigo, etiquetaTipo(r.tipo_gasto_cat, r.tipo_gasto) || null, socio]
      .filter(Boolean)
      .join(" · ");
  };

  const recursoInfoDe: RecursoInfoDe = (id) => {
    const r = lineasInfo?.get(id);
    if (!r) return { socio: "", tipo: "" };
    return {
      socio: r.fuente === "CM" || r.fuente === "CNM" ? r.nombre_socio ?? "" : "",
      tipo: etiquetaTipo(r.tipo_gasto_cat, r.tipo_gasto) || "",
    };
  };

  // Fila 35: la descarga lleva los mismos datos de la ficha. Las fotos se piden
  // por reasignación (solo sus recursos movidos) y comparten caché con la ficha.
  const descargar = async () => {
    if (descargando) return;
    setDescargando(true);
    try {
      const fotos = new Map<string, Map<string, FotoRecurso>>();
      for (const row of data) {
        if (!row.tiene_foto) continue;
        fotos.set(
          row.reasignacion_id,
          await qc.fetchQuery({
            queryKey: fotoQueryKey(row.reasignacion_id),
            queryFn: () => fetchFotoMovidos(row),
            staleTime: 60_000,
          }),
        );
      }
      downloadHistorialXlsx({
        rows: data,
        fotos,
        entidad: entidadNombre ?? "",
        mecanismo,
        justificaciones,
        sustentos,
        recursoInfoDe,
      });
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el Excel del historial.");
    } finally {
      setDescargando(false);
    }
  };

  if (!entidadId) {
    return <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Historial de reasignaciones</h1>
          <p className="text-sm text-muted-foreground">
            Ver aquí todas las reasignaciones de la entidad. Despliega para ver el detalle
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data.length || descargando}
            onClick={descargar}
          >
            {descargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Descargar historial
          </Button>
        </div>
      </div>

      {isLoading && (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Cargando…</CardContent></Card>
      )}
      {!isLoading && data.length === 0 && (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Sin reasignaciones registradas.</CardContent></Card>
      )}

      {/* REAS-OBS-01: aviso arriba con todas las observadas, para que no haya que
          abrir fila por fila cuando son varias. */}
      {(() => {
        const observadas = data.filter((r) => r.estado === "observada");
        if (!observadas.length || soloLectura) return null;
        return (
          <Card className="border-rose-300 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/20">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold text-rose-800 dark:text-rose-200">
                <MessageSquareWarning className="h-4 w-4" />
                {observadas.length === 1
                  ? "Tienes 1 reasignación observada por corregir"
                  : `Tienes ${observadas.length} reasignaciones observadas por corregir`}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {observadas.map((r) => (
                <div
                  key={r.reasignacion_id}
                  className="flex flex-col gap-2 rounded-md border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium">
                      {tituloReasignacion(r)}
                    </div>
                    {r.comentarios_decision && (
                      <div className="text-xs text-muted-foreground whitespace-pre-wrap">
                        Observación: {r.comentarios_decision}
                      </div>
                    )}
                  </div>
                  <Button
                    size="sm"
                    className="shrink-0"
                    disabled={abriendoId === r.reasignacion_id}
                    onClick={() => corregir(r)}
                  >
                    <Pencil className="h-3.5 w-3.5 mr-1" />
                    {abriendoId === r.reasignacion_id ? "Abriendo…" : "Corregir"}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        );
      })()}

      <div className="space-y-3">
        {data.map((r) => (
          <HistCard
            key={r.reasignacion_id}
            onCorregir={() => corregir(r)}
            puedeCorregir={!soloLectura}
            abriendo={abriendoId === r.reasignacion_id}
            row={r}
            sustentoUrl={sustentos[r.reasignacion_id]}
            justificacion={justificaciones[r.reasignacion_id]}
            pptoByAct={pptoByAct}
            lineaDe={lineaDe}
          />
        ))}
      </div>
    </div>
  );
}

function HistCard({
  row, sustentoUrl, justificacion, pptoByAct, lineaDe, onCorregir, abriendo, puedeCorregir = true,
}: {
  row: HistRow; sustentoUrl?: string; justificacion?: string; pptoByAct: Map<string, number>; lineaDe: LineaDe;
  onCorregir: () => void; abriendo: boolean; puedeCorregir?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const movs = row.movimientos ?? [];
  const fecha = row.fecha_decision ?? row.fecha_envio;
  const corregible = puedeCorregir && esCorregible(row.estado);
  // Fila 33: foto de ESTA reasignación (solo si la tiene y la ficha está abierta).
  const fotoQ = useQuery({
    queryKey: fotoQueryKey(row.reasignacion_id),
    enabled: open && row.tiene_foto,
    queryFn: () => fetchFotoMovidos(row),
    staleTime: 60_000,
  });
  const celdaFoto = (recursoPptoId: string, campo: Exclude<keyof FotoRecurso, "recurso_ppto_id">) => {
    const v = fotoQ.data?.get(recursoPptoId)?.[campo];
    // Sin foto (reasignaciones anteriores a que existiera) o sin dato: "—".
    return v === null || v === undefined ? "—" : montoUSD(v);
  };

  return (
    <Card className={row.estado === "observada" ? "border-rose-300 dark:border-rose-900" : undefined}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex items-center gap-2 pr-4">
        <CollapsibleTrigger asChild>
          <button className="flex-1 min-w-0 text-left">
            <CardHeader className="flex flex-row items-center gap-3 space-y-0">
              {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
              <div className="flex-1">
                <CardTitle className="text-sm font-medium">
                  {tituloReasignacion(row)}
                </CardTitle>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant={ESTADO_VARIANT[row.estado] ?? "outline"}>{row.estado}</Badge>
                  <span>Fuente: {row.fuente}</span>
                  <span>·</span>
                  <span>Reasignado: {montoUSD(row.monto_movido_usd)}</span>
                  <span>·</span>
                  <span>{fecha ? formatFechaHora(fecha) : "—"}</span>
                  {row.tiene_foto && (
                    <Badge variant="outline">Historial</Badge>
                  )}
                </div>
              </div>
            </CardHeader>
          </button>
        </CollapsibleTrigger>
          {corregible && (
            <Button
              size="sm"
              variant={row.estado === "observada" ? "default" : "outline"}
              className="shrink-0"
              disabled={abriendo}
              onClick={onCorregir}
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              {abriendo ? "Abriendo…" : row.estado === "observada" ? "Corregir" : "Editar"}
            </Button>
          )}
        </div>
        <CollapsibleContent>
          <CardContent className="space-y-4 pt-0">
            {row.estado === "observada" && row.comentarios_decision && (
              <div className="rounded-md border border-rose-300 bg-rose-50/60 p-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/20 dark:text-rose-200 whitespace-pre-wrap">
                <span className="font-medium">Observación: </span>
                {row.comentarios_decision}
              </div>
            )}
            {sustentoUrl && (
              <a
                href={sustentoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-2"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Ver sustento (Drive)
              </a>
            )}
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">Sentido</th>
                    <th className="px-3 py-2 text-left">Resultado</th>
                    <th className="px-3 py-2 text-left">Recurso</th>
                    <th className="px-3 py-2 text-right">Monto (USD)</th>
                    <th className="px-3 py-2 text-right">Planif. original</th>
                    <th className="px-3 py-2 text-right">Planif. vigente</th>
                    <th className="px-3 py-2 text-right">Saldo</th>
                    <th className="px-3 py-2 text-right">Avance</th>
                    <th className="px-3 py-2 text-left">Justificación</th>
                  </tr>
                </thead>
                <tbody>
                  {movs.map((m, i) => {
                    const sale = m.sentido === "sale";
                    const delta = sale ? -Math.abs(Number(m.monto_usd)) : Math.abs(Number(m.monto_usd));
                    const base = pptoByAct.get(m.actividad_codigo ?? "");
                    return (
                      <tr key={i} className="border-t">
                        <td className="px-3 py-2">
                          <span className={sale ? "font-medium text-red-600" : "font-medium text-emerald-600"}>
                            {sale ? "Sale" : "Entra"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs">{m.resultado_codigo ?? "—"}</td>
                        <td className="px-3 py-2 text-xs">
                          <span className="font-mono">{lineaDe(m.recurso_ppto_id) ?? m.actividad_codigo ?? "—"}</span>
                          {m.actividad_descripcion && (
                            <div className="text-muted-foreground">{m.actividad_descripcion}</div>
                          )}
                        </td>
                        <MontoMovimientoCell delta={delta} pptoBase={base} sinAvisoUmbral />
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">{celdaFoto(m.recurso_ppto_id, "ppto_original_usd")}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">{celdaFoto(m.recurso_ppto_id, "ppto_actualizado_usd")}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-muted-foreground">{celdaFoto(m.recurso_ppto_id, "saldo_usd")}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-muted-foreground">{celdaFoto(m.recurso_ppto_id, "avance_acumulado_usd")}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground whitespace-pre-wrap">
                          {m.justificacion || justificacion || "—"}
                        </td>
                      </tr>
                    );
                  })}
                  {movs.length === 0 && (
                    <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Sin movimientos.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
