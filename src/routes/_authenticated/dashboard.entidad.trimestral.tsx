import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient, useIsFetching } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Save, Send, Download, Plus, Trash2, Info, AlertCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrimestralFinancieroMecA } from "@/components/trimestral-financiero-mec-a";
import { TrimestralFinancieroB } from "@/components/trimestral-financiero-b";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TrimestralCoberturaV2 } from "@/components/trimestral-cobertura-v2";
import { TrimestralInnovacionesV2, type InnovTipoV2 } from "@/components/trimestral-innovaciones-v2";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { hoyLima, periodoDesdeFecha, formatFechaHora, formatFechaNumerica } from "@/lib/fecha";
import { cn } from "@/lib/utils";
import { esCodigoOperativo } from "@/lib/marco-logico";
import { colorAvance } from "@/lib/semaforo";
import { topePct } from "@/lib/avance-fisico";
import {
  PC_SELECT_COLS, EMPTY_PC_FORM,
  productoToForm, validatePCForm, pcFormToBase,
  ProductoConocimientoFormFields, PCEnlaceCell, pcErrorEnlaceFinalizado, PC_ENLACE_PENDIENTE,
  type ProductoConocimiento, type PCForm,
} from "@/components/producto-conocimiento-form";
import { enviarReporte, fetchCabecera, fetchReportesObservados, fetchUltimasObservaciones, seccionLabel } from "@/lib/no-objecion";
import { formatPeriodo } from "@/lib/reporte-shared";
import { AlertaObservacion } from "@/components/alerta-observacion";
import { CabeceraFija } from "@/components/cabecera-fija";
import { aggregateRows, type Fuente, type Row as AvanceRow } from "@/lib/avance-arbol";
import { topePctFinanciero } from "@/lib/excedente-financiero";
import {
  armarBloquesTrimestralTecnico, estilosInformeLegible, seccionInformeLegible,
  type BloqueWord, type InformeTrimestralTecnico, type ResultadoInforme,
} from "@/lib/trimestral-tecnico-word";
import { demoDocxBlob } from "@/lib/demo-renombrar";
import { simularTrimestralIA } from "@/lib/demo-ia-trimestral";

const DEMO_IA_SIMULADA = true;

// Bloque "Financiero por producto" del trimestral técnico: oculto a pedido de Luva (9-nov).
const MOSTRAR_FINANCIERO_POR_PRODUCTO = false;

export const Route = createFileRoute("/_authenticated/dashboard/entidad/trimestral")({
  component: Page,
  head: () => ({ meta: [{ title: "Informe trimestral · Socio implementador · Monitoreo demo" }] }),
});

type Estado = "no_iniciado" | "en_progreso" | "enviado" | "en_revision" | "observado" | "aprobado";
const ESTADO_LABEL: Record<Estado, string> = {
  no_iniciado: "Sin iniciar", en_progreso: "En elaboración", enviado: "Enviado",
  en_revision: "En revisión", observado: "Observado", aprobado: "Aprobado",
};
function estadoClasses(e: Estado) {
  switch (e) {
    case "aprobado": return "bg-emerald-100 text-emerald-800";
    case "enviado":
    case "en_revision": return "bg-sky-100 text-sky-800";
    case "observado": return "bg-red-100 text-red-800";
    case "en_progreso": return "bg-amber-100 text-amber-800";
    default: return "bg-muted text-muted-foreground";
  }
}

// Fila 141: franja de estado con más contraste (texto oscuro sobre fondo más
// marcado y borde), sin cambiar los colores de cada estado.
function estadoFranjaClasses(e: Estado) {
  switch (e) {
    case "aprobado": return "bg-emerald-200 text-emerald-950 border border-emerald-700";
    case "enviado":
    case "en_revision": return "bg-sky-200 text-sky-950 border border-sky-700";
    case "observado": return "bg-red-200 text-red-950 border border-red-700";
    case "en_progreso": return "bg-amber-200 text-amber-950 border border-amber-700";
    default: return "bg-muted text-foreground border border-foreground/40";
  }
}

function currentQuarter(): string {
  const d = new Date();
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}
function listQuarters(count = 8): string[] {
  const cur = currentQuarter();
  const [y0, q0] = cur.split("-Q").map(Number);
  const out: string[] = [];
  let y = y0!, q = q0!;
  for (let i = 0; i < count; i++) {
    out.push(`${y}-Q${q}`);
    q -= 1; if (q < 1) { q = 4; y -= 1; }
  }
  return out;
}
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** "Trimestre 3 · julio a septiembre 2026" a partir de "2026-Q3". */
function trimestreLegible(q: string): string {
  const [yStr, qStr] = q.split("-Q");
  const n = Number(qStr);
  if (!yStr || !(n >= 1 && n <= 4)) return q;
  return `Trimestre ${n} · ${MESES_LARGOS[(n - 1) * 3]} a ${MESES_LARGOS[(n - 1) * 3 + 2]} ${yStr}`;
}
/** Trimestre anterior al actual según la fecha de hoy en Lima (lo que
 *  normalmente se envía). En Q1 cae al Q4 del año previo. */
function trimestreAnteriorLima(): string {
  const actual = periodoDesdeFecha(hoyLima());
  const [yStr, qStr] = actual.split("-Q");
  let y = Number(yStr), q = Number(qStr) - 1;
  if (q < 1) { q = 4; y -= 1; }
  return `${y}-Q${q}`;
}
// Estados del mensual que cuentan como "enviado" para el trimestral (mismo
// criterio que v_trimestral_insumo_producto: enviado / en_revision / aprobado).
const MENSUAL_ENVIADO: ReadonlySet<string> = new Set(["enviado", "en_revision", "aprobado"]);

function quarterMonths(q: string): string[] {
  const [yStr, qStr] = q.split("-Q");
  const y = Number(yStr); const n = Number(qStr);
  const start = (n - 1) * 3 + 1;
  return [start, start + 1, start + 2].map((m) => `${y}-${String(m).padStart(2, "0")}`);
}

type Semaforo = "verde" | "amarillo" | "rojo" | "sin_meta" | "futuro" | string;
function semaforoCls(s: Semaforo | null | undefined): string {
  switch (s) {
    case "verde": return "bg-emerald-100 text-emerald-800 border-emerald-300";
    case "amarillo": return "bg-amber-100 text-amber-800 border-amber-300";
    case "rojo": return "bg-red-100 text-red-800 border-red-300";
    case "futuro": return "bg-sky-50 text-sky-700 border-sky-200";
    default: return "bg-muted text-muted-foreground border-border";
  }
}
function semaforoLabel(s: Semaforo | null | undefined): string {
  switch (s) {
    // Fila 149: verde, amarillo y rojo se ven solo por el color, sin la palabra.
    case "verde":
    case "amarillo":
    case "rojo": return "";
    case "sin_meta": return "Sin meta";
    case "futuro": return "Futuro";
    default: return "Sin reporte";
  }
}

function fmtUSD(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return montoUSD(v, 0);
}
function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `${Number(n).toFixed(1)}%`;
}

type AvanceMes = {
  actividad_id: string; periodo: string; ejecutado: number | null;
  descripcion_avance: string | null; dificultades: string | null; medidas_correctivas: string | null;
  // Pedidos 152/154: columna nueva, aún no está en los tipos generados.
  oportunidades: string | null;
};

// Fila 168: 'programado' (desde 2026-Q4) = producto con actividades programadas
// en el trimestre y sin mensual enviado. Prioridad en la vista: mensual >
// programado > ficha_manual.
type OrigenProducto = "mensual" | "programado" | "ficha_manual";

type FinProductoRow = {
  entidad_id: string; mecanismo: string | null; resultado_id: string; producto_id: string;
  fuente: string; vigente_usd: number | null; ejecutado_usd: number | null;
  comprometido_usd: number | null; avance_acumulado_usd: number | null;
  saldo_usd: number | null; pct_ejecucion: number | null;
};
// Etiqueta legible de la fuente (el valor almacenado no cambia) y orden fijo.
const FUENTE_LABEL: Record<string, string> = {
  SECO: "SECO", CM: "Contrapartida monetaria", CNM: "Contrapartida no monetaria",
};
const FUENTE_ORDEN = ["SECO", "CM", "CNM"];

type Narrativa = {
  logros: string; dificultades: string; medidas_correctivas: string; prox_trimestre: string;
  narrativa_ia: string;
  // Fila 176: "Oportunidades identificadas" (solo se muestra y guarda en formato nuevo).
  oportunidades: string;
};
const EMPTY_NARR: Narrativa = { logros: "", dificultades: "", medidas_correctivas: "", prox_trimestre: "", narrativa_ia: "", oportunidades: "" };
// Fila 176: etiquetas de las cajas de la ficha según el formato del informe.
function etiquetasNarr(formatoNuevo: boolean) {
  return {
    logros: formatoNuevo ? "Principales logros" : "Principales logros del trimestre",
    oportunidades: "Oportunidades identificadas",
    dificultades: formatoNuevo ? "Dificultades o cuellos de botella" : "Dificultades y cuellos de botella",
    medidas_correctivas: formatoNuevo ? "Medidas adoptadas" : "Medidas correctivas",
  };
}
const CAJAS_FORMATO_NUEVO = ["logros", "oportunidades", "dificultades", "medidas_correctivas"] as const;
// Los cuatro campos que cuentan como "texto" de una ficha (mismo criterio que
// v_trimestral_insumo_producto; narrativa_ia no cuenta). En formato nuevo también
// cuenta Oportunidades.
function fichaTieneTexto(n: Narrativa, formatoNuevo: boolean): boolean {
  return [n.logros, n.dificultades, n.medidas_correctivas, n.prox_trimestre, formatoNuevo ? n.oportunidades : ""]
    .some((t) => (t ?? "").trim() !== "");
}

// Rediseño del trimestral técnico (formato nuevo, según fn_trimestral_formato_nuevo):
// topes de texto. El largo se cuenta por caracteres, como el CHECK de la BD. Un
// texto se puede guardar si entra en el tope o si no creció respecto de lo guardado.
const TOPE_RESUMEN_EJECUTIVO = 2500;
const TOPE_CAJA = 700;
const largoTexto = (s: string | null | undefined) => Array.from(s ?? "").length;
function dentroDeTope(texto: string, tope: number, guardado: string | null | undefined): boolean {
  const l = largoTexto(texto);
  return l <= tope || l <= largoTexto(guardado);
}

// TRIM-IA-03: "Análisis con IA" (función de backend trimestral-ia). Formas que
// guarda la función en avance_trimestral_producto: preguntas_ia (texto con JSON),
// respuestas_ia ({"1": "..."}), ia_redaccion (frases con fuentes + advertencias).
type IaEstado = "sin_iniciar" | "con_preguntas" | "respondido" | "redactado";
type IaPregunta = { numero: number; pregunta: string; sustento: string };
type IaFrase = { texto: string; fuentes: string[] };
type IaRedaccion = {
  resumen: IaFrase[];
  logros: IaFrase[]; oportunidades: IaFrase[]; dificultades: IaFrase[]; medidas_correctivas: IaFrase[];
  prox_trimestre: IaFrase[]; advertencias: string[];
};
// v5 (observaciones del Programa, 30-nov-2026): toda pregunta se responde, sin largo
// mínimo (basta que no quede vacía) y con un máximo de 500 caracteres. Mismos valores
// que MIN_RESPUESTA y MAX_RESPUESTA de la función, que además descarta textos de
// relleno y responde 422.
const IA_MAX_RESPUESTA = 500;
const IA_MIN_RESPUESTA = 1;
// Textos de ayuda del trimestral (palabras del Programa, literales).
const AYUDA_CAJA: Partial<Record<(typeof CAJAS_FORMATO_NUEVO)[number], string>> = {
  oportunidades: "Incluye las situaciones favorables surgidas en el trimestre que la intervención podría aprovechar (alianzas, sinergias, nuevos mercados o productos, cambios normativos, financiamiento, réplica, sostenibilidad, etc.). No incluye avances ya logrados ni dificultades.",
  dificultades: "Incluye las dificultades o cuellos de botella que retrasaron o pusieron en riesgo lo planificado para el trimestre.",
};
const AYUDA_PREGUNTAS = "Al responder las preguntas es posible agregar detalles o información que no fuera registrada en los reportes mensuales que corresponden a este trimestre.";
// El flujo anterior (preguntas y luego redacción, prompts v3.2) queda apagado: la IA corre
// siempre con la propuesta + incorporación (prompts v4), en cualquier trimestre.
const IA_FLUJO_ANTERIOR: boolean = false;
const IA_CAMPOS: Array<{ key: keyof Omit<IaRedaccion, "advertencias">; label: string }> = [
  { key: "resumen", label: "Resumen consolidado del trimestre" },
  { key: "logros", label: "Principales logros del trimestre" },
  { key: "oportunidades", label: "Oportunidades identificadas" },
  { key: "dificultades", label: "Dificultades y cuellos de botella" },
  { key: "medidas_correctivas", label: "Medidas correctivas" },
  { key: "prox_trimestre", label: "Actividades programadas próximo trimestre" },
];
function iaParsePreguntas(raw: string | null | undefined): IaPregunta[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    const lista = Array.isArray(v) ? v : (v as { preguntas?: unknown })?.preguntas;
    if (!Array.isArray(lista)) return [];
    return lista
      .filter((q) => q && typeof q.pregunta === "string")
      .map((q, i) => ({ numero: Number(q.numero ?? i + 1), pregunta: String(q.pregunta), sustento: String(q.sustento ?? "") }));
  } catch {
    return [];
  }
}
function iaParseRespuestas(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => { out[k] = String(v ?? ""); });
  return out;
}
function iaParseRedaccion(raw: unknown): IaRedaccion | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const frases = (v: unknown): IaFrase[] =>
    Array.isArray(v)
      ? v.map((f) => ({ texto: String(f?.texto ?? ""), fuentes: Array.isArray(f?.fuentes) ? f.fuentes.map(String) : [] }))
          .filter((f) => f.texto.trim())
      : [];
  // Formato nuevo (prompts v4): {propuesta: {cajas, advertencias}, incorporacion: {cajas, advertencias}}.
  const v4 = (r.incorporacion ?? r.propuesta) as { cajas?: Record<string, unknown>; advertencias?: unknown } | undefined;
  if (v4 && typeof v4 === "object") {
    const c = v4.cajas ?? {};
    return {
      resumen: frases(c.resumen), logros: frases(c.logros), oportunidades: frases(c.oportunidades),
      dificultades: frases(c.dificultades), medidas_correctivas: frases(c.medidas), prox_trimestre: [],
      advertencias: Array.isArray(v4.advertencias) ? v4.advertencias.map(String) : [],
    };
  }
  return {
    resumen: frases(r.resumen),
    logros: frases(r.logros), oportunidades: [], dificultades: frases(r.dificultades),
    medidas_correctivas: frases(r.medidas_correctivas), prox_trimestre: frases(r.prox_trimestre),
    advertencias: Array.isArray(r.advertencias) ? r.advertencias.map(String) : [],
  };
}
/** Error de la función trimestral-ia con su código HTTP y el cuerpo devuelto
 *  (p. ej. 422 trae preguntas_faltantes). */
class TrimestralIAError extends Error {
  constructor(message: string, readonly status: number | null, readonly body: Record<string, unknown> | null) {
    super(message);
  }
}
/** Llama a la función trimestral-ia y devuelve su JSON; los errores llegan como
 *  {error: "..."} y se muestran tal cual. */
async function invocarTrimestralIA<T>(body: Record<string, unknown>): Promise<T> {
  // DEMO-38: la capa de IA está apagada en la demo; la simulación hace los mismos
  // pasos en el navegador con los reportes mensuales ficticios (lib/demo-ia-trimestral).
  if (DEMO_IA_SIMULADA) return (await simularTrimestralIA(body)) as T;
  const { data, error } = await supabase.functions.invoke("trimestral-ia", { body });
  if (error) {
    let msg = error.message;
    let status: number | null = null;
    let cuerpo: Record<string, unknown> | null = null;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === "function") {
        status = typeof ctx.status === "number" ? ctx.status : null;
        cuerpo = (await ctx.json()) as Record<string, unknown>;
        if (typeof cuerpo?.error === "string" && cuerpo.error) msg = cuerpo.error;
      }
    } catch { /* se queda el mensaje genérico */ }
    throw new TrimestralIAError(msg, status, cuerpo);
  }
  if (data && typeof data === "object" && "error" in data && (data as { error?: string }).error) {
    throw new Error((data as { error: string }).error);
  }
  return data as T;
}

function Page() {
  return <TrimestralView />;
}

