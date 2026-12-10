import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient, useIsFetching } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Save, Send, Download, AlertCircle, AlertTriangle, Pencil } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useEntidadActiva, useSoloLectura } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { armarReporteMensual, nombreArchivoReporteMensual } from "@/lib/reporte-mensual-datos";
import { armarBloquesReporteMensual, estilosReporteMensual, seccionReporteMensual } from "@/lib/reporte-mensual-word";
import {
  PC_SELECT_COLS, EMPTY_PC_FORM,
  productoToForm, validatePCForm, pcFormToBase,
  ProductoConocimientoFormFields, PCEnlaceCell, pcErrorEnlaceFinalizado,
  type ProductoConocimiento, type PCForm,
} from "@/components/producto-conocimiento-form";
import { enviarReporte, fetchCabecera, fetchReportesObservados } from "@/lib/no-objecion";
import { AlertaObservacion } from "@/components/alerta-observacion";
import { CabeceraFija } from "@/components/cabecera-fija";
import { formatPeriodo } from "@/lib/reporte-shared";
import { formatFechaNumerica } from "@/lib/fecha";
import { colorAvance } from "@/lib/semaforo";
import { topePct } from "@/lib/avance-fisico";
import {
  fetchAvanceMetasAdicionales, fetchMetasAdicionales, fmtNumMeta, pctMeta, promedioPctMetas,
  type MetaAdicional,
} from "@/lib/metas-actividad";
import { demoDocxBlob } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/mensual")({
  component: Page,
  head: () => ({ meta: [{ title: "Reporte mensual técnico · Socio implementador · Monitoreo demo" }] }),
});

type Estado = "no_iniciado" | "en_progreso" | "enviado" | "en_revision" | "observado" | "aprobado";

