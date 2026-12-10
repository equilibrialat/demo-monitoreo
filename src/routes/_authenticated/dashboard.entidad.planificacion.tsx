import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState, Fragment } from "react";
import { ChevronRight, ChevronDown, Inbox, History, Loader2, Plus, Download, Users, Info } from "lucide-react";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { useEtiquetaTipoGasto } from "@/lib/tipo-gasto-etiqueta";
import { Button } from "@/components/ui/button";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { safeSlug, todayStamp } from "@/lib/export";
import { formatFechaNumerica } from "@/lib/fecha";
import { montoUSD } from "@/lib/moneda";
import { fetchMetasActividad } from "@/lib/metas-actividad";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";
import { demoWb } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/planificacion")({
  component: Page,
  head: () => ({ meta: [{ title: "Planificación · Socio implementador · Monitoreo demo" }] }),
});

type Resultado = { id: string; codigo: string; descripcion: string };
type Producto = { id: string; codigo: string; descripcion: string; resultado_id: string };
type Actividad = {
  id: string;
  codigo: string;
  descripcion: string;
  unidad_medida: string | null;
  meta_total: number | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  producto_id: string;
  medio_verificacion: string | null;
};
type LineaPpto = {
  recurso_ppto_id: string | null;
  actividad_id: string | null;
  tipo_gasto: string | null;
  tipo_gasto_cat: string | null;
  recurso: string | null;
  desc_recurso: string | null;
  fuente: string | null;
  ppto_planificado_usd: number | null;
  ppto_actualizado_usd: number | null;
};
// Línea cruda de recursos_ppto (planificado original) usada para el desglose por
// socio. Es la única fuente con costo_unitario y cantidad por actividad; las
// vistas v_avance_socio / v_resumen_contrapartida no las traen.
type LineaSocio = {
  id: string;
  actividad_id: string | null;
  fuente: string | null;
  nombre_socio: string | null;
  tipo_gasto: string | null;
  tipo_gasto_cat: string | null;
  costo_unitario_usd: number | null;
  cantidad: number | null;
  total_ppto_usd: number | null;
};
// Fila de v_fechas_marco_logico: min/max de fechas derivadas de las actividades
// hijas, por producto y por resultado. Puede venir null (bolsas R0 o niveles
// sin actividades fechadas) → se renderiza "—", igual que las actividades.
type FechaMarcoLogico = {
  nivel: "producto" | "resultado";
  id: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
};

const FUENTES = ["SECO", "CM", "CNM"] as const;
type Fuente = (typeof FUENTES)[number];

function useMarcoLogico(entidadId: string | null) {
  return useQuery({
    queryKey: ["planif-marco", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: resultados, error: e1 } = await supabase
        .from("resultados")
        .select("id, codigo, descripcion")
        .eq("entidad_id", entidadId!)
        .order("codigo");
      if (e1) throw e1;
      const rIds = (resultados ?? []).map((r) => r.id);
      if (rIds.length === 0) {
        return { resultados: [] as Resultado[], productos: [] as Producto[], actividades: [] as Actividad[] };
      }
      const { data: productos, error: e2 } = await supabase
        .from("productos")
        .select("id, codigo, descripcion, resultado_id")
        .in("resultado_id", rIds)
        .order("codigo");
      if (e2) throw e2;
      const pIds = (productos ?? []).map((p) => p.id);
      let actividades: Actividad[] = [];
      if (pIds.length > 0) {
        const { data, error: e3 } = await supabase
          .from("actividades")
          .select("id, codigo, descripcion, unidad_medida, meta_total, fecha_inicio, fecha_fin, producto_id, medio_verificacion")
          .in("producto_id", pIds)
          .order("codigo");
        if (e3) throw e3;
        actividades = (data ?? []) as Actividad[];
      }
      return {
        resultados: (resultados ?? []) as Resultado[],
        productos: (productos ?? []) as Producto[],
        actividades,
      };
    },
  });
}

// IND-INT-01: indicadores de resultado intermedio por resultado. Solo lectura y
// solo en planificación (su avance va en el reporte semestral).
type IndicadorIntermedio = {
  id: string;
  resultado_id: string | null;
  codigo_indicador: string;
  descripcion: string;
  unidad_medida: string | null;
  meta: string | null;
};

function useIndicadoresIntermedios(resultadoIds: string[]) {
  return useQuery({
    queryKey: ["planif-indicadores-intermedios", resultadoIds],
    enabled: resultadoIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_resultado")
        .select("id, resultado_id, codigo_indicador, descripcion, unidad_medida, meta")
        .eq("nivel", "intermedio")
        .in("resultado_id", resultadoIds)
        .order("codigo_indicador");
      if (error) throw error;
      const porResultado = new Map<string, IndicadorIntermedio[]>();
      for (const i of (data ?? []) as IndicadorIntermedio[]) {
        if (!i.resultado_id) continue;
        if (!porResultado.has(i.resultado_id)) porResultado.set(i.resultado_id, []);
        porResultado.get(i.resultado_id)!.push(i);
      }
      for (const lista of porResultado.values()) {
        lista.sort((a, b) => a.codigo_indicador.localeCompare(b.codigo_indicador, "es", { numeric: true }));
      }
      return porResultado;
    },
  });
}

// Fechas derivadas (min/max de actividades) por producto y resultado. La vista
// no está en los tipos generados de Supabase → cast local con `(supabase as any)`
// (mismo patrón que las vistas de saldo-remesas); NO se regeneran los tipos.
function useFechasMarcoLogico(ids: string[]) {
  return useQuery({
    queryKey: ["planif-fechas-ml", ids],
    enabled: ids.length > 0,
    queryFn: async (): Promise<FechaMarcoLogico[]> => {
      const { data, error } = await (supabase as any)
        .from("v_fechas_marco_logico")
        .select("nivel, id, fecha_inicio, fecha_fin")
        .in("id", ids);
      if (error) throw error;
      return (data ?? []) as FechaMarcoLogico[];
    },
  });
}

// Cronograma por actividad (periodo TEXT 'YYYY-MM'). Solo se usa como fallback
// de fechas cuando actividades.fecha_inicio / fecha_fin vienen NULL (entidades
// cargadas "solo cronograma", p. ej. AGROINNOVA y COFIDE). Lectura bulk, read-only,
// mismo patrón que dashboard.gestor.planificacion.tsx.
type CronogramaRow = { actividad_id: string; periodo: string };

function useCronograma(actividadIds: string[]) {
  return useQuery({
    queryKey: ["planif-cronograma", actividadIds],
    enabled: actividadIds.length > 0,
    queryFn: async (): Promise<CronogramaRow[]> => {
      const { data, error } = await supabase
        .from("cronograma")
        .select("actividad_id, periodo")
        .in("actividad_id", actividadIds);
      if (error) throw error;
      return (data ?? []) as CronogramaRow[];
    },
  });
}

function useRecursosPpto(actividadIds: string[]) {
  return useQuery({
    queryKey: ["planif-recursos-linea", actividadIds],
    enabled: actividadIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_linea_reasignacion")
        .select("recurso_ppto_id, actividad_id, tipo_gasto, tipo_gasto_cat, recurso, desc_recurso, fuente, ppto_planificado_usd, ppto_actualizado_usd")
        .in("actividad_id", actividadIds);
      if (error) throw error;
      return (data ?? []) as LineaPpto[];
    },
  });
}

// Desglose por socio: lee recursos_ppto por actividad_id (bulk, mismo patrón que
// useRecursosPpto). Es la planificación original cargada (costo_unit × cantidad).
function useRecursosPptoSocio(actividadIds: string[]) {
  return useQuery({
    queryKey: ["planif-recursos-socio", actividadIds],
    enabled: actividadIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recursos_ppto")
        .select("id, actividad_id, fuente, nombre_socio, tipo_gasto, tipo_gasto_cat, costo_unitario_usd, cantidad, total_ppto_usd")
        .in("actividad_id", actividadIds);
      if (error) throw error;
      return (data ?? []) as LineaSocio[];
    },
  });
}

function useReasigPorActividad(recursoPptoIds: string[], enabled: boolean) {
  return useQuery({
    queryKey: ["planif-act-reasig", recursoPptoIds],
    enabled: enabled && recursoPptoIds.length > 0,
    queryFn: async () => {
      const { data: movs, error } = await supabase
        .from("reasignacion_movimiento")
        .select("id, reasignacion_id, recurso_ppto_id, monto_usd, justificacion, created_at")
        .in("recurso_ppto_id", recursoPptoIds);
      if (error) throw error;
      const ids = Array.from(new Set((movs ?? []).map((m) => m.reasignacion_id)));
      if (ids.length === 0) return [] as Array<{
        reasignacion_id: string;
        titulo: string | null;
        num_solicitud: number | null;
        fecha_decision: string | null;
        comentarios_decision: string | null;
        movimientos: Array<{ monto: number; justificacion: string | null }>;
      }>;
      const { data: cabs, error: e2 } = await supabase
        .from("reasignaciones")
        .select("id, titulo, num_solicitud, estado, fecha_decision, comentarios_decision")
        .in("id", ids)
        .eq("estado", "aprobada")
        .order("fecha_decision", { ascending: true });
      if (e2) throw e2;
      return (cabs ?? []).map((c) => ({
        reasignacion_id: c.id,
        titulo: c.titulo,
        num_solicitud: c.num_solicitud,
        fecha_decision: c.fecha_decision,
        comentarios_decision: c.comentarios_decision,
        movimientos: (movs ?? [])
          .filter((m) => m.reasignacion_id === c.id)
          .map((m) => ({ monto: Number(m.monto_usd ?? 0), justificacion: m.justificacion ?? null })),
      }));
    },
  });
}

// ---------- UI primitives ----------

type ExpandedMap = Record<string, boolean>;

function CodeChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tracking-tight text-foreground/70">
      {children}
    </span>
  );
}

// Filas 25 y 52: símbolo delante de la cifra ("USD 1,250"). Mismos decimales de siempre.
const fmtUSD = (n: number) => montoUSD(n, 0);

// Con centavos: el desglose por socio audita costo_unit y totales al centavo
// (p. ej. CM 77,666.67), donde el redondeo a 0 decimales de fmtUSD engañaría.
const fmtUSD2 = (n: number) => montoUSD(n, 2);


// Fechas efectivas por actividad (COALESCE):
//   inicio = fecha_inicio ?? primerDia(MIN(cronograma.periodo))
//   fin    = fecha_fin    ?? ultimoDia(MAX(cronograma.periodo))
// MIN/MAX lexical sobre 'YYYY-MM' equivale al orden cronológico. Un periodo
// malformado devuelve null → formatFechaNumerica(null) = "—" (nunca "Invalid Date").
type FechaRango = { inicio: string | null; fin: string | null };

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

// Rollup client-side de un conjunto de rangos: min de inicios, max de fines.
// Ignora nulls; si ningún hijo tiene fecha, devuelve null (→ "—").
const rollupRango = (rangos: FechaRango[]): FechaRango => {
  let inicio: string | null = null;
  let fin: string | null = null;
  rangos.forEach((r) => {
    if (r.inicio && (inicio === null || r.inicio < inicio)) inicio = r.inicio;
    if (r.fin && (fin === null || r.fin > fin)) fin = r.fin;
  });
  return { inicio, fin };
};