export function TrimestralView({
  entidadId: entidadIdProp,
  canEdit: canEditProp = true,
  initialPeriodo,
  initialTab,
  autoDescargarWord,
  onAutoDescarga,
  onWordBlob,
  onWordBloques,
  onPeriodoChange,
  onTabChange,
}: {
  entidadId?: string | null;
  canEdit?: boolean;
  initialPeriodo?: string;
  initialTab?: string;
  /** INFORMES-1B: avisa el periodo que se está viendo (marco del informe abierto). */
  onPeriodoChange?: (periodo: string) => void;
  /** INFORMES-1B: avisa la pestaña abierta ("tecnico" | "financiero"). */
  onTabChange?: (tab: string) => void;
  /** Monta el panel solo para generar el Word técnico (descarga directa desde
   *  el tablero de Dirección) y avisa al terminar. */
  autoDescargarWord?: boolean;
  onAutoDescarga?: (ok: boolean) => void;
  /** Si viene, el Word se entrega aquí (descarga masiva del admin, al ZIP) en
   *  vez de descargarse. */
  onWordBlob?: (blob: Blob) => void;
  /** MEL-TRIM-02: si viene, entrega los bloques del informe (consolidado de MEL,
   *  que pone cada entidad en su sección) en vez de armar el archivo. */
  onWordBloques?: (bloques: BloqueWord[]) => void;
} = {}) {
  // La prop tiene prioridad (coordinador entra por param de ruta); si no viene,
  // la entidad sale de useEntidadActiva(): la del usuario conectado o, en
  // "Ver como entidad" (ML-02), la elegida. En modo lectura nunca se edita:
  // canEdit=false oculta guardar/enviar, fichas, IA, cobertura, innovaciones,
  // productos omitidos y, en el financiero (A y B), comprobantes y CNM.
  const activa = useEntidadActiva();
  const entidadId = entidadIdProp ?? activa.entidadId;
  const canEdit = canEditProp && !activa.soloLectura;
  const [periodo, setPeriodo] = useState(initialPeriodo ?? currentQuarter());
  useEffect(() => { if (initialPeriodo) setPeriodo(initialPeriodo); }, [initialPeriodo]);
  useEffect(() => {
    onPeriodoChange?.(periodo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo]);
  if (!entidadId) {
    return <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>;
  }
  return (
    <Panel
      entidadId={entidadId}
      periodo={periodo}
      setPeriodo={setPeriodo}
      canEdit={canEdit}
      initialTab={initialTab}
      autoDescargarWord={autoDescargarWord}
      onAutoDescarga={onAutoDescarga}
      onWordBlob={onWordBlob}
      onWordBloques={onWordBloques}
      onTabChange={onTabChange}
    />
  );
}

function Panel({
  entidadId,
  periodo,
  setPeriodo,
  canEdit = true,
  initialTab,
  autoDescargarWord,
  onAutoDescarga,
  onWordBlob,
  onWordBloques,
  onTabChange,
}: {
  entidadId: string;
  periodo: string;
  setPeriodo: (p: string) => void;
  canEdit?: boolean;
  initialTab?: string;
  autoDescargarWord?: boolean;
  onAutoDescarga?: (ok: boolean) => void;
  onWordBlob?: (blob: Blob) => void;
  onWordBloques?: (bloques: BloqueWord[]) => void;
  onTabChange?: (tab: string) => void;
}) {
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const quarters = useMemo(() => listQuarters(), []);
  const months = useMemo(() => quarterMonths(periodo), [periodo]);
  const [tab, setTab] = useState(initialTab ?? "tecnico");
  useEffect(() => {
    onTabChange?.(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const { data: entidad } = useQuery({
    queryKey: ["tri-entidad", entidadId],
    queryFn: async () => {
      const { data } = await supabase.from("entidades").select("id, nombre, mecanismo").eq("id", entidadId).single();
      return data;
    },
  });

  // Resultados de la entidad (para mostrar nombre/descripcion del Resultado)
  const { data: resultadosCat = [] } = useQuery({
    queryKey: ["tri-resultados", entidadId],
    queryFn: async () => {
      const { data } = await supabase.from("resultados").select("id, codigo, descripcion").eq("entidad_id", entidadId);
      return (data ?? []) as Array<{ id: string; codigo: string | null; descripcion: string | null }>;
    },
  });
  const resultadoDescByCodigo = useMemo(() => {
    const m = new Map<string, string>();
    resultadosCat.forEach((r) => { if (r.codigo) m.set(r.codigo, r.descripcion ?? ""); });
    // También enriquecer desde tecRows si trae resultado_desc
    // (mirar abajo, no podemos referenciarlo aquí — se resuelve en el render)
    return m;
  }, [resultadosCat]);

  // TRIM-TEC-07: financiero por producto y FUENTE (SECO, CM, CNM), acumulado a la
  // fecha (v_linea_saldo no tiene corte por trimestre). Una fuente sin vigente en
  // ese producto no trae fila. SECO y contrapartida nunca se suman.
  const { data: finRows = [] } = useQuery({
    queryKey: ["tri-fin-producto", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_trimestral_financiero_producto" as never)
        .select("entidad_id, mecanismo, resultado_id, producto_id, fuente, vigente_usd, ejecutado_usd, comprometido_usd, avance_acumulado_usd, saldo_usd, pct_ejecucion")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return (data ?? []) as unknown as FinProductoRow[];
    },
  });

  // TRIM-TEC-01: productos del trimestre = v_trimestral_insumo_producto (una fila
  // por producto × trimestre). origen 'mensual' = actividades con registro en un
  // mensual enviado; 'programado' (fila 168, desde 2026-Q4) = actividades
  // programadas en el trimestre sin mensual enviado; 'ficha_manual' = sin
  // mensual ni programación, con texto en la ficha.
  const { data: insumoRows = [] } = useQuery({
    queryKey: ["tri-insumo", entidadId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_trimestral_insumo_producto" as never)
        .select("entidad_id, resultado_id, producto_id, producto, periodo_trimestre, origen, n_actividades, n_meses")
        .eq("entidad_id", entidadId).eq("periodo_trimestre", periodo);
      if (error) throw error;
      return (data ?? []) as unknown as Array<{
        entidad_id: string; resultado_id: string; producto_id: string; producto: string;
        periodo_trimestre: string; origen: OrigenProducto; n_actividades: number; n_meses: number;
      }>;
    },
  });

  // Físico por actividad + rollup producto
  const { data: tecRows = [] } = useQuery({
    queryKey: ["tri-tec", entidadId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_avance_trimestral_tecnico")
        .select("entidad_id, resultado, resultado_desc, producto_id, producto, producto_desc, actividad_id, actividad, actividad_desc, periodo_trimestre, meta_total, ejec_trimestre, acumulado, pct_cumplimiento, semaforo_actividad, pct_producto, semaforo_producto, unidad_medida")
        .eq("entidad_id", entidadId).eq("periodo_trimestre", periodo);
      if (error) throw error;
      return data ?? [];
    },
  });

  // MEL-TRIM-01: Tabla 2 del Word (formato de Monitoreo). Presupuesto y avance de
  // ejecución por actividad y fuente, acumulados a la fecha, de las mismas filas
  // nivel='actividad' de v_avance_ejecucion que usa la pantalla Avance de
  // ejecución (vigente, avance_acumulado = ejecutado + comprometido, pct_avance).
  // Reemplaza la lectura nivel='resultado' del resumen financiero anterior.
  const { data: avanceActividades = [] } = useQuery({
    queryKey: ["tri-avance-actividad", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_avance_ejecucion" as never)
        .select("*")
        .eq("entidad_id", entidadId)
        .eq("nivel", "actividad");
      if (error) throw error;
      return (data ?? []) as unknown as AvanceRow[];
    },
  });

  // La "Cobertura consolidada" por producto (v_cobertura_resumen → avance_cobertura,
  // deprecada) se retiró: quedaba siempre vacía y es redundante con la captura de
  // "Datos de cobertura". La vista queda intacta en BD.

  // Actividades de la entidad (para resolver producto_id en lecturas de meses)
  const { data: actividades = [] } = useQuery({
    queryKey: ["tri-acts", entidadId],
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId);
      const resIds = (res ?? []).map((r) => r.id);
      if (!resIds.length) return [];
      const { data: prods } = await supabase.from("productos").select("id, resultado_id").in("resultado_id", resIds);
      const prodIds = (prods ?? []).map((p) => p.id);
      if (!prodIds.length) return [];
      const { data: acts } = await supabase.from("actividades")
        .select("id, codigo, descripcion, producto_id, unidad_medida, meta_total, fecha_inicio, fecha_fin")
        .in("producto_id", prodIds).order("codigo");
      return (acts ?? []) as Array<{
        id: string; codigo: string | null; descripcion: string | null; producto_id: string;
        unidad_medida: string | null; meta_total: number | null;
        fecha_inicio: string | null; fecha_fin: string | null;
      }>;
    },
  });

  const actIds = useMemo(() => actividades.map((a) => a.id), [actividades]);

  // Catálogo de productos de la entidad (id, código, descripción, resultado).
  // Necesario para resolver producto_id incluso sin físico/financiero.
  const { data: prodCatalog = [] } = useQuery({
    queryKey: ["tri-prod-cat", entidadId],
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId);
      const resIds = (res ?? []).map((r) => r.id);
      if (!resIds.length) return [];
      const { data } = await supabase.from("productos").select("id, codigo, descripcion, resultado_id").in("resultado_id", resIds);
      return (data ?? []) as Array<{ id: string; codigo: string | null; descripcion: string | null; resultado_id: string }>;
    },
  });

  // producto_id → { código de producto, descripción, código de resultado }
  const prodMetaById = useMemo(() => {
    const resCode = new Map<string, string>(resultadosCat.map((r) => [r.id, r.codigo ?? ""] as [string, string]));
    const m = new Map<string, { codigo: string; descripcion: string | null; resultado: string }>();
    prodCatalog.forEach((p) => {
      m.set(p.id, { codigo: p.codigo ?? "", descripcion: p.descripcion ?? null, resultado: resCode.get(p.resultado_id) ?? "" });
    });
    return m;
  }, [prodCatalog, resultadosCat]);

  // Avances mensuales (3 meses) — read-only referencia
  const { data: avMeses = [] } = useQuery({
    queryKey: ["tri-av-meses", entidadId, periodo, actIds.join(",")],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("avance_operativo")
        .select("actividad_id, periodo, ejecutado, descripcion_avance, oportunidades, dificultades, medidas_correctivas, estado" as never)
        .in("actividad_id", actIds).in("periodo", months);
      if (error) throw error;
      return (data ?? []) as unknown as AvanceMes[];
    },
  });

  // Avance acumulado (todos los períodos hasta el fin del trimestre) — para
  // calcular el rollup FÍSICO en el cliente (acumulado / meta_total), igual
  // que la pantalla mensual, cuando la vista trimestral no trae fila.
  const { data: avAcum = [] } = useQuery({
    queryKey: ["tri-av-acum", entidadId, actIds.join(","), months[2]],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("avance_operativo")
        .select("actividad_id, periodo, ejecutado")
        .in("actividad_id", actIds).lte("periodo", months[2]!);
      if (error) throw error;
      return data ?? [];
    },
  });
  const acumByAct = useMemo(() => {
    const m = new Map<string, number>();
    (avAcum as Array<{ actividad_id: string; ejecutado: number | null }>).forEach((r) => {
      m.set(r.actividad_id, (m.get(r.actividad_id) ?? 0) + Number(r.ejecutado ?? 0));
    });
    return m;
  }, [avAcum]);
  // Semáforo físico por % de cumplimiento (helper único de lib/semaforo, QW-01)
  const semaforoFisico = (pct: number | null): Semaforo | null => colorAvance(pct);

  // Productos de conocimiento del trimestre: consolidación (solo lectura) desde
  // producto_conocimiento, filtrando por las actividades de la entidad y por los
  // 3 meses del trimestre (periodo_registro). SIN filtro is_demo (coherente con el
  // mensual: los placeholders migrados deben verse). avance_evidencia queda
  // deprecada en sitio: el trimestral ya no la lee.
  const { data: pcTrimestre = [] } = useQuery({
    queryKey: ["tri-pc-omitidos", entidadId, periodo, actIds.join(",")],
    enabled: actIds.length > 0,
    queryFn: async (): Promise<ProductoConocimiento[]> => {
      const { data, error } = await supabase
        .from("producto_conocimiento")
        // autoria y publico_destinatario (fila 183) aún no están en los tipos generados.
        .select(PC_SELECT_COLS as never)
        .in("actividad_id", actIds).in("periodo_registro", months);
      if (error) throw error;
      return (data ?? []) as unknown as ProductoConocimiento[];
    },
  });
  // actividad_id → { codigo, descripcion } para mostrar la actividad en la tabla.
  const actById = useMemo(() => {
    const m = new Map<string, { codigo: string | null; descripcion: string | null }>();
    actividades.forEach((a) => m.set(a.id, { codigo: a.codigo, descripcion: a.descripcion }));
    return m;
  }, [actividades]);

  // Narrativas guardadas (avance_trimestral_producto)
  const { data: narrRows = [], refetch: refetchNarr } = useQuery({
    queryKey: ["tri-narr", entidadId, periodo],
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId);
      const resIds = (res ?? []).map((r) => r.id);
      if (!resIds.length) return [];
      const { data: prods } = await supabase.from("productos").select("id").in("resultado_id", resIds);
      const prodIds = (prods ?? []).map((p) => p.id);
      if (!prodIds.length) return [];
      const { data, error } = await supabase
        .from("avance_trimestral_producto")
        // "*" para traer también oportunidades (fila 176), que aún no está en los tipos generados.
        .select("*")
        .in("producto_id", prodIds).eq("periodo", periodo);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Fila 170: resumen ejecutivo del informe técnico, uno por entidad y trimestre
  // (avance_trimestral_entidad, P195). Aún no está en los tipos generados.
  const { data: resumenGuardado = null } = useQuery({
    queryKey: ["tri-resumen-ejecutivo", entidadId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("avance_trimestral_entidad" as never)
        .select("resumen_ejecutivo")
        .eq("entidad_id", entidadId).eq("periodo", periodo)
        .maybeSingle();
      if (error) throw error;
      return data ? ((data as unknown as { resumen_ejecutivo: string | null }).resumen_ejecutivo ?? "") : null;
    },
  });
  const [resumenEjecutivo, setResumenEjecutivo] = useState("");
  useEffect(() => { setResumenEjecutivo(resumenGuardado ?? ""); }, [periodo, resumenGuardado]);

  // Rediseño del trimestral técnico: el formato lo decide la BD por periodo
  // (fn_trimestral_formato_nuevo, una llamada por informe). Con false la pantalla
  // queda como antes. Hasta tener la respuesta no se muestran las fichas ni se
  // puede guardar o enviar. La función aún no está en los tipos generados.
  const formatoQ = useQuery({
    queryKey: ["tri-formato-nuevo", periodo],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fn_trimestral_formato_nuevo" as never, { p_periodo: periodo } as never);
      if (error) throw error;
      return (data as unknown) === true;
    },
  });
  const formatoListo = formatoQ.isSuccess;
  const formatoNuevo = formatoQ.data === true;
  // Filas 172 y 180: interruptor de la propuesta de redacción con IA
  // (system_config trimestral.ia_habilitada: apagado | ficticias | todas).
  const iaHabilitadaQ = useQuery({
    queryKey: ["tri-ia-habilitada", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fn_trimestral_ia_habilitada" as never, { p_entidad_id: entidadId } as never);
      if (error) return false;
      return (data as unknown) === true;
    },
  });
  const iaHabilitada = iaHabilitadaQ.data === true;
  const etiquetas = etiquetasNarr(formatoNuevo);

  // TRIM-IA-03: estado del análisis con IA por producto_id, desde lo guardado.
  const iaByPid = useMemo(() => {
    const m = new Map<string, { estado: IaEstado; preguntas: IaPregunta[]; respuestas: Record<string, string>; respuestasRaw: unknown; redaccion: IaRedaccion | null; v4: boolean }>();
    narrRows.forEach((r) => {
      m.set(r.producto_id, {
        estado: ((r.ia_estado as IaEstado | null) ?? "sin_iniciar"),
        preguntas: iaParsePreguntas(r.preguntas_ia),
        respuestas: iaParseRespuestas(r.respuestas_ia),
        respuestasRaw: r.respuestas_ia ?? null,
        redaccion: iaParseRedaccion(r.ia_redaccion),
        // Producto que ya pasó por la propuesta de redacción IA (prompts v4): usa las cajas nuevas
        // aunque su trimestre sea del formato anterior.
        v4: !!r.ia_redaccion && typeof r.ia_redaccion === "object" && "propuesta" in (r.ia_redaccion as object),
      });
    });
    return m;
  }, [narrRows]);
  // Con preguntas pendientes de redactar ("respondido" = la IA falló al redactar):
  // el resumen y los cuatro campos quedan bloqueados hasta generar la redacción.
  const cajasNuevasDe = (pid: string | null | undefined) => formatoNuevo || (!!pid && iaByPid.get(pid)?.v4 === true);
  const iaEnPreguntas = (pid: string) => {
    const e = iaByPid.get(pid)?.estado;
    return e === "con_preguntas" || e === "respondido";
  };

  // Estado global del trimestre: si alguna narrativa existe enviada, bloquea
  const estadoGlobal: Estado = useMemo(() => {
    if (!narrRows.length) return "no_iniciado";
    const present = new Set(narrRows.map((r) => r.estado as Estado));
    const order: Estado[] = ["observado", "no_iniciado", "en_progreso", "enviado", "en_revision", "aprobado"];
    for (const e of order) if (present.has(e)) return e;
    return "en_progreso";
  }, [narrRows]);
  const enviadoAt = useMemo(() => {
    const ts = narrRows.map((r) => r.enviado_at).filter(Boolean) as string[];
    if (!ts.length) return null;
    return ts.sort().slice(-1)[0]!;
  }, [narrRows]);
  // Gobernanza de las DOS rutas del trimestral (REC-03): TÉCNICO ('trimestral') y
  // FINANCIERO ('trimestral_financiero'). Cada una tiene su propia cabecera/estado
  // en el motor de no-objeción, INDEPENDIENTES entre sí. Los estados de
  // avance_trimestral_producto quedan vestigiales para gobernanza (son contenido).
  const { data: gobernanza } = useQuery({
    queryKey: ["tri-gob", entidadId, periodo],
    queryFn: () => fetchCabecera(entidadId, "trimestral", periodo),
  });
  const { data: gobFin } = useQuery({
    queryKey: ["tri-gob-fin", entidadId, periodo],
    queryFn: () => fetchCabecera(entidadId, "trimestral_financiero", periodo),
  });
  // INFORMES-1B-10: sin cabecera del motor (nunca enviado), el estado visible del
  // mensual y del financiero sale de `v_informe_estado`, que distingue "con datos
  // guardados" (en_elaboracion) de "sin ningún dato" (sin_avance). Solo lectura.
  // Con cabecera manda la cabecera (de ella dependen los bloqueos).
  const aniosVista = useMemo(
    () =>
      [...new Set([periodo, periodoDesdeFecha(hoyLima()), trimestreAnteriorLima()].map((q) => Number(q.slice(0, 4))))]
        .filter((a) => Number.isFinite(a) && a > 0),
    [periodo],
  );
  const { data: elaboracionVista } = useQuery({
    queryKey: ["tri-vista-elaboracion", entidadId, aniosVista.join(",")],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_informe_estado" as never)
        .select("tipo_informe, anio, periodo_num, estado")
        .eq("entidad_id", entidadId)
        .in("tipo_informe", ["mensual", "trimestral_financiero"])
        .in("anio", aniosVista);
      if (error) throw error;
      const s = new Set<string>();
      for (const r of (data ?? []) as unknown as Array<{ tipo_informe: string; anio: number; periodo_num: number; estado: string }>) {
        if (r.estado !== "en_elaboracion") continue;
        s.add(r.tipo_informe === "mensual"
          ? `${r.anio}-${String(r.periodo_num).padStart(2, "0")}`
          : `${r.anio}-Q${r.periodo_num}`);
      }
      return s;
    },
  });
  /** Estado de un informe sin cabecera: "en_progreso" si la vista dice que tiene datos. */
  const sinCabecera = (clave: string): Estado =>
    elaboracionVista?.has(clave) ? "en_progreso" : "no_iniciado";

  // TRIM-TEC-02: estado del reporte MENSUAL de cada mes del trimestre (motor de
  // no-objeción, tipo 'mensual'). Solo los meses enviados aportan productos.
  const { data: cabMensuales = [] } = useQuery({
    queryKey: ["tri-cab-mensuales", entidadId, months.join(",")],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reporte_cabecera" as never)
        .select("periodo, estado")
        .eq("entidad_id", entidadId)
        .eq("tipo_reporte", "mensual")
        .in("periodo", months);
      if (error) throw error;
      return (data ?? []) as unknown as Array<{ periodo: string; estado: string }>;
    },
  });
  const estadoMensualPorMes = useMemo(
    () => new Map(cabMensuales.map((c) => [c.periodo, c.estado] as [string, string])),
    [cabMensuales],
  );
  const estadoMensualDe = (mes: string): Estado =>
    (estadoMensualPorMes.get(mes) as Estado | undefined) ?? sinCabecera(mes);
  const mesesEnviados = useMemo(
    () => months.filter((m) => MENSUAL_ENVIADO.has(estadoMensualPorMes.get(m) ?? "")),
    [months, estadoMensualPorMes],
  );
  // v5: la propuesta de redacción con IA solo corre con los tres mensuales del trimestre
  // aprobados (la función aplica el mismo bloqueo y responde 409).
  const mesesSinAprobar = useMemo(
    () => months.filter((m) => estadoMensualPorMes.get(m) !== "aprobado"),
    [months, estadoMensualPorMes],
  );
  // Mismo texto de meses para el aviso amarillo y el mensaje del botón de IA.
  const mesesSinAprobarTexto = mesesSinAprobar.map((m) => {
    const [y, mo] = m.split("-");
    const e = estadoMensualDe(m);
    return `${MESES_LARGOS[Number(mo) - 1]} ${y} (${(ESTADO_LABEL[e] ?? e).toLowerCase()})`;
  }).join(", ");

  // TRIM-TEC-03: insumo por producto = actividades con registro en avance_operativo
  // en los meses ENVIADOS del trimestre (solo lectura). producto_id → actividades.
  const insumoPorProducto = useMemo(() => {
    const enviados = new Set(mesesEnviados);
    const actPorId = new Map(actividades.map((a) => [a.id, a] as [string, (typeof actividades)[number]]));
    const mesesPorAct = new Map<string, AvanceMes[]>();
    (avMeses as AvanceMes[]).forEach((r) => {
      if (!enviados.has(r.periodo)) return;
      const arr = mesesPorAct.get(r.actividad_id) ?? [];
      arr.push(r); mesesPorAct.set(r.actividad_id, arr);
    });
    const m = new Map<string, Array<{ act: (typeof actividades)[number]; meses: AvanceMes[] }>>();
    mesesPorAct.forEach((rows, actId) => {
      const act = actPorId.get(actId);
      if (!act) return;
      rows.sort((a, b) => a.periodo.localeCompare(b.periodo));
      const arr = m.get(act.producto_id) ?? [];
      arr.push({ act, meses: rows }); m.set(act.producto_id, arr);
    });
    m.forEach((arr) => arr.sort((a, b) => (a.act.codigo ?? "").localeCompare(b.act.codigo ?? "", "es", { numeric: true })));
    return m;
  }, [avMeses, mesesEnviados, actividades]);

  const govEstado = gobernanza?.estado as Estado | undefined;
  const estado: Estado = govEstado ?? estadoGlobal;                     // técnico
  const estadoFin: Estado = (gobFin?.estado as Estado | undefined) ?? sinCabecera(periodo);

  // Filas 136 a 138: la franja de estado muestra el trimestre en curso y el
  // anterior (y el seleccionado, si es otro). El seleccionado usa los estados ya
  // calculados arriba; los demás se leen igual: cabecera del motor y, para el
  // técnico sin cabecera, el estado de las narrativas guardadas.
  const trimestresFranja = useMemo(() => {
    const enCurso = periodoDesdeFecha(hoyLima());
    const lista = [enCurso, trimestreAnteriorLima()];
    if (!lista.includes(periodo)) lista.push(periodo);
    return lista;
  }, [periodo]);
  const otrosTrimestres = trimestresFranja.filter((q) => q !== periodo);
  const prodIdsCat = useMemo(() => prodCatalog.map((p) => p.id), [prodCatalog]);
  const { data: estadosOtros } = useQuery({
    queryKey: ["tri-estados-franja", entidadId, otrosTrimestres.join(","), prodIdsCat.length],
    enabled: otrosTrimestres.length > 0,
    queryFn: async () => {
      const { data: cabs, error } = await supabase
        .from("reporte_cabecera" as never)
        .select("periodo, tipo_reporte, estado")
        .eq("entidad_id", entidadId)
        .in("tipo_reporte", ["trimestral", "trimestral_financiero"])
        .in("periodo", otrosTrimestres);
      if (error) throw error;
      let narr: Array<{ periodo: string; estado: string }> = [];
      if (prodIdsCat.length) {
        const { data, error: e2 } = await supabase
          .from("avance_trimestral_producto")
          .select("periodo, estado")
          .in("producto_id", prodIdsCat).in("periodo", otrosTrimestres);
        if (e2) throw e2;
        narr = (data ?? []) as Array<{ periodo: string; estado: string }>;
      }
      return {
        cabs: (cabs ?? []) as unknown as Array<{ periodo: string; tipo_reporte: string; estado: string }>,
        narr,
      };
    },
  });
  const estadosDeTrimestre = (q: string): { tec: Estado; fin: Estado } => {
    if (q === periodo) return { tec: estado, fin: estadoFin };
    const cab = (tipo: string) =>
      estadosOtros?.cabs.find((c) => c.periodo === q && c.tipo_reporte === tipo)?.estado as Estado | undefined;
    const presentes = new Set((estadosOtros?.narr ?? []).filter((r) => r.periodo === q).map((r) => r.estado as Estado));
    const orden: Estado[] = ["observado", "no_iniciado", "en_progreso", "enviado", "en_revision", "aprobado"];
    const tecNarr: Estado = presentes.size === 0 ? "no_iniciado" : orden.find((e) => presentes.has(e)) ?? "en_progreso";
    return { tec: cab("trimestral") ?? tecNarr, fin: cab("trimestral_financiero") ?? sinCabecera(q) };
  };

  // Reportes DEVUELTOS (observado) de esta entidad, en las dos rutas (cualquier
  // trimestre). Alimentan los banners de observación (independientes del período).
  const { data: observadosTec = [] } = useQuery({
    queryKey: ["tri-observados", entidadId],
    enabled: canEdit,
    queryFn: () => fetchReportesObservados(entidadId, "trimestral"),
  });
  const { data: observadosFin = [] } = useQuery({
    queryKey: ["tri-observados-fin", entidadId],
    enabled: canEdit,
    queryFn: () => fetchReportesObservados(entidadId, "trimestral_financiero"),
  });
  const observados = [
    ...observadosTec.map((o) => ({ o, track: "Técnico" as const })),
    ...observadosFin.map((o) => ({ o, track: "Financiero" as const })),
  ];

  // REC-06b: sección de la última observación por cabecera, para que la entidad
  // vea en qué parte (Financiera / Conciliación / Técnica) cayó su observación.
  // La sección vive en el evento de la traza (ReporteEvento.seccion), no en la
  // cabecera; se lee con el mismo surface del motor (sin BD).
  const cabIdsObservados = observados.map(({ o }) => o.id).sort();
  const { data: ultimasObs = [] } = useQuery({
    queryKey: ["tri-observados-secciones", cabIdsObservados.join(",")],
    enabled: canEdit && cabIdsObservados.length > 0,
    queryFn: () => fetchUltimasObservaciones(cabIdsObservados),
  });
  const seccionPorCab = new Map<string, string>();
  for (const ev of ultimasObs) {
    const label = seccionLabel(ev.seccion);
    if (ev.cabecera_id && label && !seccionPorCab.has(ev.cabecera_id)) {
      seccionPorCab.set(ev.cabecera_id, label);
    }
  }

  // Bloqueo INDEPENDIENTE por ruta (REC-03 Hito 2): el técnico y el financiero los
  // llena gente distinta y se envían por separado. El contenido TÉCNICO se bloquea
  // según el estado del técnico; el contenido FINANCIERO según el del financiero.
  // "observado" en una ruta la DESBLOQUEA sin tocar la otra.
  const enCircuito = (e: Estado) => e === "enviado" || e === "en_revision" || e === "aprobado";
  const bloqueado = !canEdit || enCircuito(estado);        // TÉCNICO
  const bloqueadoFin = !canEdit || enCircuito(estadoFin);  // FINANCIERO

  // ============ Cobertura trimestral (entidad + trimestre) ============
  const { data: cobTipos = [] } = useQuery({
    queryKey: ["tri-cobtipo-activos"],
    queryFn: async () => {
      const { data } = await supabase
        .from("cobertura_tipo")
        .select("id, nombre, unidad, captura_unica, orden")
        .eq("activo", true)
        // orden puede venir NULL → fallback por nombre (segundo criterio).
        .order("orden", { ascending: true, nullsFirst: false })
        .order("nombre", { ascending: true });
      return (data ?? []) as Array<{ id: string; nombre: string; unidad: string | null; captura_unica: boolean; orden: number | null }>;
    },
  });
  // Catálogo COMPLETO de tipos de innovación (sin filtrar por activo): los nombres
  // de lo ya cargado se resuelven siempre, también con tipos dados de baja. Las
  // columnas grupo, letra, orden y pide_especificar aún no están en los tipos generados.
  const { data: innovTiposTodos = [] } = useQuery({
    queryKey: ["tri-innovtipo-todos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("innovacion_tipo")
        .select("id, nombre, unidad, activo, grupo, letra, orden, pide_especificar" as never)
        .order("nombre", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as InnovTipoV2[];
    },
  });
  // Formato viejo: al agregar fila se ofrecen los tipos de antes del cambio
  // (los que no tienen grupo y los espacios que no piden especificar).
  const innovTipos = useMemo(
    () => innovTiposTodos.filter((t) => t.grupo == null || (t.grupo === "espacio" && !t.pide_especificar)),
    [innovTiposTodos],
  );
  // LECTURA directa de la tabla base (NO de v_cobertura_trimestral). El nombre y
  // la unidad del tipo se resuelven desde el catálogo cobertura_tipo en el front.
  const { data: cobSaved = [], refetch: refetchCob } = useQuery({
    queryKey: ["tri-cobertura", entidadId, periodo],
    queryFn: async () => {
      const { data } = await supabase
        .from("cobertura_trimestral")
        .select("id, tipo_cobertura_id, cantidad, detalle")
        .eq("entidad_id", entidadId).eq("periodo_trimestre", periodo);
      return (data ?? []) as Array<{ id: string; tipo_cobertura_id: string; cantidad: number | null; detalle: string | null }>;
    },
  });
  // LECTURA directa de innovacion_trimestral (NO de la vista).
  const { data: innovSaved = [], refetch: refetchInnov } = useQuery({
    queryKey: ["tri-innovacion", entidadId, periodo],
    queryFn: async () => {
      const { data } = await supabase
        .from("innovacion_trimestral")
        .select("id, tipo_innovacion_id, cantidad, estado, detalle")
        .eq("entidad_id", entidadId).eq("periodo_trimestre", periodo);
      return (data ?? []) as Array<{ id: string; tipo_innovacion_id: string; cantidad: number | null; estado: string | null; detalle: string | null }>;
    },
  });
  // Catálogo id → {nombre, unidad, captura_unica} para mostrar/exportar (las
  // tablas base sólo guardan el FK del tipo, no su nombre).
  const cobTipoById = useMemo(() => {
    const m = new Map<string, { nombre: string; unidad: string | null; captura_unica: boolean }>();
    cobTipos.forEach((t) => m.set(t.id, { nombre: t.nombre, unidad: t.unidad, captura_unica: t.captura_unica }));
    return m;
  }, [cobTipos]);
  const innovTipoById = useMemo(() => {
    const m = new Map<string, { nombre: string; unidad: string | null }>();
    innovTiposTodos.forEach((t) => m.set(t.id, { nombre: t.nombre, unidad: t.unidad }));
    return m;
  }, [innovTiposTodos]);

  // Registro persistido por tipo — para el badge "Guardado" / "Sin guardar".
  const cobSavedByTipo = useMemo(() => {
    const m = new Map<string, { cantidad: number | null; detalle: string | null }>();
    cobSaved.forEach((r) => m.set(r.tipo_cobertura_id, { cantidad: r.cantidad, detalle: r.detalle }));
    return m;
  }, [cobSaved]);
  const innovSavedByTipo = useMemo(() => {
    const m = new Map<string, { cantidad: number | null; estado: string | null; detalle: string | null }>();
    innovSaved.forEach((r) => m.set(r.tipo_innovacion_id, { cantidad: r.cantidad, estado: r.estado, detalle: r.detalle }));
    return m;
  }, [innovSaved]);
  // Una fila de cobertura está "guardada" si su tipo ya existe persistido y
  // cantidad/detalle coinciden con lo guardado; si no (nueva o editada), "Sin guardar".
  const cobRowGuardada = (row: { tipo_cobertura_id: string; cantidad: number | null; detalle: string }) => {
    if (!row.tipo_cobertura_id) return false;
    const s = cobSavedByTipo.get(row.tipo_cobertura_id);
    if (!s) return false;
    return (row.cantidad ?? null) === (s.cantidad ?? null) && (row.detalle || "") === (s.detalle || "");
  };
  const innovRowGuardada = (row: { tipo_innovacion_id: string; cantidad: number | null; estado: string; detalle: string }) => {
    if (!row.tipo_innovacion_id) return false;
    const s = innovSavedByTipo.get(row.tipo_innovacion_id);
    if (!s) return false;
    return (row.cantidad ?? null) === (s.cantidad ?? null) && (row.estado || "") === (s.estado || "") && (row.detalle || "") === (s.detalle || "");
  };
  const badgeGuardado = (guardada: boolean) =>
    guardada
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : "border-amber-300 bg-amber-50 text-amber-700";

  type CobDraft = { tipo_cobertura_id: string; cantidad: number | null; detalle: string };
  type InnovDraft = { tipo_innovacion_id: string; cantidad: number | null; estado: string; detalle: string };
  const [cobDraft, setCobDraft] = useState<CobDraft[]>([]);
  const [innovDraft, setInnovDraft] = useState<InnovDraft[]>([]);
  useEffect(() => {
    setCobDraft(cobSaved.map((r) => ({ tipo_cobertura_id: r.tipo_cobertura_id, cantidad: r.cantidad, detalle: r.detalle ?? "" })));
  }, [periodo, cobSaved.length]);
  useEffect(() => {
    setInnovDraft(innovSaved.map((r) => ({ tipo_innovacion_id: r.tipo_innovacion_id, cantidad: r.cantidad, estado: r.estado ?? "", detalle: r.detalle ?? "" })));
  }, [periodo, innovSaved.length]);

  const INNOV_ESTADOS = ["Diseñado", "Implementado", "Operativo", "Escalado"];
  const COB_TOOLTIPS: Record<string, string> = {
    "Productores beneficiarios": "Productores que recibieron capacitación, asistencia técnica o participaron directamente en las actividades.",
    "Trabajadores beneficiarios": "Trabajadores vinculados a organizaciones o empresas beneficiarias.",
    "MIPYMES beneficiarias": "Pequeñas y medianas empresas que reciben asistencia o participan en la intervención.",
    "Tecnicos capacitados": "Extensionistas, promotores, especialistas o personal técnico capacitado.",
    "Técnicos capacitados": "Extensionistas, promotores, especialistas o personal técnico capacitado.",
    "Auditores internos": "Auditores formados o fortalecidos por la intervención.",
    "Hectareas intervenidas": "Superficie agrícola donde se implementan acciones promovidas por el proyecto.",
    "Hectáreas intervenidas": "Superficie agrícola donde se implementan acciones promovidas por el proyecto.",
  };
  const INNOV_TOOLTIPS: Record<string, string> = {
    "Parcela demostrativa": "Espacios para validación y transferencia tecnológica con productores.",
    "Parcela de investigacion / validacion": "Espacios para probar tecnologías, variedades, prácticas o innovaciones productivas.",
    "Parcela de investigación / validación": "Espacios para probar tecnologías, variedades, prácticas o innovaciones productivas.",
    "Centro de produccion de bioinsumos": "Biofábricas o espacios para producción de abonos, fertilizantes o insumos biológicos.",
    "Centro de producción de bioinsumos": "Biofábricas o espacios para producción de abonos, fertilizantes o insumos biológicos.",
    "Jardin semillero": "Espacios para producción y disponibilidad de material vegetal.",
    "Jardín semillero": "Espacios para producción y disponibilidad de material vegetal.",
    "Sistema de trazabilidad": "Plataformas o herramientas para trazabilidad y cumplimiento normativo.",
    "Modulo tecnologico": "Infraestructura o equipamiento para innovación productiva.",
    "Módulo tecnológico": "Infraestructura o equipamiento para innovación productiva.",
    "Planta piloto": "Espacios para validación de procesos productivos o de transformación.",
    "Herramienta digital": "Aplicativos, plataformas, software o sistemas desarrollados o implementados.",
  };
  const tipExample = (nombre: string, kind: "cob" | "innov") =>
    (kind === "cob" ? COB_TOOLTIPS : INNOV_TOOLTIPS)[nombre] ?? nombre;

  const saveCobMut = useMutation({
    mutationFn: async () => {
      const rows = cobDraft.filter((r) => r.tipo_cobertura_id);
      if (!rows.length) return;
      // Cantidad OBLIGATORIA en UI (la BD la admite NULL; la validación es front).
      for (const r of rows) {
        if (r.cantidad === null || r.cantidad === undefined || Number.isNaN(Number(r.cantidad))) {
          throw new Error(`Cantidad obligatoria en "${cobTipoById.get(r.tipo_cobertura_id)?.nombre ?? "el tipo seleccionado"}"`);
        }
      }
      const ahora = new Date().toISOString();
      const payload = rows.map((r) => ({
        entidad_id: entidadId,
        periodo_trimestre: periodo,
        tipo_cobertura_id: r.tipo_cobertura_id,
        cantidad: r.cantidad,
        detalle: r.detalle || null,
        // updated_at manual: la tabla no tiene trigger. is_demo no se envía
        // (default false en INSERT; se conserva en UPDATE).
        updated_at: ahora,
      }));
      const { error } = await supabase
        .from("cobertura_trimestral")
        .upsert(payload, { onConflict: "entidad_id,periodo_trimestre,tipo_cobertura_id" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Cobertura guardada"); refetchCob(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error al guardar cobertura"),
  });
  const saveInnovMut = useMutation({
    mutationFn: async () => {
      const rows = innovDraft.filter((r) => r.tipo_innovacion_id);
      if (!rows.length) return;
      // Cantidad y Estado OBLIGATORIOS en UI (la BD los admite NULL).
      for (const r of rows) {
        const nombre = innovTipoById.get(r.tipo_innovacion_id)?.nombre ?? "el tipo seleccionado";
        if (r.cantidad === null || r.cantidad === undefined || Number.isNaN(Number(r.cantidad))) {
          throw new Error(`Cantidad obligatoria en "${nombre}"`);
        }
        if (!r.estado) {
          throw new Error(`Estado obligatorio en "${nombre}"`);
        }
      }
      const ahora = new Date().toISOString();
      const payload = rows.map((r) => ({
        entidad_id: entidadId,
        periodo_trimestre: periodo,
        tipo_innovacion_id: r.tipo_innovacion_id,
        cantidad: r.cantidad,
        estado: r.estado || null,
        detalle: r.detalle || null,
        updated_at: ahora,
      }));
      const { error } = await supabase
        .from("innovacion_trimestral")
        .upsert(payload, { onConflict: "entidad_id,periodo_trimestre,tipo_innovacion_id" });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Innovaciones guardadas"); refetchInnov(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error al guardar innovaciones"),
  });

  // TRIM-TEC-04: fichas manuales añadidas en esta sesión y aún no traídas por la
  // vista (la vista las trae como 'ficha_manual' cuando ya tienen texto guardado).
  const [fichasNuevas, setFichasNuevas] = useState<string[]>([]);
  useEffect(() => { setFichasNuevas([]); }, [periodo]);

  // Lista de productos (TRIM-TEC-01): sale de v_trimestral_insumo_producto,
  // agrupada por resultado. Se excluyen los gastos operativos (R0/P0/A0).
  type ProductoRow = {
    producto_id: string; producto: string; producto_desc: string | null; resultado: string;
    origen: OrigenProducto;
  };
  const productos: ProductoRow[] = useMemo(() => {
    const resCode = new Map<string, string>(resultadosCat.map((r) => [r.id, r.codigo ?? ""] as [string, string]));
    const seen = new Map<string, ProductoRow>();
    insumoRows.forEach((r) => {
      const meta = prodMetaById.get(r.producto_id);
      const codigo = r.producto ?? meta?.codigo ?? "";
      const resultado = resCode.get(r.resultado_id) ?? meta?.resultado ?? "";
      if (!codigo || esCodigoOperativo(codigo) || esCodigoOperativo(resultado)) return;
      if (seen.has(r.producto_id)) return;
      seen.set(r.producto_id, {
        producto_id: r.producto_id, producto: codigo, producto_desc: meta?.descripcion ?? null, resultado,
        origen: r.origen,
      });
    });
    // TRIM-TEC-04: fichas manuales recién añadidas (todavía sin texto guardado).
    fichasNuevas.forEach((pid) => {
      if (seen.has(pid)) return;
      const meta = prodMetaById.get(pid);
      if (!meta?.codigo) return;
      seen.set(pid, {
        producto_id: pid, producto: meta.codigo, producto_desc: meta.descripcion, resultado: meta.resultado,
        origen: "ficha_manual",
      });
    });
    return Array.from(seen.values()).sort((a, b) => a.producto.localeCompare(b.producto, "es", { numeric: true }));
  }, [insumoRows, prodMetaById, resultadosCat, fichasNuevas]);

  // Agrupar por resultado
  const porResultado = useMemo(() => {
    const m = new Map<string, ProductoRow[]>();
    productos.forEach((p) => {
      const arr = m.get(p.resultado) ?? [];
      arr.push(p); m.set(p.resultado, arr);
    });
    return Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [productos]);

  // TRIM-TEC-07: apartado financiero por producto × fuente, tal cual lo expone
  // v_trimestral_financiero_producto. No se recalcula, redondea ni suma nada
  // (SECO y contrapartida nunca se suman): solo formato de display al render.
  // TRIM-TEC-07b: se excluyen los operativos (R0/P0/A0), igual que la lista
  // técnica; el resto se muestra todo, tenga o no mensual.
  const finApartado = useMemo(
    () =>
      finRows
        .map((r) => {
          const meta = prodMetaById.get(r.producto_id);
          return { ...r, producto: meta?.codigo ?? "", producto_desc: meta?.descripcion ?? null, resultado: meta?.resultado ?? "" };
        })
        .filter((r) => !esCodigoOperativo(r.producto) && !esCodigoOperativo(r.resultado))
        .sort((a, b) =>
          a.producto.localeCompare(b.producto, "es", { numeric: true })
          || FUENTE_ORDEN.indexOf(a.fuente) - FUENTE_ORDEN.indexOf(b.fuente)),
    [finRows, prodMetaById],
  );

  // Mapas físicos por producto (nombre)
  const tecPorProducto = useMemo(() => {
    const m = new Map<string, any[]>();
    tecRows.forEach((r: any) => {
      const arr = m.get(r.producto) ?? [];
      arr.push(r); m.set(r.producto, arr);
    });
    return m;
  }, [tecRows]);

  // Físico de la vista por actividad (para el insumo).
  const tecPorActividad = useMemo(() => {
    const m = new Map<string, { unidad_medida: string | null; meta_total: number | null; acumulado: number | null; pct_cumplimiento: number | null; semaforo_actividad: Semaforo | null }>();
    (tecRows as Array<Record<string, unknown>>).forEach((r) => {
      if (r.actividad_id) m.set(r.actividad_id as string, r as never);
    });
    return m;
  }, [tecRows]);

  // Rollup físico de un producto: usa la vista si trae fila; si no, lo calcula
  // en el cliente (suma acumulados / suma metas de las actividades del insumo).
  // Compartido por la pantalla y el export.
  const fisicoProductoDe = (p: ProductoRow): { pct: number | null; sem: Semaforo | null } => {
    const head = (tecPorProducto.get(p.producto) ?? [])[0];
    // F1B-06: % físico mostrado con tope de 100.
    if (head?.pct_producto != null) return { pct: topePct(head.pct_producto as number), sem: head.semaforo_producto as Semaforo | null };
    let sumAcum = 0, sumMeta = 0;
    (insumoPorProducto.get(p.producto_id) ?? []).forEach(({ act }) => {
      sumAcum += acumByAct.get(act.id) ?? 0;
      sumMeta += Number(act.meta_total ?? 0);
    });
    const pct = sumMeta > 0 ? topePct((sumAcum / sumMeta) * 100) : null;
    return { pct, sem: semaforoFisico(pct) };
  };

  // Narrativas locales por producto_id. TRIM-IA-03: dentro del mismo trimestre el
  // efecto COMBINA (lo guardado como base, lo local encima) para no pisar lo que la
  // entidad escribe en otros productos cuando aparece una fila nueva (p. ej. la que
  // inserta el análisis con IA). Al cambiar de trimestre, reemplaza.
  const [drafts, setDrafts] = useState<Record<string, Narrativa>>({});
  // Respuestas locales a las preguntas de la IA, por producto_id → número → texto.
  const [respDrafts, setRespDrafts] = useState<Record<string, Record<string, string>>>({});
  const draftsPeriodo = useRef(periodo);
  useEffect(() => {
    const next: Record<string, Narrativa> = {};
    const nextResp: Record<string, Record<string, string>> = {};
    narrRows.forEach((r) => {
      next[r.producto_id] = {
        logros: r.logros ?? "", dificultades: r.dificultades ?? "",
        medidas_correctivas: r.medidas_correctivas ?? "", prox_trimestre: r.prox_trimestre ?? "",
        narrativa_ia: r.narrativa_ia ?? "",
        oportunidades: (r as { oportunidades?: string | null }).oportunidades ?? "",
      };
      nextResp[r.producto_id] = iaParseRespuestas(r.respuestas_ia);
    });
    if (draftsPeriodo.current !== periodo) {
      draftsPeriodo.current = periodo;
      setDrafts(next);
      setRespDrafts(nextResp);
    } else {
      setDrafts((prev) => ({ ...next, ...prev }));
      setRespDrafts((prev) => ({ ...nextResp, ...prev }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, narrRows.length]);

  // Fila 177: lo guardado en cada caja, por producto_id (para la tolerancia del tope).
  const guardadoByPid = useMemo(() => {
    const m = new Map<string, Record<string, string | null | undefined>>();
    narrRows.forEach((r) => m.set(r.producto_id, r as unknown as Record<string, string | null | undefined>));
    return m;
  }, [narrRows]);
  const cajaDentroDeTope = (pid: string, k: (typeof CAJAS_FORMATO_NUEVO)[number], texto: string) =>
    dentroDeTope(texto, TOPE_CAJA, guardadoByPid.get(pid)?.[k]);

  function getNarr(pid: string): Narrativa {
    return drafts[pid] ?? EMPTY_NARR;
  }
  function setNarr(pid: string, patch: Partial<Narrativa>) {
    setDrafts((p) => ({ ...p, [pid]: { ...(p[pid] ?? EMPTY_NARR), ...patch } }));
  }

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const [openFicha, setOpenFicha] = useState(false);
  const [fichaProdId, setFichaProdId] = useState("");
  // Candidatos = productos de la entidad que no están en la vista ni añadidos,
  // sin los operativos (R0/P0/A0).
  const candidatosFicha = useMemo(() => {
    const enLista = new Set(productos.map((p) => p.producto_id));
    return prodCatalog
      .filter((pc) => !enLista.has(pc.id))
      .map((pc) => ({ id: pc.id, ...(prodMetaById.get(pc.id) ?? { codigo: pc.codigo ?? "", descripcion: pc.descripcion, resultado: "" }) }))
      .filter((pc) => pc.codigo && !esCodigoOperativo(pc.codigo) && !esCodigoOperativo(pc.resultado))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }));
  }, [prodCatalog, prodMetaById, productos]);
  const [refExpanded, setRefExpanded] = useState<Record<string, boolean>>({});
  // TRIM-TEC-10: el financiero por producto empieza agrupado (cerrado).
  const [finAbierto, setFinAbierto] = useState(false);

  const saveMut = useMutation({
    mutationFn: async ({ enviar }: { enviar: boolean }) => {
      if (!usuario) throw new Error("Sin sesión");
      const ahora = new Date().toISOString();
      const newEstado: Estado = enviar ? "enviado" : "en_progreso";

      // Fila 170: el resumen ejecutivo es obligatorio para enviar (no para el borrador).
      if (enviar && !resumenEjecutivo.trim()) {
        throw new Error('Falta el "Resumen ejecutivo" del informe');
      }
      // Fila 171: tope del resumen ejecutivo (borrador y envío).
      if (formatoNuevo && !dentroDeTope(resumenEjecutivo, TOPE_RESUMEN_EJECUTIVO, resumenGuardado)) {
        throw new Error(`El "Resumen ejecutivo" supera los ${TOPE_RESUMEN_EJECUTIVO} caracteres`);
      }

      // Fila 177: tope por caja (borrador y envío).
      {
        for (const p of productos) {
          if (!cajasNuevasDe(p.producto_id)) continue;
          const n = getNarr(p.producto_id);
          const pasada = CAJAS_FORMATO_NUEVO.find((k) => !cajaDentroDeTope(p.producto_id, k, n[k]));
          if (pasada) throw new Error(`"${etiquetasNarr(true)[pasada]}" supera los ${TOPE_CAJA} caracteres en producto ${p.producto}`);
        }
      }

      // TRIM-TEC-04: una ficha manual solo se guarda con al menos uno de sus
      // cuatro campos con texto (vale para borrador y envío).
      for (const p of productos) {
        if (p.origen === "ficha_manual" && !fichaTieneTexto(getNarr(p.producto_id), formatoNuevo)) {
          const sinGuardar = !insumoRows.some((r) => r.producto_id === p.producto_id);
          throw new Error(`La ficha del producto ${p.producto} necesita al menos un campo con texto para guardarse.${sinGuardar ? " Escribe algo o quita la ficha." : ""}`);
        }
      }
      // Validación al enviar (TRIM-IA-04, antes TRIM-TEC-06): productos de origen
      // 'mensual' exigen texto en los cinco campos (resumen, logros, dificultades,
      // medidas, próximo trimestre); las fichas manuales ya se validaron arriba. A
      // los productos fuera de la lista no se les exige nada.
      // Fila 173 (formato nuevo): todos los productos de la lista (los que trae
      // v_trimestral_insumo_producto: con mensual, programados y fichas manuales
      // guardadas) exigen la ficha completa, es decir las cuatro cajas con texto.
      // Los productos con mensual exigen además el resumen consolidado, como antes.
      if (enviar && formatoNuevo) {
        for (const p of productos) {
          const n = getNarr(p.producto_id);
          if (p.origen === "mensual" && !n.narrativa_ia.trim()) {
            throw new Error(`Falta "Resumen consolidado del trimestre" en producto ${p.producto}`);
          }
          const falta = CAJAS_FORMATO_NUEVO.find((k) => !n[k].trim());
          if (falta) throw new Error(`Falta "${etiquetas[falta]}" en producto ${p.producto}`);
        }
      }
      if (enviar && !formatoNuevo) {
        const CAMPOS_MENSUAL: Array<[keyof Narrativa, string]> = [
          ["narrativa_ia", "Resumen consolidado del trimestre"],
          ["logros", "Principales logros del trimestre"],
          ["dificultades", "Dificultades y cuellos de botella"],
          ["medidas_correctivas", "Medidas correctivas"],
          ["prox_trimestre", "Actividades programadas próximo trimestre"],
        ];
        for (const p of productos) {
          if (p.origen !== "mensual") continue;
          const n = getNarr(p.producto_id);
          const falta = CAMPOS_MENSUAL.find(([k]) => !(n[k] ?? "").trim());
          if (falta) throw new Error(`Falta "${falta[1]}" en producto ${p.producto}`);
        }
        // Fila 168: productos programados en el trimestre sin mensual enviado.
        // No tienen insumo ni resumen consolidado: se exigen los cuatro campos.
        for (const p of productos) {
          if (p.origen !== "programado") continue;
          const n = getNarr(p.producto_id);
          const falta = CAMPOS_MENSUAL.slice(1).find(([k]) => !(n[k] ?? "").trim());
          if (falta) throw new Error(`Falta "${falta[1]}" en producto ${p.producto} (programado en el trimestre)`);
        }
      }

      const payloads = productos.map((p) => {
        const pid = p.producto_id;
        if (!pid) return null;
        const n = getNarr(pid);
        return {
          producto_id: pid, periodo,
          logros: n.logros || null,
          dificultades: n.dificultades || null,
          medidas_correctivas: n.medidas_correctivas || null,
          prox_trimestre: n.prox_trimestre || null,
          // Fila 176: oportunidades solo viaja en formato nuevo.
          ...(cajasNuevasDe(pid) ? { oportunidades: n.oportunidades || null } : {}),
          narrativa_ia: n.narrativa_ia || null,
          // TRIM-IA-03: en productos con preguntas de la IA se guardan las
          // respuestas escritas (sin tocar ia_estado). Se envía en TODAS las filas
          // (las demás, con su valor guardado) porque el upsert en bloque pone en
          // null las columnas que falten en alguna fila.
          respuestas_ia: (iaEnPreguntas(pid)
            ? (respDrafts[pid] ?? {})
            : (iaByPid.get(pid)?.respuestasRaw ?? null)) as Json,
          estado: newEstado,
          autor_id: usuario.id,
          autor_nombre: usuario.nombre ?? null,
          autor_cargo: null,
          ...(enviar ? { enviado_at: ahora, nivel_aprobacion: 0 } : {}),
        };
      }).filter(Boolean) as any[];

      if (payloads.length) {
        const { error } = await supabase.from("avance_trimestral_producto")
          .upsert(payloads, { onConflict: "producto_id,periodo" });
        if (error) throw error;
      }

      // Fila 170: el resumen ejecutivo se guarda con el borrador y con el envío.
      // Sin fila previa y sin texto no se crea nada.
      if (resumenGuardado !== null || resumenEjecutivo.trim()) {
        const { error } = await supabase.from("avance_trimestral_entidad" as never)
          .upsert(
            { entidad_id: entidadId, periodo, resumen_ejecutivo: resumenEjecutivo.trim() ? resumenEjecutivo : null } as never,
            { onConflict: "entidad_id,periodo" },
          );
        if (error) throw error;
      }

      // Gobernanza: este "Enviar" manda SOLO el TÉCNICO. El financiero se envía por
      // su propio botón (lo llena otra persona y va por separado, con su propia
      // cadena). fn_enviar_reporte reinicia la cadena técnica en el peldaño 1.
      if (enviar) {
        await enviarReporte(entidadId, "trimestral", periodo);
      }
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.enviar ? "Informe trimestral técnico enviado a revisión" : "Borrador guardado");
      qc.invalidateQueries({ queryKey: ["tri-narr", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["tri-resumen-ejecutivo", entidadId, periodo] });
      // El texto guardado decide las fichas manuales de la vista de insumo.
      qc.invalidateQueries({ queryKey: ["tri-insumo", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["tri-gob", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["tri-observados", entidadId] });
      // Al reenviar (observado -> enviado) el motor reinstancia el paso pendiente;
      // refrescar la bandeja del revisor para que el reporte reaparezca.
      qc.invalidateQueries({ queryKey: ["trimestral-bandeja"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error al guardar"),
  });

  // Envío de la ruta FINANCIERA, independiente del técnico. El contenido financiero
  // lo llenan/guardan los componentes financieros; este botón solo dispara el motor.
  // Enviar el financiero bloquea el trimestre: antes de llamar al motor se pide
  // confirmación explícita mostrando el periodo y cuántos registros lleva.
  const [confirmFinOpen, setConfirmFinOpen] = useState(false);
  // Conteos del bloque al abrir la confirmación. `comprobantes` no tiene
  // entidad_id: la RLS lo acota a la entidad del usuario (el botón solo se
  // muestra con canEdit, es decir a la propia entidad). Se excluye la fila
  // agregada RESUMEN_MENSUAL (sin clase_doc también cuenta).
  const conteoFinQ = useQuery({
    queryKey: ["tri-fin-conteo-envio", entidadId, periodo],
    enabled: confirmFinOpen,
    staleTime: 0,
    queryFn: async () => {
      const [comps, cnm] = await Promise.all([
        supabase
          .from("comprobantes")
          .select("id", { count: "exact", head: true })
          .eq("periodo", periodo)
          .or("clase_doc.is.null,clase_doc.neq.RESUMEN_MENSUAL"),
        supabase
          .from("valorizaciones_cnm")
          .select("id", { count: "exact", head: true })
          .eq("entidad_id", entidadId)
          .eq("periodo", periodo),
      ]);
      if (comps.error) throw comps.error;
      if (cnm.error) throw cnm.error;
      return { comprobantes: comps.count ?? 0, cnm: cnm.count ?? 0 };
    },
  });
  const periodoEsperadoFin = trimestreAnteriorLima();
  const finSinRegistros =
    !!conteoFinQ.data && conteoFinQ.data.comprobantes === 0 && conteoFinQ.data.cnm === 0;


  const enviarFinMut = useMutation({
    mutationFn: async () => {
      if (!usuario) throw new Error("Sin sesión");
      await enviarReporte(entidadId, "trimestral_financiero", periodo);
    },
    onSuccess: () => {
      setConfirmFinOpen(false);
      toast.success("Informe financiero enviado a revisión");
      qc.invalidateQueries({ queryKey: ["tri-gob-fin", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["tri-observados-fin", entidadId] });
      qc.invalidateQueries({ queryKey: ["trimestral-bandeja"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error al enviar el financiero"),
  });

  // Marca el flag generado_una_vez (placeholder, sin IA real)
  // TRIM-TEC-11a: al añadir una ficha, bajar hasta ella y resaltarla unos segundos.
  const [fichaFoco, setFichaFoco] = useState<string | null>(null);
  const [fichaResaltada, setFichaResaltada] = useState<string | null>(null);
  useEffect(() => {
    if (!fichaFoco) return;
    const el = document.getElementById(`tri-prod-${fichaFoco}`);
    if (!el) return; // la tarjeta aparece en el próximo render
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    setFichaResaltada(fichaFoco);
    setFichaFoco(null);
  }, [fichaFoco, productos]);
  useEffect(() => {
    if (!fichaResaltada) return;
    const t = setTimeout(() => setFichaResaltada(null), 3000);
    return () => clearTimeout(t);
  }, [fichaResaltada]);

  // TRIM-TEC-11b: quitar una ficha manual YA guardada = dejar sus cuatro campos en
  // null (UPDATE de la fila existente, sin DELETE). Sin texto, la vista de insumo
  // deja de traerla. No aplica a productos de origen 'mensual'.
  const [fichaAQuitar, setFichaAQuitar] = useState<{ producto_id: string; producto: string } | null>(null);
  const quitarFichaMut = useMutation({
    mutationFn: async (pid: string) => {
      if (!usuario) throw new Error("Sin sesión");
      const { error } = await supabase.from("avance_trimestral_producto")
        .update({
          logros: null, dificultades: null, medidas_correctivas: null, prox_trimestre: null,
          ...(formatoNuevo ? { oportunidades: null } : {}),
        } as never)
        .eq("producto_id", pid).eq("periodo", periodo);
      if (error) throw error;
      return pid;
    },
    onSuccess: (pid) => {
      setDrafts((d) => { const next = { ...d }; delete next[pid]; return next; });
      setFichasNuevas((prev) => prev.filter((x) => x !== pid));
      setFichaAQuitar(null);
      toast.success("Ficha quitada");
      qc.invalidateQueries({ queryKey: ["tri-narr", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["tri-insumo", entidadId, periodo] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Error al quitar la ficha"),
  });

  // ============ TRIM-IA-03: Análisis con IA por producto del marco lógico ============
  // TRIM-IA-04: preguntas que la función marcó como faltantes (422), por producto.
  const [iaFaltantes, setIaFaltantes] = useState<Record<string, number[]>>({});
  const [iaFuentesAbiertas, setIaFuentesAbiertas] = useState<Record<string, boolean>>({});
  const [iaQaAbiertas, setIaQaAbiertas] = useState<Record<string, boolean>>({});

  // Lleva al borrador del producto el texto que quedó guardado (tras redactar).
  const cargarGuardadoEnBorrador = async (pid: string) => {
    const { data } = await refetchNarr();
    const row = (data ?? []).find((r) => r.producto_id === pid);
    if (!row) return;
    setDrafts((d) => ({
      ...d,
      [pid]: {
        ...(d[pid] ?? EMPTY_NARR),
        narrativa_ia: row.narrativa_ia ?? "",
        logros: row.logros ?? "", dificultades: row.dificultades ?? "",
        medidas_correctivas: row.medidas_correctivas ?? "", prox_trimestre: row.prox_trimestre ?? "",
        oportunidades: (row as { oportunidades?: string | null }).oportunidades ?? "",
      },
    }));
    setRespDrafts((r) => ({ ...r, [pid]: iaParseRespuestas(row.respuestas_ia) }));
  };

  const iaPreguntasMut = useMutation({
    mutationFn: async (pid: string) => {
      await invocarTrimestralIA<{ preguntas: unknown[] }>({ accion: "preguntas", producto_id: pid, periodo });
      return pid;
    },
    onSuccess: async (pid) => {
      // Las preguntas nuevas parten sin respuestas (la función limpia respuestas_ia).
      setRespDrafts((r) => ({ ...r, [pid]: {} }));
      await refetchNarr();
      toast.success("Preguntas listas: respóndelas y genera la redacción");
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Error en el análisis con IA");
      qc.invalidateQueries({ queryKey: ["tri-narr", entidadId, periodo] });
    },
  });

  const iaRedactarMut = useMutation({
    mutationFn: async (pid: string) => {
      const preguntas = iaByPid.get(pid)?.preguntas ?? [];
      const local = respDrafts[pid] ?? {};
      const respuestas: Record<string, string> = {};
      preguntas.forEach((q) => { respuestas[String(q.numero)] = (local[String(q.numero)] ?? "").slice(0, IA_MAX_RESPUESTA); });
      // La función guarda primero las respuestas y luego redacta (o responde 422 si
      // alguna no alcanza el mínimo).
      await invocarTrimestralIA<{ redaccion: unknown }>({ accion: "redactar", producto_id: pid, periodo, respuestas });
      return pid;
    },
    onSuccess: async (pid) => {
      setIaFaltantes((f) => ({ ...f, [pid]: [] }));
      await cargarGuardadoEnBorrador(pid);
      qc.invalidateQueries({ queryKey: ["tri-insumo", entidadId, periodo] });
      toast.success("Redacción lista: revísala y corrige lo que haga falta");
    },
    onError: (e, pid) => {
      // 422: respuestas insuficientes → mensaje tal cual y se resaltan las preguntas.
      if (e instanceof TrimestralIAError && e.status === 422 && Array.isArray(e.body?.preguntas_faltantes)) {
        const faltan = (e.body.preguntas_faltantes as unknown[]).map(Number).filter((n) => !Number.isNaN(n));
        setIaFaltantes((f) => ({ ...f, [pid]: faltan }));
      }
      toast.error(e instanceof Error ? e.message : "Error al generar la redacción");
      // Si la IA falló, la fila puede haber quedado en "respondido": se refresca.
      qc.invalidateQueries({ queryKey: ["tri-narr", entidadId, periodo] });
    },
  });

  // ===== Filas 172, 174 y 180: flujo de IA del formato nuevo (prompts v4) =====
  // Productos que pasan por la IA: origen 'mensual' y sin corrida previa.
  const iaPendientesPropuesta = useMemo(
    () => productos.filter((p) => p.origen === "mensual" && p.producto_id
      && (iaByPid.get(p.producto_id)?.estado ?? "sin_iniciar") === "sin_iniciar").map((p) => p.producto_id as string),
    [productos, iaByPid],
  );
  // El botón y el aviso amarillo salen con productos pendientes o, si faltan mensuales
  // aprobados, también sin pendientes (con todos los mensuales observados ningún producto
  // tiene origen 'mensual'), salvo que la IA ya haya corrido en algún producto.
  const iaYaCorrio = [...iaByPid.values()].some((v) => v.estado !== "sin_iniciar");
  const mostrarPropuestaIA = iaPendientesPropuesta.length > 0
    || (mesesSinAprobar.length > 0 && !bloqueado && !iaYaCorrio);
  const [confirmPropuestaOpen, setConfirmPropuestaOpen] = useState(false);
  // Bloqueo de cajas antes de la IA (Monitoreo, 30-nov): si la entidad escribe antes de
  // la propuesta, la IA no propone en esa caja y solo corre una vez por producto.
  // Claves "periodo|producto_id". iaFallos: motivo del último fallo de la propuesta;
  // escribirAMano: productos que la entidad desbloqueó en esta sesión tras un fallo.
  const [iaFallos, setIaFallos] = useState<Record<string, string>>({});
  const [escribirAMano, setEscribirAMano] = useState<Record<string, boolean>>({});
  const [confirmManualPid, setConfirmManualPid] = useState<string | null>(null);
  const claveIa = (pid: string) => `${periodo}|${pid}`;
  // Lo mismo para el resumen ejecutivo del informe, por periodo.
  const [resumenFallo, setResumenFallo] = useState<Record<string, string>>({});
  // Producto que puede pasar por la IA, sin propuesta todavía y con sus cinco cajas
  // guardadas vacías: cajas en solo lectura hasta generar la propuesta. Con texto
  // guardado en alguna caja queda editable, como antes. No borra ni mueve nada.
  const cajasEsperanIA = (p: { producto_id: string; origen: OrigenProducto }) => {
    const pid = p.producto_id;
    if (!formatoNuevo || !iaHabilitada || !pid || p.origen !== "mensual") return false;
    if ((iaByPid.get(pid)?.estado ?? "sin_iniciar") !== "sin_iniciar") return false;
    if (escribirAMano[claveIa(pid)]) return false;
    const g = guardadoByPid.get(pid);
    return !(["narrativa_ia", ...CAJAS_FORMATO_NUEVO] as const).some((k) => (g?.[k] ?? "").trim() !== "");
  };
  // Fila 170: cuando todos los productos terminaron con la IA, se genera el resumen ejecutivo
  // del informe (una llamada). La función decide si corresponde y nunca escribe sobre texto
  // de la entidad; aquí solo se evita llamar si la caja ya tiene algo escrito.
  // `manual` = la entidad pidió "Volver a intentar": ahí también se muestra el motivo
  // cuando la función responde que no correspondía generarlo.
  const [resumenIaOcupado, setResumenIaOcupado] = useState(false);
  const iaResumenEjecutivo = async (manual = false) => {
    if (resumenEjecutivo.trim() || (resumenGuardado ?? "").trim()) return;
    setResumenIaOcupado(true);
    try {
      const r = await invocarTrimestralIA<{ resumen?: string; omitido?: string }>({ accion: "resumen_ejecutivo", entidad_id: entidadId, periodo });
      if (r?.resumen) {
        setResumenFallo((f) => { const next = { ...f }; delete next[periodo]; return next; });
        await qc.invalidateQueries({ queryKey: ["tri-resumen-ejecutivo", entidadId, periodo] });
        toast.success("Resumen ejecutivo listo");
      } else if (manual && r?.omitido) {
        setResumenFallo((f) => ({ ...f, [periodo]: r.omitido as string }));
      }
    } catch (e) {
      const motivo = e instanceof Error ? e.message : "error";
      // El motivo queda a la vista junto a la caja, con "Volver a intentar".
      setResumenFallo((f) => ({ ...f, [periodo]: motivo }));
      toast.error(`El resumen ejecutivo no se generó: ${motivo}`);
    } finally {
      setResumenIaOcupado(false);
    }
  };
  // Bloqueo del resumen ejecutivo (4-dic-2026, sin "Escribir a mano"): con formato nuevo,
  // IA habilitada y productos que vienen de mensuales, la caja queda en solo lectura hasta
  // que todos esos productos estén en "redactado" y el resumen guardado tenga texto (lo
  // propone la IA). Fuera de ese alcance queda editable, como antes.
  const productosIA = productos.filter((p) => p.origen === "mensual" && !!p.producto_id);
  const productosIATerminados = productosIA.every((p) => iaByPid.get(p.producto_id)?.estado === "redactado");
  const resumenEsperaIA = formatoNuevo && iaHabilitada && !bloqueado && productosIA.length > 0
    && !(productosIATerminados && (resumenGuardado ?? "").trim() !== "");
  // "Volver a intentar": todos los productos terminaron con la IA y el resumen sigue vacío
  // (también después de recargar o tras un fallo).
  const resumenFalloMotivo = resumenFallo[periodo];
  const resumenReintentar = productosIATerminados && !(resumenGuardado ?? "").trim();
  // Momentos 1 y 2: una sola acción para todo el informe (una llamada por producto, a la vez).
  const iaPropuestaMut = useMutation({
    mutationFn: async () => {
      const pids = [...iaPendientesPropuesta];
      // Primero se guarda el borrador: la IA lee lo guardado y no escribe sobre texto de la entidad.
      await saveMut.mutateAsync({ enviar: false });
      const res = await Promise.allSettled(
        pids.map((pid) => invocarTrimestralIA<unknown>({ accion: "propuesta", producto_id: pid, periodo })),
      );
      return { pids, res };
    },
    onSuccess: async ({ pids, res }) => {
      for (const pid of pids) await cargarGuardadoEnBorrador(pid);
      qc.invalidateQueries({ queryKey: ["tri-insumo", entidadId, periodo] });
      const fallas = res.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
      // Fallo por producto: queda a la vista en su ficha, con la salida "Escribir a mano".
      setIaFallos((f) => {
        const next = { ...f };
        pids.forEach((pid, i) => {
          const r = res[i];
          if (r.status === "rejected") next[claveIa(pid)] = r.reason instanceof Error ? r.reason.message : "error";
          else delete next[claveIa(pid)];
        });
        return next;
      });
      if (fallas.length) {
        const motivo = fallas[0].reason instanceof Error ? fallas[0].reason.message : "error";
        toast.error(`La propuesta no se generó en ${fallas.length} de ${pids.length} productos: ${motivo}`);
      } else {
        toast.success("Propuesta de redacción lista");
        await iaResumenEjecutivo();
      }
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Error al generar la propuesta");
      qc.invalidateQueries({ queryKey: ["tri-narr", entidadId, periodo] });
    },
  });
  // Momentos 4 y 5: incorporación por producto, una sola vez.
  const iaIncorporarMut = useMutation({
    mutationFn: async (pid: string) => {
      const preguntas = iaByPid.get(pid)?.preguntas ?? [];
      const local = respDrafts[pid] ?? {};
      const respuestas: Record<string, string> = {};
      preguntas.forEach((q) => { respuestas[String(q.numero)] = (local[String(q.numero)] ?? "").slice(0, IA_MAX_RESPUESTA); });
      await invocarTrimestralIA<unknown>({ accion: "incorporar", producto_id: pid, periodo, respuestas });
      return pid;
    },
    onSuccess: async (pid) => {
      setIaFaltantes((f) => ({ ...f, [pid]: [] }));
      await cargarGuardadoEnBorrador(pid);
      qc.invalidateQueries({ queryKey: ["tri-insumo", entidadId, periodo] });
      toast.success("Información incorporada");
      await iaResumenEjecutivo();
    },
    onError: (e, pid) => {
      if (e instanceof TrimestralIAError && e.status === 422 && Array.isArray(e.body?.preguntas_faltantes)) {
        const faltan = (e.body.preguntas_faltantes as unknown[]).map(Number).filter((n) => !Number.isNaN(n));
        setIaFaltantes((f) => ({ ...f, [pid]: faltan }));
      }
      toast.error(e instanceof Error ? e.message : "Error al incorporar la información");
      qc.invalidateQueries({ queryKey: ["tri-narr", entidadId, periodo] });
    },
  });
  const iaOcupado = iaPreguntasMut.isPending || iaRedactarMut.isPending || iaPropuestaMut.isPending || iaIncorporarMut.isPending;


  // MEL-TRIM-01: datos del Word en el formato de Monitoreo (por resultado y
  // producto). Solo arma lo que la pantalla ya leyó; no consulta nada nuevo
  // salvo las filas por actividad de v_avance_ejecucion (Tabla 2).
  function datosInforme(): InformeTrimestralTecnico {
    const cmpCod = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });
    // Financiero por actividad: producto|actividad → filas (una por fuente).
    const finPorAct = new Map<string, AvanceRow[]>();
    avanceActividades.forEach((r) => {
      if (!r.producto || !r.actividad) return;
      const k = `${r.producto}|${r.actividad}`;
      const arr = finPorAct.get(k) ?? [];
      arr.push(r); finPorAct.set(k, arr);
    });
    const resultadoNombre = (codigo: string) =>
      resultadoDescByCodigo.get(codigo)
      ?? (tecRows as Array<{ resultado: string | null; resultado_desc: string | null }>).find((t) => t.resultado === codigo)?.resultado_desc
      ?? "";

    // Productos de conocimiento del trimestre agrupados por resultado.
    const actProd = new Map(actividades.map((a) => [a.id, a.producto_id] as [string, string]));
    const pcPorResultado = new Map<string, ProductoConocimiento[]>();
    pcTrimestre.forEach((pc) => {
      const res = prodMetaById.get(actProd.get(pc.actividad_id) ?? "")?.resultado ?? "";
      if (!res || esCodigoOperativo(res)) return;
      const arr = pcPorResultado.get(res) ?? [];
      arr.push(pc); pcPorResultado.set(res, arr);
    });

    const prodsPorRes = new Map(porResultado);
    const codigosRes = Array.from(new Set([...prodsPorRes.keys(), ...pcPorResultado.keys()])).sort(cmpCod);

    const resultados: ResultadoInforme[] = codigosRes.map((codigo) => ({
      codigo,
      descripcion: resultadoNombre(codigo),
      productos: (prodsPorRes.get(codigo) ?? []).map((p) => {
        const n = getNarr(p.producto_id);
        const acts = actividades
          .filter((a) => a.producto_id === p.producto_id && !esCodigoOperativo(a.codigo))
          .sort((a, b) => cmpCod(a.codigo ?? "", b.codigo ?? ""));
        return {
          codigo: p.producto,
          descripcion: p.producto_desc,
          origen: p.origen,
          resumen_actividades: n.narrativa_ia ?? "",
          logros: n.logros ?? "",
          dificultades: n.dificultades ?? "",
          medidas_correctivas: n.medidas_correctivas ?? "",
          actividades: acts.map((a) => {
            // Físico: mismo criterio que la pantalla (vista trimestral; si no trae
            // fila, acumulado al cierre del trimestre ÷ meta de la actividad).
            const tec = tecPorActividad.get(a.id);
            const meta = tec?.meta_total ?? a.meta_total ?? null;
            const avance = tec?.acumulado ?? acumByAct.get(a.id) ?? 0;
            const pct = tec?.pct_cumplimiento != null
              ? topePct(tec.pct_cumplimiento)
              : meta && Number(meta) > 0 ? topePct((Number(avance) / Number(meta)) * 100) : null;
            const filas = finPorAct.get(`${p.producto}|${a.codigo ?? ""}`) ?? [];
            const fuentes = FUENTE_ORDEN.flatMap((f) => {
              const deF = filas.filter((r) => r.fuente === f);
              if (!deF.length) return [];
              const agg = aggregateRows(deF, f as Fuente);
              if (agg.ppto_vigente_usd === 0 && agg.avance_acumulado_usd === 0) return [];
              return [{
                fuente: FUENTE_LABEL[f] ?? f,
                vigente_usd: agg.ppto_vigente_usd,
                avance_usd: agg.avance_acumulado_usd,
                pct_avance: topePctFinanciero(agg.pct_avance),
              }];
            });
            return {
              codigo: a.codigo ?? "", descripcion: a.descripcion,
              meta, unidad: tec?.unidad_medida ?? a.unidad_medida, avance, pct_fisico: pct, fuentes,
            };
          }),
        };
      }),
      conocimiento: (pcPorResultado.get(codigo) ?? [])
        .sort((a, b) => cmpCod(actById.get(a.actividad_id)?.codigo ?? "", actById.get(b.actividad_id)?.codigo ?? ""))
        .map((pc) => ({
          clasificacion: pc.clasificacion,
          actividad: actById.get(pc.actividad_id)?.codigo ?? null,
          nombre: pc.nombre,
          resumen_breve: pc.resumen_breve?.trim() || null,
          estado: pc.estado,
          contribucion_principal: pc.contribucion_principal,
          fecha_culminacion: pc.fecha_culminacion ? formatFechaNumerica(pc.fecha_culminacion) : null,
          url: pc.url?.trim() || PC_ENLACE_PENDIENTE,
          publicable: pc.publicable,
          canal_publicacion: pc.canal_publicacion,
          observaciones: pc.observaciones,
        })),
    }));

    const cantidad = (c: number | null, unidad: string | null | undefined) =>
      `${Number(c ?? 0).toLocaleString("es-PE")}${unidad ? " " + unidad : ""}`;
    return {
      entidadNombre: entidad?.nombre ?? "",
      mecanismo: (entidad?.mecanismo as string | null | undefined) ?? null,
      periodo,
      periodoLegible: trimestreLegible(periodo),
      resumenEjecutivo: resumenEjecutivo.trim(),
      estadoMensuales: months.map((m) => {
        const [y, mo] = m.split("-");
        const e = estadoMensualDe(m);
        return `${MESES_LARGOS[Number(mo) - 1]} ${y}: ${ESTADO_LABEL[e] ?? e}`;
      }).join(" · "),
      resultados,
      cobertura: cobSaved.map((r) => {
        const meta = cobTipoById.get(r.tipo_cobertura_id);
        return { tipo: meta?.nombre ?? "—", cantidad: cantidad(r.cantidad, meta?.unidad), detalle: r.detalle ?? "—" };
      }),
      innovacion: innovSaved.map((r) => {
        const meta = innovTipoById.get(r.tipo_innovacion_id);
        return { tipo: meta?.nombre ?? "—", cantidad: cantidad(r.cantidad, meta?.unidad), estado: r.estado ?? "—", detalle: r.detalle ?? "—" };
      }),
    };
  }

  async function descargarWord() {
    const docx = await import("docx");
    const bloques = armarBloquesTrimestralTecnico(docx, datosInforme());
    if (onWordBloques) { onWordBloques(bloques); return; }
    // Letra grande y espaciada (Luva, 9-nov), igual que el consolidado de MEL.
    const doc = new docx.Document({
      styles: estilosInformeLegible(),
      sections: [{ properties: seccionInformeLegible(docx), children: bloques }],
    });
    const blob = await demoDocxBlob(await docx.Packer.toBlob(doc));
    if (onWordBlob) { onWordBlob(blob); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `trimestral-${entidad?.nombre ?? "entidad"}-${periodo}.docx`;
    a.click(); URL.revokeObjectURL(url);
  }

  // Fila 189: Excel del informe trimestral técnico. Todo se consulta al hacer
  // clic (lib/informe-trimestral-tecnico-excel); una sola descarga a la vez.
  const [descargandoExcel, setDescargandoExcel] = useState(false);
  async function descargarExcel() {
    if (descargandoExcel) return;
    setDescargandoExcel(true);
    try {
      const { descargarInformeTrimestralTecnico } = await import("@/lib/informe-trimestral-tecnico-excel");
      await descargarInformeTrimestralTecnico({ entidadId, periodo });
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el Excel del informe trimestral. Vuelve a intentarlo.");
    } finally {
      setDescargandoExcel(false);
    }
  }

  // Descarga directa del Word técnico (tablero de Dirección): el panel se monta
  // oculto y genera el mismo Word que el botón "Descargar Word" cuando ya no
  // queda ninguna consulta en curso. Se dispara una sola vez.
  const consultasEnCurso = useIsFetching();
  const autoDescargaHecha = useRef(false);
  useEffect(() => {
    if (!autoDescargarWord || autoDescargaHecha.current) return;
    if (!entidad || consultasEnCurso > 0) return;
    autoDescargaHecha.current = true;
    descargarWord()
      .then(() => onAutoDescarga?.(true))
      .catch((e) => {
        console.error(e);
        onAutoDescarga?.(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDescargarWord, entidad, consultasEnCurso]);

  return (
    <div className="space-y-4">
      {/* REC-03: banner de observación del trimestral TÉCNICO, prominente e
          independiente del período. Lista los trimestrales devueltos, con el
          comentario del revisor y un salto al trimestre a corregir. */}
      {canEdit && observados.map(({ o, track }) => (
        <AlertaObservacion
          key={`${track}-${o.periodo}`}
          titulo={`Tu informe trimestral ${track === "Financiero" ? "financiero" : "técnico"} de ${formatPeriodo("trimestral", o.periodo)} fue observado`}
          etiqueta={seccionPorCab.get(o.id) ? (
            <Badge variant="outline" className="border-red-600 text-red-900">
              Sección: {seccionPorCab.get(o.id)}
            </Badge>
          ) : undefined}
          revisor={o.aprobador_nombre}
          fecha={o.fecha_decision ? formatFechaNumerica(o.fecha_decision) : null}
          comentario={o.comentarios_decision}
          // Solo navega al trimestre observado (que queda editable porque
          // 'observado' desbloquea). NUNCA envía: el envío es la acción
          // explícita y separada "Enviar".
          accion={o.periodo !== periodo
            ? { texto: `Ir a ${formatPeriodo("trimestral", o.periodo)} para corregir`, onClick: () => setPeriodo(o.periodo) }
            : undefined}
        />
      ))}

      {/* REC-03: estado de las DOS rutas a la vista — así la entidad sabe qué
          envió, qué falta, qué está en revisión u observado. Se llenan y envían
          por separado (Técnico en su pestaña, Financiero en la suya). */}
      <div className="space-y-1.5 rounded-md border border-foreground/20 bg-background px-4 py-3 text-base text-foreground">
        {trimestresFranja.map((q) => {
          const e = estadosDeTrimestre(q);
          return (
            <div key={q} className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <span className="font-semibold">Estado de {q}:</span>
              <span>Informe Técnico:{" "}
                <span className={cn("px-2 py-0.5 rounded text-sm font-semibold", estadoFranjaClasses(e.tec))}>{ESTADO_LABEL[e.tec]}</span>
              </span>
              <span>Informe Financiero:{" "}
                <span className={cn("px-2 py-0.5 rounded text-sm font-semibold", estadoFranjaClasses(e.fin))}>{ESTADO_LABEL[e.fin]}</span>
              </span>
            </div>
          );
        })}
      </div>

      {/* Fila 139 (Hoja 3, "INMOVILIZAR"): título, texto, pestañas y botones quedan
          fijos al desplazarse. La franja de estado y el aviso de observación van
          antes, en el flujo normal, así la cabecera nunca los tapa (mismo criterio
          que el mensual, pedido 121). */}
      <Tabs value={tab} onValueChange={setTab} className="w-full">
      <CabeceraFija huecoClassName="" className="space-y-2 py-2" margenFijo={16}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Informe trimestral</h1>
          <p className="text-sm text-muted-foreground max-w-3xl">
            El informe trimestral da cuenta del avance físico y financiero a nivel de producto.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn("text-xs px-2 py-1 rounded-md", estadoClasses(estado))}>
            {ESTADO_LABEL[estado]}
          </span>
          {(gobernanza?.enviado_at ?? enviadoAt) && (
            <span className="text-xs text-muted-foreground">
              Enviado: {formatFechaHora((gobernanza?.enviado_at ?? enviadoAt) as string)}
            </span>
          )}
          <Select value={periodo} onValueChange={setPeriodo}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {quarters.map((q) => <SelectItem key={q} value={q}>{q}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

        <TabsList>
          <TabsTrigger value="tecnico">Informe Técnico</TabsTrigger>
          <TabsTrigger value="financiero">Informe Financiero</TabsTrigger>
          {/* ASESORA-16NOV fila 82: se retira "Consolidados para Aprobación". */}
        </TabsList>
      {tab === "tecnico" && (
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <>
            <Button onClick={() => saveMut.mutate({ enviar: false })} disabled={bloqueado || saveMut.isPending || !formatoListo} variant="outline" size="sm">
              <Save className="h-4 w-4 mr-1.5" /> Guardar borrador
            </Button>
            <Button onClick={() => saveMut.mutate({ enviar: true })} disabled={bloqueado || saveMut.isPending || !formatoListo || productos.length === 0} size="sm">
              <Send className="h-4 w-4 mr-1.5" /> Enviar técnico
            </Button>
            {/* Fila 182: en formato nuevo no se añaden fichas manuales (las ya
                guardadas se conservan y se ven). */}
            {!formatoNuevo && (
            <Button onClick={() => { setFichaProdId(""); setOpenFicha(true); }} disabled={bloqueado || !formatoListo} variant="outline" size="sm">
              <Plus className="h-4 w-4 mr-1.5" /> Añadir ficha de producto
            </Button>
            )}
          </>
        )}
        {/* Una sola descarga del técnico: el Excel (fila 189). El Word del formato
            anterior ya no tiene botón; descargarWord sigue para la descarga masiva
            del administrador y el consolidado de MEL (autoDescargarWord). */}
        <Button onClick={descargarExcel} disabled={descargandoExcel} variant="outline" size="sm">
          <Download className="h-4 w-4 mr-1.5" /> {descargandoExcel ? "Generando Excel…" : "Descargar informe trimestral (Excel)"}
        </Button>
        {/* Fila 172: botón de la propuesta con IA, en la fila de botones y en color contrastante. */}
        {canEdit && iaHabilitada && mostrarPropuestaIA && (
          mesesSinAprobar.length > 0 ? (
            // Faltan mensuales aprobados: botón gris; el <span> recibe el hover porque
            // el botón deshabilitado no dispara eventos de mouse.
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex cursor-not-allowed rounded-md">
                    <Button size="sm" disabled
                      className="border border-border bg-muted text-muted-foreground disabled:opacity-100">
                      Propuesta de redacción IA
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-sm whitespace-normal">
                  Todos tus informes mensuales del trimestre deben estar aprobados para iniciar la propuesta de redacción con IA. Falta aprobar: {mesesSinAprobarTexto}.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <Button onClick={() => setConfirmPropuestaOpen(true)} size="sm"
              disabled={bloqueado || iaOcupado || saveMut.isPending}
              className="bg-violet-600 text-white hover:bg-violet-700">
              {iaPropuestaMut.isPending ? "Generando…" : "Propuesta de redacción IA"}
            </Button>
          )
        )}
      </div>
      )}
      {tab === "tecnico" && canEdit && iaHabilitada && mostrarPropuestaIA && mesesSinAprobar.length > 0 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          La propuesta de redacción IA se habilita cuando los tres informes mensuales del trimestre están aprobados. Falta aprobar:{" "}
          {mesesSinAprobarTexto}.
        </p>
      )}
      {tab === "tecnico" && canEdit && iaHabilitada && iaPendientesPropuesta.length > 0 && (
        <p className="text-xs text-muted-foreground">
          La propuesta se basa en los informes mensuales que componen este trimestre y requiere tu revisión y ajuste antes del envío del informe trimestral técnico.
          {" "}Una vez generada la propuesta de redacción con IA, solo será posible añadir información o ajustar de manera manual.
        </p>
      )}
      <AlertDialog open={confirmPropuestaOpen} onOpenChange={setConfirmPropuestaOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Propuesta de redacción IA</AlertDialogTitle>
            <AlertDialogDescription>
              Este proceso solo se puede ejecutar una vez, antes de empezar la edición manual. Revisa que tus informes mensuales del trimestre estén completos y redactados de la mejor forma. ¿Confirmas?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <Button onClick={() => { setConfirmPropuestaOpen(false); iaPropuestaMut.mutate(); }}>Sí</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!confirmManualPid} onOpenChange={(o) => { if (!o) setConfirmManualPid(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Escribir a mano</AlertDialogTitle>
            <AlertDialogDescription>
              Si escribes a mano, la propuesta de redacción IA de este producto ya no podrá llenar las cajas que tengan texto. ¿Continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <Button onClick={() => {
              if (confirmManualPid) setEscribirAMano((m) => ({ ...m, [claveIa(confirmManualPid)]: true }));
              setConfirmManualPid(null);
            }}>Sí</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {tab === "financiero" && (
        <>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => setConfirmFinOpen(true)}
                disabled={bloqueadoFin || enviarFinMut.isPending}
                size="sm"
              >
                <Send className="h-4 w-4 mr-1.5" /> Enviar financiero a validación
              </Button>
              <span className="text-xs text-muted-foreground">
                {estadoFin === "enviado" || estadoFin === "en_revision"
                  ? "Financiero en revisión. La edición está bloqueada."
                  : estadoFin === "aprobado"
                  ? "Financiero aprobado."
                  : estadoFin === "observado"
                  ? "Financiero observado: corrige y vuelve a enviar."
                  : "Se envía por separado del técnico (lo llena otra persona)."}
              </span>
              <AlertDialog
                open={confirmFinOpen}
                onOpenChange={(o) => { if (!enviarFinMut.isPending) setConfirmFinOpen(o); }}
              >
                <AlertDialogContent className="max-w-xl">
                  <AlertDialogHeader>
                    <AlertDialogTitle className="text-2xl leading-tight">
                      Vas a enviar el financiero del <span className="font-bold">{periodo}</span>
                    </AlertDialogTitle>
                    <AlertDialogDescription className="text-base">
                      {trimestreLegible(periodo)}
                    </AlertDialogDescription>
                  </AlertDialogHeader>

                  <div className="space-y-3 text-sm">
                    <div className="rounded-md border bg-muted/40 p-3">
                      {conteoFinQ.isLoading ? (
                        <span className="text-muted-foreground">Contando registros del trimestre…</span>
                      ) : conteoFinQ.isError ? (
                        <span className="text-muted-foreground">No se pudo contar los registros de este trimestre.</span>
                      ) : conteoFinQ.data ? (
                        <ul className="space-y-1">
                          <li><span className="font-semibold">{conteoFinQ.data.comprobantes}</span> comprobante{conteoFinQ.data.comprobantes === 1 ? "" : "s"}</li>
                          <li><span className="font-semibold">{conteoFinQ.data.cnm}</span> valorizaci{conteoFinQ.data.cnm === 1 ? "ón" : "ones"} CNM</li>
                        </ul>
                      ) : null}
                    </div>

                    {periodo !== periodoEsperadoFin && (
                      <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
                        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                        <span>
                          Normalmente se envía el trimestre anterior ({periodoEsperadoFin}). Revisa que este sea el trimestre que quieres enviar.
                        </span>
                      </div>
                    )}

                    {finSinRegistros && (
                      <div className="flex gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-red-900">
                        <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                        <span className="font-medium">
                          Este trimestre no tiene registros. Si lo envías, quedará cerrado sin información.
                        </span>
                      </div>
                    )}

                    <p className="text-muted-foreground">
                      Después de enviarlo no podrás registrar, editar ni eliminar en este trimestre, salvo que lo devuelvan con observaciones.
                    </p>
                  </div>

                  <AlertDialogFooter>
                    <AlertDialogCancel autoFocus disabled={enviarFinMut.isPending}>Cancelar</AlertDialogCancel>
                    {/* Botón normal (no AlertDialogAction) para que el diálogo quede
                        abierto y deshabilitado mientras envía; se cierra en onSuccess. */}
                    <Button
                      onClick={() => enviarFinMut.mutate()}
                      disabled={enviarFinMut.isPending || conteoFinQ.isLoading}
                      variant={finSinRegistros ? "destructive" : "default"}
                    >
                      {enviarFinMut.isPending
                        ? "Enviando…"
                        : finSinRegistros
                        ? "Enviar sin registros"
                        : `Sí, enviar ${periodo}`}
                    </Button>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </>
      )}
      </CabeceraFija>

        <TabsContent value="tecnico" className="space-y-4 mt-4">
      {/* TRIM-TEC-02: estado del mensual de cada mes del trimestre. */}
      <div className="rounded-md border bg-muted/30 px-3 py-2 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-medium text-muted-foreground">Reportes mensuales del trimestre:</span>
          {months.map((m) => {
            const e = estadoMensualDe(m);
            const [y, mo] = m.split("-");
            return (
              <span key={m} className="flex items-center gap-1.5">
                <span className="capitalize">{MESES_LARGOS[Number(mo) - 1]} {y}</span>
                <span className={cn("px-2 py-0.5 rounded text-xs", estadoClasses(e))}>{ESTADO_LABEL[e] ?? e}</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* TRIM-TEC-04: alta de ficha manual para un producto sin reporte mensual en
          el trimestre. Se guarda con "Guardar borrador" (al menos un campo con texto). */}
      <Dialog open={openFicha && !formatoNuevo} onOpenChange={setOpenFicha}>
        <DialogContent>
          <DialogHeader><DialogTitle>Añadir ficha de producto</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Para productos sin reporte mensual enviado en el trimestre. La ficha lleva los cuatro campos del
              producto y se guarda cuando al menos uno tiene texto.
            </p>
            <Select value={fichaProdId} onValueChange={setFichaProdId}>
              <SelectTrigger><SelectValue placeholder="Elige un producto" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {candidatosFicha.length === 0 && (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">Todos los productos ya están en el trimestre.</div>
                )}
                {candidatosFicha.map((pc) => (
                  <SelectItem key={pc.id} value={pc.id}>
                    {pc.codigo} — {(pc.descripcion ?? "").slice(0, 60)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => setOpenFicha(false)}>Cancelar</Button>
              <Button size="sm" disabled={!fichaProdId}
                onClick={() => {
                  setFichasNuevas((prev) => (prev.includes(fichaProdId) ? prev : [...prev, fichaProdId]));
                  setExpanded((st) => ({ ...st, [prodMetaById.get(fichaProdId)?.codigo ?? ""]: true }));
                  setFichaFoco(fichaProdId);
                  setOpenFicha(false);
                }}>
                Añadir
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* TRIM-TEC-11b: confirmación para quitar una ficha manual ya guardada. */}
      <AlertDialog open={!!fichaAQuitar} onOpenChange={(o) => { if (!o && !quitarFichaMut.isPending) setFichaAQuitar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Quitar la ficha de {fichaAQuitar?.producto}? Se borra lo escrito.</AlertDialogTitle>
            <AlertDialogDescription>
              {formatoNuevo
                ? "Se vacían logros, oportunidades, dificultades y medidas adoptadas de esta ficha."
                : "Se vacían logros, dificultades, medidas correctivas y actividades del próximo trimestre de esta ficha."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={quitarFichaMut.isPending}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={quitarFichaMut.isPending}
              onClick={() => fichaAQuitar && quitarFichaMut.mutate(fichaAQuitar.producto_id)}>
              {quitarFichaMut.isPending ? "Quitando…" : "Quitar ficha"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Fila 170: resumen ejecutivo, antes de los productos agrupados por
          resultado. Se guarda con "Guardar borrador" y es obligatorio para enviar.
          En solo lectura (revisores, o técnico ya enviado) se muestra como texto. */}
      <Card>
        <CardHeader className="pb-2">
          <div className="font-semibold text-sm">Resumen ejecutivo</div>
          {/* Resumen por resultado (4-dic-2026): etiqueta roja solo cuando la caja es editable. */}
          {!bloqueado && !resumenEsperaIA && (
            <div className="text-xs font-semibold text-destructive">
              Diferenciado por resultado. Puedes editar este campo, pero no borres el código de resultado que propuso la IA.
            </div>
          )}
        </CardHeader>
        <CardContent>
          {bloqueado ? (
            resumenEjecutivo.trim() ? (
              <div className="text-sm whitespace-pre-wrap">{resumenEjecutivo}</div>
            ) : (
              <div className="text-sm text-muted-foreground">Sin resumen ejecutivo.</div>
            )
          ) : (
            <>
            {resumenEsperaIA && (
              <div className="mb-2 rounded-md border border-violet-200 bg-violet-50/40 px-3 py-2 text-xs text-violet-900 space-y-1">
                <p>El resumen ejecutivo se habilita cuando la IA lo propone, después de terminar todos los productos.</p>
                {resumenFalloMotivo && (
                  <p className="text-red-700">El resumen ejecutivo no se generó: {resumenFalloMotivo}</p>
                )}
                {resumenReintentar && (
                  <p>
                    <button type="button" className="font-medium underline underline-offset-2 disabled:opacity-60"
                      disabled={resumenIaOcupado || iaOcupado} onClick={() => iaResumenEjecutivo(true)}>
                      {resumenIaOcupado ? "Generando…" : "Volver a intentar"}
                    </button>
                  </p>
                )}
              </div>
            )}
            <Textarea rows={8} value={resumenEjecutivo} disabled={resumenEsperaIA}
              onChange={(e) => setResumenEjecutivo(e.target.value)}
              placeholder={"Balance general del trimestre…\n\nR1 · nombre corto: …\n\nR2 · nombre corto: …"} />
            {formatoNuevo && (
              <div className={cn("mt-1 text-right text-[10px]", dentroDeTope(resumenEjecutivo, TOPE_RESUMEN_EJECUTIVO, resumenGuardado) ? "text-muted-foreground" : "text-red-600 font-medium")}>
                {largoTexto(resumenEjecutivo)} / {TOPE_RESUMEN_EJECUTIVO}
              </div>
            )}
            </>
          )}
        </CardContent>
      </Card>

      {formatoQ.isError && (
        <div className="text-sm text-red-700 p-6 border border-red-200 rounded-md text-center">
          No se pudo cargar el formato del informe de este trimestre. Recarga la página.
        </div>
      )}

      {formatoListo && productos.length === 0 && (
        <div className="text-sm text-muted-foreground p-6 border rounded-md text-center">
          No hay productos para este trimestre: ningún mes enviado aporta actividades, no hay actividades programadas en el trimestre y no hay fichas de producto.
        </div>
      )}

      {formatoListo && porResultado.map(([resultado, prods]) => (
        <div key={resultado} className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            {resultado}
            {(() => {
              const desc = resultadoDescByCodigo.get(resultado)
                ?? (tecRows as any[]).find((t) => t.resultado === resultado)?.resultado_desc;
              return desc ? <span className="ml-2 normal-case text-foreground/80 font-normal">— {desc}</span> : null;
            })()}
          </h2>
          {prods.map((p) => {
            const pid = p.producto_id;
            // Fila 181: en formato nuevo los productos abren agrupados.
            const isOpen = expanded[p.producto] ?? !formatoNuevo;
            const insumo = pid ? insumoPorProducto.get(pid) ?? [] : [];
            const esFicha = p.origen === "ficha_manual";
            // Fila 168: programado o ficha manual = sin mensual enviado; no llevan
            // insumo, resumen consolidado ni análisis con IA.
            const sinMensual = p.origen !== "mensual";
            // Ficha añadida en esta sesión que la vista aún no trae (sin texto guardado).
            const esFichaSinGuardar = esFicha && !insumoRows.some((r) => r.producto_id === p.producto_id);
            // TRIM-IA-03: análisis con IA (solo productos de origen 'mensual').
            const ia = !sinMensual && pid ? iaByPid.get(pid) : undefined;
            const iaEstado: IaEstado = ia?.estado ?? "sin_iniciar";
            const iaBloq = !sinMensual && !!pid && iaEnPreguntas(pid);
            // Cajas en solo lectura hasta la primera propuesta de redacción IA.
            const esperaIA = cajasEsperanIA(p);
            const falloIA = pid ? iaFallos[claveIa(pid)] : undefined;
            // Cajas nuevas: trimestre del formato nuevo, o producto que ya pasó por la propuesta con IA.
            const nuevoP = cajasNuevasDe(pid);
            const etq = etiquetasNarr(nuevoP);
            // Físico del producto: vista si existe; si no, rollup en cliente.
            const fisicoProducto = fisicoProductoDe(p);
            const n = pid ? getNarr(pid) : EMPTY_NARR;

            return (
              <Card key={p.producto} id={`tri-prod-${p.producto_id}`}
                className={cn("scroll-mt-4 transition-shadow duration-500", fichaResaltada === p.producto_id && "ring-2 ring-amber-400 shadow-lg")}>
                <CardHeader className="pb-3">
                  <div className="flex items-start gap-2">
                    <button onClick={() => setExpanded((s) => ({ ...s, [p.producto]: !isOpen }))}
                      className="mt-0.5 text-muted-foreground hover:text-foreground" aria-label="toggle">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{p.producto}</span>
                        {esFicha && (
                          <Badge variant="outline" className="border-amber-400 text-amber-800">Sin reporte mensual en el trimestre</Badge>
                        )}
                        {p.origen === "programado" && (
                          <Badge variant="outline" className="border-sky-400 text-sky-800">Programado en el trimestre, sin reporte mensual enviado</Badge>
                        )}
                        {/* Fila 180, momento 6: aviso cuando las preguntas del producto ya están respondidas. */}
                        {nuevoP && !sinMensual && (ia?.preguntas.length ?? 0) > 0 && (
                          iaEstado === "redactado"
                          || (ia?.preguntas ?? []).every((q) => ((pid ? respDrafts[pid] : undefined)?.[String(q.numero)] ?? "").trim().length >= IA_MIN_RESPUESTA)
                        ) && (
                          <Badge variant="outline" className="border-emerald-400 text-emerald-800">Preguntas respondidas</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">{p.producto_desc}</div>
                    </div>
                    {esFicha && !bloqueado && (
                      <Button type="button" variant="ghost" size="sm" disabled={quitarFichaMut.isPending}
                        onClick={() => {
                          if (esFichaSinGuardar) {
                            // Aún no guardada: se quita solo de la pantalla.
                            setFichasNuevas((prev) => prev.filter((x) => x !== p.producto_id));
                            setDrafts((d) => { const next = { ...d }; delete next[p.producto_id]; return next; });
                          } else {
                            setFichaAQuitar({ producto_id: p.producto_id, producto: p.producto });
                          }
                        }}>
                        <Trash2 className="h-4 w-4 mr-1 text-red-500" /> Quitar ficha
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 pl-6">
                    <div className={cn("text-xs px-2 py-1 rounded-md border", semaforoCls(fisicoProducto.sem))}>
                      <span className="font-medium">Físico:</span>{" "}
                      {fisicoProducto.sem ? [semaforoLabel(fisicoProducto.sem), fmtPct(fisicoProducto.pct)].filter(Boolean).join(" · ") : "Sin reporte"}
                    </div>
                  </div>
                </CardHeader>
                {isOpen && (
                  <CardContent className="space-y-4">
                    {/* La ficha manual y el producto programado (fila 168) no tienen
                        insumo mensual ni "Resumen consolidado": llevan solo los cuatro
                        campos (TRIM-TEC-04). */}
                    {!sinMensual && (
                    <>
                    {/* (a) TRIM-TEC-03: insumo — actividades con registro en los meses
                        enviados del trimestre. Solo lectura. "agrupar" (no "colapsar"). */}
                    <div className="rounded-md border border-sky-200 bg-sky-50/40">
                      <button
                        onClick={() => setRefExpanded((s) => ({ ...s, [p.producto]: !(s[p.producto] ?? false) }))}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-sky-900"
                      >
                        {(refExpanded[p.producto] ?? false) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        Insumo — actividades con registro en los meses enviados ({insumo.length}) · agrupar / expandir
                      </button>
                      {(refExpanded[p.producto] ?? false) && (
                        <div className="px-3 pb-3 space-y-3">
                          {insumo.length === 0 && (
                            <div className="text-sm text-muted-foreground">Sin actividades con registro en los meses enviados del trimestre.</div>
                          )}
                          {insumo.map(({ act, meses }) => {
                            const tec = tecPorActividad.get(act.id);
                            const meta = tec?.meta_total ?? act.meta_total;
                            const acum = tec?.acumulado ?? acumByAct.get(act.id) ?? 0;
                            const pct = topePct(tec?.pct_cumplimiento ?? (Number(meta ?? 0) > 0 ? (acum / Number(meta)) * 100 : null));
                            const sem = tec?.semaforo_actividad ?? semaforoFisico(pct);
                            return (
                              <div key={act.id} className="text-sm border-l-2 border-sky-300 pl-3 space-y-1.5">
                                <div className="font-medium">
                                  {act.codigo} — {act.descripcion}
                                </div>
                                <div className="flex flex-wrap gap-x-3 gap-y-1 text-foreground/80">
                                  <span>Unidad: {tec?.unidad_medida ?? act.unidad_medida ?? "—"}</span>
                                  <span>Meta: {meta ?? "—"}</span>
                                  <span>Acum: {acum}</span>
                                  <span className={cn("px-1.5 rounded", semaforoCls(sem))}>
                                    {[fmtPct(pct), semaforoLabel(sem)].filter(Boolean).join(" · ")}
                                  </span>
                                </div>
                                <div className="space-y-1 pt-1">
                                  {/* Fila 153: todos los campos de la ficha del mensual por
                                      actividad, con sus mismas etiquetas. Solo lectura. */}
                                  {meses.map((m) => {
                                    const [y, mo] = m.periodo.split("-");
                                    const pcs = pcTrimestre.filter((pc) => pc.actividad_id === act.id && pc.periodo_registro === m.periodo);
                                    const campos: Array<[string, string | null | undefined]> = [
                                      ["Ejecutado en el mes", String(m.ejecutado ?? 0)],
                                      ["Descripción del avance", m.descripcion_avance],
                                      ["Oportunidades identificadas", m.oportunidades],
                                      ["Dificultades encontradas", m.dificultades],
                                      ["Medidas adoptadas ante las dificultades encontradas", m.medidas_correctivas],
                                      ["Productos de conocimiento generados", pcs.map((pc) => pc.nombre).join("; ")],
                                    ];
                                    return (
                                      <div key={m.periodo} className="text-sm space-y-0.5 rounded border border-sky-200 bg-background/70 px-2 py-1.5">
                                        <div className="font-semibold capitalize">{MESES_LARGOS[Number(mo) - 1]} {y}</div>
                                        {campos.map(([etiqueta, valor]) => (
                                          <div key={etiqueta}>
                                            <span className="font-medium">{etiqueta}:</span>{" "}
                                            <span className="whitespace-pre-wrap text-foreground/80">{(valor ?? "").trim() || "—"}</span>
                                          </div>
                                        ))}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {esperaIA && canEdit && !bloqueado && (
                      <div className="rounded-md border border-violet-200 bg-violet-50/40 px-3 py-2 text-xs text-violet-900 space-y-1">
                        <p>Estas cajas se habilitan después de generar la propuesta de redacción IA.</p>
                        {falloIA && (
                          <p className="text-red-700">
                            La propuesta de redacción IA no se generó en este producto: {falloIA}. Puedes volver a intentarlo con el botón «Propuesta de redacción IA» o{" "}
                            <button type="button" className="font-medium underline underline-offset-2"
                              onClick={() => setConfirmManualPid(pid)}>
                              Escribir a mano
                            </button>.
                          </p>
                        )}
                      </div>
                    )}
                    {/* (c) Resumen consolidado del trimestre (narrativa_ia); lo prellena la IA (TRIM-IA-04) */}
                    <div>
                      {/* Fila 178: ayuda encima del título (formato nuevo). */}
                      {nuevoP && (
                        <p className="text-[11px] text-muted-foreground mb-1">
                          Completar a nivel de producto, consolidando los logros, dificultades y medidas correctivas de las actividades que lo componen.
                        </p>
                      )}
                      <label className={cn("text-xs font-semibold", nuevoP && "block mb-1")}>Resumen consolidado del trimestre</label>
                      {/* Fila 179: en formato nuevo no va la nota del prellenado con IA. */}
                      {!nuevoP && (
                      <p className="text-[11px] text-muted-foreground mb-1">
                        Lo prellena el análisis con IA; revísalo y complétalo.
                      </p>
                      )}
                      <Textarea rows={5} disabled={bloqueado || !pid || iaBloq || esperaIA} value={n.narrativa_ia}
                        onChange={(e) => pid && setNarr(pid, { narrativa_ia: e.target.value })} />
                    </div>
                    </>
                    )}

                    {/* (d) Narrativa estructurada por producto. Filas 175 y 176 (formato
                        nuevo): Principales logros | Oportunidades identificadas; Dificultades
                        o cuellos de botella | Medidas adoptadas; sin próximo trimestre. */}
                    {nuevoP ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      {CAJAS_FORMATO_NUEVO.map((k) => (
                        <div key={k}>
                          <label className="text-xs font-medium">{etq[k]}</label>
                          {AYUDA_CAJA[k] && <p className="mb-1 text-[11px] text-muted-foreground">{AYUDA_CAJA[k]}</p>}
                          <Textarea rows={4} disabled={bloqueado || !pid || iaBloq || esperaIA} value={n[k]}
                            onChange={(e) => pid && setNarr(pid, { [k]: e.target.value })} />
                          {/* Fila 177: contador; en rojo si no se puede guardar. */}
                          <div className={cn("mt-1 text-right text-[10px]", !pid || cajaDentroDeTope(pid, k, n[k]) ? "text-muted-foreground" : "text-red-600 font-medium")}>
                            {largoTexto(n[k])} / {TOPE_CAJA}
                          </div>
                        </div>
                      ))}
                    </div>
                    ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <label className="text-xs font-medium">Principales logros del trimestre</label>
                        <Textarea rows={4} disabled={bloqueado || !pid || iaBloq} value={n.logros}
                          onChange={(e) => pid && setNarr(pid, { logros: e.target.value })} />
                      </div>
                      <div>
                        <label className="text-xs font-medium">Dificultades y cuellos de botella</label>
                        <Textarea rows={4} disabled={bloqueado || !pid || iaBloq} value={n.dificultades}
                          onChange={(e) => pid && setNarr(pid, { dificultades: e.target.value })} />
                      </div>
                      <div>
                        <label className="text-xs font-medium">Medidas correctivas</label>
                        <Textarea rows={4} disabled={bloqueado || !pid || iaBloq} value={n.medidas_correctivas}
                          onChange={(e) => pid && setNarr(pid, { medidas_correctivas: e.target.value })} />
                      </div>
                      <div>
                        <label className="text-xs font-medium">Actividades programadas próximo trimestre</label>
                        <Textarea rows={4} disabled={bloqueado || !pid || iaBloq} value={n.prox_trimestre}
                          onChange={(e) => pid && setNarr(pid, { prox_trimestre: e.target.value })} />
                      </div>
                    </div>
                    )}

                    {/* (e) TRIM-IA-03: Análisis con IA del producto del marco lógico. Solo
                        origen 'mensual'. La entidad (canEdit) lo corre con el técnico sin
                        enviar u observado; los revisores ven todo en solo lectura. */}
                    {!sinMensual && pid && (() => {
                      const puedeIA = canEdit && !bloqueado;
                      const pendientePreg = iaPreguntasMut.isPending && iaPreguntasMut.variables === pid;
                      const pendienteRed = nuevoP
                        ? iaIncorporarMut.isPending && iaIncorporarMut.variables === pid
                        : iaRedactarMut.isPending && iaRedactarMut.variables === pid;
                      // Avisos de la propuesta mientras se responden las preguntas (formato nuevo).
                      const avisosPropuesta = nuevoP && iaBloq ? ia?.redaccion?.advertencias ?? [] : [];
                      const preguntas = ia?.preguntas ?? [];
                      const resp = respDrafts[pid] ?? {};
                      const red = iaEstado === "redactado" ? ia?.redaccion ?? null : null;
                      // También si quedó "con preguntas" sin lista legible: que no se trabe el producto.
                      const mostrarBoton = IA_FLUJO_ANTERIOR && !nuevoP && iaHabilitada && puedeIA && (
                        iaEstado === "sin_iniciar"
                        || (iaEstado === "redactado" && estado === "observado")
                        || (iaBloq && preguntas.length === 0));
                      const hayAlgo = mostrarBoton || pendientePreg || iaBloq || !!red;
                      if (!hayAlgo) return null;
                      return (
                        <div className="rounded-md border border-violet-200 bg-violet-50/40 p-3 space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-violet-900">{nuevoP ? "Propuesta de redacción IA" : "Análisis con IA"}</span>
                            {(mostrarBoton || pendientePreg) && (
                              <Button type="button" size="sm" variant="outline"
                                disabled={iaOcupado}
                                onClick={() => iaPreguntasMut.mutate(pid)}>
                                {pendientePreg ? "Analizando…" : iaEstado === "redactado" ? "Volver a analizar" : "Análisis con IA"}
                              </Button>
                            )}
                            {pendientePreg && (
                              <span className="text-[11px] text-muted-foreground">Tarda entre 20 y 40 segundos.</span>
                            )}
                          </div>

                          {/* Paso 2: preguntas con su recuadro de respuesta */}
                          {iaBloq && preguntas.length > 0 && (
                            <div className="space-y-3">
                              {nuevoP ? (
                              <>
                              <div className="text-xs font-semibold">Preguntas</div>
                              <p className="text-[11px] text-muted-foreground">{AYUDA_PREGUNTAS}</p>
                              <p className="text-[11px] text-muted-foreground">
                                Se sugiere descargar la propuesta antes de responder las preguntas.
                              </p>
                              </>
                              ) : (
                              <p className="text-[11px] text-muted-foreground">
                                {canEdit
                                  ? "El resumen y los cuatro campos quedan bloqueados hasta generar la redacción. Responde las preguntas; se guardan con \"Guardar borrador\" y al generar la redacción."
                                  : "Preguntas del análisis con IA (la entidad aún no generó la redacción)."}
                              </p>
                              )}
                              {avisosPropuesta.length > 0 && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                                  <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                                    {avisosPropuesta.map((a, i) => <li key={i}>{a}</li>)}
                                  </ul>
                                </div>
                              )}
                              {iaEstado === "respondido" && (
                                <p className="text-[11px] text-amber-800">
                                  La redacción anterior no terminó. Se puede volver a generar con las respuestas ya escritas.
                                </p>
                              )}
                              {preguntas.map((q) => {
                                const k = String(q.numero);
                                const v = resp[k] ?? "";
                                const corta = v.trim().length < IA_MIN_RESPUESTA;
                                const marcada = (iaFaltantes[pid] ?? []).includes(q.numero);
                                return (
                                  <div key={k} className={cn("space-y-1", marcada && "rounded-md border border-red-300 bg-red-50/60 p-2")}>
                                    <div className="text-xs font-semibold">Pregunta {q.numero}</div>
                                    <div className="text-sm">{q.pregunta}</div>
                                    {q.sustento && <div className="text-[11px] text-muted-foreground">{q.sustento}</div>}
                                    <Textarea rows={3} maxLength={IA_MAX_RESPUESTA} value={v}
                                      disabled={!puedeIA || iaOcupado}
                                      placeholder={puedeIA ? "Tu respuesta" : "Sin respuesta"}
                                      onChange={(e) => {
                                        setRespDrafts((r) => ({ ...r, [pid]: { ...(r[pid] ?? {}), [k]: e.target.value.slice(0, IA_MAX_RESPUESTA) } }));
                                        if (marcada) setIaFaltantes((f) => ({ ...f, [pid]: (f[pid] ?? []).filter((x) => x !== q.numero) }));
                                      }} />
                                    {puedeIA && (
                                      <div className="flex justify-between gap-2 text-[10px]">
                                        <span className="text-amber-800">{corta ? "Respuesta obligatoria" : ""}</span>
                                        <span className="text-muted-foreground">{v.length} / {IA_MAX_RESPUESTA}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              {puedeIA && (
                                <div className="flex items-center gap-2">
                                  <Button type="button" size="sm"
                                    disabled={iaOcupado || preguntas.some((q) => (resp[String(q.numero)] ?? "").trim().length < IA_MIN_RESPUESTA)}
                                    onClick={() => (nuevoP ? iaIncorporarMut.mutate(pid) : iaRedactarMut.mutate(pid))}>
                                    {nuevoP
                                      ? (pendienteRed ? "Incorporando…" : "Incorporación de información complementaria")
                                      : (pendienteRed ? "Redactando…" : "Generar redacción")}
                                  </Button>
                                  {pendienteRed && <span className="text-[11px] text-muted-foreground">Tarda entre 20 y 40 segundos.</span>}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Paso 4: advertencias, preguntas/respuestas y fuentes */}
                          {red && (
                            <div className="space-y-2">
                              {red.advertencias.length > 0 && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                                  <div className="text-xs font-semibold mb-1">Revisar antes de enviar</div>
                                  <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                                    {red.advertencias.map((a, i) => <li key={i}>{a}</li>)}
                                  </ul>
                                </div>
                              )}
                              <div className="flex flex-wrap gap-2">
                                <Button type="button" size="sm" variant="outline"
                                  onClick={() => setIaFuentesAbiertas((st) => ({ ...st, [pid]: !st[pid] }))}>
                                  {iaFuentesAbiertas[pid] ? <ChevronDown className="h-3.5 w-3.5 mr-1" /> : <ChevronRight className="h-3.5 w-3.5 mr-1" />}
                                  {iaFuentesAbiertas[pid] ? "Agrupar fuentes" : "Ver fuentes"}
                                </Button>
                                {preguntas.length > 0 && (
                                  <Button type="button" size="sm" variant="outline"
                                    onClick={() => setIaQaAbiertas((st) => ({ ...st, [pid]: !st[pid] }))}>
                                    {iaQaAbiertas[pid] ? <ChevronDown className="h-3.5 w-3.5 mr-1" /> : <ChevronRight className="h-3.5 w-3.5 mr-1" />}
                                    {iaQaAbiertas[pid] ? "Agrupar preguntas y respuestas" : "Mostrar preguntas y respuestas"}
                                  </Button>
                                )}
                              </div>
                              {iaFuentesAbiertas[pid] && (
                                <div className="space-y-2">
                                  {IA_CAMPOS.filter(({ key }) => (nuevoP ? key !== "prox_trimestre" : key !== "oportunidades")).map(({ key, label }) => (
                                    <div key={key}>
                                      <div className="text-xs font-semibold">{(etiquetas as Record<string, string>)[key] ?? label}</div>
                                      {red[key].length === 0 ? (
                                        <div className="text-[11px] text-muted-foreground">—</div>
                                      ) : (
                                        <ul className="space-y-1">
                                          {red[key].map((f, i) => (
                                            <li key={i} className="text-[11px]">
                                              {f.texto}
                                              <span className="text-muted-foreground"> · Fuentes: {f.fuentes.join("; ") || "—"}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {iaQaAbiertas[pid] && (
                                <div className="space-y-2">
                                  {preguntas.map((q) => (
                                    <div key={q.numero} className="text-[11px] space-y-0.5">
                                      <div className="font-semibold">Pregunta {q.numero}</div>
                                      <div>{q.pregunta}</div>
                                      {q.sustento && <div className="text-muted-foreground">{q.sustento}</div>}
                                      <div className="border-l-2 border-violet-300 pl-2">
                                        {(ia?.respuestas[String(q.numero)] ?? "").trim() || <span className="text-muted-foreground">Sin respuesta</span>}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      ))}

      {/* TRIM-TEC-07: financiero por producto × fuente, acumulado a la fecha,
          directo de v_trimestral_financiero_producto. Solo lectura.
          TRIM-TEC-10: va al final, después de los productos, y empieza agrupado. */}
      {/* Luva, 9-nov: oculto, ya no aporta en el técnico (el financiero va en la Tabla 2 por actividad). */}
      {MOSTRAR_FINANCIERO_POR_PRODUCTO && (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold">Financiero por producto · acumulado a la fecha</div>
            <Button type="button" variant="outline" size="sm" onClick={() => setFinAbierto((v) => !v)}>
              {finAbierto ? <ChevronDown className="h-4 w-4 mr-1.5" /> : <ChevronRight className="h-4 w-4 mr-1.5" />}
              {finAbierto ? "Agrupar financiero por producto" : "Mostrar financiero por producto"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Acumulado a la fecha (no solo el trimestre), por fuente, en USD sobre el valor de venta (neto de IGV).
            Avance acumulado = ejecutado + comprometido; saldo = vigente − avance acumulado.
          </p>
        </CardHeader>
        {finAbierto && (
        <CardContent>
          {finApartado.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin datos financieros para esta entidad.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-1.5 pr-3 font-medium">Producto</th>
                    <th className="py-1.5 px-3 font-medium">Fuente</th>
                    <th className="py-1.5 px-3 font-medium text-right">Vigente</th>
                    <th className="py-1.5 px-3 font-medium text-right">Ejecutado</th>
                    <th className="py-1.5 px-3 font-medium text-right">Comprometido</th>
                    <th className="py-1.5 px-3 font-medium text-right">Avance acumulado</th>
                    <th className="py-1.5 px-3 font-medium text-right">Saldo</th>
                    <th className="py-1.5 pl-3 font-medium text-right">% ejecución</th>
                  </tr>
                </thead>
                <tbody>
                  {finApartado.map((f, i) => {
                    const primeraDelProducto = i === 0 || finApartado[i - 1]!.producto_id !== f.producto_id;
                    return (
                      <tr key={`${f.producto_id}-${f.fuente}`} className={cn("align-top", primeraDelProducto && "border-t")}>
                        <td className="py-1.5 pr-3">
                          {primeraDelProducto && (
                            <>
                              <div className="font-medium">{f.producto}</div>
                              {f.producto_desc && <div className="text-muted-foreground">{f.producto_desc}</div>}
                            </>
                          )}
                        </td>
                        <td className="py-1.5 px-3">{FUENTE_LABEL[f.fuente] ?? f.fuente}</td>
                        <td className="py-1.5 px-3 text-right tabular-nums">{fmtUSD(f.vigente_usd)}</td>
                        <td className="py-1.5 px-3 text-right tabular-nums">{fmtUSD(f.ejecutado_usd)}</td>
                        <td className="py-1.5 px-3 text-right tabular-nums">{fmtUSD(f.comprometido_usd)}</td>
                        <td className="py-1.5 px-3 text-right tabular-nums">{fmtUSD(f.avance_acumulado_usd)}</td>
                        <td className="py-1.5 px-3 text-right tabular-nums">{fmtUSD(f.saldo_usd)}</td>
                        <td className="py-1.5 pl-3 text-right tabular-nums">{fmtPct(f.pct_ejecucion)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        )}
      </Card>
      )}

        {/* ============ Productos de conocimiento del trimestre (entidad) ============ */}
        <ProductosConocimientoTrimestre
          entidadId={entidadId}
          actividades={actividades}
          periodo={periodo}
          ultimoMes={months[2]!}
          disabled={bloqueado}
          pcRows={pcTrimestre}
          formatoNuevo={formatoNuevo}
          prodMetaById={prodMetaById}
        />

        {/* ============ Datos de cobertura (trimestre · entidad) ============ */}
        {/* Fila 185: en formato nuevo, cobertura en tres bloques; las filas de la
            tabla vieja del trimestre se muestran de solo lectura. */}
        {formatoListo && formatoNuevo && (
          <TrimestralCoberturaV2
            entidadId={entidadId}
            periodo={periodo}
            canEdit={canEdit}
            bloqueado={bloqueado}
            anteriores={cobSaved.map((r) => {
              const meta = cobTipoById.get(r.tipo_cobertura_id);
              return { id: r.id, tipo: meta?.nombre ?? "—", cantidad: r.cantidad, unidad: meta?.unidad ?? null, detalle: r.detalle };
            })}
          />
        )}
        {formatoListo && !formatoNuevo && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-sm">Datos de cobertura</div>
                <div className="text-xs text-muted-foreground">
                  Captura a nivel de entidad para el trimestre {periodo}. Una fila por tipo (se actualiza si ya existía).
                </div>
              </div>
              {canEdit && (
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" disabled={bloqueado}
                  onClick={() => setCobDraft((p) => [...p, { tipo_cobertura_id: "", cantidad: null, detalle: "" }])}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Agregar fila
                </Button>
                <Button type="button" size="sm" disabled={bloqueado || saveCobMut.isPending}
                  onClick={() => saveCobMut.mutate()}>
                  <Save className="h-3.5 w-3.5 mr-1" /> Guardar cobertura
                </Button>
              </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {cobDraft.length === 0 && (
              <div className="text-xs text-muted-foreground">Sin filas. Agrega una para empezar.</div>
            )}
            {cobDraft.map((row, idx) => {
              const tipo = cobTipos.find((t) => t.id === row.tipo_cobertura_id);
              const unica = tipo?.captura_unica;
              const guardada = cobRowGuardada(row);
              return (
                <div key={idx} className={cn("rounded-md border p-2 space-y-2", guardada ? "" : "bg-amber-50/40")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-full border", badgeGuardado(guardada))}>
                      {guardada ? "Guardado" : "Sin guardar"}
                    </span>
                    <Select value={row.tipo_cobertura_id} disabled={bloqueado}
                      onValueChange={(v) => {
                        const copy = [...cobDraft]; copy[idx] = { ...row, tipo_cobertura_id: v }; setCobDraft(copy);
                      }}>
                      <SelectTrigger className="flex-1 min-w-[260px]"><SelectValue placeholder="Tipo de cobertura" /></SelectTrigger>
                      <SelectContent>
                        {cobTipos.length === 0 && <SelectItem value="_" disabled>Catálogo vacío</SelectItem>}
                        {cobTipos.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.nombre}{t.unidad ? ` (${t.unidad})` : ""}{t.captura_unica ? " · única" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {tipo && (
                      <span title={tipExample(tipo.nombre, "cob")} className="text-muted-foreground">
                        <Info className="h-4 w-4" />
                      </span>
                    )}
                    <Input type="number" className="w-32" placeholder="Cantidad" value={row.cantidad ?? ""} disabled={bloqueado}
                      onChange={(e) => {
                        const v = e.target.value;
                        const copy = [...cobDraft]; copy[idx] = { ...row, cantidad: v === "" ? null : Number(v) }; setCobDraft(copy);
                      }} />
                    {tipo?.unidad && <span className="text-xs text-muted-foreground">{tipo.unidad}</span>}
                    <Button type="button" variant="ghost" size="icon" disabled={bloqueado}
                      onClick={() => setCobDraft(cobDraft.filter((_, i) => i !== idx))}>
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                  {unica && (
                    <div className="text-[11px] text-amber-700 italic">
                      Total de la iniciativa. Se registra una sola vez, se edita si cambia y no se suma entre trimestres.
                    </div>
                  )}
                  <Textarea rows={2} placeholder="Detalle (opcional)" value={row.detalle} disabled={bloqueado}
                    onChange={(e) => {
                      const copy = [...cobDraft]; copy[idx] = { ...row, detalle: e.target.value }; setCobDraft(copy);
                    }} />
                </div>
              );
            })}
            {cobSaved.length > 0 && (
              <div className="pt-2">
                <div className="text-xs font-semibold mb-1">Registrado en este trimestre</div>
                <ul className="text-xs space-y-0.5">
                  {cobSaved.map((r) => {
                    const meta = cobTipoById.get(r.tipo_cobertura_id);
                    return (
                      <li key={r.id}>
                        • {meta?.nombre ?? "—"}: {Number(r.cantidad ?? 0).toLocaleString("es-PE")} {meta?.unidad ?? ""}
                        {r.detalle ? ` — ${r.detalle}` : ""}
                        {meta?.captura_unica ? " · única" : ""}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
        )}

        {/* ============ Innovaciones ============ */}
        {/* Fila 188: en formato nuevo, "Innovaciones y transferencia tecnológica". */}
        {formatoListo && formatoNuevo && (
          <TrimestralInnovacionesV2
            entidadId={entidadId}
            periodo={periodo}
            canEdit={canEdit}
            bloqueado={bloqueado}
            tipos={innovTiposTodos}
          />
        )}
        {formatoListo && !formatoNuevo && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-sm">Innovaciones y capacidades instaladas</div>
                <div className="text-xs text-muted-foreground">
                  Captura a nivel de entidad para el trimestre {periodo}. Una fila por tipo (se actualiza si ya existía).
                </div>
              </div>
              {canEdit && (
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" disabled={bloqueado}
                  onClick={() => setInnovDraft((p) => [...p, { tipo_innovacion_id: "", cantidad: null, estado: "", detalle: "" }])}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Agregar fila
                </Button>
                <Button type="button" size="sm" disabled={bloqueado || saveInnovMut.isPending}
                  onClick={() => saveInnovMut.mutate()}>
                  <Save className="h-3.5 w-3.5 mr-1" /> Guardar innovaciones
                </Button>
              </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {innovDraft.length === 0 && (
              <div className="text-xs text-muted-foreground">Sin filas. Agrega una para empezar.</div>
            )}
            {innovDraft.map((row, idx) => {
              const tipo = innovTiposTodos.find((t) => t.id === row.tipo_innovacion_id);
              const guardada = innovRowGuardada(row);
              return (
                <div key={idx} className={cn("rounded-md border p-2 space-y-2", guardada ? "" : "bg-amber-50/40")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-full border", badgeGuardado(guardada))}>
                      {guardada ? "Guardado" : "Sin guardar"}
                    </span>
                    <Select value={row.tipo_innovacion_id} disabled={bloqueado}
                      onValueChange={(v) => {
                        const copy = [...innovDraft]; copy[idx] = { ...row, tipo_innovacion_id: v }; setInnovDraft(copy);
                      }}>
                      <SelectTrigger className="flex-1 min-w-[260px]"><SelectValue placeholder="Tipo de innovación" /></SelectTrigger>
                      <SelectContent>
                        {innovTipos.length === 0 && <SelectItem value="_" disabled>Catálogo vacío</SelectItem>}
                        {innovTipos.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.nombre}{t.unidad ? ` (${t.unidad})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {tipo && (
                      <span title={tipExample(tipo.nombre, "innov")} className="text-muted-foreground">
                        <Info className="h-4 w-4" />
                      </span>
                    )}
                    <Input type="number" className="w-28" placeholder="Cantidad" value={row.cantidad ?? ""} disabled={bloqueado}
                      onChange={(e) => {
                        const v = e.target.value;
                        const copy = [...innovDraft]; copy[idx] = { ...row, cantidad: v === "" ? null : Number(v) }; setInnovDraft(copy);
                      }} />
                    {tipo?.unidad && <span className="text-xs text-muted-foreground">{tipo.unidad}</span>}
                    <Select value={row.estado} disabled={bloqueado}
                      onValueChange={(v) => {
                        const copy = [...innovDraft]; copy[idx] = { ...row, estado: v }; setInnovDraft(copy);
                      }}>
                      <SelectTrigger className="w-40"><SelectValue placeholder="Estado" /></SelectTrigger>
                      <SelectContent>
                        {INNOV_ESTADOS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Button type="button" variant="ghost" size="icon" disabled={bloqueado}
                      onClick={() => setInnovDraft(innovDraft.filter((_, i) => i !== idx))}>
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                  <Textarea rows={2} placeholder="Detalle (opcional)" value={row.detalle} disabled={bloqueado}
                    onChange={(e) => {
                      const copy = [...innovDraft]; copy[idx] = { ...row, detalle: e.target.value }; setInnovDraft(copy);
                    }} />
                </div>
              );
            })}
            {innovSaved.length > 0 && (
              <div className="pt-2">
                <div className="text-xs font-semibold mb-1">Registrado en este trimestre</div>
                <ul className="text-xs space-y-0.5">
                  {innovSaved.map((r) => {
                    const meta = innovTipoById.get(r.tipo_innovacion_id);
                    return (
                      <li key={r.id}>
                        • {meta?.nombre ?? "—"}: {Number(r.cantidad ?? 0).toLocaleString("es-PE")} {meta?.unidad ?? ""}
                        {r.estado ? ` [${r.estado}]` : ""}
                        {r.detalle ? ` — ${r.detalle}` : ""}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
        )}
        </TabsContent>

        <TabsContent value="financiero" className="mt-4 space-y-4">
          {/* Nota 2 (prueba 8-nov): no se sube ningún PDF a la plataforma. La
              conformidad de Administración llega por correo; la entidad solo
              pasa la información (financiero.exige_pdf_firmado = false, P86). */}
          {entidad?.mecanismo === "A" ? (
            <TrimestralFinancieroMecA
              entidadId={entidadId}
              entidadNombre={entidad?.nombre}
              periodo={periodo}
              readOnly={bloqueadoFin}
              onGuardado={setPeriodo}
            />
          ) : entidad?.mecanismo === "B" ? (
            <TrimestralFinancieroB
              entidadId={entidadId}
              entidadNombre={entidad?.nombre ?? ""}
              periodo={periodo}
              readOnly={bloqueadoFin}
              onGuardado={setPeriodo}
            />
          ) : (
            <div className="text-sm text-muted-foreground p-6 border rounded-md text-center">
              Cargando información de la entidad…
            </div>
          )}
        </TabsContent>

      </Tabs>
    </div>
  );
}

// ── Productos de conocimiento del trimestre (consolidado + alta de omitidos) ──
// Solo lectura de lo que vino de los mensuales; la única captura es el alta de
// productos OMITIDOS (los mensuales enviados quedan bloqueados). Reusa el form
// compartido y escribe a producto_conocimiento (acceso tipado).
function ProductosConocimientoTrimestre({
  entidadId, actividades, periodo, ultimoMes, disabled, pcRows, formatoNuevo, prodMetaById,
}: {
  entidadId: string;
  actividades: Array<{ id: string; codigo: string | null; descripcion: string | null; producto_id: string }>;
  /** Fila 184: cuadro nuevo solo en formato nuevo. */
  formatoNuevo: boolean;
  prodMetaById: Map<string, { codigo: string; descripcion: string | null; resultado: string }>;
  periodo: string;
  ultimoMes: string;
  disabled: boolean;
  pcRows: ProductoConocimiento[];
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PCForm>(EMPTY_PC_FORM);
  const [showSug, setShowSug] = useState(false);
  const [selectedActId, setSelectedActId] = useState("");

  const actById = useMemo(() => {
    const m = new Map<string, { codigo: string | null; descripcion: string | null; producto_id: string }>();
    actividades.forEach((a) => m.set(a.id, { codigo: a.codigo, descripcion: a.descripcion, producto_id: a.producto_id }));
    return m;
  }, [actividades]);
  const actLabel = (actId: string) => {
    const a = actById.get(actId);
    return [a?.codigo, a?.descripcion].filter(Boolean).join(" — ") || "—";
  };
  const filas = useMemo(
    () => [...pcRows].sort((a, b) => (actById.get(a.actividad_id)?.codigo ?? "").localeCompare(actById.get(b.actividad_id)?.codigo ?? "")),
    [pcRows, actById],
  );

  function openNew() { setForm(EMPTY_PC_FORM); setSelectedActId(""); setShowSug(false); setOpen(true); }
  function applyProducto(p: ProductoConocimiento) {
    setForm(productoToForm(p));
    setSelectedActId(p.actividad_id);
    setShowSug(false);
  }

  // Autocomplete: productos ya cargados de la actividad seleccionada.
  const sugerencias = useMemo(() => {
    const q = form.nombre.trim().toLowerCase();
    if (!q || !selectedActId) return [] as ProductoConocimiento[];
    return pcRows
      .filter((p) => p.actividad_id === selectedActId && (p.nombre ?? "").toLowerCase().includes(q) && p.id !== form.id)
      .slice(0, 6);
  }, [pcRows, form.nombre, form.id, selectedActId]);

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!selectedActId) throw new Error("Selecciona la actividad del producto");
      const err = validatePCForm(form);
      if (err) throw new Error(err);
      const nombre = form.nombre.trim();
      const base = pcFormToBase(form);
      // Anti-duplicado por (actividad_id, nombre): UPDATE si ya existe.
      const matchId =
        form.id ??
        pcRows.find((p) => p.actividad_id === selectedActId && (p.nombre ?? "").trim().toLowerCase() === nombre.toLowerCase())?.id ??
        null;
      if (matchId) {
        // UPDATE: conserva periodo_registro e is_demo (no se envían); updated_at manual.
        const { error } = await supabase.from("producto_conocimiento")
          .update({ ...base, updated_at: new Date().toISOString() } as never)
          .eq("id", matchId);
        if (error) throw error;
      } else {
        // INSERT tardío: periodo_registro = ÚLTIMO MES del trimestre, para que el
        // consolidado lo levante de inmediato. is_demo no se envía (default false).
        const { error } = await supabase.from("producto_conocimiento")
          .insert({ ...base, actividad_id: selectedActId, periodo_registro: ultimoMes } as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Producto de conocimiento guardado");
      qc.invalidateQueries({ queryKey: ["tri-pc-omitidos", entidadId, periodo] });
      setOpen(false);
    },
    onError: (e) => toast.error(pcErrorEnlaceFinalizado(e) ?? (e instanceof Error ? e.message : "Error al guardar el producto")),
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-sm">Productos de conocimiento del trimestre</div>
            <div className="text-xs text-muted-foreground">
              Consolidado de lo registrado en los reportes mensuales del trimestre. Las correcciones se hacen en el reporte mensual; aquí solo se dan de alta los productos omitidos.
            </div>
          </div>
          {!disabled && (
            <Button type="button" size="sm" variant="outline" onClick={openNew}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Agregar producto omitido
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {filas.length === 0 ? (
          <div className="text-xs text-muted-foreground">
            Sin productos de conocimiento registrados en los mensuales de este trimestre.
          </div>
        ) : formatoNuevo ? (
          // Fila 184: cuadro del formato nuevo.
          <TooltipProvider delayDuration={200}>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[1400px] text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Clasificación</th>
                  <th className="px-2 py-1.5 text-left font-medium">Nombre del producto</th>
                  <th className="px-2 py-1.5 text-left font-medium">Cód. producto / actividad</th>
                  <th className="px-2 py-1.5 text-left font-medium">Resumen breve (máx. 300 caracteres)</th>
                  <th className="px-2 py-1.5 text-left font-medium">Contribución principal</th>
                  <th className="px-2 py-1.5 text-left font-medium">Público destinatario</th>
                  <th className="px-2 py-1.5 text-left font-medium">Autoría / coautoría</th>
                  <th className="px-2 py-1.5 text-left font-medium">Estado</th>
                  <th className="px-2 py-1.5 text-left font-medium">Fecha de culminación</th>
                  <th className="px-2 py-1.5 text-left font-medium">Enlace</th>
                  <th className="px-2 py-1.5 text-left font-medium">¿Se prevé su publicación? (canal)</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((p) => {
                  const act = actById.get(p.actividad_id);
                  const prod = act ? prodMetaById.get(act.producto_id) : undefined;
                  const codigos = [prod?.codigo, act?.codigo].filter(Boolean).join(" / ") || "—";
                  const hayDesc = !!(prod?.descripcion || act?.descripcion);
                  return (
                    <tr key={p.id} className="border-t align-top">
                      <td className="px-2 py-1.5">{p.clasificacion ?? "—"}</td>
                      <td className="px-2 py-1.5">{p.nombre?.trim() ? p.nombre : "—"}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        {hayDesc ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span tabIndex={0} className="cursor-help underline decoration-dotted underline-offset-2">{codigos}</span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-sm space-y-1 whitespace-normal">
                              {prod?.descripcion && <p><strong>{prod.codigo}:</strong> {prod.descripcion}</p>}
                              {act?.descripcion && <p><strong>{act.codigo}:</strong> {act.descripcion}</p>}
                            </TooltipContent>
                          </Tooltip>
                        ) : codigos}
                      </td>
                      <td className="px-2 py-1.5 min-w-[220px]">{p.resumen_breve?.trim() || "—"}</td>
                      <td className="px-2 py-1.5">{p.contribucion_principal ?? "—"}</td>
                      <td className="px-2 py-1.5">{p.publico_destinatario?.trim() || "—"}</td>
                      <td className="px-2 py-1.5">{p.autoria?.trim() || "—"}</td>
                      <td className="px-2 py-1.5">{p.estado ?? "—"}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{p.fecha_culminacion ? formatFechaNumerica(p.fecha_culminacion) : "—"}</td>
                      <td className="px-2 py-1.5"><PCEnlaceCell url={p.url} /></td>
                      <td className="px-2 py-1.5">
                        {p.publicable === true
                          ? `Sí${p.canal_publicacion ? ` (${p.canal_publicacion})` : ""}`
                          : p.publicable === false ? "No" : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </TooltipProvider>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Actividad</th>
                  <th className="px-2 py-1.5 text-left font-medium">Clasificación</th>
                  <th className="px-2 py-1.5 text-left font-medium">Nombre</th>
                  <th className="px-2 py-1.5 text-left font-medium">Estado</th>
                  <th className="px-2 py-1.5 text-left font-medium">Enlace</th>
                  <th className="px-2 py-1.5 text-left font-medium">Contribución principal</th>
                  <th className="px-2 py-1.5 text-left font-medium">Publicable</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((p) => (
                  <tr key={p.id} className="border-t align-top">
                    <td className="px-2 py-1.5">{actLabel(p.actividad_id)}</td>
                    <td className="px-2 py-1.5">{p.clasificacion ?? "—"}</td>
                    <td className="px-2 py-1.5">{p.nombre?.trim() ? p.nombre : "—"}</td>
                    <td className="px-2 py-1.5">{p.estado ?? "—"}</td>
                    <td className="px-2 py-1.5"><PCEnlaceCell url={p.url} /></td>
                    <td className="px-2 py-1.5">{p.contribucion_principal ?? "—"}</td>
                    <td className="px-2 py-1.5">{p.publicable === true ? "Sí" : p.publicable === false ? "No" : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{form.id ? "Editar producto de conocimiento" : "Agregar producto omitido"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              {/* Actividad (selector propio del trimestral; fijo en modo edición) */}
              <div>
                <label className="text-xs font-medium">Actividad <span className="text-red-600">*</span></label>
                <Select value={selectedActId} onValueChange={setSelectedActId} disabled={!!form.id}>
                  <SelectTrigger><SelectValue placeholder="Selecciona la actividad" /></SelectTrigger>
                  <SelectContent>
                    {actividades.length === 0 && <SelectItem value="_" disabled>Sin actividades</SelectItem>}
                    {actividades.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.codigo ? `${a.codigo} — ` : ""}{a.descripcion ?? "(sin descripción)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <ProductoConocimientoFormFields
                form={form}
                setForm={setForm}
                sugerencias={sugerencias}
                showSug={showSug}
                setShowSug={setShowSug}
                onPickSugerencia={applyProducto}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
                <Save className="h-4 w-4" /> Guardar
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}