const ESTADO_LABEL: Record<Estado, string> = {
  no_iniciado: "Sin iniciar",
  en_progreso: "En elaboración",
  enviado: "Enviado",
  en_revision: "En revisión",
  observado: "Observado",
  aprobado: "Aprobado",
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

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Pedido 122: el período se elige con dos selectores, año y mes.
const MESES_NOMBRE = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre",
];
// Año de arranque cuando la entidad todavía no tiene ningún reporte mensual.
const ANIO_INICIAL_SIN_REPORTES = 2026;
// MEC-A-27: período inmediato anterior (N-1) a partir de "YYYY-MM".
function prevMonth(periodo: string): string {
  const [y, m] = periodo.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
// Fallback de fechas desde `cronograma` (periodo TEXT 'YYYY-MM'), mismo patrón que
// dashboard.entidad.planificacion.tsx. Un periodo malformado devuelve null: la
// actividad simplemente no entra al envelope (nunca una fecha inválida).
const PERIODO_RE = /^(\d{4})-(\d{2})$/;

const primerDia = (periodo: string | null | undefined): string | null => {
  if (!periodo) return null;
  const m = PERIODO_RE.exec(periodo.trim());
  if (!m) return null;
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return `${m[1]}-${m[2]}-01`;
};

const ultimoDia = (periodo: string | null | undefined): string | null => {
  if (!periodo) return null;
  const m = PERIODO_RE.exec(periodo.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  // Día 0 del mes siguiente = último día calendario del mes (UTC, sin desfase).
  const dd = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return `${m[1]}-${m[2]}-${String(dd).padStart(2, "0")}`;
};

function semaforoForPct(pct: number | null): { label: string; cls: string; bar: string } | null {
  const c = colorAvance(pct);
  if (c === "verde") return { label: "Verde", cls: "bg-emerald-100 text-emerald-800", bar: "bg-emerald-500" };
  if (c === "amarillo") return { label: "Amarillo", cls: "bg-amber-100 text-amber-800", bar: "bg-amber-500" };
  if (c === "rojo") return { label: "Rojo", cls: "bg-red-100 text-red-800", bar: "bg-red-500" };
  return null;
}
// A3.3 (decisión de Luva): la descripción del avance es obligatoria SIEMPRE en
// una actividad marcada — incluso con avance del mes = 0 y en actividades no
// programadas — con mínimo de 200 caracteres. Este mínimo y la excepción por
// avance 0 vivían sólo acá, en el cliente (la columna `avance_operativo.
// descripcion_avance` es TEXT sin CHECK): MEC-A-29 queda derogada.
const DESCRIPCION_MIN = 200;

// "Dificultades encontradas" se exige al enviar solo desde el reporte de
// octubre de 2026. Los mensuales de julio, agosto y setiembre se llenaron antes
// de que existiera el campo y deben poder reenviarse con él vacío. `periodo` es
// texto 'YYYY-MM' con ceros a la izquierda, así que el orden de texto coincide
// con el cronológico.
const PERIODO_DIFICULTADES_OBLIGATORIAS = "2026-10";
const dificultadesObligatorias = (periodo: string): boolean =>
  periodo >= PERIODO_DIFICULTADES_OBLIGATORIAS;

// A3.2: marca de campo obligatorio. El asterisco es decorativo; el lector de
// pantalla recibe la palabra completa.
function Obligatorio() {
  return (
    <span className="text-red-600" title="Campo obligatorio">
      <span aria-hidden="true"> *</span>
      <span className="sr-only"> (obligatorio)</span>
    </span>
  );
}

function countBulletLines(s: string): number {
  return s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0).length;
}

type Actividad = {
  id: string; codigo: string | null; descripcion: string | null;
  meta_total: number | null; unidad_medida: string | null; producto_id: string;
  fecha_inicio: string | null; fecha_fin: string | null;
  medio_verificacion: string | null;
  requiere_reporte_tecnico: boolean | null;
};
type CronogramaRow = { actividad_id: string; periodo: string };
// METAS-MULT-02: una línea por meta en las actividades con varias metas.
// `metaId` null = meta 1 (vive en actividades / avance_operativo).
type LineaMeta = {
  n_meta: number; metaId: string | null;
  unidad: string | null; meta: number | null; medio: string | null;
  ejecMes: number | null | undefined; acum: number; pct: number | null;
};
const ejecutadoVacio = (v: unknown) =>
  v === null || v === undefined || String(v).trim() === "" || Number.isNaN(Number(v));
type AvanceOp = {
  id?: string; actividad_id: string; periodo: string;
  ejecutado: number | null;
  descripcion_avance: string | null;
  // Pedidos 152/154: `oportunidades` (columna nueva; aún no está en los tipos
  // generados) = "Oportunidades identificadas"; `dificultades` = "Dificultades
  // encontradas"; `medidas_correctivas` = "Medidas adoptadas ante las
  // dificultades encontradas".
  oportunidades: string | null;
  dificultades: string | null;
  evidencia_url: string | null;
  medidas_correctivas: string | null;
};
// GC-MENSUAL/MEC-B-09: el mensual ya NO captura ni escribe evidencia (ni operativa
// ni 'producto_conocimiento'). Toda la gestión del conocimiento pasa por la tabla
// `producto_conocimiento`; `avance_evidencia` queda deprecada en sitio (datos
// existentes intactos, sin lectura ni escritura desde esta pantalla).

// Constantes, tipos, helpers y el form de "Productos de conocimiento" viven en
// @/components/producto-conocimiento-form (compartidos con el trimestral).

function Page() {
  return <MensualView />;
}

export function MensualView({
  entidadId: entidadIdProp,
  canEdit: canEditProp = true,
  initialPeriodo,
  autoDescargarWord,
  onAutoDescarga,
  onWordBlob,
  onPeriodoChange,
}: {
  entidadId?: string | null;
  canEdit?: boolean;
  initialPeriodo?: string;
  /** INFORMES-1B: avisa el periodo que se está viendo (marco del informe abierto). */
  onPeriodoChange?: (periodo: string) => void;
  /** Monta el panel solo para generar el Word (descarga masiva del admin) y
   *  avisa al terminar. */
  autoDescargarWord?: boolean;
  onAutoDescarga?: (ok: boolean) => void;
  /** Si viene, el Word se entrega aquí (al ZIP) en vez de descargarse. */
  onWordBlob?: (blob: Blob) => void;
} = {}) {
  // La prop tiene prioridad (coordinador entra por param de ruta); si no viene,
  // la entidad sale de useEntidadActiva(): la del usuario conectado, o la de
  // "Ver como entidad" (ML-01), que además fuerza la lectura.
  const activa = useEntidadActiva();
  const entidadId = entidadIdProp ?? activa.entidadId;
  const canEdit = canEditProp && !activa.soloLectura;
  const [periodo, setPeriodo] = useState(initialPeriodo ?? currentMonth());
  // La bandeja de revisor abre reportes de distintos períodos: si el período
  // inicial cambia, seguirlo.
  useEffect(() => {
    if (initialPeriodo) setPeriodo(initialPeriodo);
  }, [initialPeriodo]);
  useEffect(() => {
    onPeriodoChange?.(periodo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo]);

  if (!entidadId) {
    return <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>;
  }
  return (
    <ReportePanel
      entidadId={entidadId}
      periodo={periodo}
      setPeriodo={setPeriodo}
      canEdit={canEdit}
      autoDescargarWord={autoDescargarWord}
      onAutoDescarga={onAutoDescarga}
      onWordBlob={onWordBlob}
    />
  );
}

function ReportePanel({
  entidadId,
  periodo,
  setPeriodo,
  canEdit = true,
  autoDescargarWord,
  onAutoDescarga,
  onWordBlob,
}: {
  entidadId: string;
  periodo: string;
  setPeriodo: (p: string) => void;
  canEdit?: boolean;
  autoDescargarWord?: boolean;
  onAutoDescarga?: (ok: boolean) => void;
  onWordBlob?: (blob: Blob) => void;
}) {
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const soloLectura = useSoloLectura();
  // ML-01: en "Ver como entidad" el autor por defecto NO es quien mira (tampoco
  // en el Word): sin cabecera, queda en blanco.
  const autorPorDefecto = soloLectura ? "" : (usuario?.nombre ?? "");

  // Entidad
  const { data: entidad } = useQuery({
    queryKey: ["mensual-entidad", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase.from("entidades")
        .select("id, nombre, nombre_informe, mecanismo, region, cadena_valor")
        .eq("id", entidadId).single();
      if (error) throw error; return data;
    },
  });

  // Cabecera de CONTENIDO (narrativa: resumen, próximos pasos, autor). Su columna
  // `estado` quedó vestigial: la gobernanza vive en reporte_cabecera (REC-01).
  const { data: cabecera } = useQuery({
    queryKey: ["mensual-cab", entidadId, periodo],
    queryFn: async () => {
      const { data } = await supabase.from("avance_cabecera")
        .select("*").eq("entidad_id", entidadId).eq("periodo", periodo).maybeSingle();
      return data;
    },
  });

  // Pedido 122: reporte mensual más antiguo de la entidad; de ahí arranca el
  // selector de año. Solo lectura de `avance_cabecera.periodo`.
  const { data: periodoMasAntiguo = null } = useQuery({
    queryKey: ["mensual-periodo-min", entidadId],
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.from("avance_cabecera")
        .select("periodo").eq("entidad_id", entidadId)
        .order("periodo", { ascending: true }).limit(1);
      if (error) throw error;
      return data?.[0]?.periodo ?? null;
    },
  });
  // Años: desde el del reporte más antiguo (2026 si no hay ninguno) hasta el
  // actual. Meses: los 12, salvo en el año en curso, que llega hasta el mes en
  // curso (sin meses futuros). El período abierto siempre está en las listas.
  const hoyPeriodo = currentMonth();
  const anioActual = Number(hoyPeriodo.slice(0, 4));
  const mesActual = Number(hoyPeriodo.slice(5, 7));
  const anioSel = Number(periodo.slice(0, 4));
  const mesSel = Number(periodo.slice(5, 7));
  const anioMin = Math.min(
    PERIODO_RE.test(periodoMasAntiguo ?? "") ? Number(periodoMasAntiguo!.slice(0, 4)) : ANIO_INICIAL_SIN_REPORTES,
    anioSel,
    anioActual,
  );
  const aniosDisponibles: number[] = [];
  for (let y = Math.max(anioActual, anioSel); y >= anioMin; y--) aniosDisponibles.push(y);
  const ultimoMesDe = (anio: number) => (anio >= anioActual ? mesActual : 12);
  const mesesDisponibles: number[] = [];
  for (let m = 1; m <= Math.max(ultimoMesDe(anioSel), mesSel); m++) mesesDisponibles.push(m);
  const aPeriodo = (anio: number, mes: number) => `${anio}-${String(mes).padStart(2, "0")}`;

  // Gobernanza del reporte: estado + bloqueo los dicta reporte_cabecera (motor de
  // no-objeción). Ya NO se leen los estados viejos de avance_cabecera/avance_operativo.
  const { data: gobernanza } = useQuery({
    queryKey: ["mensual-gob", entidadId, periodo],
    queryFn: () => fetchCabecera(entidadId, "mensual", periodo),
  });
  const govEstado = gobernanza?.estado as Estado | undefined;
  // Sin cabecera de gobernanza aún: si ya hay contenido guardado es "en progreso";
  // si no, "no iniciado".
  const estado: Estado = govEstado ?? (cabecera ? "en_progreso" : "no_iniciado");

  // REC-02d: reportes DEVUELTOS (observado) de esta entidad, de cualquier período.
  // El banner de observación se alimenta de acá (no del período seleccionado), así
  // la entidad siempre ve el aviso + comentario, aunque esté parada en otro mes.
  const { data: observados = [] } = useQuery({
    queryKey: ["mensual-observados", entidadId],
    enabled: canEdit,
    queryFn: () => fetchReportesObservados(entidadId, "mensual"),
  });
  // Bloqueado en modo lectura (coordinador) o cuando el reporte está en el circuito
  // de aprobación (enviado / en revisión / aprobado). "observado" DESBLOQUEA.
  const bloqueado = !canEdit || estado === "enviado" || estado === "en_revision" || estado === "aprobado";

  // Actividades de la entidad
  const actividadesQuery = useQuery({
    queryKey: ["mensual-acts", entidadId],
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id, codigo, descripcion").eq("entidad_id", entidadId);
      const resIds = (res ?? []).map((r) => r.id);
      if (!resIds.length) return [] as Actividad[];
      const { data: prods } = await supabase.from("productos").select("id, resultado_id, codigo, descripcion").in("resultado_id", resIds);
      const prodIds = (prods ?? []).map((p) => p.id);
      if (!prodIds.length) return [] as Actividad[];
      const { data: acts } = await supabase.from("actividades")
        .select("id, codigo, descripcion, meta_total, unidad_medida, producto_id, fecha_inicio, fecha_fin, medio_verificacion, requiere_reporte_tecnico")
        .in("producto_id", prodIds).order("codigo");
      // LOTE E1 ítem 13: las actividades A0-xx (requiere_reporte_tecnico=false) no
      // son reportables técnicamente; se excluyen del reporte mensual técnico.
      return ((acts ?? []) as Actividad[]).filter((a) => a.requiere_reporte_tecnico !== false);
    },
  });
  const actividades = useMemo(() => actividadesQuery.data ?? [], [actividadesQuery.data]);

  // Cronograma de esas actividades (periodo TEXT 'YYYY-MM'). Solo se usa como
  // FALLBACK de fechas cuando actividades.fecha_inicio / fecha_fin vienen NULL
  // (entidades cargadas "solo cronograma", p. ej. AGROINNOVA y COFIDE). Lectura
  // bulk, read-only; mismo patrón que dashboard.entidad.planificacion.tsx. NO
  // vuelve a ser la fuente del filtro: la fuente sigue siendo el envelope.
  const { data: cronograma = [] } = useQuery({
    queryKey: ["mensual-cronograma", actividades.map((a) => a.id).join(",")],
    enabled: actividades.length > 0,
    queryFn: async (): Promise<CronogramaRow[]> => {
      const { data, error } = await supabase
        .from("cronograma")
        .select("actividad_id, periodo")
        .in("actividad_id", actividades.map((a) => a.id));
      if (error) throw error;
      return (data ?? []) as CronogramaRow[];
    },
  });

  // Resultados y Productos de la entidad (para agrupar R→Producto→Actividad con nombres)
  const { data: jerarquia } = useQuery({
    queryKey: ["mensual-jerarquia", entidadId],
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id, codigo, descripcion").eq("entidad_id", entidadId);
      const resultados = (res ?? []) as { id: string; codigo: string | null; descripcion: string | null }[];
      const resIds = resultados.map((r) => r.id);
      let productos: { id: string; resultado_id: string; codigo: string | null; descripcion: string | null }[] = [];
      if (resIds.length) {
        const { data: prods } = await supabase.from("productos").select("id, resultado_id, codigo, descripcion").in("resultado_id", resIds);
        productos = (prods ?? []);
      }
      return { resultados, productos };
    },
  });
  const resultadoOf = useMemo(() => {
    const m = new Map<string, { id: string; codigo: string | null; descripcion: string | null }>();
    (jerarquia?.resultados ?? []).forEach((r) => m.set(r.id, r));
    return m;
  }, [jerarquia]);
  const productoOf = useMemo(() => {
    const m = new Map<string, { id: string; resultado_id: string; codigo: string | null; descripcion: string | null }>();
    (jerarquia?.productos ?? []).forEach((p) => m.set(p.id, p));
    return m;
  }, [jerarquia]);

  // Nota: la inclusión por mes la decide el envelope de fechas de la actividad
  // contra el mes seleccionado; `cronograma` solo aporta el fallback de fechas
  // cuando la actividad no trae fecha_inicio / fecha_fin propias.

  // Avances de TODOS los periodos para esta entidad (para acumulado)
  const avancesQuery = useQuery({
    queryKey: ["mensual-av-all", entidadId, actividades.map((a) => a.id).join(",")],
    enabled: actividades.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("avance_operativo")
        .select("id, actividad_id, periodo, ejecutado, descripcion_avance, oportunidades, dificultades, evidencia_url, medidas_correctivas" as never)
        .in("actividad_id", actividades.map((a) => a.id));
      return (data ?? []) as unknown as AvanceOp[];
    },
  });
  const avances = useMemo(() => avancesQuery.data ?? [], [avancesQuery.data]);

  // METAS-MULT-02: metas 2 en adelante (actividad_meta_adicional, solo lectura)
  // y su ejecutado de TODOS los períodos (avance_meta_adicional), para el
  // acumulado. La meta 1 no cambia: sigue en actividades / avance_operativo.
  const metasAdicQuery = useQuery({
    queryKey: ["mensual-metas-adic", entidadId, actividades.map((a) => a.id).join(",")],
    enabled: actividades.length > 0,
    queryFn: () => fetchMetasAdicionales(actividades.map((a) => a.id)),
  });
  const metasAdicByAct = useMemo(
    () => metasAdicQuery.data ?? new Map<string, MetaAdicional[]>(),
    [metasAdicQuery.data],
  );
  const metaAdicIds = useMemo(
    () => Array.from(metasAdicByAct.values()).flat().map((m) => m.id),
    [metasAdicByAct],
  );
  const avancesMetaQuery = useQuery({
    queryKey: ["mensual-av-meta", entidadId, metaAdicIds.join(",")],
    enabled: metaAdicIds.length > 0,
    queryFn: () => fetchAvanceMetasAdicionales(metaAdicIds),
  });
  const avancesMeta = useMemo(() => avancesMetaQuery.data ?? [], [avancesMetaQuery.data]);
  // Sin las metas cargadas no se guarda: una actividad con varias metas se
  // leería como de una sola y sus líneas quedarían sin escribir ni borrar.
  const metasListas =
    actividadesQuery.isSuccess &&
    (actividades.length === 0 ||
      (metasAdicQuery.isSuccess && (metaAdicIds.length === 0 || avancesMetaQuery.isSuccess)));

  // GC-trimestral: la captura de cobertura del mensual quedó deprecada (se
  // registra en el trimestral). Se retiró todo su código; avance_cobertura
  // queda deprecada en sitio en BD.

  // Observaciones del período
  const { data: observaciones = [] } = useQuery({
    queryKey: ["mensual-obs", entidadId, periodo, actividades.map((a) => a.id).join(",")],
    enabled: actividades.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("observaciones_avance")
        .select("*").in("actividad_id", actividades.map((a) => a.id)).eq("periodo", periodo);
      return data ?? [];
    },
  });

  // Local UI state
  const [extras, setExtras] = useState<string[]>([]); // actividades no programadas agregadas
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // MEC-A-27: apertura del panel read-only "mes anterior" por actividad.
  const [prevOpen, setPrevOpen] = useState<Record<string, boolean>>({});
  const [openAdd, setOpenAdd] = useState(false);

  // MEC-A-21 / A3.1: la entidad elige qué actividades reporta este mes. El
  // estado ahora es el conjunto SELECCIONADO, atado al período:
  //   · Período en blanco (sin reporte ni borrador guardado) → arranca VACÍO:
  //     todas las actividades desmarcadas.
  //   · Período con reporte o borrador guardado → arranca con lo guardado. La
  //     huella persistida del marcado es la fila en `avance_operativo` de ese
  //     período: el guardado upsertea las marcadas y borra las desmarcadas.
  // La inicialización NUNCA corre antes de que lleguen los datos: hasta
  // entonces la selección es `null` (no inicializada) y el guardado queda
  // bloqueado, para no leer "todas desmarcadas" y borrar filas ya capturadas.
  const [seleccionState, setSeleccionState] = useState<{ periodo: string; ids: Set<string> } | null>(null);
  const seleccionadas = seleccionState?.periodo === periodo ? seleccionState.ids : null;
  // Sin actividades no hay avances que traer (la query queda deshabilitada):
  // ese caso también cuenta como "datos listos".
  const datosSeleccionListos =
    actividadesQuery.isSuccess && (actividades.length === 0 || avancesQuery.isSuccess);
  useEffect(() => {
    if (seleccionState?.periodo === periodo) return;
    if (!datosSeleccionListos) return;
    const guardadas = avances.filter((a) => a.periodo === periodo).map((a) => a.actividad_id);
    setSeleccionState({ periodo, ids: new Set(guardadas) });
  }, [periodo, datosSeleccionListos, avances, seleccionState?.periodo]);
  const seleccionLista = seleccionadas !== null;
  const isSeleccionada = (id: string) => seleccionadas?.has(id) ?? false;
  function toggleSeleccion(id: string) {
    setSeleccionState((prev) => {
      const base = prev?.periodo === periodo ? prev.ids : new Set<string>();
      const next = new Set(base);
      if (next.has(id)) next.delete(id); else next.add(id);
      return { periodo, ids: next };
    });
  }
  // A3.1 no cambia este camino: traer una actividad NO programada al mes es un
  // acto explícito de "esta la reporto", así que entra marcada.
  function marcarSeleccion(id: string) {
    setSeleccionState((prev) => {
      const base = prev?.periodo === periodo ? prev.ids : new Set<string>();
      if (base.has(id)) return prev;
      const next = new Set(base);
      next.add(id);
      return { periodo, ids: next };
    });
  }
  // Acción de guardado pendiente de confirmación (cuando hay desmarcadas con
  // fila ya guardada que se van a eliminar).
  const [confirmSave, setConfirmSave] = useState<{ enviar: boolean } | null>(null);

  // Local edits
  const [cab, setCab] = useState({
    resumen_ejecutivo: "",
    prioridades: "",
    autor_nombre: autorPorDefecto, autor_cargo: "",
  });
  // Marca de qué cabecera ya está volcada en `cab` (la usa la descarga
  // automática del Word para no generarlo con la cabecera aún sin volcar).
  const [cabSincronizada, setCabSincronizada] = useState<string | null>(null);
  useEffect(() => {
    setCabSincronizada(`${cabecera?.id ?? "sin-cabecera"}|${periodo}`);
    if (cabecera) {
      setCab({
        resumen_ejecutivo: cabecera.resumen_ejecutivo ?? "",
        prioridades: (cabecera as any).prioridades ?? "",
        autor_nombre: cabecera.autor_nombre ?? autorPorDefecto,
        autor_cargo: cabecera.autor_cargo ?? "",
      });
    } else {
      // MEC-A-22: un período sin registro previo inicia en blanco. No se
      // hereda el resumen (ni los demás campos) del mes anterior.
      setCab({
        resumen_ejecutivo: "",
        prioridades: "",
        autor_nombre: autorPorDefecto,
        autor_cargo: "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cabecera?.id, periodo]);

  const [edits, setEdits] = useState<Record<string, Partial<AvanceOp>>>({});
  // METAS-MULT-02: ejecutado del mes tecleado en las metas 2 en adelante, por
  // id de actividad_meta_adicional.
  const [editsMeta, setEditsMeta] = useState<Record<string, number | null>>({});

  // Fechas EFECTIVAS por actividad (COALESCE, igual que planificación):
  //   inicio = fecha_inicio ?? primerDia(MIN(cronograma.periodo))
  //   fin    = fecha_fin    ?? ultimoDia(MAX(cronograma.periodo))
  // MIN/MAX lexical sobre 'YYYY-MM' equivale al orden cronológico, y el
  // cronograma es el DE ESA actividad (no el de la entidad). Ambas fuentes
  // NULL → null, y esa actividad queda fuera del filtro automático.
  const fechaEfectivaByAct = useMemo(() => {
    const crono = new Map<string, { min: string; max: string }>();
    cronograma.forEach((c) => {
      if (!c.actividad_id || !c.periodo) return;
      const per = c.periodo.trim();
      if (!PERIODO_RE.test(per)) return;
      const cur = crono.get(c.actividad_id);
      if (!cur) crono.set(c.actividad_id, { min: per, max: per });
      else {
        if (per < cur.min) cur.min = per;
        if (per > cur.max) cur.max = per;
      }
    });
    const m = new Map<string, { inicio: string | null; fin: string | null }>();
    actividades.forEach((a) => {
      const c = crono.get(a.id);
      m.set(a.id, {
        inicio: a.fecha_inicio ?? primerDia(c?.min),
        fin: a.fecha_fin ?? ultimoDia(c?.max),
      });
    });
    return m;
  }, [actividades, cronograma]);

  // Actividades "programadas" del mes = el intervalo EFECTIVO [inicio, fin]
  // cubre el mes seleccionado. Las que no tienen fecha propia NI cronograma
  // quedan fuera del filtro automático (sólo entran vía "Reportar actividad no
  // programada").
  const programadaIds = useMemo(() => {
    const [yStr, mStr] = periodo.split("-");
    const y = Number(yStr); const m = Number(mStr);
    const firstDay = `${yStr}-${mStr}-01`;
    const lastDayNum = new Date(y, m, 0).getDate();
    const lastDay = `${yStr}-${mStr}-${String(lastDayNum).padStart(2, "0")}`;
    return actividades
      .filter((a) => {
        const f = fechaEfectivaByAct.get(a.id);
        return !!f?.inicio && !!f?.fin && f.inicio <= lastDay && f.fin >= firstDay;
      })
      .map((a) => a.id);
  }, [actividades, periodo, fechaEfectivaByAct]);

  // Actividades con fila guardada en `avance_operativo` para el período. Una no
  // programada que la entidad agregó y guardó vive solo ahí: `extras` es estado
  // local y se pierde al recargar (y en las vistas de revisión nunca se llena).
  const guardadasPeriodoIds = useMemo(
    () => avances.filter((a) => a.periodo === periodo).map((a) => a.actividad_id),
    [avances, periodo],
  );

  // Visible activities = programadas del mes + extras manuales + las que ya
  // tienen avance guardado en el período (no programadas reportadas).
  const visibleActs = useMemo(() => {
    const ids = new Set([...programadaIds, ...extras, ...guardadasPeriodoIds]);
    return actividades.filter((a) => ids.has(a.id));
  }, [actividades, programadaIds, extras, guardadasPeriodoIds]);

  function getAvance(actId: string): Partial<AvanceOp> {
    const existing = avances.find((a) => a.actividad_id === actId && a.periodo === periodo) ?? {};
    const local = edits[actId] ?? {};
    return { ...existing, ...local };
  }
  function setAvance(actId: string, patch: Partial<AvanceOp>) {
    setEdits((p) => ({ ...p, [actId]: { ...(p[actId] ?? {}), ...patch } }));
    // Escribir en una actividad sin marcar la marca sola: el guardado salta las
    // desmarcadas sin aviso y lo escrito se perdía (reportado por MTPE, 17-nov).
    // Solo con la selección ya inicializada, para no pisar lo guardado.
    if (seleccionLista && !isSeleccionada(actId)) marcarSeleccion(actId);
  }


  function acumuladoFor(actId: string): number {
    const hasDbCurrent = avances.some((a) => a.actividad_id === actId && a.periodo === periodo);
    const localEjec = edits[actId]?.ejecutado;
    let acum = 0;
    for (const r of avances) {
      if (r.actividad_id !== actId || r.periodo > periodo) continue;
      if (r.periodo === periodo && localEjec !== undefined) {
        acum += Number(localEjec ?? 0);
      } else {
        acum += Number(r.ejecutado ?? 0);
      }
    }
    if (!hasDbCurrent && localEjec !== undefined) acum += Number(localEjec ?? 0);
    return acum;
  }

  // METAS-MULT-02 — metas adicionales (2 en adelante).
  function setEjecMeta(actId: string, metaId: string, v: number | null) {
    setEditsMeta((p) => ({ ...p, [metaId]: v }));
    if (seleccionLista && !isSeleccionada(actId)) marcarSeleccion(actId);
  }
  function ejecMetaMes(metaId: string): number | null | undefined {
    if (metaId in editsMeta) return editsMeta[metaId];
    return avancesMeta.find((r) => r.actividad_meta_id === metaId && r.periodo === periodo)?.ejecutado;
  }
  // Mismo criterio que acumuladoFor: meses guardados <= período, enviados o no,
  // con lo tecleado en el mes en curso.
  function acumuladoMeta(metaId: string): number {
    const hayLocal = metaId in editsMeta;
    let hasDbCurrent = false;
    let acum = 0;
    for (const r of avancesMeta) {
      if (r.actividad_meta_id !== metaId || r.periodo > periodo) continue;
      if (r.periodo === periodo) {
        hasDbCurrent = true;
        if (hayLocal) { acum += Number(editsMeta[metaId] ?? 0); continue; }
      }
      acum += Number(r.ejecutado ?? 0);
    }
    if (!hasDbCurrent && hayLocal) acum += Number(editsMeta[metaId] ?? 0);
    return acum;
  }
  /** Filas guardadas este mes en avance_meta_adicional para la actividad. */
  function filasMetaPeriodoDe(actId: string) {
    const ids = new Set((metasAdicByAct.get(actId) ?? []).map((m) => m.id));
    if (!ids.size) return [];
    return avancesMeta.filter((r) => r.periodo === periodo && ids.has(r.actividad_meta_id));
  }
  const hayEditMetaDe = (actId: string) =>
    (metasAdicByAct.get(actId) ?? []).some((m) => m.id in editsMeta);
  /** Líneas por meta (la 1 incluida) de una actividad con varias metas; null si tiene una sola. */
  function lineasMetaDe(act: Actividad): LineaMeta[] | null {
    const adic = metasAdicByAct.get(act.id) ?? [];
    if (!adic.length) return null;
    const acum1 = acumuladoFor(act.id);
    return [
      {
        n_meta: 1, metaId: null,
        unidad: act.unidad_medida, meta: act.meta_total, medio: act.medio_verificacion,
        ejecMes: getAvance(act.id).ejecutado, acum: acum1, pct: pctMeta(acum1, act.meta_total),
      },
      ...adic.map((m) => {
        const acum = acumuladoMeta(m.id);
        return {
          n_meta: Number(m.n_meta), metaId: m.id,
          unidad: m.unidad_medida, meta: m.meta, medio: m.medio_verificacion,
          ejecMes: ejecMetaMes(m.id), acum, pct: pctMeta(acum, m.meta),
        };
      }),
    ];
  }

  const saveMut = useMutation({
    mutationFn: async (opts: { enviar: boolean }) => {
      if (!usuario) throw new Error("Sin sesión");
      // A3.1: con la selección sin inicializar se leería "todas desmarcadas" y
      // el guardado borraría filas ya capturadas del período.
      if (!seleccionLista) throw new Error("El reporte del período todavía está cargando");
      if (!metasListas) throw new Error("Las metas de las actividades todavía están cargando o no se pudieron leer. Recarga la página antes de guardar.");

      // Validación de envío — A3.3: alineada uno a uno con los asteriscos de
      // A3.2. Cargo y Medidas adoptadas NO son obligatorios y no se validan.
      if (opts.enviar) {
        // Cabecera.
        if (!(cab.autor_nombre ?? "").trim()) {
          throw new Error("Cabecera del reporte: falta «Autor» (campo obligatorio)");
        }
        if (!(cab.resumen_ejecutivo ?? "").trim()) {
          throw new Error("Cabecera del reporte: falta «Resumen ejecutivo» (campo obligatorio)");
        }
        if ((cab.resumen_ejecutivo ?? "").length > 1500) {
          throw new Error("Resumen ejecutivo supera 1.500 caracteres");
        }
        if ((cab.prioridades ?? "").length > 2000) {
          throw new Error("Próximos pasos supera 2.000 caracteres");
        }
        if (countBulletLines(cab.prioridades ?? "") > 15) {
          throw new Error("Próximos pasos: máximo 15 ítems");
        }
        // Por actividad — sólo en las MARCADAS. Una desmarcada no se valida ni
        // bloquea el envío, aunque tenga campos vacíos.
        for (const act of visibleActs) {
          if (!isSeleccionada(act.id)) continue;
          const ref = `Actividad ${act.codigo ?? "(sin código)"}`;
          const av = getAvance(act.id);
          // "Ejecutado este mes": vacío se rechaza, 0 se acepta.
          // METAS-MULT-02: con varias metas, obligatorio en CADA línea de meta.
          const lineasVal = lineasMetaDe(act);
          if (lineasVal) {
            for (const l of lineasVal) {
              if (ejecutadoVacio(l.ejecMes)) {
                throw new Error(
                  `${ref}, meta ${l.n_meta}: falta «Ejecutado este mes». Cero es un valor válido: escribe 0 si no hubo avance este mes.`,
                );
              }
            }
          } else if (ejecutadoVacio(av.ejecutado)) {
            throw new Error(
              `${ref}: falta «Ejecutado este mes». Cero es un valor válido: escribe 0 si no hubo avance este mes.`,
            );
          }
          // "Descripción del avance": obligatoria siempre, mín. 200 caracteres.
          const desc = (av.descripcion_avance ?? "").trim();
          if (!desc) {
            throw new Error(
              `${ref}: falta «Descripción del avance» (obligatoria, mínimo ${DESCRIPCION_MIN} caracteres).`,
            );
          }
          if (desc.length < DESCRIPCION_MIN) {
            throw new Error(
              `${ref}: «Descripción del avance» tiene ${desc.length} de ${DESCRIPCION_MIN} caracteres mínimos.`,
            );
          }
          // Pedidos 152/154: "Oportunidades identificadas" y "Dificultades
          // encontradas" son obligatorias las dos, sin mínimo (las mismas reglas
          // que tenía "Observaciones / Limitaciones"). Medidas sigue opcional.
          // "Dificultades encontradas" solo se exige desde el periodo 2026-10.
          if (!(av.oportunidades ?? "").trim()) {
            throw new Error(`${ref}: falta «Oportunidades identificadas» (campo obligatorio).`);
          }
          if (dificultadesObligatorias(periodo) && !(av.dificultades ?? "").trim()) {
            throw new Error(`${ref}: falta «Dificultades encontradas» (campo obligatorio).`);
          }
        }
      }

      // 1) Upsert cabecera de CONTENIDO (narrativa + autor). Ya NO se escribe el
      //    estado de gobernanza acá: eso lo gobierna reporte_cabecera vía RPC.
      const cabPayload = {
        entidad_id: entidadId, periodo,
        resumen_ejecutivo: cab.resumen_ejecutivo || null,
        prioridades: cab.prioridades || null,
        autor_id: usuario.id,
        autor_nombre: cab.autor_nombre || null,
        autor_cargo: cab.autor_cargo || null,
      };
      const { error: e1 } = await supabase.from("avance_cabecera")
        .upsert(cabPayload, { onConflict: "entidad_id,periodo" });
      if (e1) throw e1;

      // 2) Upsert avance_operativo por actividad visible (donde hubo edit o ya existe)
      for (const act of visibleActs) {
        const local = edits[act.id];
        const existing = avances.find((a) => a.actividad_id === act.id && a.periodo === periodo);
        // MEC-A-21: actividad desmarcada — no se reporta este mes. Si había fila
        // guardada (borrador previo), se elimina; DML de la app (mismo patrón que
        // descartar borradores). Nunca se upsertea una desmarcada.
        if (!isSeleccionada(act.id)) {
          if (existing) {
            const { error } = await supabase.from("avance_operativo")
              .delete().eq("actividad_id", act.id).eq("periodo", periodo);
            if (error) throw error;
          }
          // METAS-MULT-02: también se borran sus filas de avance_meta_adicional
          // de ESTE mes (solo las de esta actividad). Si la BD borra menos de
          // las que había, no se da por guardado.
          const filasMeta = filasMetaPeriodoDe(act.id);
          if (filasMeta.length) {
            const { data: borradas, error } = await supabase.from("avance_meta_adicional" as never)
              .delete()
              .in("actividad_meta_id", filasMeta.map((r) => r.actividad_meta_id))
              .eq("periodo", periodo)
              .select("actividad_meta_id");
            if (error) throw error;
            if (((borradas ?? []) as unknown[]).length < filasMeta.length) {
              throw new Error(
                `Actividad ${act.codigo ?? "(sin código)"}: no se pudo borrar el avance de sus metas adicionales de este mes. El reporte no quedó guardado: avisa al equipo de la plataforma.`,
              );
            }
          }
          continue;
        }
        if (!local && !existing && !hayEditMetaDe(act.id)) continue;
        const merged = { ...existing, ...local };
        const payload = {
          actividad_id: act.id, periodo,
          ejecutado: merged.ejecutado === undefined || merged.ejecutado === null || String(merged.ejecutado) === "" ? null : Number(merged.ejecutado),
          descripcion_avance: merged.descripcion_avance ?? null,
          oportunidades: merged.oportunidades ?? null,
          dificultades: merged.dificultades ?? null,
          medidas_correctivas: merged.medidas_correctivas ?? null,
        };
        const { error } = await supabase.from("avance_operativo")
          .upsert(payload as never, { onConflict: "actividad_id,periodo" });
        if (error) throw error;

        // METAS-MULT-02: metas 2 en adelante, junto con la meta 1. Solo se
        // escriben las líneas tocadas. Una línea vaciada con fila guardada se
        // borra (vacío = sin dato, no cero).
        const metasAct = metasAdicByAct.get(act.id) ?? [];
        const upsertsMeta: Array<{ actividad_meta_id: string; periodo: string; ejecutado: number }> = [];
        const vaciadas: string[] = [];
        for (const m of metasAct) {
          if (!(m.id in editsMeta)) continue;
          const v = editsMeta[m.id];
          if (ejecutadoVacio(v)) {
            if (avancesMeta.some((r) => r.actividad_meta_id === m.id && r.periodo === periodo)) vaciadas.push(m.id);
          } else {
            upsertsMeta.push({ actividad_meta_id: m.id, periodo, ejecutado: Number(v) });
          }
        }
        if (upsertsMeta.length) {
          const { error: eMeta } = await supabase.from("avance_meta_adicional" as never)
            .upsert(upsertsMeta as never, { onConflict: "actividad_meta_id,periodo" });
          if (eMeta) throw eMeta;
        }
        if (vaciadas.length) {
          const { data: borradas, error: eDel } = await supabase.from("avance_meta_adicional" as never)
            .delete().in("actividad_meta_id", vaciadas).eq("periodo", periodo)
            .select("actividad_meta_id");
          if (eDel) throw eDel;
          if (((borradas ?? []) as unknown[]).length < vaciadas.length) {
            throw new Error(
              `Actividad ${act.codigo ?? "(sin código)"}: no se pudo borrar el avance de una meta adicional de este mes. El reporte no quedó guardado: avisa al equipo de la plataforma.`,
            );
          }
        }
      }

      // GC-MENSUAL/MEC-B-09: el mensual ya NO escribe a `avance_evidencia`
      // ni a `avance_cobertura` (ambas capturas se retiraron). Solo persiste
      // cabecera y avance_operativo; la gestión del conocimiento va aparte, en
      // `producto_conocimiento`, desde su propia sección.

      // 3) Gobernanza: al ENVIAR, el motor de no-objeción toma el control.
      //    fn_enviar_reporte valida en el servidor que quien llama es la entidad
      //    dueña y REINICIA la cadena en el peldaño 1 (también en reenvíos tras
      //    observación). El "Guardar borrador" no toca la cadena.
      if (opts.enviar) {
        await enviarReporte(entidadId, "mensual", periodo);
      }
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.enviar ? "Reporte enviado a revisión" : "Borrador guardado");
      qc.invalidateQueries({ queryKey: ["mensual-cab", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["mensual-gob", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["mensual-observados", entidadId] });
      qc.invalidateQueries({ queryKey: ["mensual-av-all", entidadId] });
      qc.invalidateQueries({ queryKey: ["mensual-av-meta", entidadId] });
      // REC-02e: al reenviar (observado -> enviado) el motor reinstancia el paso
      // pendiente; refrescar la bandeja del revisor para que el reporte reaparezca
      // (relevante al probar entidad + revisor en el mismo navegador).
      qc.invalidateQueries({ queryKey: ["mensual-bandeja"] });
      setEdits({});
      setEditsMeta({});
    },
    onError: (e) => {
      // Un fallo a mitad puede haber escrito parte: se refresca lo guardado.
      qc.invalidateQueries({ queryKey: ["mensual-av-all", entidadId] });
      qc.invalidateQueries({ queryKey: ["mensual-av-meta", entidadId] });
      toast.error(e instanceof Error ? e.message : "Error al guardar");
    },
  });

  // MEC-A-21: actividades desmarcadas que YA tienen fila guardada este mes; su
  // guardado las elimina, así que se avisa antes con un diálogo de confirmación.
  const desmarcadasConFila = visibleActs.filter(
    (a) => !isSeleccionada(a.id) && (
      avances.some((r) => r.actividad_id === a.id && r.periodo === periodo) ||
      filasMetaPeriodoDe(a.id).length > 0
    ),
  );
  // FRENO 2 (decisión de Luva: el comportamiento se acepta tal cual, sin tocar
  // la BD): una actividad marcada sin fila guardada y sin ninguna edición local
  // no genera fila al guardar (`if (!local && !existing) continue`), así que su
  // marca no deja rastro y al recargar vuelve desmarcada. Se avisa, no se bloquea.
  const marcadasSinDato = visibleActs.filter((a) => {
    if (!isSeleccionada(a.id)) return false;
    const tieneFila = avances.some((r) => r.actividad_id === a.id && r.periodo === periodo);
    return !tieneFila && !edits[a.id] && !hayEditMetaDe(a.id);
  });
  function avisarMarcadasSinDato() {
    const n = marcadasSinDato.length;
    if (n === 0) return;
    // Los códigos sólo si caben sin volver ilegible el aviso.
    const codigos = marcadasSinDato.map((a) => a.codigo ?? "(sin código)");
    const lista = codigos.length <= 4 ? ` (${codigos.join(", ")})` : "";
    toast.warning(
      n === 1
        ? `1 actividad marcada sin información registrada${lista}: no se guardará hasta que tenga algún dato.`
        : `${n} actividades marcadas sin información registrada${lista}: no se guardarán hasta que tengan algún dato.`,
    );
  }
  function handleSave(enviar: boolean) {
    // Aviso al Guardar (el envío tiene su propia validación bloqueante).
    if (!enviar) avisarMarcadasSinDato();
    if (desmarcadasConFila.length > 0) {
      setConfirmSave({ enviar });
      return;
    }
    saveMut.mutate({ enviar });
  }

  const respMut = useMutation({
    mutationFn: async ({ id, respuesta }: { id: string; respuesta: string }) => {
      const { error } = await supabase.from("observaciones_avance")
        .update({ respuesta_entidad: respuesta, respondida_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Respuesta enviada"); qc.invalidateQueries({ queryKey: ["mensual-obs", entidadId, periodo] }); },
  });

  // Actividades que la entidad reporta en el mes: las marcadas (programadas o no
  // programadas) y las agregadas como no programadas en esta sesión. Las
  // programadas desmarcadas no salen (regla del 15-oct).
  const actsReporte = visibleActs.filter((a) => isSeleccionada(a.id) || extras.includes(a.id));

  // Word con el formato del Programa (Monitoreo, 17-nov): cabecera, resumen
  // ejecutivo, panorama del mes, tabla por resultado, producto y actividad, y
  // próximos pasos. Sale de lo que está en pantalla (incluye lo no guardado).
  async function descargarWord() {
    const docx = await import("docx");
    // Productos de conocimiento registrados en la actividad en el mes (se traen
    // sin filtrar is_demo, coherente con la pantalla).
    const pcByAct = new Map<string, Array<{ nombre: string | null; estado: string | null }>>();
    const pcActIds = actsReporte.map((a) => a.id);
    if (pcActIds.length) {
      const { data: pcData } = await (supabase as any).from("producto_conocimiento")
        .select("actividad_id, nombre, estado")
        .in("actividad_id", pcActIds)
        .eq("periodo_registro", periodo);
      (pcData ?? []).forEach((p: any) => {
        const arr = pcByAct.get(p.actividad_id) ?? [];
        arr.push({ nombre: p.nombre ?? null, estado: p.estado ?? null });
        pcByAct.set(p.actividad_id, arr);
      });
    }
    const reportadasIds = new Set(pcActIds);
    const datos = armarReporteMensual({
      entidad: {
        nombre: entidad?.nombre ?? "",
        region: entidad?.region ?? null,
        mecanismo: entidad?.mecanismo ?? null,
        cadena_valor: entidad?.cadena_valor ?? null,
      },
      periodo,
      autorNombre: cab.autor_nombre,
      autorCargo: cab.autor_cargo,
      resumenEjecutivo: cab.resumen_ejecutivo,
      proximosPasos: cab.prioridades,
      resultados: jerarquia?.resultados ?? [],
      productos: jerarquia?.productos ?? [],
      reportadas: actsReporte.map((act) => {
        const av = getAvance(act.id);
        const lineas = lineasMetaDe(act);
        return {
          id: act.id, codigo: act.codigo, descripcion: act.descripcion, producto_id: act.producto_id,
          metaTotal: act.meta_total, unidad: act.unidad_medida,
          ejecMes: av.ejecutado, acum: acumuladoFor(act.id),
          lineas: lineas
            ? lineas.map((l) => ({ n_meta: l.n_meta, meta: l.meta, unidad: l.unidad, ejecMes: l.ejecMes, acum: l.acum }))
            : null,
          descripcionAvance: av.descripcion_avance,
          dificultades: av.dificultades,
          oportunidades: av.oportunidades,
          medidas: av.medidas_correctivas,
          pcs: pcByAct.get(act.id) ?? [],
        };
      }),
      programadasNoReportadas: programadaIds.filter((id) => !reportadasIds.has(id)).length,
    });
    const doc = new docx.Document({
      styles: estilosReporteMensual(),
      sections: [{ properties: seccionReporteMensual(docx), children: armarBloquesReporteMensual(docx, datos) }],
    });
    const blob = await demoDocxBlob(await docx.Packer.toBlob(doc));
    if (onWordBlob) { onWordBlob(blob); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    // Mismo nombre que el Excel: Reporte_mensual_<entidad>_<AAAA-MM>.
    a.href = url;
    a.download = nombreArchivoReporteMensual((entidad?.nombre_informe ?? "").trim() || (entidad?.nombre ?? ""), periodo, "docx");
    a.click();
    URL.revokeObjectURL(url);
  }

  // Excel del reporte mensual (acuerdo del 20-nov): mismo contenido que el Word.
  // Todo se consulta al hacer clic (lib/reporte-mensual-excel) y trae solo lo
  // guardado; una sola descarga a la vez.
  const hayCambiosSinGuardar = canEdit && !bloqueado && seleccionLista && (
    Object.keys(edits).length > 0
    || Object.keys(editsMeta).length > 0
    || cab.resumen_ejecutivo !== (cabecera?.resumen_ejecutivo ?? "")
    || cab.prioridades !== (((cabecera as any)?.prioridades as string | null | undefined) ?? "")
    || (!cabecera && cab.autor_cargo !== "")
    || (!!cabecera && (cab.autor_nombre !== (cabecera.autor_nombre ?? usuario?.nombre ?? "") || cab.autor_cargo !== (cabecera.autor_cargo ?? "")))
    || (seleccionadas?.size ?? 0) !== guardadasPeriodoIds.length
    || guardadasPeriodoIds.some((id) => !isSeleccionada(id))
  );
  const [descargandoExcel, setDescargandoExcel] = useState(false);
  async function descargarExcel() {
    if (descargandoExcel) return;
    if (hayCambiosSinGuardar) toast.warning("Guarda el borrador para que el Excel incluya tus últimos cambios");
    setDescargandoExcel(true);
    try {
      const { descargarReporteMensualExcel } = await import("@/lib/reporte-mensual-excel");
      await descargarReporteMensualExcel({ entidadId, periodo });
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el Excel del reporte mensual. Vuelve a intentarlo.");
    } finally {
      setDescargandoExcel(false);
    }
  }

  // Descarga automática del Word (descarga masiva del admin): el panel se monta
  // oculto y genera el mismo Word que el botón "Descargar Word" cuando ya no
  // queda ninguna consulta en curso, la selección de actividades está
  // inicializada y la cabecera ya está volcada. Se dispara una sola vez.
  const consultasEnCurso = useIsFetching();
  const autoDescargaHecha = useRef(false);
  const cabLista = cabSincronizada === `${cabecera?.id ?? "sin-cabecera"}|${periodo}`;
  useEffect(() => {
    if (!autoDescargarWord || autoDescargaHecha.current) return;
    if (!entidad || consultasEnCurso > 0 || !seleccionLista || !cabLista) return;
    autoDescargaHecha.current = true;
    descargarWord()
      .then(() => onAutoDescarga?.(true))
      .catch((e) => {
        console.error(e);
        onAutoDescarga?.(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDescargarWord, entidad, consultasEnCurso, seleccionLista, cabLista]);

  const noProgramadas = actividades.filter(
    (a) => !programadaIds.includes(a.id) && !extras.includes(a.id) && !guardadasPeriodoIds.includes(a.id),
  );

  // Pedido 128: las actividades al 100 % ya no se agrupan aparte; todas las
  // del mes salen en su orden, cada una con su tarjeta.

  return (
    <TooltipProvider delayDuration={200}>
      <div className="p-6 space-y-4">
        {/* Pedido 121: cabecera fija. Título, estado, año/mes, Descargar, Guardar
            y Enviar quedan a la vista al desplazarse (en solo lectura, sin
            Guardar ni Enviar). */}
        <CabeceraFija>
          <div>
            <h1 className="text-2xl font-semibold">Reporte mensual técnico</h1>
            <p className="text-sm text-muted-foreground">
              {entidad?.nombre ?? "Entidad"}
              {entidad?.region ? ` · Región: ${entidad.region}` : ""}
              {entidad?.mecanismo ? ` · Mecanismo ${entidad.mecanismo}` : ""}
              {entidad?.cadena_valor ? ` · Cadena: ${entidad.cadena_valor}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge className={cn("px-3 py-1", estadoClasses(estado))}>{ESTADO_LABEL[estado]}</Badge>
            {/* Pedido 122: año y mes por separado. Al cambiar de año se conserva
                el mes, salvo que caiga en un mes futuro del año en curso. */}
            <Select
              value={String(anioSel)}
              onValueChange={(v) => {
                const anio = Number(v);
                setPeriodo(aPeriodo(anio, Math.min(mesSel, ultimoMesDe(anio))));
              }}
            >
              <SelectTrigger className="w-24" aria-label="Año del reporte"><SelectValue /></SelectTrigger>
              <SelectContent>
                {aniosDisponibles.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={String(mesSel)} onValueChange={(v) => setPeriodo(aPeriodo(anioSel, Number(v)))}>
              <SelectTrigger className="w-36" aria-label="Mes del reporte"><SelectValue /></SelectTrigger>
              <SelectContent>
                {mesesDisponibles.map((m) => <SelectItem key={m} value={String(m)}>{MESES_NOMBRE[m - 1]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={descargarWord}><Download className="h-4 w-4" /> Descargar Word</Button>
            <Button variant="outline" size="sm" onClick={descargarExcel} disabled={descargandoExcel}
              title={hayCambiosSinGuardar ? "Guarda el borrador para que el Excel incluya tus últimos cambios" : undefined}>
              <Download className="h-4 w-4" /> {descargandoExcel ? "Generando Excel…" : "Descargar Excel"}
            </Button>
            {canEdit && (
              <>
                <Button variant="outline" size="sm" disabled={bloqueado || saveMut.isPending || !seleccionLista} onClick={() => handleSave(false)}>
                  <Save className="h-4 w-4" /> Guardar
                </Button>
                <Button size="sm" disabled={bloqueado || saveMut.isPending || !seleccionLista} onClick={() => handleSave(true)}>
                  <Send className="h-4 w-4" /> Enviar a revisión
                </Button>
              </>
            )}
          </div>
        </CabeceraFija>

        {bloqueado && canEdit && (
          <div className="flex items-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
            <AlertCircle className="h-4 w-4" />
            {estado === "aprobado"
              ? "Reporte aprobado. Edición cerrada."
              : "Reporte enviado / en revisión. Edición bloqueada hasta que un revisor lo devuelva."}
          </div>
        )}

        {/* REC-02d: banner de observación PROMINENTE e independiente del período.
            Lista todos los reportes mensuales devueltos de la entidad, con el
            comentario del revisor y un salto al mes a corregir. La entidad corrige
            y reenvía (el reenvío reinicia la cadena en el peldaño 1). */}
        {canEdit && observados.map((o) => (
          <AlertaObservacion
            key={o.periodo}
            titulo={`Tu reporte mensual de ${formatPeriodo("mensual", o.periodo)} fue observado`}
            revisor={o.aprobador_nombre}
            fecha={o.fecha_decision ? formatFechaNumerica(o.fecha_decision) : null}
            comentario={o.comentarios_decision}
            // REC-02e: este enlace SOLO navega al mes observado (que queda
            // editable porque 'observado' desbloquea). NUNCA envía: el envío
            // es la acción explícita y separada "Enviar a revisión".
            accion={o.periodo !== periodo
              ? { texto: `Ir a ${formatPeriodo("mensual", o.periodo)} para corregir`, onClick: () => setPeriodo(o.periodo) }
              : undefined}
          />
        ))}

        <Card>
          <CardHeader><CardTitle className="text-base">{entidad?.nombre ?? "Entidad"}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {/* A3.2: leyenda al inicio del formulario. */}
            <p className="text-xs text-muted-foreground">
              Los campos marcados con <span className="text-red-600">*</span> son obligatorios.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground">Autor<Obligatorio /></label>
                <Input value={cab.autor_nombre} disabled={bloqueado} onChange={(e) => setCab({ ...cab, autor_nombre: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Cargo</label>
                <Input value={cab.autor_cargo} disabled={bloqueado} onChange={(e) => setCab({ ...cab, autor_cargo: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium">Resumen ejecutivo<Obligatorio /></label>
              <p className="text-xs italic text-muted-foreground mb-1">
                Describe los principales logros estratégicos del período y cómo contribuyen a los resultados del proyecto. Prioriza las acciones más importantes para la implementación, la articulación institucional, las sinergias con otras intervenciones, el escalamiento y la sostenibilidad. Presenta la información agrupada por resultados.
              </p>
              <Textarea
                rows={5}
                maxLength={1500}
                value={cab.resumen_ejecutivo}
                disabled={bloqueado}
                onChange={(e) => setCab({ ...cab, resumen_ejecutivo: e.target.value.slice(0, 1500) })}
              />
              <p className={cn("text-[11px] mt-1 text-right tabular-nums",
                (cab.resumen_ejecutivo?.length ?? 0) >= 1500 ? "text-red-600" : "text-muted-foreground")}>
                {cab.resumen_ejecutivo?.length ?? 0}/1500 caracteres
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Índice de actividades programadas del mes (M2) */}
        <Card>
          <CardHeader><CardTitle className="text-base">Actividades programadas del mes — índice</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {programadaIds.length === 0 && (
              <p className="text-sm text-muted-foreground">No hay actividades programadas para este período.</p>
            )}
            {(() => {
              const programadas = actividades.filter((a) => programadaIds.includes(a.id));
              const groups = new Map<string, { res?: { codigo: string | null; descripcion: string | null }; prods: Map<string, { prod?: { codigo: string | null; descripcion: string | null }; acts: Actividad[] }> }>();
              for (const a of programadas) {
                const prod = productoOf.get(a.producto_id);
                const resId = prod?.resultado_id ?? "_";
                if (!groups.has(resId)) groups.set(resId, { res: prod ? resultadoOf.get(prod.resultado_id) : undefined, prods: new Map() });
                const g = groups.get(resId)!;
                if (!g.prods.has(a.producto_id)) g.prods.set(a.producto_id, { prod, acts: [] });
                g.prods.get(a.producto_id)!.acts.push(a);
              }
              return Array.from(groups.entries()).map(([resId, g]) => (
                <div key={resId} className="text-sm">
                  <div className="font-semibold">{g.res?.codigo ?? ""}{g.res?.descripcion ? " — " + g.res.descripcion : ""}</div>
                  {Array.from(g.prods.values()).map((pg, i) => (
                    <div key={i} className="ml-4">
                      <div className="text-xs text-muted-foreground mt-1">{pg.prod?.codigo ?? ""}{pg.prod?.descripcion ? " — " + pg.prod.descripcion : ""}</div>
                      <ul className="ml-4 list-disc">
                        {pg.acts.map((a) => (
                          <li key={a.id} className="text-xs">
                            <span className="font-mono">{a.codigo}</span> — {a.descripcion}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ));
            })()}
          </CardContent>
        </Card>

        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Reporte de actividades ejecutadas ({programadaIds.length})</h2>
          {/* ML-01: en "Ver como entidad" no se renderiza (solo lectura). */}
          {!soloLectura && (
            <Button variant="outline" size="sm" onClick={() => setOpenAdd(true)} disabled={bloqueado}>
              <Plus className="h-4 w-4" /> Reportar actividad no programada
            </Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground">Selecciona la actividad y reporta el avance.</p>
        <p className="text-xs text-muted-foreground">Para guardar tu avance haz click en guardar.</p>

        {visibleActs.length === 0 && (
          <p className="text-sm text-muted-foreground">No hay actividades programadas para este período.</p>
        )}

        <div className="space-y-2">
          {(() => {
            const renderActCard = (act: Actividad) => {
              const av = getAvance(act.id);
              const descLen = (av.descripcion_avance ?? "").trim().length;
              const acum = acumuladoFor(act.id);
              const meta = Number(act.meta_total ?? 0);
              const metaLabel = (act.meta_total === null || act.meta_total === undefined || Number(act.meta_total) === 0)
                ? "— (sin meta)"
                : `${act.meta_total} ${act.unidad_medida ?? ""}`.trim();
              // F1B-06: el % mostrado (barra y badge) lleva tope de 100.
              // METAS-MULT-02: con varias metas, la barra y el semáforo de la
              // actividad usan el promedio de los % de sus metas (cada una con
              // tope de 100), la misma regla de la BD. Con una sola, igual que antes.
              const lineas = lineasMetaDe(act);
              const pct = lineas
                ? promedioPctMetas(lineas.map((l) => l.pct))
                : meta > 0 ? topePct((acum / meta) * 100) : null;
              const pctTxt = pct === null ? "" : lineas ? pct.toFixed(1) : pct.toFixed(0);
              const sem = semaforoForPct(pct);
              const isProgramada = programadaIds.includes(act.id);
              const isOpen = expanded[act.id] ?? false;
              // MEC-A-27: lectura de lo reportado el mes anterior (N-1), desde el
              // dataset ["mensual-av-all"] ya en memoria. No alimenta el formulario
              // del mes actual (A-22 intacto).
              const prevPeriodo = prevMonth(periodo);
              const prevAv = avances.find((a) => a.actividad_id === act.id && a.periodo === prevPeriodo);
              const isPrevOpen = prevOpen[act.id] ?? false;
              const obsAct = observaciones.filter((o) => o.actividad_id === act.id);
              const prod = productoOf.get(act.producto_id);
              const res = prod ? resultadoOf.get(prod.resultado_id) : undefined;
              return (
                <Card key={act.id} className={cn("overflow-hidden", !isSeleccionada(act.id) && "opacity-60")}>
                  <div
                    className="flex items-center gap-2 px-3 py-2 hover:bg-muted/40 cursor-pointer"
                    onClick={() => setExpanded((p) => ({ ...p, [act.id]: !isOpen }))}
                  >
                    {/* MEC-A-21: marcar/desmarcar si esta actividad se reporta este mes. */}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span onClick={(e) => e.stopPropagation()} className="flex items-center">
                          <Checkbox
                            checked={isSeleccionada(act.id)}
                            onCheckedChange={() => toggleSeleccion(act.id)}
                            disabled={bloqueado || !seleccionLista}
                            aria-label="Reportar esta actividad este mes"
                          />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Reportar esta actividad este mes</TooltipContent>
                    </Tooltip>
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    <span className="font-mono text-xs">{act.codigo ?? "—"}</span>
                    {!isSeleccionada(act.id) && <Badge variant="outline" className="text-xs">No se reporta este mes</Badge>}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="truncate flex-1 text-sm">{act.descripcion ?? "Sin descripción"}</span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-md">{act.descripcion}</TooltipContent>
                    </Tooltip>
                    {!isProgramada && <Badge variant="outline" className="text-xs">No programada</Badge>}
                    {!lineas && (
                      <>
                    <span className="text-sm font-semibold tabular-nums">
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground font-normal mr-1">Meta</span>
                      {metaLabel}
                    </span>
                    <span className="text-xs text-muted-foreground max-w-[220px] truncate" title={act.medio_verificacion ?? undefined}>
                      <span className="text-[10px] uppercase tracking-wide font-normal mr-1">Medio verif.</span>
                      {act.medio_verificacion?.trim() ? act.medio_verificacion : "—"}
                    </span>
                    <span className="text-xs tabular-nums">Ejec mes: {av.ejecutado ?? 0}</span>
                    <span className="text-xs tabular-nums">Acum: {acum}</span>
                      </>
                    )}
                    {sem && pct !== null && (
                      <div
                        className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
                        title={`${pctTxt}%`}
                        role="progressbar"
                        aria-valuenow={Math.round(pct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        {/* MEC-A-26: mismo pct que alimenta el semáforo; color atado al mismo sem. */}
                        <div
                          className={cn("h-full rounded-full", sem.bar)}
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                    )}
                    {sem ? (
                      <Badge className={cn("text-xs", sem.cls)}>{pctTxt}% · {sem.label}</Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs">sin meta</Badge>
                    )}
                    {obsAct.length > 0 && <Badge variant="destructive" className="text-xs">{obsAct.length} obs.</Badge>}
                  </div>
                  {(res || prod) && (
                    <div className="px-3 pb-1 text-[11px] text-muted-foreground italic">
                      {res?.codigo}{res?.descripcion ? " — " + res.descripcion : ""} → {prod?.codigo}{prod?.descripcion ? " — " + prod.descripcion : ""}
                    </div>
                  )}
                  {/* METAS-MULT-02: una línea por meta (unidad, meta, ejecutado del
                      mes, acumulado, % y su semáforo). Bloqueadas igual
                      que la meta 1 cuando el mes no es editable. */}
                  {lineas && (
                    <div className="space-y-1 px-3 pb-2">
                      {lineas.map((l) => {
                        const metaNum = Number(l.meta ?? 0);
                        const semLinea = semaforoForPct(l.pct);
                        return (
                          <div key={l.n_meta}>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                              <span className="font-medium">Meta {l.n_meta}</span>
                              <span className="font-semibold tabular-nums">
                                {metaNum > 0 ? `${l.meta} ${l.unidad ?? ""}`.trim() : "— (sin meta)"}
                              </span>
                              <span className="max-w-[220px] truncate text-muted-foreground" title={l.medio ?? undefined}>
                                <span className="text-[10px] uppercase tracking-wide font-normal mr-1">Medio verif.</span>
                                {l.medio?.trim() ? l.medio : "—"}
                              </span>
                              <label className="flex items-center gap-1.5 text-muted-foreground">
                                <span>Ejecutado este mes{isSeleccionada(act.id) && <Obligatorio />}</span>
                                <Input
                                  type="number"
                                  className="h-7 w-24"
                                  value={l.ejecMes ?? ""}
                                  disabled={bloqueado}
                                  onChange={(e) => {
                                    const v = e.target.value === "" ? null : Number(e.target.value);
                                    if (l.metaId === null) setAvance(act.id, { ejecutado: v });
                                    else setEjecMeta(act.id, l.metaId, v);
                                  }}
                                />
                              </label>
                              <span className="tabular-nums">Acum: {fmtNumMeta(l.acum)}</span>
                              {/* METAS-MULT-05: semáforo de la meta, con la misma
                                  regla y el mismo distintivo que el de la actividad. */}
                              {semLinea && l.pct !== null ? (
                                <Badge className={cn("text-xs", semLinea.cls)}>{l.pct.toFixed(1)}% · {semLinea.label}</Badge>
                              ) : (
                                <Badge variant="outline" className="text-xs">sin meta</Badge>
                              )}
                            </div>
                            {metaNum > 0 && l.ejecMes !== null && l.ejecMes !== undefined && l.acum > metaNum && (
                              <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                                <span>
                                  Supera la meta de {l.meta} {l.unidad ?? ""}. Revisa que hayas registrado unidades, no montos.
                                </span>
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {isOpen && (
                    <CardContent className="border-t space-y-3 pt-3">
                      {/* MEC-A-27: consulta de solo lectura del mes anterior (N-1).
                          Expandible por actividad; no precarga ni modifica el
                          formulario del mes actual. */}
                      <div className="rounded-md border border-border/60 bg-muted/20">
                        <button
                          type="button"
                          className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-xs font-semibold text-muted-foreground"
                          onClick={() => setPrevOpen((p) => ({ ...p, [act.id]: !isPrevOpen }))}
                          aria-expanded={isPrevOpen}
                        >
                          {isPrevOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          <span className="uppercase tracking-wide">Mes anterior ({prevPeriodo})</span>
                        </button>
                        {isPrevOpen && (
                          <div className="border-t border-border/60 px-3 py-2 text-xs">
                            {prevAv ? (
                              <div className="space-y-1">
                                <div className="tabular-nums">
                                  <span className="text-muted-foreground">Ejecutado: </span>
                                  {prevAv.ejecutado ?? 0}
                                </div>
                                <div>
                                  <span className="text-muted-foreground">Descripción: </span>
                                  <span className="whitespace-pre-wrap">
                                    {prevAv.descripcion_avance?.trim() ? prevAv.descripcion_avance : "—"}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <p className="italic text-muted-foreground">Sin reporte del mes anterior</p>
                            )}
                          </div>
                        )}
                      </div>
                      {!lineas && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="text-xs text-muted-foreground">
                            Ejecutado este mes{isSeleccionada(act.id) && <Obligatorio />}
                          </label>
                          <Input type="number" value={av.ejecutado ?? ""} disabled={bloqueado}
                            onChange={(e) => setAvance(act.id, { ejecutado: e.target.value === "" ? null : Number(e.target.value) })} />
                          {/* QW-02e: aviso (no bloquea) si el acumulado con este mes
                              pasa la meta. `acum` ya suma los meses anteriores más lo
                              tecleado en este. Se puede guardar igual. */}
                          {meta > 0 && av.ejecutado !== null && av.ejecutado !== undefined && acum > meta && (
                            <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                              <span>
                                Supera la meta de {act.meta_total} {act.unidad_medida ?? ""}. Revisa que hayas registrado unidades, no montos.
                              </span>
                            </p>
                          )}
                        </div>
                      </div>
                      )}
                      <div>
                        <label className="text-xs text-muted-foreground">
                          Descripción del avance{isSeleccionada(act.id) && <Obligatorio />}
                        </label>
                        <Textarea rows={3} value={av.descripcion_avance ?? ""} disabled={bloqueado}
                          onChange={(e) => setAvance(act.id, { descripcion_avance: e.target.value })} />
                        {/* A3.3: contador vivo contra el mínimo, no sólo al fallar el envío.
                            Se pone en rojo sólo donde el mínimo se exige (actividad marcada). */}
                        <p
                          className={cn(
                            "text-[11px] mt-1 text-right tabular-nums",
                            isSeleccionada(act.id) && descLen < DESCRIPCION_MIN
                              ? "text-red-600"
                              : "text-muted-foreground",
                          )}
                        >
                          {descLen}/{DESCRIPCION_MIN} caracteres mínimos
                        </p>
                      </div>
                      {/* 152/154: cada caja ocupa dos filas compartidas (etiqueta y campo).
                          La etiqueta se apoya abajo en su fila, así los tres campos
                          empiezan a la misma altura aunque una etiqueta ocupe dos líneas. */}
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div className="row-span-2 grid grid-rows-subgrid gap-y-0">
                          <label className="self-end text-xs text-muted-foreground">
                            Oportunidades identificadas{isSeleccionada(act.id) && <Obligatorio />}
                          </label>
                          <Textarea rows={3} value={av.oportunidades ?? ""} disabled={bloqueado}
                            onChange={(e) => setAvance(act.id, { oportunidades: e.target.value })} />
                        </div>
                        <div className="row-span-2 grid grid-rows-subgrid gap-y-0">
                          <label className="self-end text-xs text-muted-foreground">
                            Dificultades encontradas{isSeleccionada(act.id) && dificultadesObligatorias(periodo) && <Obligatorio />}
                          </label>
                          <Textarea rows={3} value={av.dificultades ?? ""} disabled={bloqueado}
                            onChange={(e) => setAvance(act.id, { dificultades: e.target.value })} />
                        </div>
                        <div className="row-span-2 grid grid-rows-subgrid gap-y-0">
                          <label className="self-end text-xs text-muted-foreground">Medidas adoptadas ante las dificultades encontradas</label>
                          <Textarea rows={3} value={av.medidas_correctivas ?? ""} disabled={bloqueado}
                            onChange={(e) => setAvance(act.id, { medidas_correctivas: e.target.value })} />
                        </div>
                      </div>

                      <div className="space-y-4 rounded-md border border-border/60 bg-muted/10 p-3">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Gestión del conocimiento
                        </div>
                        <ProductosConocimientoActividad
                          actividadId={act.id}
                          periodo={periodo}
                          disabled={bloqueado}
                        />
                      </div>

                      {obsAct.length > 0 && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-2">
                          <p className="text-xs font-semibold text-amber-900">Observaciones del revisor</p>
                          {obsAct.map((o) => (
                            <div key={o.id} className="text-xs space-y-1">
                              <p><strong>{o.autor_nombre ?? "Revisor"}:</strong> {o.texto}</p>
                              {o.respuesta_entidad ? (
                                <p className="text-emerald-900">↳ Respuesta: {o.respuesta_entidad}</p>
                              ) : canEdit ? (
                                <RespuestaInline onSubmit={(r) => respMut.mutate({ id: o.id, respuesta: r })} />
                              ) : (
                                <p className="text-muted-foreground">↳ Sin respuesta de la entidad aún.</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  )}
                </Card>
              );
            };

            return visibleActs.map(renderActCard);
          })()}
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">Próximos pasos</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs italic text-muted-foreground">
              Indica las acciones, hitos o decisiones más relevantes previstas para el próximo mes que contribuyen al logro de resultados.
            </p>
            <Textarea
              rows={5}
              maxLength={2000}
              value={cab.prioridades}
              disabled={bloqueado}
              placeholder="Una línea por ítem (máximo 15)"
              onChange={(e) => setCab({ ...cab, prioridades: e.target.value.slice(0, 2000) })}
            />
            <div className="flex items-center justify-between text-[11px]">
              <span className={cn(countBulletLines(cab.prioridades) > 15 ? "text-red-600" : "text-muted-foreground")}>
                {countBulletLines(cab.prioridades)}/15 ítems
              </span>
              <span className={cn("tabular-nums",
                (cab.prioridades?.length ?? 0) >= 2000 ? "text-red-600" : "text-muted-foreground")}>
                {cab.prioridades?.length ?? 0}/2000 caracteres
              </span>
            </div>
          </CardContent>
        </Card>

        <Dialog open={openAdd} onOpenChange={setOpenAdd}>
          <DialogContent>
            <DialogHeader><DialogTitle>Reportar actividad no programada</DialogTitle></DialogHeader>
            <div className="space-y-2 max-h-96 overflow-auto">
              {noProgramadas.length === 0 && <p className="text-sm text-muted-foreground">No hay más actividades disponibles.</p>}
              {noProgramadas.map((a) => (
                <button key={a.id} type="button"
                  className="w-full text-left rounded-md border px-3 py-2 hover:bg-muted text-sm"
                  onClick={() => {
                    setExtras((p) => [...p, a.id]);
                    marcarSeleccion(a.id);
                    setExpanded((p) => ({ ...p, [a.id]: true }));
                    setOpenAdd(false);
                  }}>
                  <span className="font-mono text-xs mr-2">{a.codigo}</span> {a.descripcion}
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        {/* MEC-A-21: confirmación al guardar/enviar cuando se van a eliminar filas
            ya capturadas de actividades desmarcadas este mes. */}
        <AlertDialog open={!!confirmSave} onOpenChange={(o) => { if (!o && !saveMut.isPending) setConfirmSave(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Se descartará lo capturado este mes</AlertDialogTitle>
              <AlertDialogDescription>
                {desmarcadasConFila.length === 1
                  ? "Hay 1 actividad desmarcada con datos ya guardados este mes: "
                  : `Hay ${desmarcadasConFila.length} actividades desmarcadas con datos ya guardados este mes: `}
                {desmarcadasConFila.map((a) => a.codigo ?? "—").join(", ")}. Al continuar se
                descartará lo capturado para esa(s) actividad(es) este mes. Esta acción no se
                puede deshacer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={saveMut.isPending}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={saveMut.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  const enviar = confirmSave?.enviar ?? false;
                  setConfirmSave(null);
                  saveMut.mutate({ enviar });
                }}
              >
                {saveMut.isPending ? "Guardando…" : "Continuar"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}

function RespuestaInline({ onSubmit }: { onSubmit: (r: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="flex items-center gap-2 mt-1">
      <Input value={v} onChange={(e) => setV(e.target.value)} placeholder="Responder…" className="h-7 text-xs" />
      <Button size="sm" variant="outline" disabled={!v.trim()} onClick={() => { onSubmit(v.trim()); setV(""); }}>
        Enviar
      </Button>
    </div>
  );
}

// ── Productos de conocimiento generados por actividad (GC-MENSUAL / MEC-B-09) ──
// Escribe SIEMPRE a `producto_conocimiento` (nunca a avance_evidencia). La tabla
// no está en los tipos generados → cast (supabase as any), sin regenerar tipos.
function ProductosConocimientoActividad({
  actividadId, periodo, disabled,
}: { actividadId: string; periodo: string; disabled: boolean }) {
  const qc = useQueryClient();
  // ML-01: en "Ver como entidad" no se renderizan Agregar ni Editar.
  const soloLectura = useSoloLectura();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PCForm>(EMPTY_PC_FORM);
  const [showSug, setShowSug] = useState(false);

  const { data: productos = [] } = useQuery({
    queryKey: ["pc-actividad", actividadId],
    enabled: !!actividadId,
    queryFn: async (): Promise<ProductoConocimiento[]> => {
      // NO filtrar por is_demo: las filas migradas (placeholders) deben verse
      // para que la entidad las abra y complete.
      const { data, error } = await (supabase as any)
        .from("producto_conocimiento")
        .select(PC_SELECT_COLS)
        .eq("actividad_id", actividadId)
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as ProductoConocimiento[];
    },
  });

  function applyProducto(p: ProductoConocimiento) {
    setForm(productoToForm(p));
    setShowSug(false);
  }
  function openNew() { setForm(EMPTY_PC_FORM); setShowSug(false); setOpen(true); }
  function openEdit(p: ProductoConocimiento) { applyProducto(p); setOpen(true); }

  // Autocomplete sobre los productos existentes de la MISMA actividad.
  const sugerencias = useMemo(() => {
    const q = form.nombre.trim().toLowerCase();
    if (!q) return [] as ProductoConocimiento[];
    return productos
      .filter((p) => (p.nombre ?? "").toLowerCase().includes(q) && p.id !== form.id)
      .slice(0, 6);
  }, [productos, form.nombre, form.id]);

  const saveMut = useMutation({
    mutationFn: async () => {
      const err = validatePCForm(form);
      if (err) throw new Error(err);
      const nombre = form.nombre.trim();
      const base = pcFormToBase(form);
      // Destino: edición explícita, o match por (actividad_id, nombre) para no duplicar.
      const matchId =
        form.id ??
        productos.find((p) => (p.nombre ?? "").trim().toLowerCase() === nombre.toLowerCase())?.id ??
        null;
      if (matchId) {
        // UPDATE: conserva periodo_registro (trazabilidad) e is_demo (no se envían);
        // setea updated_at (la tabla no tiene trigger).
        const { error } = await (supabase as any).from("producto_conocimiento")
          .update({ ...base, updated_at: new Date().toISOString() })
          .eq("id", matchId);
        if (error) throw error;
      } else {
        // INSERT: periodo_registro = período del reporte (AAAA-MM); NO enviar is_demo.
        const { error } = await (supabase as any).from("producto_conocimiento")
          .insert({ ...base, actividad_id: actividadId, periodo_registro: periodo });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Producto de conocimiento guardado");
      qc.invalidateQueries({ queryKey: ["pc-actividad", actividadId] });
      setOpen(false);
    },
    onError: (e) => toast.error(pcErrorEnlaceFinalizado(e) ?? (e instanceof Error ? e.message : "Error al guardar el producto")),
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground/80">Productos de conocimiento generados</span>
        {!soloLectura && (
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={openNew}>
            <Plus className="h-3 w-3" /> Agregar producto de conocimiento
          </Button>
        )}
      </div>

      {productos.length === 0 ? (
        <p className="text-xs text-muted-foreground">Sin productos de conocimiento registrados.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Clasificación</th>
                <th className="px-2 py-1.5 text-left font-medium">Nombre del producto</th>
                <th className="px-2 py-1.5 text-left font-medium">Estado</th>
                <th className="px-2 py-1.5 text-left font-medium">Enlace</th>
                <th className="px-2 py-1.5 text-right font-medium w-20"></th>
              </tr>
            </thead>
            <tbody>
              {productos.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-2 py-1.5 align-top">{p.clasificacion ?? "—"}</td>
                  <td className="px-2 py-1.5 align-top">{p.nombre?.trim() ? p.nombre : "—"}</td>
                  <td className="px-2 py-1.5 align-top">{p.estado ?? "—"}</td>
                  <td className="px-2 py-1.5 align-top"><PCEnlaceCell url={p.url} /></td>
                  <td className="px-2 py-1.5 text-right align-top">
                    {!soloLectura && (
                      <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" disabled={disabled} onClick={() => openEdit(p)}>
                        <Pencil className="h-3 w-3" /> Editar
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar producto de conocimiento" : "Nuevo producto de conocimiento"}</DialogTitle>
          </DialogHeader>
          <ProductoConocimientoFormFields
            form={form}
            setForm={setForm}
            sugerencias={sugerencias}
            showSug={showSug}
            setShowSug={setShowSug}
            onPickSugerencia={applyProducto}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
              <Save className="h-4 w-4" /> Guardar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}