function Truncate({ text }: { text: string }) {
  return (
    <span className="block whitespace-normal break-words leading-snug">{text}</span>
  );
}

function EmptyBox({ msg }: { msg: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
      <Inbox className="h-5 w-5 opacity-60" />
      {msg}
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return open ? (
    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
  ) : (
    <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
  );
}

// A1-a: clases comunes de la cabecera fija. Fondo OPACO: con alfa las filas se
// leen por debajo al scrollear. z-20 queda encima de las filas (z-10) y por
// debajo de modales, tooltips y popovers (z-50).
const TH_FIJO = "sticky top-0 z-20 bg-tabla-cabecera px-3 py-2 font-medium";
// Divisoria vertical marcada entre bloques de columnas.
const DIV = "border-l-2 border-border";
// Clases de las celdas de monto de la fila de RESULTADO (se repiten 4 veces).
const TD_MONTO_RES = "px-3 py-1.5 text-right tabular-nums font-medium ";
// Celda de monto de las filas de producto / actividad.
const TD_MONTO = "px-3 py-1.5 text-right tabular-nums ";
// Resaltado del monto movido por una reasignación.
const AMBAR = " text-amber-900 font-medium";
// Celda de monto de la fila de categoría (Recurso), un poco más compacta.
const TD_CAT = "px-3 py-1 text-right tabular-nums ";

// Guion de "sin dato" con el tono de texto secundario de la tabla.
function Guion() {
  return <span className="text-tabla-suave">—</span>;
}

// Fila 17: el chip "Vigente" va en el azul de la plataforma (el mismo del
// chip "Vigente" del tablero de contratos), ya no en ámbar.
function VigenteBadge() {
  return (
    <span className="ml-1 inline-block rounded bg-blue-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-blue-800 align-middle">
      vigente
    </span>
  );
}

// Fila 10: última reasignación APROBADA de la entidad (la de mayor
// num_solicitud). Va en letra chica debajo de "Vigente"; sin ninguna, nada.
type UltimaReasig = { num_solicitud: number; fecha_decision: string | null };

function UltimaReasigNota({ ultima }: { ultima: UltimaReasig | null | undefined }) {
  if (!ultima) return null;
  return (
    <div className="mt-0.5 text-[9px] font-normal normal-case leading-tight tracking-normal text-muted-foreground">
      Reasignación {ultima.num_solicitud}
      {ultima.fecha_decision ? ` · ${formatFechaNumerica(ultima.fecha_decision)}` : ""}
    </div>
  );
}

// Fila 14: monto de contrapartida (CM / CNM) que, AL HACER CLIC, muestra cómo
// se compone por socio. No consulta nada: arma el desglose con las líneas que
// la pantalla ya cargó, y solo cuando se abre.
type SocioMonto = { socio: string; monto: number };

function MontoContrapartida({
  fuente,
  valor,
  obtener,
}: {
  fuente: "CM" | "CNM";
  valor: number;
  obtener: () => SocioMonto[];
}) {
  const [open, setOpen] = useState(false);
  if (Math.abs(valor) < 0.005) return <>{fmtUSD(valor)}</>;
  const filas = open ? obtener() : [];
  const suma = filas.reduce((a, f) => a + f.monto, 0);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="tabular-nums underline decoration-dotted underline-offset-2 hover:text-primary"
          aria-label={`Ver cómo se compone ${fuente} por socio o aliado`}
        >
          {fmtUSD(valor)}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3 text-xs font-normal">
        <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {fuente === "CM" ? "Contrapartida monetaria" : "Contrapartida no monetaria"} · por socio o aliado
        </div>
        {filas.length === 0 ? (
          <div className="text-muted-foreground">Sin líneas de presupuesto por socio.</div>
        ) : (
          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            {filas.map((f) => (
              <div key={f.socio} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 whitespace-normal break-words">{f.socio}</span>
                <span className="shrink-0 tabular-nums">{fmtUSD2(f.monto)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-1.5 flex items-baseline justify-between gap-3 border-t border-border pt-1.5 font-medium">
          <span>Total</span>
          <span className="tabular-nums">{fmtUSD2(suma)}</span>
        </div>
        {filas.length > 0 && Math.abs(suma - valor) >= 0.01 && (
          <div className="mt-1 text-[10px] text-amber-800">
            La suma por socio no coincide con el monto de la tabla ({fmtUSD2(valor)}).
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ---------- Desglose por socio ----------

// Orden de fuentes pedido: SECO, luego CM, luego CNM.
const FUENTE_ORDEN: Record<string, number> = { SECO: 0, CM: 1, CNM: 2 };

// Una fila por (fuente × tipo_gasto × socio). costoUnit es null cuando el grupo
// mezcla costos distintos (no hay un unitario único que mostrar); normalmente
// cada combinación es una sola línea de recursos_ppto.
type SocioRow = {
  key: string;
  fuente: string;
  socio: string | null;
  tipoGasto: string | null;
  // REAS-F3b-13: código del catálogo; el rótulo sale de tipo_gasto_catalogo.
  tipoCat: string | null;
  costoUnit: number | null;
  cantidad: number;
  total: number;
  // REAS-F3b-8: vigente (ppto_actualizado_usd de v_linea_reasignacion, el mismo
  // dato de la tarjeta "Presupuesto vigente") y variación = vigente − total.
  vigente: number;
  variacion: number;
};

function aggSocioRows(lineas: LineaSocio[], vigentePorLinea: Map<string, number>): SocioRow[] {
  const m = new Map<
    string,
    {
      fuente: string;
      socio: string | null;
      tipoGasto: string | null;
      tipoCat: string | null;
      costos: Set<number>;
      cantidad: number;
      total: number;
      vigente: number;
    }
  >();
  lineas.forEach((l) => {
    const fuente = (l.fuente ?? "").trim();
    // Socio tal como está guardado (sin normalizar); SECO no tiene socio → null.
    const socio = l.nombre_socio && l.nombre_socio.trim() !== "" ? l.nombre_socio : null;
    const tipoGasto = l.tipo_gasto && l.tipo_gasto.trim() !== "" ? l.tipo_gasto : null;
    const tipoCat = l.tipo_gasto_cat && l.tipo_gasto_cat.trim() !== "" ? l.tipo_gasto_cat.trim() : null;
    // Se agrupa por el código del tipo (el texto libre difiere entre líneas
    // cargadas y abiertas con fn_abrir_linea); sin código, por el texto.
    const key = `${fuente}|${socio ?? ""}|${tipoCat ?? tipoGasto ?? ""}`;
    let g = m.get(key);
    if (!g) {
      g = { fuente, socio, tipoGasto, tipoCat, costos: new Set<number>(), cantidad: 0, total: 0, vigente: 0 };
      m.set(key, g);
    }
    if (l.costo_unitario_usd != null) g.costos.add(Number(l.costo_unitario_usd));
    g.cantidad += Number(l.cantidad ?? 0);
    g.total += Number(l.total_ppto_usd ?? 0);
    // Sin fila en la vista (sin ejecución) → vigente = planificado original.
    g.vigente += vigentePorLinea.get(l.id) ?? Number(l.total_ppto_usd ?? 0);
  });
  return Array.from(m.entries())
    .map(([key, g]) => ({
      key,
      fuente: g.fuente,
      socio: g.socio,
      tipoGasto: g.tipoGasto,
      tipoCat: g.tipoCat,
      costoUnit: g.costos.size === 1 ? Array.from(g.costos)[0] : null,
      cantidad: g.cantidad,
      total: g.total,
      vigente: g.vigente,
      variacion: Math.round((g.vigente - g.total) * 100) / 100,
    }))
    .sort((a, b) => {
      const fa = FUENTE_ORDEN[a.fuente] ?? 99;
      const fb = FUENTE_ORDEN[b.fuente] ?? 99;
      if (fa !== fb) return fa - fb;
      const sa = a.socio ?? "";
      const sb = b.socio ?? "";
      if (sa !== sb) return sa.localeCompare(sb);
      return (a.tipoCat ?? a.tipoGasto ?? "").localeCompare(b.tipoCat ?? b.tipoGasto ?? "");
    });
}

// REAS-F3b-9: etiqueta de actividad/tipo con reasignaciones aprobadas; lleva a
// la "Cadena de reasignaciones aprobadas" de la actividad.
function ReasignadaTag({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Ver la cadena de reasignaciones aprobadas"
      className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-900 hover:bg-amber-200"
    >
      <History className="h-2.5 w-2.5" /> Reasignada
    </button>
  );
}

// ---------- Activity detail (presupuesto: original + cadena de reasignaciones) ----------

function ActividadDetalle({
  actividadId,
  lineas,
  original,
  vigente,
  socioLineas,
  socioLoading,
  recursoLabel,
  etiquetaTipo,
}: {
  actividadId: string;
  lineas: LineaPpto[];
  original: number;
  vigente: number;
  socioLineas: LineaSocio[];
  socioLoading: boolean;
  recursoLabel: string;
  etiquetaTipo: (codigo: string | null | undefined, respaldo?: string | null) => string;
}) {
  const recursoIds = useMemo(
    () => lineas.map((l) => l.recurso_ppto_id).filter((x): x is string => !!x),
    [lineas],
  );
  const q = useReasigPorActividad(recursoIds, true);
  const vigentePorLinea = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lineas) {
      if (l.recurso_ppto_id) m.set(l.recurso_ppto_id, Number(l.ppto_actualizado_usd ?? 0));
    }
    return m;
  }, [lineas]);
  const socioRows = useMemo(() => aggSocioRows(socioLineas, vigentePorLinea), [socioLineas, vigentePorLinea]);
  const socioTotal = useMemo(() => socioRows.reduce((a, r) => a + r.total, 0), [socioRows]);
  const socioVigente = useMemo(() => socioRows.reduce((a, r) => a + r.vigente, 0), [socioRows]);

  return (
    <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3">
      <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Planificado original</div>
          <div className="tabular-nums font-medium">{fmtUSD(original)}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Presupuesto <VigenteBadge />
          </div>
          <div className={"tabular-nums font-medium " + (original !== vigente ? "text-amber-900" : "")}>
            {fmtUSD(vigente)}
          </div>
        </div>
        <div className="sm:col-span-2">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Variación neta</div>
          <div className={"tabular-nums font-medium " + (vigente - original !== 0 ? "text-amber-900" : "text-muted-foreground")}>
            {(vigente - original >= 0 ? "+" : "") + fmtUSD(vigente - original)}
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <Users className="h-3 w-3" /> Desglose de presupuesto por socio o aliado
          <span className="normal-case tracking-normal text-muted-foreground/70">
            (planificado original y vigente tras reasignaciones)
          </span>
        </div>
        {socioLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
          </div>
        ) : socioRows.length === 0 ? (
          <div className="text-xs text-muted-foreground">Esta actividad no tiene líneas de presupuesto cargadas.</div>
        ) : (
          <div className="overflow-x-auto rounded border border-border bg-card">
            <table className="w-full text-[11px]">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Fuente</th>
                  <th className="px-2 py-1.5 text-left font-medium">Socio o aliado</th>
                  <th className="px-2 py-1.5 text-left font-medium">{recursoLabel}</th>
                  <th className="px-2 py-1.5 text-right font-medium">Costo unit</th>
                  <th className="px-2 py-1.5 text-right font-medium">Cantidad</th>
                  <th className="px-2 py-1.5 text-right font-medium">Total original</th>
                  <th className="px-2 py-1.5 text-right font-medium">Vigente</th>
                  <th className="px-2 py-1.5 text-right font-medium">Variación</th>
                </tr>
              </thead>
              <tbody>
                {socioRows.map((r) => (
                  <tr
                    key={r.key}
                    className={"border-t border-border/40 " + (r.variacion !== 0 ? "bg-amber-50 text-amber-950" : "")}
                  >
                    <td className="px-2 py-1">
                      <span className="inline-flex items-center rounded bg-muted/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {r.fuente || "—"}
                      </span>
                    </td>
                    <td className="px-2 py-1 whitespace-normal break-words">
                      {r.socio ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-2 py-1 whitespace-normal break-words">
                      {r.tipoCat || r.tipoGasto ? (
                        etiquetaTipo(r.tipoCat, r.tipoGasto ? catLabel(r.tipoGasto) : null)
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-2 py-1 text-right tabular-nums">
                      {r.costoUnit == null ? <span className="text-muted-foreground">—</span> : fmtUSD2(r.costoUnit)}
                    </td>
                    <td className="px-2 py-1 text-right tabular-nums">
                      {r.cantidad ? r.cantidad.toLocaleString("en-US") : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-2 py-1 text-right tabular-nums">{fmtUSD2(r.total)}</td>
                    <td className="px-2 py-1 text-right tabular-nums font-medium">{fmtUSD2(r.vigente)}</td>
                    <td className="px-2 py-1 text-right tabular-nums">
                      {r.variacion === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        (r.variacion > 0 ? "+" : "") + fmtUSD2(r.variacion)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border bg-muted/30 font-medium">
                  <td className="px-2 py-1 text-right" colSpan={5}>Total</td>
                  <td className="px-2 py-1 text-right tabular-nums">{fmtUSD2(socioTotal)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{fmtUSD2(socioVigente)}</td>
                  <td className="px-2 py-1 text-right tabular-nums">
                    {Math.abs(socioVigente - socioTotal) < 0.005
                      ? "—"
                      : (socioVigente - socioTotal > 0 ? "+" : "") + fmtUSD2(socioVigente - socioTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <div id={`cadena-reasig-${actividadId}`} className="scroll-mt-24">
        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <History className="h-3 w-3" /> Cadena de reasignaciones aprobadas
        </div>
        {q.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
          </div>
        ) : !q.data || q.data.length === 0 ? (
          <div className="text-xs text-muted-foreground">Esta actividad no ha tenido reasignaciones aprobadas.</div>
        ) : (
          <ol className="space-y-2">
            {q.data.map((r, idx) => {
              const entradas = r.movimientos.filter((m) => m.monto > 0);
              const salidas = r.movimientos.filter((m) => m.monto < 0);
              return (
                <li key={r.reasignacion_id} className="rounded border border-border bg-card p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium">
                      Reasignación {idx + 1}
                      {r.num_solicitud != null ? <span className="text-muted-foreground"> · N° {r.num_solicitud}</span> : null}
                      {r.titulo ? <span className="text-muted-foreground"> · {r.titulo}</span> : null}
                    </div>
                    <div className="text-muted-foreground">{formatFechaNumerica(r.fecha_decision)}</div>
                  </div>
                  <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <div className="rounded bg-emerald-50 p-1.5">
                      <div className="text-[10px] uppercase text-emerald-900/70">Entradas a esta actividad</div>
                      {entradas.length === 0 ? (
                        <div className="text-muted-foreground">—</div>
                      ) : (
                        entradas.map((m, i) => (
                          <div key={i} className="mt-0.5">
                            <span className="tabular-nums font-medium text-emerald-900">{fmtUSD(m.monto)}</span>
                            {m.justificacion ? (
                              <div className="text-foreground/80 whitespace-pre-wrap">{m.justificacion}</div>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>
                    <div className="rounded bg-rose-50 p-1.5">
                      <div className="text-[10px] uppercase text-rose-900/70">Salidas desde esta actividad</div>
                      {salidas.length === 0 ? (
                        <div className="text-muted-foreground">—</div>
                      ) : (
                        salidas.map((m, i) => (
                          <div key={i} className="mt-0.5">
                            <span className="tabular-nums font-medium text-rose-900">{fmtUSD(m.monto)}</span>
                            {m.justificacion ? (
                              <div className="text-foreground/80 whitespace-pre-wrap">{m.justificacion}</div>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  {r.comentarios_decision ? (
                    <div className="mt-1.5">
                      <div className="text-[10px] uppercase text-muted-foreground">Comentario de la decisión</div>
                      <div className="whitespace-pre-wrap text-foreground/80">{r.comentarios_decision}</div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

// ---------- Page ----------

type Sub = { original: number; vigente: number; porFuente: Record<Fuente, number> };

function emptySub(): Sub {
  return { original: 0, vigente: 0, porFuente: { SECO: 0, CM: 0, CNM: 0 } };
}

// Etiqueta legible de la categoría tipo_gasto_cat (Mec A).
const CAT_LABEL: Record<string, string> = {
  honorarios: "Honorarios",
  materiales: "Materiales",
  viajes_viaticos: "Viajes y viáticos",
  servicios_terceros: "Servicios de terceros",
};
function catLabel(cat: string): string {
  if (CAT_LABEL[cat]) return CAT_LABEL[cat];
  return cat
    .split(/[_\s]+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}
type CatSub = { categoria: string; label: string; original: number; vigente: number; porFuente: Record<Fuente, number | null> };

function Page() {
  return <PlanificacionView />;
}

export function PlanificacionView({
  entidadId: entidadIdProp,
  canEdit = true,
}: { entidadId?: string | null; canEdit?: boolean } = {}) {
  // La prop tiene prioridad (coordinador entra por param de ruta); si no viene,
  // la entidad sale de useEntidadActiva(): la del usuario conectado o, en
  // "Ver como entidad" (ML-02), la elegida en modo lectura.
  const activa = useEntidadActiva();
  const entidadId = entidadIdProp ?? activa.entidadId;
  const marco = useMarcoLogico(entidadId);
  const entidadInfo = useQuery({
    queryKey: ["planif-entidad-mecanismo", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("mecanismo, nombre")
        .eq("id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return data as { mecanismo: string | null; nombre: string | null } | null;
    },
  });
  const mecanismo = entidadInfo.data?.mecanismo ?? null;
  // LOTE E1 ítem 9: el nombre de archivo debe usar el nombre legible de la
  // entidad (misma fuente que el trimestral: entidades.nombre), no el UUID.
  const entidadNombre = entidadInfo.data?.nombre ?? "entidad";
  // En Mec A el rótulo es "Recurso"; en Mec B "Tipo de gasto". Default: "Recurso".
  const recursoLabel = mecanismo && /\bB\b/i.test(mecanismo) ? "Tipo de gasto" : "Recurso";
  // REAS-F3b-13: rótulo del tipo desde el catálogo del mecanismo.
  const etiquetaTipo = useEtiquetaTipoGasto(mecanismo);
  const actividades = marco.data?.actividades ?? [];
  const productos = marco.data?.productos ?? [];
  const resultados = marco.data?.resultados ?? [];
  const resultadoIds = useMemo(
    () => (marco.data?.resultados ?? []).map((r) => r.id),
    [marco.data?.resultados],
  );
  const indicadoresIntermedios = useIndicadoresIntermedios(resultadoIds).data;
  const actIds = useMemo(() => actividades.map((a) => a.id), [actividades]);
  const recursos = useRecursosPpto(actIds);
  const recursosSocio = useRecursosPptoSocio(actIds);
  const cronograma = useCronograma(actIds);
  // METAS-MULT-01: todas las metas de cada actividad (v_metas_actividad, solo
  // lectura). Solo se pintan aparte las actividades con más de una.
  const metasQ = useQuery({
    queryKey: ["planif-metas-actividad", actIds],
    enabled: actIds.length > 0,
    queryFn: () => fetchMetasActividad(actIds),
  });
  const metasPorActividad = useMemo(() => metasQ.data ?? new Map(), [metasQ.data]) as Awaited<ReturnType<typeof fetchMetasActividad>>;

  // Fechas efectivas por actividad: columna propia, con fallback al MIN/MAX del
  // cronograma DE ESA actividad (no de la entidad). Ambas fuentes NULL → null.
  const fechaEfectivaByAct = useMemo(() => {
    const crono = new Map<string, { min: string; max: string }>();
    (cronograma.data ?? []).forEach((c) => {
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
    const m = new Map<string, FechaRango>();
    actividades.forEach((a) => {
      const c = crono.get(a.id);
      m.set(a.id, {
        inicio: a.fecha_inicio ?? primerDia(c?.min),
        fin: a.fecha_fin ?? ultimoDia(c?.max),
      });
    });
    return m;
  }, [actividades, cronograma.data]);

  // Fechas derivadas para las filas agrupadoras (producto y resultado). Se
  // consultan por los ids ya cargados; el binding es por id (uuid único).
  const mlIds = useMemo(
    () => [...productos.map((p) => p.id), ...resultados.map((r) => r.id)],
    [productos, resultados],
  );
  const fechasML = useFechasMarcoLogico(mlIds);
  const fechaMLById = useMemo(() => {
    const m = new Map<string, { fecha_inicio: string | null; fecha_fin: string | null }>();
    (fechasML.data ?? []).forEach((f) =>
      m.set(f.id, { fecha_inicio: f.fecha_inicio, fecha_fin: f.fecha_fin }),
    );
    return m;
  }, [fechasML.data]);

  // Fechas de filas agrupadas (producto / resultado): se conserva el valor de
  // v_fechas_marco_logico; solo si la vista trae null se usa el rollup
  // client-side sobre las fechas EFECTIVAS de las actividades descendientes.
  const fechaRPById = useMemo(() => {
    const prod = new Map<string, FechaRango>();
    productos.forEach((p) => {
      const hijos = actividades
        .filter((a) => a.producto_id === p.id)
        .map((a) => fechaEfectivaByAct.get(a.id) ?? { inicio: null, fin: null });
      prod.set(p.id, rollupRango(hijos));
    });
    const res = new Map<string, FechaRango>();
    resultados.forEach((r) => {
      const hijos = productos
        .filter((p) => p.resultado_id === r.id)
        .map((p) => prod.get(p.id) ?? { inicio: null, fin: null });
      res.set(r.id, rollupRango(hijos));
    });
    const m = new Map<string, FechaRango>();
    const merge = (id: string, roll: FechaRango) => {
      const v = fechaMLById.get(id);
      m.set(id, {
        inicio: v?.fecha_inicio ?? roll.inicio,
        fin: v?.fecha_fin ?? roll.fin,
      });
    };
    prod.forEach((roll, id) => merge(id, roll));
    res.forEach((roll, id) => merge(id, roll));
    return m;
  }, [productos, resultados, actividades, fechaEfectivaByAct, fechaMLById]);

  const [expanded, setExpanded] = useState<ExpandedMap>({});
  const toggle = useCallback((k: string) => setExpanded((s) => ({ ...s, [k]: !s[k] })), []);

  const lineasByAct = useMemo(() => {
    const m = new Map<string, LineaPpto[]>();
    (recursos.data ?? []).forEach((r) => {
      if (!r.actividad_id) return;
      const arr = m.get(r.actividad_id) ?? [];
      arr.push(r);
      m.set(r.actividad_id, arr);
    });
    return m;
  }, [recursos.data]);

  // Líneas de recursos_ppto (planificado original) agrupadas por actividad, para
  // el desglose por socio del panel de detalle.
  const socioLineasByAct = useMemo(() => {
    const m = new Map<string, LineaSocio[]>();
    (recursosSocio.data ?? []).forEach((l) => {
      if (!l.actividad_id) return;
      const arr = m.get(l.actividad_id) ?? [];
      arr.push(l);
      m.set(l.actividad_id, arr);
    });
    return m;
  }, [recursosSocio.data]);

  // Roster de socios de la entidad (distinct nombre_socio), para cotejo rápido.
  const socioRoster = useMemo(() => {
    const s = new Set<string>();
    (recursosSocio.data ?? []).forEach((l) => {
      if (l.nombre_socio && l.nombre_socio.trim() !== "") s.add(l.nombre_socio.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [recursosSocio.data]);

  // REAS-F3b-9: líneas movidas por reasignaciones APROBADAS de la entidad →
  // actividades y tipos (actividad:tipo_gasto_cat) que llevan "Reasignada".
  const reasigAprobadasQ = useQuery({
    queryKey: ["planif-reasig-aprobadas-lineas", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<string[]> => {
      const { data: cabs, error: e1 } = await supabase
        .from("reasignaciones")
        .select("id")
        .eq("entidad_id", entidadId!)
        .eq("estado", "aprobada");
      if (e1) throw e1;
      const ids = (cabs ?? []).map((c) => c.id);
      if (ids.length === 0) return [];
      const { data: movs, error: e2 } = await supabase
        .from("reasignacion_movimiento")
        .select("recurso_ppto_id")
        .in("reasignacion_id", ids);
      if (e2) throw e2;
      return Array.from(new Set((movs ?? []).map((m) => m.recurso_ppto_id)));
    },
  });
  const reasignadas = useMemo(() => {
    const movidas = new Set(reasigAprobadasQ.data ?? []);
    const acts = new Set<string>();
    const cats = new Set<string>();
    for (const l of recursos.data ?? []) {
      if (!l.recurso_ppto_id || !l.actividad_id || !movidas.has(l.recurso_ppto_id)) continue;
      acts.add(l.actividad_id);
      if (l.tipo_gasto_cat) cats.add(`${l.actividad_id}:${l.tipo_gasto_cat.trim()}`);
    }
    return { acts, cats };
  }, [reasigAprobadasQ.data, recursos.data]);
  // Fila 10: última reasignación aprobada (mayor num_solicitud) de la entidad.
  const ultimaReasigQ = useQuery({
    queryKey: ["planif-ultima-reasig-aprobada", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<UltimaReasig | null> => {
      const { data, error } = await supabase
        .from("reasignaciones")
        .select("num_solicitud, fecha_decision")
        .eq("entidad_id", entidadId!)
        .eq("estado", "aprobada")
        .not("num_solicitud", "is", null)
        .order("num_solicitud", { ascending: false })
        .limit(1);
      if (error) throw error;
      const r = data?.[0];
      return r && r.num_solicitud != null
        ? { num_solicitud: r.num_solicitud, fecha_decision: r.fecha_decision }
        : null;
    },
  });
  const ultimaReasig = ultimaReasigQ.data ?? null;

  // Fila 14: composición por socio de la contrapartida (CM / CNM) de un grupo
  // de actividades (y, opcionalmente, de un tipo). Usa el desglose que ya
  // existe: líneas de recursos_ppto con el vigente de v_linea_reasignacion
  // (sin fila en la vista → planificado original), igual que aggSocioRows.
  const vigentePorRecurso = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of recursos.data ?? []) {
      if (l.recurso_ppto_id) m.set(l.recurso_ppto_id, Number(l.ppto_actualizado_usd ?? 0));
    }
    return m;
  }, [recursos.data]);
  const desgloseSocios = useCallback(
    (actIdsGrupo: string[] | null, fuente: "CM" | "CNM", cat?: string): SocioMonto[] => {
      const ids = actIdsGrupo ? new Set(actIdsGrupo) : null;
      const m = new Map<string, number>();
      for (const l of recursosSocio.data ?? []) {
        if ((l.fuente ?? "").trim() !== fuente) continue;
        if (ids && (!l.actividad_id || !ids.has(l.actividad_id))) continue;
        if (cat !== undefined && (l.tipo_gasto_cat ?? "").trim() !== cat) continue;
        const socio = l.nombre_socio && l.nombre_socio.trim() !== "" ? l.nombre_socio.trim() : "Sin socio";
        const monto = vigentePorRecurso.get(l.id) ?? Number(l.total_ppto_usd ?? 0);
        m.set(socio, (m.get(socio) ?? 0) + monto);
      }
      return Array.from(m.entries())
        .map(([socio, monto]) => ({ socio, monto: Math.round(monto * 100) / 100 }))
        .filter((f) => Math.abs(f.monto) >= 0.005)
        .sort((a, b) => b.monto - a.monto || a.socio.localeCompare(b.socio));
    },
    [recursosSocio.data, vigentePorRecurso],
  );

  // Abre el detalle de la actividad y baja hasta su cadena de reasignaciones.
  const irACadena = useCallback((actId: string) => {
    setExpanded((s) => ({ ...s, [`a:${actId}`]: true }));
    window.setTimeout(() => {
      document.getElementById(`cadena-reasig-${actId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }, []);

  // Desglose por categoría (tipo_gasto_cat) por actividad. Reusa las mismas
  // líneas ya cargadas; suma vigente por fuente. Si una fuente no tiene línea
  // para esa categoría, la celda queda en null (se renderiza como "—").
  const catSubByAct = useMemo(() => {
    const m = new Map<string, CatSub[]>();
    lineasByAct.forEach((lineas, actId) => {
      const byCat = new Map<string, CatSub>();
      lineas.forEach((l) => {
        const cat = (l.tipo_gasto_cat ?? "").trim();
        if (!cat) return;
        let cs = byCat.get(cat);
        if (!cs) {
          cs = {
            categoria: cat,
            label: etiquetaTipo(cat, catLabel(cat)),
            original: 0,
            vigente: 0,
            porFuente: { SECO: null, CM: null, CNM: null },
          };
          byCat.set(cat, cs);
        }
        const orig = Number(l.ppto_planificado_usd ?? 0);
        const vig = Number(l.ppto_actualizado_usd ?? 0);
        cs.original += orig;
        cs.vigente += vig;
        const f = (l.fuente ?? "") as Fuente;
        if (f === "SECO" || f === "CM" || f === "CNM") {
          cs.porFuente[f] = (cs.porFuente[f] ?? 0) + vig;
        }
      });
      const arr = Array.from(byCat.values()).sort((a, b) => {
        if (b.vigente !== a.vigente) return b.vigente - a.vigente;
        return a.label.localeCompare(b.label);
      });
      m.set(actId, arr);
    });
    return m;
  }, [lineasByAct, etiquetaTipo]);

  const { actSub, prodSub, resSub, totalesFuente, totalVigente, totalOriginal } = useMemo(() => {
    const act = new Map<string, Sub>();
    actividades.forEach((a) => {
      const s = emptySub();
      (lineasByAct.get(a.id) ?? []).forEach((l) => {
        const orig = Number(l.ppto_planificado_usd ?? 0);
        const vig = Number(l.ppto_actualizado_usd ?? 0);
        s.original += orig;
        s.vigente += vig;
        const f = (l.fuente ?? "") as Fuente;
        if (f === "SECO" || f === "CM" || f === "CNM") s.porFuente[f] += vig;
      });
      act.set(a.id, s);
    });
    const prod = new Map<string, Sub>();
    productos.forEach((p) => {
      const s = emptySub();
      actividades.filter((a) => a.producto_id === p.id).forEach((a) => {
        const sa = act.get(a.id)!;
        s.original += sa.original;
        s.vigente += sa.vigente;
        FUENTES.forEach((f) => (s.porFuente[f] += sa.porFuente[f]));
      });
      prod.set(p.id, s);
    });
    const res = new Map<string, Sub>();
    resultados.forEach((r) => {
      const s = emptySub();
      productos.filter((p) => p.resultado_id === r.id).forEach((p) => {
        const sp = prod.get(p.id)!;
        s.original += sp.original;
        s.vigente += sp.vigente;
        FUENTES.forEach((f) => (s.porFuente[f] += sp.porFuente[f]));
      });
      res.set(r.id, s);
    });
    const tf: Record<Fuente, number> = { SECO: 0, CM: 0, CNM: 0 };
    let totV = 0;
    let totO = 0;
    res.forEach((s) => {
      totV += s.vigente;
      totO += s.original;
      FUENTES.forEach((f) => (tf[f] += s.porFuente[f]));
    });
    return { actSub: act, prodSub: prod, resSub: res, totalesFuente: tf, totalVigente: totV, totalOriginal: totO };
  }, [actividades, productos, resultados, lineasByAct]);

  // LOTE E1: este handler EXPANDE todo (marca resultados/productos como abiertos);
  // el rótulo 'Agrupar todo' era incorrecto → botón renombrado a 'Desplegar todo'.
  // Actividades de un resultado (para el desglose por socio de su fila).
  const actIdsDeResultado = (resultadoId: string): string[] => {
    const prodIds = new Set(productos.filter((p) => p.resultado_id === resultadoId).map((p) => p.id));
    return actividades.filter((a) => prodIds.has(a.producto_id)).map((a) => a.id);
  };

  const desplegarTodo = () => {
    const o: ExpandedMap = {};
    resultados.forEach((r) => {
      o[`r:${r.id}`] = true;
      o[`i:${r.id}`] = true;
    });
    productos.forEach((p) => (o[`p:${p.id}`] = true));
    setExpanded(o);
  };
  const replegarTodo = () => setExpanded({});

  const loading = marco.isLoading || recursos.isLoading;

  const [downloading, setDownloading] = useState(false);

  // Approved reasignaciones with a snapshot for this entidad (for version selector)
  const reasigVersiones = useQuery({
    queryKey: ["planif-versiones", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: snaps, error: e1 } = await supabase
        .from("reasignacion_snapshot")
        .select("reasignacion_id")
        .eq("entidad_id", entidadId!);
      if (e1) throw e1;
      const ids = Array.from(new Set((snaps ?? []).map((s) => s.reasignacion_id).filter((x): x is string => !!x)));
      if (ids.length === 0) return [] as Array<{ id: string; num_solicitud: number | null; titulo: string | null; fecha_decision: string | null; comentarios_decision: string | null }>;
      const { data, error } = await supabase
        .from("reasignaciones")
        .select("id, num_solicitud, titulo, fecha_decision, comentarios_decision")
        .in("id", ids)
        .eq("estado", "aprobada")
        .order("fecha_decision", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Array<{ id: string; num_solicitud: number | null; titulo: string | null; fecha_decision: string | null; comentarios_decision: string | null }>;
    },
  });

  // Fila 57: fecha de la "planificación de carga" (última corrección del lote
  // cargado). Una fila por entidad en v_planificacion_carga_fecha (P139 + P141).
  // La vista no está en los tipos generados (cast `as never`). Solo lectura.
  const cargaFechaQ = useQuery({
    queryKey: ["planif-carga-fecha", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from("v_planificacion_carga_fecha" as never)
        .select("fecha_carga")
        .eq("entidad_id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return (data as { fecha_carga: string | null } | null)?.fecha_carga ?? null;
    },
  });
  const rotuloCarga = cargaFechaQ.data
    ? `Planificación de carga (${formatFechaNumerica(cargaFechaQ.data)})`
    : "Planificación de carga";

  // A5: el número de cada reasignación es su POSICIÓN en el arreglo ASCENDENTE
  // que llega de la consulta (orden = idx + 1), así la 5 sigue siendo la 5 y no
  // cambian el nombre del archivo (_R5), el de la hoja (Versión R5) ni el
  // contenido. Fila 57: el desplegable va de lo más antiguo a lo más reciente
  // (Planificación de carga, Reasignación 1, 2… y "Vigente" al final), que es
  // el mismo orden de la consulta.
  const versionesAsc = useMemo(
    () => (reasigVersiones.data ?? []).map((r, idx) => ({ r, orden: idx + 1 })),
    [reasigVersiones.data],
  );

  // `version`: null = vigente; "carga" = planificación de carga (fila 57: lo
  // que entró por lote, sin ningún movimiento de reasignación; montos =
  // recursos_ppto.total_ppto_usd); objeto = foto de una reasignación.
  const handleDownload = useCallback(async (versionSel: { id: string; orden: number; fecha: string | null; justificacion: string | null; titulo: string | null; num_solicitud: number | null } | "carga" | null) => {
    if (downloading) return;
    setDownloading(true);
    try {
      const esCarga = versionSel === "carga";
      const version = esCarga ? null : versionSel;
      // Con foto propia (reasignación) o con los montos de carga: no usa los
      // subtotales vigentes de la pantalla.
      const conMontosPropios = esCarga || !!version;
      // If a past version is selected, load its snapshot and build alternate subtotals
      let snapActSub: Map<string, Sub> | null = null;
      let snapProdSub: Map<string, Sub> | null = null;
      let snapResSub: Map<string, Sub> | null = null;
      const snapTotalesFuente: Record<Fuente, number> = { SECO: 0, CM: 0, CNM: 0 };
      let snapTotalVigente = 0;
      let snapTotalOriginal = 0;

      // Fila 12: vigente por línea para la hoja "Planificación financiera".
      // En "Vigente", el de la pantalla; en una versión, el de su foto.
      let vigenteLineaXls = vigentePorRecurso;

      // Desglose por recurso/tipo de la hoja 1. En "carga" se arma abajo con
      // los montos cargados; en los demás casos, el de la pantalla.
      let catsXls = catSubByAct;

      if (conMontosPropios) {
        // Líneas con su monto original y su monto de la versión, por actividad.
        const lineasVersion: { actId: string | undefined; fuente: string | null; orig: number; vig: number }[] = [];
        vigenteLineaXls = new Map<string, number>();

        if (version) {
          const { data: snaps, error: eSnap } = await supabase
            .from("reasignacion_snapshot")
            .select("recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd")
            .eq("reasignacion_id", version.id)
            .eq("entidad_id", entidadId!);
          if (eSnap) throw eSnap;

          // map recurso_ppto_id -> actividad_id from already-loaded lines
          const recursoToAct = new Map<string, string>();
          (recursos.data ?? []).forEach((l) => {
            if (l.recurso_ppto_id && l.actividad_id) recursoToAct.set(l.recurso_ppto_id, l.actividad_id);
          });

          for (const s of snaps ?? []) {
            if (s.recurso_ppto_id) vigenteLineaXls.set(s.recurso_ppto_id, Number(s.ppto_actualizado_usd ?? 0));
            lineasVersion.push({
              actId: s.recurso_ppto_id ? recursoToAct.get(s.recurso_ppto_id) : undefined,
              fuente: s.fuente,
              orig: Number(s.ppto_original_usd ?? 0),
              vig: Number(s.ppto_actualizado_usd ?? 0),
            });
          }
        } else {
          // Planificación de carga: recursos_ppto.total_ppto_usd por recurso,
          // ya cargado en pantalla (recursosSocio). Sin foto y sin reasignaciones.
          const catsCarga = new Map<string, Map<string, CatSub>>();
          for (const l of recursosSocio.data ?? []) {
            const monto = Number(l.total_ppto_usd ?? 0);
            vigenteLineaXls.set(l.id, monto);
            lineasVersion.push({ actId: l.actividad_id ?? undefined, fuente: l.fuente, orig: monto, vig: monto });
            const cat = (l.tipo_gasto_cat ?? "").trim();
            if (!cat || !l.actividad_id) continue;
            const byCat = catsCarga.get(l.actividad_id) ?? new Map<string, CatSub>();
            catsCarga.set(l.actividad_id, byCat);
            let cs = byCat.get(cat);
            if (!cs) {
              cs = {
                categoria: cat,
                label: etiquetaTipo(cat, catLabel(cat)),
                original: 0,
                vigente: 0,
                porFuente: { SECO: null, CM: null, CNM: null },
              };
              byCat.set(cat, cs);
            }
            cs.original += monto;
            cs.vigente += monto;
            const f = (l.fuente ?? "").trim() as Fuente;
            if (f === "SECO" || f === "CM" || f === "CNM") cs.porFuente[f] = (cs.porFuente[f] ?? 0) + monto;
          }
          catsXls = new Map<string, CatSub[]>();
          catsCarga.forEach((byCat, actId) => {
            catsXls.set(
              actId,
              Array.from(byCat.values()).sort((a, b) =>
                b.vigente !== a.vigente ? b.vigente - a.vigente : a.label.localeCompare(b.label),
              ),
            );
          });
        }

        const act = new Map<string, Sub>();
        actividades.forEach((a) => act.set(a.id, emptySub()));
        lineasVersion.forEach((s) => {
          const actId = s.actId;
          if (!actId) return;
          const sub = act.get(actId);
          if (!sub) return;
          const orig = s.orig;
          const vig = s.vig;
          sub.original += orig;
          sub.vigente += vig;
          const f = (s.fuente ?? "").trim() as Fuente;
          if (f === "SECO" || f === "CM" || f === "CNM") sub.porFuente[f] += vig;
        });
        const prod = new Map<string, Sub>();
        productos.forEach((p) => {
          const s = emptySub();
          actividades.filter((a) => a.producto_id === p.id).forEach((a) => {
            const sa = act.get(a.id)!;
            s.original += sa.original;
            s.vigente += sa.vigente;
            FUENTES.forEach((f) => (s.porFuente[f] += sa.porFuente[f]));
          });
          prod.set(p.id, s);
        });
        const res = new Map<string, Sub>();
        resultados.forEach((r) => {
          const s = emptySub();
          productos.filter((p) => p.resultado_id === r.id).forEach((p) => {
            const sp = prod.get(p.id)!;
            s.original += sp.original;
            s.vigente += sp.vigente;
            FUENTES.forEach((f) => (s.porFuente[f] += sp.porFuente[f]));
          });
          res.set(r.id, s);
        });
        res.forEach((s) => {
          snapTotalVigente += s.vigente;
          snapTotalOriginal += s.original;
          FUENTES.forEach((f) => (snapTotalesFuente[f] += s.porFuente[f]));
        });
        snapActSub = act;
        snapProdSub = prod;
        snapResSub = res;
      }

      const useAct = snapActSub ?? actSub;
      const useProd = snapProdSub ?? prodSub;
      const useRes = snapResSub ?? resSub;
      const useTotV = conMontosPropios ? snapTotalVigente : totalVigente;
      const useTotO = conMontosPropios ? snapTotalOriginal : totalOriginal;
      const useTotF = conMontosPropios ? snapTotalesFuente : totalesFuente;
      const valorCol = esCarga
        ? "Planificación de carga (USD)"
        : version
          ? `Versión R${version.orden} (USD)`
          : "Vigente (USD)";

      // METAS-MULT-10: las metas 2 en adelante van en una fila propia debajo de
      // su actividad (mismo código, su unidad, su meta y su medio de
      // verificación), sin repetir fechas ni presupuesto. Se leen aquí para no
      // descargar a medias si la consulta de la pantalla aún no terminó.
      const metasXls = await fetchMetasActividad(actividades.map((x) => x.id));
      const metasAdicXls = (actId: string) => {
        const ms = metasXls.get(actId) ?? [];
        return ms.length > 1 ? ms.filter((m) => Number(m.n_meta) > 1) : [];
      };
      const descMetaXls = (m: { n_meta: number; medio_verificacion: string | null }) => {
        const medio = m.medio_verificacion?.trim() ?? "";
        return medio !== "" ? `Meta ${m.n_meta} · Medio de verificación: ${medio}` : `Meta ${m.n_meta}`;
      };

      // ----- Sheet 1: Planificación (R → P → A con subtotales) -----
      const header = [
        "Nivel",
        "Código",
        "Descripción",
        "Unidad",
        "Meta total",
        "Inicio",
        "Fin",
        "Original (USD)",
        valorCol,
        "SECO (USD)",
        "CM (USD)",
        "CNM (USD)",
      ];
      const rows: (string | number | null)[][] = [header];

      rows.push([
        "TOTAL",
        "",
        "Total entidad",
        "",
        "",
        "",
        "",
        useTotO,
        useTotV,
        useTotF.SECO,
        useTotF.CM,
        useTotF.CNM,
      ]);

      resultados.forEach((r) => {
        const rs = useRes.get(r.id) ?? emptySub();
        rows.push([
          "Resultado",
          r.codigo,
          r.descripcion,
          "",
          "",
          "",
          "",
          rs.original,
          rs.vigente,
          rs.porFuente.SECO,
          rs.porFuente.CM,
          rs.porFuente.CNM,
        ]);
        productos
          .filter((p) => p.resultado_id === r.id)
          .forEach((p) => {
            const ps = useProd.get(p.id) ?? emptySub();
            rows.push([
              "Producto",
              p.codigo,
              p.descripcion,
              "",
              "",
              "",
              "",
              ps.original,
              ps.vigente,
              ps.porFuente.SECO,
              ps.porFuente.CM,
              ps.porFuente.CNM,
            ]);
            actividades
              .filter((a) => a.producto_id === p.id)
              .forEach((a) => {
                const as = useAct.get(a.id) ?? emptySub();
                const af = fechaEfectivaByAct.get(a.id);
                rows.push([
                  "Actividad",
                  a.codigo,
                  a.descripcion,
                  a.unidad_medida ?? "",
                  a.meta_total ?? "",
                  af?.inicio ?? "",
                  af?.fin ?? "",
                  as.original,
                  as.vigente,
                  as.porFuente.SECO,
                  as.porFuente.CM,
                  as.porFuente.CNM,
                ]);
                metasAdicXls(a.id).forEach((m) => {
                  rows.push([
                    "Meta", a.codigo, `    ${descMetaXls(m)}`, m.unidad_medida ?? "", m.meta ?? "",
                    "", "", "", "", "", "", "",
                  ]);
                });
                // Desglose por recurso/tipo de gasto (mismo dato que pinta el nivel de detalle en pantalla).
                // Informativo: NO se suma a subtotales (ya están roll-up por actividad).
                const cats = catsXls.get(a.id) ?? [];
                cats.forEach((c) => {
                  rows.push([
                    recursoLabel,
                    "",
                    `    ${recursoLabel} — ${c.label}`,
                    "",
                    "",
                    "",
                    "",
                    "",
                    c.vigente,
                    c.porFuente.SECO ?? "",
                    c.porFuente.CM ?? "",
                    c.porFuente.CNM ?? "",
                  ]);
                });
              });
          });
      });

      const ws1 = XLSX.utils.aoa_to_sheet(rows);
      ws1["!cols"] = [
        { wch: 10 },
        { wch: 12 },
        { wch: 60 },
        { wch: 12 },
        { wch: 10 },
        { wch: 12 },
        { wch: 12 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
        { wch: 14 },
      ];

      // ----- Sheet 2: Reasignaciones aplicadas -----
      const recursoIds = (recursos.data ?? [])
        .map((l) => l.recurso_ppto_id)
        .filter((x): x is string => !!x);

      const header2 = ["Orden", "N° solicitud", "Título", "Fecha decisión", "Monto movido (USD)", "Justificación / comentarios"];
      const rows2: (string | number | null)[][] = [header2];

      // En "carga" no hay reasignaciones: esta hoja no se consulta ni se incluye.
      if (recursoIds.length > 0 && !esCarga) {
        const { data: movs } = await supabase
          .from("reasignacion_movimiento")
          .select("reasignacion_id, recurso_ppto_id, monto_usd, justificacion")
          .in("recurso_ppto_id", recursoIds);
        const reasigIds = Array.from(new Set((movs ?? []).map((m) => m.reasignacion_id)));
        if (reasigIds.length > 0) {
          const { data: cabs } = await supabase
            .from("reasignaciones")
            .select("id, titulo, num_solicitud, fecha_decision, comentarios_decision")
            .in("id", reasigIds)
            .eq("estado", "aprobada")
            .order("fecha_decision", { ascending: true });
          const cutoff = version?.fecha ?? null;
          const filtered = (cabs ?? []).filter((c) => {
            if (!cutoff) return true;
            if (!c.fecha_decision) return false;
            return c.fecha_decision <= cutoff;
          });
          filtered.forEach((c, idx) => {
            const ms = (movs ?? []).filter((m) => m.reasignacion_id === c.id);
            const montoMovido = ms
              .filter((m) => Number(m.monto_usd ?? 0) > 0)
              .reduce((a, m) => a + Number(m.monto_usd ?? 0), 0);
            const justs = Array.from(
              new Set(ms.map((m) => m.justificacion ?? "").filter((s) => s.length > 0)),
            ).join(" • ");
            const comentario = [c.comentarios_decision ?? "", justs].filter(Boolean).join(" — ");
            rows2.push([
              idx + 1,
              c.num_solicitud ?? "",
              c.titulo ?? "",
              c.fecha_decision ?? "",
              montoMovido,
              comentario,
            ]);
          });
        }
      }
      if (rows2.length === 1) {
        rows2.push(["—", "", version ? "Sin reasignaciones aplicadas hasta esta versión" : "Sin reasignaciones aplicadas a esta entidad", "", "", ""]);
      }
      const ws2 = XLSX.utils.aoa_to_sheet(rows2);
      ws2["!cols"] = [
        { wch: 8 },
        { wch: 14 },
        { wch: 40 },
        { wch: 14 },
        { wch: 16 },
        { wch: 80 },
      ];

      // ----- Fila 12: hoja "Planificación física" (una fila por actividad) -----
      const rowsFis: (string | number | null)[][] = [
        ["Resultado", "Producto", "Código de actividad", "Descripción de actividad", "Unidad", "Meta total", "Inicio", "Fin"],
      ];
      // ----- Fila 12: hoja "Planificación financiera" (actividad × fuente × socio × tipo) -----
      const tipoXls = mecanismo && /\bB\b/i.test(mecanismo) ? "Tipo de gasto" : "Tipo de recurso";
      const rowsFin: (string | number | null)[][] = [
        ["Código de actividad", "Fuente", "Socio", tipoXls, "Planificado (USD)", "Vigente (USD)"],
      ];
      const lineasSocioPorAct = new Map<string, LineaSocio[]>();
      (recursosSocio.data ?? []).forEach((l) => {
        if (!l.actividad_id) return;
        const arr = lineasSocioPorAct.get(l.actividad_id) ?? [];
        arr.push(l);
        lineasSocioPorAct.set(l.actividad_id, arr);
      });
      resultados.forEach((r) => {
        productos
          .filter((p) => p.resultado_id === r.id)
          .forEach((p) => {
            actividades
              .filter((a) => a.producto_id === p.id)
              .forEach((a) => {
                const af = fechaEfectivaByAct.get(a.id);
                rowsFis.push([
                  `${r.codigo} — ${r.descripcion}`,
                  `${p.codigo} — ${p.descripcion}`,
                  a.codigo,
                  a.descripcion,
                  a.unidad_medida ?? "",
                  a.meta_total ?? "",
                  formatFechaNumerica(af?.inicio, ""),
                  formatFechaNumerica(af?.fin, ""),
                ]);
                metasAdicXls(a.id).forEach((m) => {
                  rowsFis.push([
                    `${r.codigo} — ${r.descripcion}`,
                    `${p.codigo} — ${p.descripcion}`,
                    a.codigo,
                    descMetaXls(m),
                    m.unidad_medida ?? "",
                    m.meta ?? "",
                    "",
                    "",
                  ]);
                });
                aggSocioRows(lineasSocioPorAct.get(a.id) ?? [], vigenteLineaXls).forEach((sr) => {
                  rowsFin.push([
                    a.codigo,
                    sr.fuente,
                    sr.socio ?? "",
                    sr.tipoCat || sr.tipoGasto
                      ? etiquetaTipo(sr.tipoCat, sr.tipoGasto ? catLabel(sr.tipoGasto) : null)
                      : "",
                    sr.total,
                    sr.vigente,
                  ]);
                });
              });
          });
      });
      const wsFis = XLSX.utils.aoa_to_sheet(rowsFis);
      wsFis["!cols"] = [{ wch: 40 }, { wch: 40 }, { wch: 18 }, { wch: 60 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];
      const wsFin = XLSX.utils.aoa_to_sheet(rowsFin);
      wsFin["!cols"] = [{ wch: 18 }, { wch: 10 }, { wch: 36 }, { wch: 36 }, { wch: 18 }, { wch: 18 }];

      const wb = XLSX.utils.book_new();
      const sheet1Name = esCarga ? "Planificación de carga" : version ? `Versión R${version.orden}` : "Planificación";
      XLSX.utils.book_append_sheet(wb, ws1, sheet1Name);
      XLSX.utils.book_append_sheet(wb, wsFis, "Planificación física");
      XLSX.utils.book_append_sheet(wb, wsFin, "Planificación financiera");
      if (!esCarga) XLSX.utils.book_append_sheet(wb, ws2, "Reasignaciones aplicadas");
      const suffix = esCarga ? "_carga" : version ? `_R${version.orden}` : "_vigente";
      const fname = `planificacion_${safeSlug(entidadNombre)}${suffix}_${todayStamp()}.xlsx`;
      XLSX.writeFile(demoWb(wb), fname);
      toast.success(
        esCarga
          ? "Planificación de carga descargada"
          : version
            ? `Versión R${version.orden} descargada`
            : "Planificación vigente descargada",
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al generar el Excel");
    } finally {
      setDownloading(false);
    }
  }, [downloading, resultados, productos, actividades, fechaEfectivaByAct, resSub, prodSub, actSub, totalVigente, totalOriginal, totalesFuente, recursos.data, entidadId, entidadNombre, catSubByAct, recursoLabel, recursosSocio.data, vigentePorRecurso, etiquetaTipo, mecanismo]);

  // 9 columns: descripción + Unidad + Meta + Inicio + Fin + Presupuesto + SECO + CM + CNM
  const COL_COUNT = 9;

  return (
    <TooltipProvider>
      <div className="max-w-[1400px] mx-auto p-6">
        <header className="mb-4">
          <h1 className="text-lg font-semibold">Planificación operativa y financiera</h1>
          <p className="text-sm text-muted-foreground">
            Vista única del marco lógico con presupuesto vigente y fuentes de financiamiento.
          </p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Presupuesto vigente, con todas las reasignaciones que ya tienen no objeción.
          </div>
        </header>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={desplegarTodo}>
              Desplegar todo
            </Button>
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={replegarTodo}>
              Replegar todo
            </Button>
          </div>
          {canEdit && (
          <div className="flex items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={downloading || loading}
                >
                  {downloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Descargar planificación
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Elegir versión
                </DropdownMenuLabel>
                {/* Fila 57: de lo más antiguo a lo más reciente. Primero la
                    planificación de carga (aparece aunque no haya reasignaciones),
                    luego cada reasignación y "Vigente" al final. */}
                <DropdownMenuItem onSelect={() => handleDownload("carga")}>
                  <span className="text-xs font-medium">{rotuloCarga}</span>
                </DropdownMenuItem>
                {versionesAsc.map(({ r, orden }) => {
                  const justif = r.comentarios_decision ?? r.titulo ?? "";
                  return (
                    <DropdownMenuItem
                      key={r.id}
                      onSelect={() =>
                        handleDownload({
                          id: r.id,
                          orden,
                          fecha: r.fecha_decision,
                          justificacion: justif,
                          titulo: r.titulo,
                          num_solicitud: r.num_solicitud,
                        })
                      }
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-medium">
                          Reasignación {orden}
                          <span className="text-muted-foreground"> · {formatFechaNumerica(r.fecha_decision)}</span>
                        </span>
                        {justif ? (
                          <span className="text-[10px] text-muted-foreground truncate max-w-[18rem]">{justif}</span>
                        ) : null}
                      </div>
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => handleDownload(null)}>
                  <div className="flex flex-col">
                    <span className="text-xs font-medium">Vigente</span>
                    {/* Mismo rótulo de la tarjeta Total: última reasignación
                        aprobada. Sin ninguna, el texto de siempre. */}
                    <span className="text-[10px] text-muted-foreground">
                      {ultimaReasig
                        ? `Reasignación ${ultimaReasig.num_solicitud}${
                            ultimaReasig.fecha_decision ? ` · ${formatFechaNumerica(ultimaReasig.fecha_decision)}` : ""
                          }`
                        : "Última versión consolidada"}
                    </span>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button asChild variant="outline" size="sm" className="h-8 text-xs">
              <Link to={`${activa.base}/reasignaciones/historial` as string}>
                <History className="h-3.5 w-3.5" /> Historial de reasignaciones
              </Link>
            </Button>
            {/* ML-02: en modo lectura no se crea nada; descarga e historial quedan. */}
            {!activa.soloLectura && (
              <Button asChild size="sm" className="h-8 text-xs">
                <Link to="/dashboard/entidad/reasignaciones/nueva">
                  <Plus className="h-3.5 w-3.5" /> Crear reasignación
                </Link>
              </Button>
            )}
          </div>
          )}
        </div>

        {loading ? (
          <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">Cargando…</div>
        ) : resultados.length === 0 ? (
          <EmptyBox msg="La planificación aún no ha sido cargada para esta entidad." />
        ) : (
          <>
            {/* Fila 13: tarjetas de totales y socios, encima de la tabla. */}
            <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-card p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Total <VigenteBadge />
                  <UltimaReasigNota ultima={ultimaReasig} />
                </div>
                <div className="mt-0.5 text-base font-semibold tabular-nums">{fmtUSD(totalVigente)}</div>
                {totalOriginal !== totalVigente && (
                  <div className="text-[10px] text-muted-foreground tabular-nums">
                    Original: {fmtUSD(totalOriginal)}
                  </div>
                )}
              </div>
              {FUENTES.map((f) => (
                <div key={f} className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{f}</div>
                  <div className="mt-0.5 text-base font-semibold tabular-nums">
                    {f === "SECO" ? (
                      fmtUSD(totalesFuente[f])
                    ) : (
                      <MontoContrapartida fuente={f} valor={totalesFuente[f]} obtener={() => desgloseSocios(null, f)} />
                    )}
                  </div>
                  <div className="text-[10px] text-muted-foreground tabular-nums">
                    {totalVigente > 0 ? Math.round((totalesFuente[f] / totalVigente) * 100) : 0}% del vigente
                  </div>
                </div>
              ))}
            </div>

            {socioRoster.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <Users className="h-3.5 w-3.5 opacity-70" />
                <span className="font-medium uppercase tracking-wider text-[10px]">Socios y aliados</span>
                {socioRoster.map((s) => (
                  <span key={s} className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-foreground/80">
                    {s}
                  </span>
                ))}
              </div>
            )}
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              {/* A1-a: el scroll vive acá (alto acotado + overflow en los dos
                  ejes). Sin un contenedor que scrollee de verdad, el `sticky` de
                  la cabecera no se activa: el que scrollea es la página. */}
              <div className="max-h-[calc(100vh-20rem)] overflow-auto">
                <table className="w-full text-xs">
                  {/* A1-a: fondo por BLOQUE de columnas. Va en <colgroup> porque
                      el fondo de columna se pinta DEBAJO del de fila, así la
                      jerarquía (resultado / producto) sigue leyéndose encima.
                      Dos tonos alternados —el máximo que admite la ficha para
                      cuatro bloques— y la separación la marca la divisoria. */}
                  <colgroup>
                    <col />
                    {/* Fila 11: columnas físicas (unidad, meta, inicio, fin) con el
                        mismo tono de las columnas físicas de Avance de ejecución. */}
                    <col span={4} className="bg-tabla-bloque-b" />
                    <col className="bg-tabla-bloque-a" />
                    <col className="bg-tabla-bloque-b" />
                    <col className="bg-tabla-bloque-a" />
                    <col className="bg-tabla-bloque-b" />
                  </colgroup>
                  <thead className="text-tabla-suave">
                    <tr>
                      {/* Esquina cabecera x columna congelada: el mayor z de las
                          dos, y fondo opaco. */}
                      <th className="sticky left-0 top-0 z-30 w-[280px] min-w-[280px] max-w-[280px] bg-tabla-cabecera px-3 py-2 text-left font-medium">
                        Código / Descripción
                      </th>
                      <th className={TH_FIJO + " w-24 text-center"}>Unidad de medida</th>
                      <th className={TH_FIJO + " w-20 text-center"}>Meta total</th>
                      <th className={TH_FIJO + " w-24 text-center"}>Inicio de ejecución</th>
                      <th className={TH_FIJO + " w-24 text-center"}>Fin de ejecución</th>
                      <th className={TH_FIJO + " w-36 text-right " + DIV}>
                        Presupuesto total <VigenteBadge />
                        <UltimaReasigNota ultima={ultimaReasig} />
                      </th>
                      <th className={TH_FIJO + " w-24 text-right " + DIV}>SECO</th>
                      <th className={TH_FIJO + " w-24 text-right " + DIV}>CM</th>
                      <th className={TH_FIJO + " w-24 text-right " + DIV}>CNM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultados.map((r) => {
                      const rKey = `r:${r.id}`;
                      const rOpen = expanded[rKey] ?? false;
                      const rs = resSub.get(r.id) ?? emptySub();
                      const rf = fechaRPById.get(r.id);
                      const prods = productos.filter((p) => p.resultado_id === r.id);
                      const inds = indicadoresIntermedios?.get(r.id) ?? [];
                      const iKey = `i:${r.id}`;
                      const iOpen = expanded[iKey] ?? false;
                      return (
                        <Fragment key={r.id}>
                          <tr className="group border-t border-border bg-muted/30 hover:bg-muted/40">
                            {/* A1-a: columna del marco lógico congelada, con fondo
                                OPACO propio (el de la fila no viaja con la celda
                                sticky) y hover propio. */}
                            <td className="sticky left-0 z-10 w-[280px] max-w-[280px] bg-tabla-nivel-2 px-2 py-1.5 group-hover:bg-tabla-hover">
                              <button
                                type="button"
                                onClick={() => toggle(rKey)}
                                aria-expanded={rOpen}
                                className="flex w-full items-center gap-2 text-left rounded"
                              >
                                <Chevron open={rOpen} />
                                <CodeChip>{r.codigo}</CodeChip>
                                <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug font-medium">{r.descripcion}</span>
                              </button>
                            </td>
                            <td /><td />
                            <td className="px-2 py-1.5 text-center text-tabla-suave">{formatFechaNumerica(rf?.inicio)}</td>
                            <td className="px-2 py-1.5 text-center text-tabla-suave">{formatFechaNumerica(rf?.fin)}</td>
                            <td
                              className={
                                TD_MONTO_RES +
                                DIV +
                                (rs.original !== rs.vigente ? " text-amber-900" : "")
                              }
                            >
                              {fmtUSD(rs.vigente)}
                            </td>
                            <td className={TD_MONTO_RES + DIV}>{fmtUSD(rs.porFuente.SECO)}</td>
                            <td className={TD_MONTO_RES + DIV}>
                              <MontoContrapartida fuente="CM" valor={rs.porFuente.CM} obtener={() => desgloseSocios(actIdsDeResultado(r.id), "CM")} />
                            </td>
                            <td className={TD_MONTO_RES + DIV}>
                              <MontoContrapartida fuente="CNM" valor={rs.porFuente.CNM} obtener={() => desgloseSocios(actIdsDeResultado(r.id), "CNM")} />
                            </td>
                          </tr>

                          {/* IND-INT-02: los indicadores van en una fila plegable,
                              cerrada por defecto; sin indicadores no hay fila.
                              IND-INT-02b: como los productos, solo se ve con el
                              resultado desplegado, y va antes de ellos. */}
                          {rOpen && inds.length > 0 && (
                            <tr className="group border-t border-border/60 hover:bg-muted/40">
                              <td className="sticky left-0 z-10 w-[280px] max-w-[280px] bg-tabla-nivel-2 px-2 py-1.5 pl-8 group-hover:bg-tabla-hover">
                                <button
                                  type="button"
                                  onClick={() => toggle(iKey)}
                                  aria-expanded={iOpen}
                                  className="flex w-full items-center gap-2 text-left rounded"
                                >
                                  <Chevron open={iOpen} />
                                  <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug">
                                    Indicadores del resultado ({inds.length})
                                  </span>
                                </button>
                              </td>
                              <td colSpan={COL_COUNT - 1} />
                            </tr>
                          )}
                          {/* IND-INT-01: una línea por indicador de resultado intermedio. */}
                          {rOpen && iOpen && inds.map((ind) => (
                            <tr key={ind.id} className="group border-t border-border/60 hover:bg-muted/40">
                              <td className="sticky left-0 z-10 w-[280px] max-w-[280px] bg-tabla-nivel-2 px-2 py-1.5 pl-14 group-hover:bg-tabla-hover">
                                <div className="flex items-start gap-2">
                                  <CodeChip>{ind.codigo_indicador}</CodeChip>
                                  <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug">{ind.descripcion}</span>
                                </div>
                              </td>
                              <td className="px-2 py-1.5 text-center text-tabla-suave whitespace-normal break-words">{ind.unidad_medida?.trim() || "–"}</td>
                              <td className="px-2 py-1.5 text-center whitespace-normal break-words">{ind.meta?.trim() || "–"}</td>
                              <td colSpan={COL_COUNT - 3} />
                            </tr>
                          ))}

                          {rOpen && prods.length === 0 && (
                            <tr>
                              <td
                                colSpan={COL_COUNT}
                                className="bg-card px-10 py-2 text-xs text-tabla-suave"
                              >
                                Sin productos.
                              </td>
                            </tr>
                          )}

                          {rOpen && prods.map((p) => {
                            const pKey = `p:${p.id}`;
                            const pOpen = expanded[pKey] ?? false;
                            const ps = prodSub.get(p.id) ?? emptySub();
                            const pf = fechaRPById.get(p.id);
                            const acts = actividades.filter((a) => a.producto_id === p.id);
                            return (
                              <Fragment key={p.id}>
                                <tr className="group border-t border-border/60 bg-muted/10 hover:bg-muted/25">
                                  <td className="sticky left-0 z-10 w-[280px] max-w-[280px] bg-tabla-nivel-1 px-2 py-1.5 pl-6 group-hover:bg-tabla-hover">
                                    <button
                                      type="button"
                                      onClick={() => toggle(pKey)}
                                      aria-expanded={pOpen}
                                      className="flex w-full items-center gap-2 text-left rounded"
                                    >
                                      <Chevron open={pOpen} />
                                      <CodeChip>{p.codigo}</CodeChip>
                                      <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug">{p.descripcion}</span>
                                    </button>
                                  </td>
                                  <td /><td />
                                  <td className="px-2 py-1.5 text-center text-tabla-suave">{formatFechaNumerica(pf?.inicio)}</td>
                                  <td className="px-2 py-1.5 text-center text-tabla-suave">{formatFechaNumerica(pf?.fin)}</td>
                                  <td className={TD_MONTO + DIV + (ps.original !== ps.vigente ? AMBAR : "")}>
                                    {fmtUSD(ps.vigente)}
                                  </td>
                                  <td className={TD_MONTO + DIV}>{fmtUSD(ps.porFuente.SECO)}</td>
                                  <td className={TD_MONTO + DIV}>
                                    <MontoContrapartida fuente="CM" valor={ps.porFuente.CM} obtener={() => desgloseSocios(acts.map((x) => x.id), "CM")} />
                                  </td>
                                  <td className={TD_MONTO + DIV}>
                                    <MontoContrapartida fuente="CNM" valor={ps.porFuente.CNM} obtener={() => desgloseSocios(acts.map((x) => x.id), "CNM")} />
                                  </td>
                                </tr>

                                {pOpen && acts.length === 0 && (
                                  <tr>
                                    <td colSpan={COL_COUNT} className="bg-card px-14 py-2 text-xs text-tabla-suave">Sin actividades.</td>
                                  </tr>
                                )}

                                {pOpen && acts.map((a) => {
                                  const aSub = actSub.get(a.id) ?? emptySub();
                                  const aKey = `a:${a.id}`;
                                  const aOpen = expanded[aKey] ?? false;
                                  const cambiada = aSub.original !== aSub.vigente;
                                  const lineas = lineasByAct.get(a.id) ?? [];
                                  const cats = catSubByAct.get(a.id) ?? [];
                                  const catKey = `cat:${a.id}`;
                                  const catOpen = expanded[catKey] ?? false;
                                  const hasCats = cats.length > 0;
                                  const af = fechaEfectivaByAct.get(a.id);
                                  // METAS-MULT-09: con varias metas, la actividad sigue en una
                                  // sola fila; Unidad y Meta total apilan una línea por meta
                                  // (orden n_meta), cada unidad con su medio de verificación
                                  // en el globito. Con una sola, la fila no cambia.
                                  const metasAct = metasPorActividad.get(a.id) ?? [];
                                  const variasMetas = metasAct.length > 1;
                                  const metasOrdenadas = variasMetas
                                    ? [...metasAct].sort((x, y) => Number(x.n_meta) - Number(y.n_meta))
                                    : metasAct;
                                  return (
                                    <Fragment key={a.id}>
                                      <tr className={"group border-t border-border/40 hover:bg-muted/10 " + (cambiada ? "bg-amber-50/40" : "")}>
                                        <td className={"sticky left-0 z-10 w-[280px] max-w-[280px] px-2 py-1.5 pl-12 group-hover:bg-tabla-hover " + (cambiada ? "bg-tabla-alerta" : "bg-card")}>
                                          <div className="flex items-center gap-2">
                                            {hasCats ? (
                                              <button
                                                type="button"
                                                onClick={() => toggle(catKey)}
                                                aria-expanded={catOpen}
                                                aria-label={catOpen ? `Ocultar ${recursoLabel.toLowerCase()}` : `Ver ${recursoLabel.toLowerCase()}`}
                                                className="rounded"
                                              >
                                                <Chevron open={catOpen} />
                                              </button>
                                            ) : (
                                              <span className="w-3.5" />
                                            )}
                                            <CodeChip>{a.codigo}</CodeChip>
                                            {reasignadas.acts.has(a.id) && (
                                              <ReasignadaTag onClick={() => irACadena(a.id)} />
                                            )}
                                            <div className="min-w-0 flex-1">
                                              <Truncate text={a.descripcion} />
                                              {!variasMetas && a.medio_verificacion && a.medio_verificacion.trim() !== "" ? (
                                                <div className="mt-1 text-[11px] text-muted-foreground whitespace-normal break-words">
                                                  <span className="font-medium">Medio de verificación:</span>{" "}
                                                  {a.medio_verificacion}
                                                </div>
                                              ) : null}
                                            </div>
                                          </div>
                                        </td>
                                        {variasMetas ? (
                                          <td colSpan={2} className="px-0 py-0 align-middle">
                                            {metasOrdenadas.map((m) => {
                                              const medio = m.medio_verificacion?.trim() ?? "";
                                              return (
                                                <div
                                                  key={m.n_meta}
                                                  className="grid grid-cols-[6fr_5fr] items-center border-t border-border/40 first:border-t-0"
                                                >
                                                  <div className="flex items-center justify-center gap-1 px-2 py-1.5 text-center text-tabla-suave whitespace-normal break-words">
                                                    <span className="min-w-0">{m.unidad_medida ?? "—"}</span>
                                                    {medio !== "" ? (
                                                      <Tooltip>
                                                        <TooltipTrigger asChild>
                                                          <button
                                                            type="button"
                                                            className="inline-flex shrink-0 opacity-70 hover:opacity-100"
                                                            aria-label={`Medio de verificación de la meta ${m.n_meta}`}
                                                          >
                                                            <Info className="h-3 w-3" />
                                                          </button>
                                                        </TooltipTrigger>
                                                        <TooltipContent className="max-w-xs">Medio de verificación: {medio}</TooltipContent>
                                                      </Tooltip>
                                                    ) : null}
                                                  </div>
                                                  <div className="px-2 py-1.5 text-center tabular-nums">{m.meta ?? "—"}</div>
                                                </div>
                                              );
                                            })}
                                          </td>
                                        ) : (
                                          <>
                                            <td className="px-2 py-1.5 text-center text-tabla-suave">{a.unidad_medida ?? "—"}</td>
                                            <td className="px-2 py-1.5 text-center tabular-nums">{a.meta_total ?? "—"}</td>
                                          </>
                                        )}
                                        <td className="px-2 py-1.5 text-center text-tabla-suave">{formatFechaNumerica(af?.inicio)}</td>
                                        <td className="px-2 py-1.5 text-center text-tabla-suave">{formatFechaNumerica(af?.fin)}</td>
                                        <td className={TD_MONTO + DIV + (cambiada ? AMBAR : "")}>
                                          <div className="flex items-center justify-end gap-1.5">
                                            <span>{fmtUSD(aSub.vigente)}</span>
                                            <button
                                              type="button"
                                              onClick={() => toggle(aKey)}
                                              aria-expanded={aOpen}
                                              className="text-[10px] text-primary hover:underline"
                                            >
                                              {aOpen ? "ocultar detalle" : "ver detalle"}
                                            </button>
                                          </div>
                                        </td>
                                        <td className={TD_MONTO + DIV}>{fmtUSD(aSub.porFuente.SECO)}</td>
                                        <td className={TD_MONTO + DIV}>
                                          <MontoContrapartida fuente="CM" valor={aSub.porFuente.CM} obtener={() => desgloseSocios([a.id], "CM")} />
                                        </td>
                                        <td className={TD_MONTO + DIV}>
                                          <MontoContrapartida fuente="CNM" valor={aSub.porFuente.CNM} obtener={() => desgloseSocios([a.id], "CNM")} />
                                        </td>
                                      </tr>
                                      {catOpen && cats.map((c) => {
                                        const camb = c.original !== c.vigente;
                                        return (
                                          <tr
                                            key={`${a.id}:${c.categoria}`}
                                            className={"group border-t border-border/20 text-[11px] text-foreground/80 " + (camb ? "bg-amber-50/25" : "bg-muted/5")}
                                          >
                                            <td className={"sticky left-0 z-10 w-[280px] max-w-[280px] px-2 py-1 pl-[4.5rem] group-hover:bg-tabla-hover " + (camb ? "bg-tabla-alerta-suave" : "bg-card")}>
                                              <div className="flex items-center gap-2">
                                                <span className="w-3.5" />
                                                <span className="inline-flex items-center rounded bg-muted/70 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-tabla-suave">
                                                  {recursoLabel}
                                                </span>
                                                <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug">{c.label}</span>
                                                {reasignadas.cats.has(`${a.id}:${c.categoria}`) && (
                                                  <ReasignadaTag onClick={() => irACadena(a.id)} />
                                                )}
                                              </div>
                                            </td>
                                            <td /><td /><td /><td />
                                            <td className={TD_CAT + DIV + (camb ? AMBAR : "")}>
                                              <span className="inline-flex items-center gap-1">
                                                {fmtUSD(c.vigente)}
                                                {camb ? <VigenteBadge /> : null}
                                              </span>
                                            </td>
                                            <td className={TD_CAT + DIV}>
                                              {c.porFuente.SECO === null ? <Guion /> : fmtUSD(c.porFuente.SECO)}
                                            </td>
                                            <td className={TD_CAT + DIV}>
                                              {c.porFuente.CM === null ? <Guion /> : (
                                                <MontoContrapartida fuente="CM" valor={c.porFuente.CM} obtener={() => desgloseSocios([a.id], "CM", c.categoria)} />
                                              )}
                                            </td>
                                            <td className={TD_CAT + DIV}>
                                              {c.porFuente.CNM === null ? <Guion /> : (
                                                <MontoContrapartida fuente="CNM" valor={c.porFuente.CNM} obtener={() => desgloseSocios([a.id], "CNM", c.categoria)} />
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                      {aOpen && (
                                        <tr>
                                          <td colSpan={COL_COUNT} className="bg-tabla-nivel-1 px-12 py-3">
                                            <ActividadDetalle
                                              actividadId={a.id}
                                              lineas={lineas}
                                              original={aSub.original}
                                              vigente={aSub.vigente}
                                              socioLineas={socioLineasByAct.get(a.id) ?? []}
                                              socioLoading={recursosSocio.isLoading}
                                              recursoLabel={recursoLabel}
                                              etiquetaTipo={etiquetaTipo}
                                            />
                                          </td>
                                        </tr>
                                      )}
                                    </Fragment>
                                  );
                                })}
                              </Fragment>
                            );
                          })}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/40 font-semibold">
                    <tr className="border-t-2 border-border">
                      <td className="sticky left-0 z-10 bg-tabla-total px-3 py-2 text-right">Total entidad</td>
                      <td /><td /><td /><td />
                      <td
                        className={
                          "px-3 py-2 text-right tabular-nums " +
                          DIV +
                          (totalOriginal !== totalVigente ? " text-amber-900" : "")
                        }
                      >
                        {fmtUSD(totalVigente)}
                      </td>
                      <td className={"px-3 py-2 text-right tabular-nums " + DIV}>{fmtUSD(totalesFuente.SECO)}</td>
                      <td className={"px-3 py-2 text-right tabular-nums " + DIV}>
                        <MontoContrapartida fuente="CM" valor={totalesFuente.CM} obtener={() => desgloseSocios(null, "CM")} />
                      </td>
                      <td className={"px-3 py-2 text-right tabular-nums " + DIV}>
                        <MontoContrapartida fuente="CNM" valor={totalesFuente.CNM} obtener={() => desgloseSocios(null, "CNM")} />
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

          </>
        )}
      </div>
    </TooltipProvider>
  );
}
