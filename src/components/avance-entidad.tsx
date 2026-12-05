import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Info, Users, Loader2, Layers, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ExportButton } from "@/components/export-button";
import { safeSlug, todayStamp } from "@/lib/export";
import { buildTree, type Fuente, type FuenteFiltro, type Nivel, type Node, type Row, type SemaforoRaw } from "@/lib/avance-arbol";
import { armarHojasAvance } from "@/lib/avance-excel";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatFechaNumerica, hoyLima } from "@/lib/fecha";
import { formatoEtiquetaTipo, useEtiquetaTipoGasto } from "@/lib/tipo-gasto-etiqueta";
import { colorAvance, LEYENDA_SEMAFORO } from "@/lib/semaforo";
import { topePct } from "@/lib/avance-fisico";
import { montoUSD } from "@/lib/moneda";
import { AvanceFisicoTarjetas } from "@/components/avance-fisico-tarjetas";
import { claveProducto, fisicoMostrable, useAvanceFisicoTarjetas, type IndiceFisico } from "@/lib/avance-fisico-tarjetas";
import { AvisoExcedenteFinanciero } from "@/components/aviso-excedente-financiero";
import { excedenteUsd, topePctFinanciero } from "@/lib/excedente-financiero";
import { AvanceMetaTrimestral } from "@/components/avance-meta-trimestral";
import { fetchAvanceMetasMes, fetchMetasActividad, pctMeta } from "@/lib/metas-actividad";
import { anexoMeta, etiquetaTrimestre, fetchMetaTrimestral, fetchMetaTrimestralRecurso, periodosConMeta } from "@/lib/meta-trimestral";


type Sem = "verde" | "ambar" | "rojo" | "gris";

function mapSem(s: SemaforoRaw): Sem {
  if (s === "verde") return "verde";
  if (s === "amarillo") return "ambar";
  if (s === "rojo") return "rojo";
  return "gris";
}

const SEM_COLOR: Record<Sem, string> = {
  verde: "#16a34a",
  ambar: "#d97706",
  rojo: "#dc2626",
  gris: "#9ca3af",
};

// Filas 25 y 52: símbolo delante de la cifra ("USD 1,250.00").
const fmtUSD = (n: number | null | undefined) => montoUSD(n, 2);

// Fila 42: semáforo de un % con los mismos cortes y colores del semáforo de
// ejecución (helper único de lib/semaforo; aquí no se repite ningún número).
function semDePct(pct: number | null | undefined): Sem {
  const c = colorAvance(pct === null || pct === undefined ? null : Number(pct));
  return c === "verde" ? "verde" : c === "amarillo" ? "ambar" : c === "rojo" ? "rojo" : "gris";
}
const fmtPct = (n: number | null | undefined) => {
  if (n === null || n === undefined) return "—";
  return `${Number(n).toFixed(1)}%`;
};
const fmtNum = (n: number | null | undefined) => {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  if (Number.isNaN(v)) return "—";
  return v.toLocaleString("es-PE", { maximumFractionDigits: 2 });
};


// Segunda vuelta 1.2: en las celdas de la tabla el semáforo va al doble
// (`grande`: 20 px en vez de 10 px).
function Dot({ tone, title, grande }: { tone: Sem; title?: string; grande?: boolean }) {
  return (
    <span
      className={`inline-block rounded-full align-middle ${grande ? "h-5 w-5" : "h-2.5 w-2.5"}`}
      style={{ backgroundColor: SEM_COLOR[tone] }}
      aria-label={title ?? tone}
      title={title}
    />
  );
}

function ProgressBar({ pct, tone }: { pct: number | null; tone: Sem }) {
  if (pct === null || pct === undefined) {
    return <div className="h-1.5 w-12 rounded-full bg-muted" />;
  }
  const p = Number(pct);
  const clamped = Math.min(100, Math.max(0, p));
  return (
    <div className="flex items-center gap-1.5">
      <div className="relative h-1.5 w-12 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full"
          style={{ width: `${clamped}%`, backgroundColor: SEM_COLOR[tone] }}
        />
      </div>
    </div>
  );
}

function KPI({ label, value, tone, sub, hint }: {
  label: string;
  value: string;
  tone?: Sem;
  sub?: string;
  hint?: string;
}) {
  return (
    <div className="@container rounded-lg border border-border bg-card p-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        {hint && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" className="inline-flex text-muted-foreground/70 hover:text-foreground" aria-label={`Qué es ${label}`}>
                <Info className="h-3 w-3" />
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs font-normal normal-case tracking-normal">
              {hint}
            </TooltipContent>
          </Tooltip>
        )}
        {tone && <Dot tone={tone} />}
      </div>
      {/* Fila 54: el monto va en una sola línea; si la tarjeta se angosta, la
          letra se reduce con el ancho de la tarjeta (de 20 px hasta 12 px). */}
      <div className="mt-1 whitespace-nowrap text-[clamp(0.75rem,9.5cqw,1.25rem)] font-semibold leading-7 tabular-nums text-foreground">
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

// Fila 51: nota bajo el valor de las dos tarjetas de avance acumulado.
const INCLUYE_COMPROMETIDO = "Incluye PPTO comprometido";

// QW-02 §2: globito (ⓘ) de cada encabezado financiero. Textos literales.
const AYUDA = {
  // Desgloses por socio y por recurso: el texto de siempre.
  vigente: "Planificado más o menos las reasignaciones aprobadas. Es la base de todos los porcentajes.",
  // Fila 56: solo para la columna "PPTO PLANIFICADO VIGENTE (USD)" de la tabla principal.
  vigenteTabla: 'Incluye reasignaciones. Para descargar tu "planificación de carga" ir a la vista de Planificación.',
  ejecutado: "Lo pagado: comprobantes y valorizaciones registrados, más el acumulado de la carga histórica.",
  pctEjecutado: "Ejecutado ÷ Vigente × 100.",
  semaforo:
    "Se pinta con el % ejecutado. Rojo: menos de 45 %. Amarillo: de 45 % a 65 %. Verde: más de 65 %. Lo comprometido no cambia el color.",
  comprometido: "Contratado y todavía no pagado (productos de contrato pendientes).",
  avance: "Ejecutado + Comprometido.",
  pctAvance: "Avance acumulado ÷ Vigente × 100.",
  semaforoAvance: "Se pinta con el % avance acumulado, con los mismos cortes del semáforo de ejecución.",
  saldo: "Vigente − Avance acumulado.",
  // PED-112: solo para la columna "SALDO DISPONIBLE (USD)" de la tabla principal.
  saldoTabla: "PPTO vigente − Avance acumulado.",
  // METAS-MULT-03: regla de porcentajes en actividades con varias metas.
  pctFisico: "En actividades con varias metas es el promedio de sus metas, cada una hasta 100 %.",
} as const;

// METAS-MULT-03: línea por meta debajo de la actividad con varias metas
// (unidad, meta, ejecutado acumulado, % y su semáforo). El % físico y el
// semáforo de la ACTIVIDAD no se calculan aquí: se leen de la vista.
type LineaMetaAvance = {
  n_meta: number;
  unidad: string | null;
  meta: number | null;
  ejecutado: number;
  pct: number | null;
  /** METAS-MULT-08: medio de verificación de ESTA meta (vacío si no tiene). */
  medio: string;
};
type MetasPorActividad = Map<string, LineaMetaAvance[]>;
const claveActividad = (r: string | null | undefined, p: string | null | undefined, a: string | null | undefined) =>
  `${(r ?? "").trim()}|${(p ?? "").trim()}|${(a ?? "").trim()}`;

// Fila 46: ícono de semáforo en los encabezados, en vez de la palabra.
// Segunda vuelta 1.2: al doble (40 px en vez de 20 px).
function IconoSemaforo() {
  return (
    <span role="img" aria-label="Semáforo" title="Semáforo" className="text-[40px] leading-none">
      🚥
    </span>
  );
}

function ThAyuda({
  texto,
  nombre,
  ayuda,
  centro,
}: {
  texto: React.ReactNode;
  /** Nombre para el lector de pantalla cuando `texto` no es un texto. */
  nombre?: string;
  ayuda: string;
  centro?: boolean;
}) {
  return (
    <span className={`inline-flex items-center gap-1 ${centro ? "justify-center" : "justify-end"}`}>
      {texto}
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className="inline-flex opacity-70 hover:opacity-100" aria-label={`Qué es ${nombre ?? (typeof texto === "string" ? texto : "esta columna")}`}>
            <Info className="h-3 w-3" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs font-normal normal-case tracking-normal">{ayuda}</TooltipContent>
      </Tooltip>
    </span>
  );
}

// ── Drill-down por socio (sub-tabla dentro de la fila de actividad) ──────────
// Lee v_contrapartida_socio_actividad filtrando por la entidad de la pantalla +
// el código de actividad de la fila. socio es etiqueta LOCAL de la entidad:
// el filtro entidad_id + actividad (+ RLS security_invoker) garantiza que solo
// se ven los socios de ESA actividad y ESA entidad; jamás se cruzan entidades.
type SocioContrapartidaRow = {
  socio: string | null;
  fuente: Fuente | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  tipo_gasto_cat: string | null;
};

// Orden de fuentes: CM antes que CNM (mismo criterio que el desglose de PR #95).
const FUENTE_ORDEN: Record<string, number> = { SECO: 0, CM: 1, CNM: 2 };

// Número total de columnas de la tabla del árbol (para el colSpan del detalle).
// Resultado / Producto / Actividad + 4 físicas (Meta · Ejecutado · % ·
// semáforo) + 9 financieras (Vigente · [A] Ejecutado · % ejecutado ·
// semáforo · [B] Comprometido · Avance acumulado · % avance acumulado ·
// semáforo · Saldo). El grupo físico va primero. "Planificado" se oculta
// (fila 55): sigue en los datos y en la descarga Excel.
const COL_COUNT = 15;

// Oculto hasta que el Programa defina el umbral (MEC-A-20). El cálculo del
// desfase (desfasePp) se conserva; solo no se pinta el distintivo.
const MOSTRAR_DESFASE: boolean = false;

// Franjas del bloque financiero. A = "PPTO Ejecutado (USD)" (define el
// semáforo de ejecución); B = "PPTO Comprometido (USD)" (referencial).
const FRANJA_A_CELDA = "font-medium";
const FRANJA_A_TH = "bg-tabla-franja-ejec text-tabla-franja-ejec-texto";
const FRANJA_B_TH = "bg-tabla-franja-avance";

// A1-a: clases comunes de la 2.ª fila de la cabecera fija. `top-7` la ancla
// justo debajo de la fila agrupadora (que mide exactamente h-7 = 28px), así los
// DOS niveles quedan pegados arriba. Fondo OPACO: con alfa las filas se leen por
// debajo. z-20: encima de las filas, por debajo de modales/tooltips/popovers (z-50).
// QW-02: entre las dos va la fila de franjas (h-6 = 24px), así que la 2.ª fila
// de encabezados se ancla en 28 + 24 = 52px.
const TH_FIJO = "sticky top-[52px] z-20 bg-tabla-cabecera px-2 py-2 font-medium";
// PED-113: encabezado largo partido en dos líneas con un corte fijo, para no
// ensanchar la columna. La fila de columnas ya mide más que dos líneas (ícono
// de semáforo de 40 px), así que los `top-*` de la cabecera fija no cambian.
function DosLineas({ a, b }: { a: string; b: string }) {
  return (
    <span className="inline-block leading-tight">
      {a}
      <br />
      {b}
    </span>
  );
}

// Franjas del segundo nivel de encabezado (debajo de la agrupadora de 28 px).
const TH_FRANJA = "sticky top-7 z-20 h-6 whitespace-nowrap border-border px-2 text-center font-medium";

function SocioDetalle({ entidadId, actividadCode }: { entidadId: string; actividadCode: string }) {
  const q = useQuery({
    queryKey: ["v-contrapartida-socio", entidadId, actividadCode],
    queryFn: async (): Promise<SocioContrapartidaRow[]> => {
      const { data, error } = await supabase
        .from("v_contrapartida_socio_actividad" as never)
        .select("socio, fuente, tipo_gasto_cat, ppto_vigente_usd, ejecutado_usd, saldo_usd, pct_ejecucion")
        .eq("entidad_id", entidadId)
        .eq("actividad", actividadCode);
      if (error) throw error;
      return (data ?? []) as SocioContrapartidaRow[];
    },
    // Un timeout de la vista no se arregla reintentando: cada intento cuesta ~8 s más.
    retry: false,
  });

  // Etiqueta legible del tipo de gasto según el catálogo del mecanismo de la
  // entidad (Mec B con su número de categoría). Misma queryKey y forma que
  // RecursoDetalle: comparten caché.
  const mecQ = useQuery({
    queryKey: ["entidad-mecanismo", entidadId],
    queryFn: async () => {
      const { data } = await supabase
        .from("entidades")
        .select("mecanismo")
        .eq("id", entidadId)
        .maybeSingle();
      return { mecanismo: (data?.mecanismo as "A" | "B") ?? null };
    },
  });
  const mecanismo = mecQ.data?.mecanismo ?? null;
  const etiquetaTipo = useEtiquetaTipoGasto(mecanismo);
  // Vocabulario de la plataforma (decidido 5-oct): Mec A "Tipo de recurso", Mec B
  // "Tipo de gasto". Mientras no se sabe el mecanismo, "Tipo" (nunca "Tipo de gasto" en Mec A).
  const encabezadoTipo = mecanismo === "A" ? "Tipo de recurso" : mecanismo === "B" ? "Tipo de gasto" : "Tipo";

  // Orden: fuente (CM, CNM), socio, tipo de gasto. Sin tipo, al final del socio.
  const filas = useMemo(() => {
    const rows = (q.data ?? []).map((r) => ({
      ...r,
      etiquetaTipo: r.tipo_gasto_cat ? etiquetaTipo(r.tipo_gasto_cat) : null,
    }));
    rows.sort((a, b) => {
      const fa = FUENTE_ORDEN[a.fuente ?? ""] ?? 99;
      const fb = FUENTE_ORDEN[b.fuente ?? ""] ?? 99;
      if (fa !== fb) return fa - fb;
      const s = (a.socio ?? "").localeCompare(b.socio ?? "");
      if (s !== 0) return s;
      if (!a.etiquetaTipo !== !b.etiquetaTipo) return a.etiquetaTipo ? -1 : 1;
      return (a.etiquetaTipo ?? "").localeCompare(b.etiquetaTipo ?? "", "es", { numeric: true });
    });
    return rows;
  }, [q.data, etiquetaTipo]);

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        <Users className="h-3 w-3" /> Detalle por socio
        <span className="normal-case tracking-normal text-muted-foreground/70">(contrapartida de esta actividad)</span>
      </div>
      {q.isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
        </div>
      ) : q.isError ? (
        <div className="text-xs text-red-700">No se pudo cargar el detalle por socio (la consulta tardó demasiado o falló).</div>
      ) : filas.length === 0 ? (
        <div className="text-xs text-muted-foreground">Esta actividad no tiene socios de contrapartida (CM/CNM).</div>
      ) : (
        <div className="overflow-x-auto rounded border border-border bg-card">
          <table className="w-full text-[11px]">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Socio</th>
                <th className="px-2 py-1.5 text-left font-medium">Fuente</th>
                <th className="px-2 py-1.5 text-left font-medium">{encabezadoTipo}</th>
                {/* QW-02: la columna muestra ppto_vigente_usd: se rotula "Vigente".
                    Sin comprometido (decisión 16-oct): solo la franja A. */}
                <th className="px-2 py-1.5 text-right font-medium"><ThAyuda texto="Vigente" ayuda={AYUDA.vigente} /></th>
                <th className={`px-2 py-1.5 text-right font-medium ${FRANJA_A_TH}`}><ThAyuda texto="Ejecutado" ayuda={AYUDA.ejecutado} /></th>
                <th className={`px-2 py-1.5 text-right font-medium ${FRANJA_A_TH}`}><ThAyuda texto="% ejecutado" ayuda={AYUDA.pctEjecutado} /></th>
                <th className="px-2 py-1.5 text-right font-medium"><ThAyuda texto="Saldo" ayuda={AYUDA.saldo} /></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r, i) => {
                // Línea en 0 (plan y ejecutado en cero, p. ej. abierta por una
                // reasignación): se muestra igual, en gris, para que se vea dónde
                // se puede registrar gasto.
                const enCero = Number(r.ppto_vigente_usd ?? 0) === 0 && Number(r.ejecutado_usd ?? 0) === 0;
                return (
                <tr
                  key={`${r.fuente ?? ""}|${r.socio ?? ""}|${r.tipo_gasto_cat ?? ""}|${i}`}
                  className={`border-t border-border/40 ${enCero ? "text-muted-foreground" : ""}`}
                  title={enCero ? "Recurso habilitado en cero" : undefined}
                >
                  <td className="px-2 py-1 whitespace-normal break-words">
                    {r.socio ?? <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-2 py-1">
                    <span className="inline-flex items-center rounded bg-muted/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {r.fuente || "—"}
                    </span>
                  </td>
                  <td className="px-2 py-1 whitespace-normal break-words">
                    {r.etiquetaTipo ?? <span className="text-muted-foreground">Sin clasificar</span>}
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{fmtUSD(r.ppto_vigente_usd)}</td>
                  <td className={`bg-tabla-franja-ejec px-2 py-1 text-right tabular-nums ${FRANJA_A_CELDA}`}>{fmtUSD(r.ejecutado_usd)}</td>
                  <td className={`bg-tabla-franja-ejec px-2 py-1 text-right tabular-nums ${FRANJA_A_CELDA}`}>
                    {fmtPct(topePctFinanciero(r.pct_ejecucion))}
                    <AvisoExcedenteFinanciero fuente={r.fuente} monto={excedenteUsd(r.ejecutado_usd, r.ppto_vigente_usd)} className="text-[10px]" />
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{fmtUSD(r.saldo_usd)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Desglose por recurso SECO (sub-tabla dentro de la fila de actividad) ──────
// Lee las filas nivel='detalle' de v_avance_consolidado_91: el último nivel del
// ROLLUP (actividad + fuente + tipo_gasto_cat), con la MISMA semántica que la
// fila de actividad. Nada se recalcula acá: montos, %, saldo y semáforo se
// muestran tal como vienen de la vista. Solo SECO: CM/CNM quedan fuera hasta la
// consulta con el Programa.
type RecursoDetalleRow = {
  resultado: string | null;
  producto: string | null;
  actividad: string | null;
  tipo_gasto_cat: string | null;
  ppto_planificado_usd: number | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  pct_avance: number | null;
  semaforo: string | null;
};

type TipoGastoEtiqueta = { codigo: string; etiqueta: string; orden: number };

function RecursoDetalle({
  entidadId,
  resultadoCode,
  productoCode,
  actividadCode,
  ejecutadoActividad,
}: {
  entidadId: string;
  resultadoCode: string;
  productoCode: string;
  actividadCode: string;
  ejecutadoActividad: number;
}) {
  // Una sola consulta por entidad (se dispara al primer expand y react-query la
  // comparte entre todas las actividades abiertas); el filtro por actividad es
  // en cliente.
  const q = useQuery({
    queryKey: ["v-avance-consolidado-91-detalle-seco", entidadId],
    queryFn: async (): Promise<RecursoDetalleRow[]> => {
      const { data, error } = await supabase
        .from("v_avance_consolidado_91")
        .select("resultado, producto, actividad, tipo_gasto_cat, ppto_planificado_usd, ppto_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd, pct_ejecucion, pct_avance, semaforo")
        .eq("entidad_id", entidadId)
        .eq("fuente", "SECO")
        .eq("nivel", "detalle");
      if (error) throw error;
      return (data ?? []) as RecursoDetalleRow[];
    },
  });

  // Etiquetas legibles: catálogo de tipo de gasto POR MECANISMO de la entidad.
  // Si no hay etiqueta (o el catálogo no carga), se muestra el código tal cual.
  // Misma queryKey y misma forma ({ mecanismo }) que kanban y tdr: comparten
  // caché, así que la forma del dato tiene que coincidir.
  const mecQ = useQuery({
    queryKey: ["entidad-mecanismo", entidadId],
    queryFn: async () => {
      const { data } = await supabase
        .from("entidades")
        .select("mecanismo")
        .eq("id", entidadId)
        .maybeSingle();
      return { mecanismo: (data?.mecanismo as "A" | "B") ?? null };
    },
  });
  const mecanismo = mecQ.data?.mecanismo ?? null;
  const catQ = useQuery({
    queryKey: ["tipo-gasto-catalogo-etiquetas", mecanismo],
    enabled: !!mecanismo,
    queryFn: async (): Promise<TipoGastoEtiqueta[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", mecanismo!);
      if (error) throw error;
      return (data ?? []) as TipoGastoEtiqueta[];
    },
  });

  const { filas, sumaEjecutado } = useMemo(() => {
    const cat = new Map((catQ.data ?? []).map((c) => [c.codigo, c]));
    // Enlace por los TRES códigos (resultado + producto + actividad), no solo
    // por el de actividad.
    const propias = (q.data ?? []).filter(
      (r) => r.resultado === resultadoCode && r.producto === productoCode && r.actividad === actividadCode,
    );
    // El cuadre se mide sobre TODAS las filas de la actividad, incluidas las
    // que después se ocultan por estar en cero.
    const suma = propias.reduce((s, r) => s + Number(r.ejecutado_usd ?? 0), 0);
    const visibles = propias
      // Ocultar filas sin vigente, ejecutado ni comprometido. Con ejecutado sin
      // vigente sí se muestra (sobre-ejecución real).
      .filter(
        (r) =>
          Number(r.ppto_vigente_usd ?? 0) !== 0 ||
          Number(r.ejecutado_usd ?? 0) !== 0 ||
          Number(r.comprometido_usd ?? 0) !== 0,
      )
      .map((r) => {
        const c = r.tipo_gasto_cat ? cat.get(r.tipo_gasto_cat) : undefined;
        return { ...r, etiqueta: c?.etiqueta ?? r.tipo_gasto_cat, orden: c?.orden ?? Number.MAX_SAFE_INTEGER };
      });
    // "Sin clasificar" (tipo_gasto_cat nulo) va al final.
    visibles.sort((a, b) => {
      if (!a.tipo_gasto_cat !== !b.tipo_gasto_cat) return a.tipo_gasto_cat ? -1 : 1;
      if (a.orden !== b.orden) return a.orden - b.orden;
      return (a.tipo_gasto_cat ?? "").localeCompare(b.tipo_gasto_cat ?? "");
    });
    return { filas: visibles, sumaEjecutado: suma };
  }, [q.data, catQ.data, resultadoCode, productoCode, actividadCode]);

  const diferencia = sumaEjecutado - ejecutadoActividad;
  const descuadre = q.isSuccess && Math.abs(diferencia) > 0.01 + 1e-9;

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        <Layers className="h-3 w-3" /> Desglose por recurso
        <span className="normal-case tracking-normal text-muted-foreground/70">(SECO de esta actividad)</span>
      </div>
      {descuadre && (
        <div
          role="alert"
          className="mb-2 flex items-start gap-1.5 rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            Descuadre: la suma del ejecutado por recurso ({fmtUSD(sumaEjecutado)}) no coincide con el ejecutado de la
            actividad ({fmtUSD(ejecutadoActividad)}). Diferencia: {fmtUSD(diferencia)}.
          </span>
        </div>
      )}
      {q.isLoading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
        </div>
      ) : q.isError ? (
        <div className="text-xs text-red-700">No se pudo cargar el desglose por recurso.</div>
      ) : filas.length === 0 ? (
        <div className="text-xs text-muted-foreground">Esta actividad no tiene recursos SECO con presupuesto ni ejecución.</div>
      ) : (
        <div className="overflow-x-auto rounded border border-border bg-card">
          <table className="w-full text-[11px]">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Recurso</th>
                {/* QW-02: mismo orden y franjas que la tabla principal. */}
                <th className="px-2 py-1.5 text-right font-medium"><ThAyuda texto="Vigente" ayuda={AYUDA.vigente} /></th>
                <th className={`px-2 py-1.5 text-right font-medium ${FRANJA_A_TH}`}><ThAyuda texto="Ejecutado" ayuda={AYUDA.ejecutado} /></th>
                <th className={`px-2 py-1.5 text-right font-medium ${FRANJA_A_TH}`}><ThAyuda texto="% ejecutado" ayuda={AYUDA.pctEjecutado} /></th>
                <th className={`px-2 py-1.5 text-center font-medium ${FRANJA_A_TH}`}><ThAyuda texto={<IconoSemaforo />} nombre="Semáforo de ejecución" ayuda={AYUDA.semaforo} centro /></th>
                <th className={`px-2 py-1.5 text-right font-medium ${FRANJA_B_TH}`}><ThAyuda texto="Comprometido" ayuda={AYUDA.comprometido} /></th>
                <th className={`px-2 py-1.5 text-right font-medium ${FRANJA_B_TH}`}><ThAyuda texto="Avance acumulado" ayuda={AYUDA.avance} /></th>
                <th className={`px-2 py-1.5 text-right font-medium ${FRANJA_B_TH}`}><ThAyuda texto="% avance acumulado" ayuda={AYUDA.pctAvance} /></th>
                <th className="px-2 py-1.5 text-right font-medium"><ThAyuda texto="Saldo" ayuda={AYUDA.saldo} /></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r, i) => (
                <tr key={`${r.tipo_gasto_cat ?? "sin_clasificar"}|${i}`} className="border-t border-border/40">
                  <td className="px-2 py-1 whitespace-normal break-words">
                    {r.tipo_gasto_cat ? r.etiqueta : <span className="text-amber-700 italic">Sin clasificar</span>}
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{fmtUSD(r.ppto_vigente_usd)}</td>
                  <td className={`bg-tabla-franja-ejec px-2 py-1 text-right tabular-nums ${FRANJA_A_CELDA}`}>{fmtUSD(r.ejecutado_usd)}</td>
                  <td className={`bg-tabla-franja-ejec px-2 py-1 text-right tabular-nums ${FRANJA_A_CELDA}`}>{fmtPct(topePctFinanciero(r.pct_ejecucion))}</td>
                  <td className="bg-tabla-franja-ejec px-2 py-1 text-center">
                    <Dot grande tone={mapSem(r.semaforo as SemaforoRaw)} title={r.semaforo ?? undefined} />
                  </td>
                  <td className="bg-tabla-franja-avance px-2 py-1 text-right tabular-nums">{fmtUSD(r.comprometido_usd)}</td>
                  <td className="bg-tabla-franja-avance px-2 py-1 text-right tabular-nums">
                    {fmtUSD(Number(r.ejecutado_usd ?? 0) + Number(r.comprometido_usd ?? 0))}
                  </td>
                  <td className="bg-tabla-franja-avance px-2 py-1 text-right tabular-nums">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      {fmtPct(topePctFinanciero(r.pct_avance))}
                      <Dot tone={semDePct(r.pct_avance)} title="Semáforo del % avance acumulado" />
                    </span>
                  </td>
                  <td className="px-2 py-1 text-right tabular-nums">{fmtUSD(r.saldo_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

interface RowProps {
  node: Node;
  depth: number;
  expanded: Set<string>;
  toggle: (k: string) => void;
  entidadId: string | null;
  socioOpen: Set<string>;
  toggleSocio: (k: string) => void;
  // Códigos de resultado y producto de los ancestros: el desglose por recurso
  // enlaza por los tres códigos, no solo por el de actividad.
  resultadoCode: string | null;
  productoCode: string | null;
  mostrarRecurso: boolean;
  recursoOpen: Set<string>;
  toggleRecurso: (k: string) => void;
  /** Físico de resultados y productos (v_avance_fisico_tarjetas, corte acumulado). */
  fisico: IndiceFisico;
  /** Líneas por meta de las actividades con varias metas, por código R|P|A. */
  metas: MetasPorActividad;
}

function TreeRow({ node, depth, expanded, toggle, entidadId, socioOpen, toggleSocio, resultadoCode, productoCode, mostrarRecurso, recursoOpen, toggleRecurso, fisico, metas }: RowProps) {
  const lineasMeta =
    node.level === "actividad" ? metas.get(claveActividad(resultadoCode, productoCode, node.code)) : undefined;
  const isOpen = expanded.has(node.key);
  const socioIsOpen = socioOpen.has(node.key);
  const hasChildren = node.children.length > 0;
  const a = node.agg;
  // Delta planificado→vigente: mismo signo y estilo ámbar que planificacion.tsx
  // (movimiento por reasignaciones dentro de la plataforma). Sin recálculo: los
  // montos vienen round2 de la vista.
  const pptoCambiado = a.ppto_planificado_usd !== a.ppto_vigente_usd;
  const deltaPpto = a.ppto_vigente_usd - a.ppto_planificado_usd;
  const toneFin = mapSem(a.semaforo_financiero);
  const toneFis = mapSem(a.semaforo_fisico);
  const isResultado = node.level === "resultado";
  const isProducto = node.level === "producto";
  const isActividad = node.level === "actividad";
  const subtotal = !isActividad;
  // Segunda vuelta 1.3: en resultado y producto el % físico y su semáforo
  // salen de v_avance_fisico_tarjetas (anidado). Meta y Ejecutado quedan vacíos:
  // sumar metas de distinta unidad no tiene sentido.
  const filaFisicoNivel = isResultado
    ? fisico.porResultadoCodigo.get((node.code ?? "").trim())
    : isProducto
      ? fisico.porProductoCodigo.get(claveProducto(resultadoCode, node.code))
      : undefined;
  const fisicoNivel = filaFisicoNivel ? fisicoMostrable(filaFisicoNivel) : null;
  const toneFisNivel: Sem =
    fisicoNivel?.color === "verde" ? "verde" : fisicoNivel?.color === "amarillo" ? "ambar" : fisicoNivel?.color === "rojo" ? "rojo" : "gris";
  const label = `${node.code ?? ""}${node.desc ? " — " + node.desc : ""}`;
  // Hijos: heredan el código propio como ancestro de su nivel.
  const resCodeHijos = node.level === "resultado" ? node.code : resultadoCode;
  const prodCodeHijos = node.level === "producto" ? node.code : productoCode;
  const puedeRecurso =
    isActividad && mostrarRecurso && !!entidadId && !!node.code && !!resultadoCode && !!productoCode;
  const recursoIsOpen = puedeRecurso && recursoOpen.has(node.key);

  // ZOOM-47: desfase técnico-financiero por ACTIVIDAD (cruce planificado vs ejecutado):
  // |avance financiero % − avance físico %| en puntos (pp). QW-01: no es semáforo,
  // se muestra solo el número, sin color ni umbral.
  const fisicoConDato =
    a.semaforo_fisico === "verde" ||
    a.semaforo_fisico === "amarillo" ||
    a.semaforo_fisico === "rojo";
  // QW-02e: ejecutado físico mayor que la meta (con meta > 0).
  const superaMeta =
    isActividad &&
    a.meta_fisica != null &&
    a.ejecutado_fisico != null &&
    Number(a.meta_fisica) > 0 &&
    Number(a.ejecutado_fisico) > Number(a.meta_fisica);
  const pctFisicoReal = superaMeta
    ? Math.round((Number(a.ejecutado_fisico) / Number(a.meta_fisica)) * 1000) / 10
    : null;
  const desfasePp =
    isActividad && fisicoConDato && a.pct_avance != null && a.pct_fisico != null
      ? Math.abs((topePctFinanciero(a.pct_avance) ?? 0) - (topePct(a.pct_fisico) ?? 0))
      : null;

  return (
    <>
      <tr
        className={`group border-b border-border ${subtotal ? "bg-muted/30 font-medium" : ""} ${isResultado ? "bg-muted/50" : ""} hover:bg-muted/60`}
      >
        {/* A1-a: columna del marco lógico congelada. Fondo OPACO propio (el de la
            fila no viaja con la celda sticky) y hover propio, para que no se lea
            texto encimado al scrollear en horizontal. */}
        <td
          className={`sticky left-0 z-10 w-[300px] min-w-[300px] max-w-[300px] px-2 py-1.5 group-hover:bg-tabla-hover ${
            isResultado ? "bg-tabla-nivel-3" : subtotal ? "bg-tabla-nivel-2" : "bg-card"
          }`}
        >
          <div className="flex items-start gap-1" style={{ paddingLeft: `${depth * 16}px` }}>
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggle(node.key)}
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-muted"
                aria-label={isOpen ? "Agrupar" : "Expandir"}
              >
                <ChevronRight className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-90" : ""}`} />
              </button>
            ) : (
              <span className="inline-block w-5 shrink-0" />
            )}
            <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug">{label}</span>
            {/* Oculto hasta que el Programa defina el umbral (MEC-A-20) */}
            {MOSTRAR_DESFASE && desfasePp != null && Math.round(desfasePp) > 0 && (
              <span
                title={`Desfase técnico-financiero de ${desfasePp.toFixed(0)} pp entre el avance financiero y el físico de la actividad.`}
                className="mt-0.5 shrink-0 inline-flex items-center px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground"
              >
                desfase {desfasePp.toFixed(0)}pp
              </span>
            )}
          </div>
          {isActividad && entidadId && node.code && (
            <div className="flex flex-wrap gap-x-3" style={{ paddingLeft: `${depth * 16 + 20}px` }}>
              <button
                type="button"
                onClick={() => toggleSocio(node.key)}
                className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-tabla-suave underline underline-offset-2 hover:text-foreground"
                aria-expanded={socioIsOpen}
              >
                <ChevronRight className={`h-3 w-3 transition-transform ${socioIsOpen ? "rotate-90" : ""}`} />
                {socioIsOpen ? "ocultar detalle por socio" : "ver detalle por socio"}
              </button>
              {puedeRecurso && (
                <button
                  type="button"
                  onClick={() => toggleRecurso(node.key)}
                  className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-tabla-suave underline underline-offset-2 hover:text-foreground"
                  aria-expanded={recursoIsOpen}
                >
                  <ChevronRight className={`h-3 w-3 transition-transform ${recursoIsOpen ? "rotate-90" : ""}`} />
                  {recursoIsOpen ? "ocultar desglose por recurso" : "ver desglose por recurso"}
                </button>
              )}
            </div>
          )}
        </td>
        {/* Fila 47: "Ejecución física" va primero, antes del presupuesto. */}
        {/* ASESORA-16NOV: la meta y su unidad de medida van en columnas separadas;
            la unidad salta de línea para no empujar la tabla (fila 76). */}
        {/* PED-114: Meta y Ejecutado físicos van centrados. */}
        <td className="hidden border-l-2 border-border px-1.5 py-1.5 text-center text-xs tabular-nums md:table-cell">
          {isActividad && !lineasMeta ? fmtNum(a.meta_fisica) : null}
        </td>
        <td className="hidden w-[180px] min-w-[140px] max-w-[180px] px-1.5 py-1.5 text-left text-[11px] leading-snug whitespace-normal break-words text-tabla-suave md:table-cell">
          {isActividad && !lineasMeta ? (a.unidad_fisica ?? "—") : null}
        </td>
        <td className="hidden px-1.5 py-1.5 text-center tabular-nums text-xs md:table-cell">
          {isActividad && !lineasMeta ? fmtNum(a.ejecutado_fisico) : null}
        </td>
        <td className="border-l-2 border-border px-1.5 py-1.5 md:border-l-0">
          {isActividad ? (
            <div className="flex items-center justify-end gap-2">
              {/* F1B-06: % físico mostrado con tope de 100. */}
              <span className="text-xs tabular-nums">{fmtPct(topePct(a.pct_fisico))}</span>
              <ProgressBar pct={a.pct_fisico} tone={toneFis} />
            </div>
          ) : fisicoNivel ? (
            <div className="flex items-center justify-end gap-2">
              <span className="text-xs tabular-nums">{fmtPct(fisicoNivel.pct)}</span>
              <ProgressBar pct={fisicoNivel.pct} tone={toneFisNivel} />
            </div>
          ) : null}
          {/* QW-02e: ejecutado físico por encima de la meta (p. ej. un monto
              registrado como unidades). El % sigue con tope de 100 (decisión
              21-oct); el % real solo va en el globito. */}
          {isActividad && superaMeta ? (
            <div className="mt-0.5 flex justify-end">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-0.5 text-[10px] font-medium leading-tight text-amber-800 dark:text-amber-300"
                  >
                    <AlertTriangle className="h-3 w-3" /> Supera la meta
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs font-normal normal-case tracking-normal">
                  Ejecutado {fmtNum(a.ejecutado_fisico)} sobre meta {fmtNum(a.meta_fisica)} = {fmtNum(pctFisicoReal)} %. Revisa el reporte mensual.
                </TooltipContent>
              </Tooltip>
            </div>
          ) : null}
        </td>
        <td className="px-1.5 py-1.5 text-center">
          {isActividad ? (
            <Dot grande tone={toneFis} title={a.semaforo_fisico ?? undefined} />
          ) : fisicoNivel ? (
            <Dot grande tone={toneFisNivel} title="Semáforo del avance físico" />
          ) : null}
        </td>
        {/* Financiero */}
        <td className="border-l-2 border-border px-1.5 py-1.5 text-right tabular-nums">
          <div className={pptoCambiado ? "text-amber-900 font-medium" : ""}>{fmtUSD(a.ppto_vigente_usd)}</div>
          {pptoCambiado && (
            <div
              className="text-[10px] text-amber-900 tabular-nums"
              title="movimiento por reasignaciones dentro de la plataforma"
            >
              {(deltaPpto >= 0 ? "+" : "") + fmtUSD(deltaPpto)}
            </div>
          )}
        </td>
        {/* Franja A · ejecución: Ejecutado · % ejecutado · Semáforo de ejecución */}
        <td className={`border-l border-border px-1.5 py-1.5 text-right tabular-nums ${FRANJA_A_CELDA}`}>
          {fmtUSD(a.ejecutado_usd)}
        </td>
        <td className={`px-1.5 py-1.5 ${FRANJA_A_CELDA}`}>
          <div className="flex items-center justify-end gap-2">
            {/* F1B-07: % y barra con tope de 100; el excedente va como monto.
                QW-02: la barra va con el % ejecutado (el que pinta el semáforo). */}
            <span className="text-xs tabular-nums">{fmtPct(topePctFinanciero(a.pct_ejecucion))}</span>
            <ProgressBar pct={a.pct_ejecucion} tone={toneFin} />
          </div>
          {a.excedentes.map((x) => (
            <AvisoExcedenteFinanciero
              key={x.fuente}
              fuente={x.fuente}
              monto={x.monto}
              conFuente
              className="text-right text-[10px] leading-tight"
            />
          ))}
        </td>
        <td className="px-1.5 py-1.5 text-center">
          <Dot grande tone={toneFin} title={a.semaforo_financiero ?? undefined} />
        </td>
        {/* Franja B · PPTO Comprometido (referencial). */}
        <td className="hidden border-l border-border px-1.5 py-1.5 text-right tabular-nums md:table-cell">{fmtUSD(a.comprometido_usd)}</td>
        <td className="hidden px-1.5 py-1.5 text-right tabular-nums md:table-cell">{fmtUSD(a.avance_acumulado_usd)}</td>
        <td className="border-l border-border px-1.5 py-1.5 text-right text-xs tabular-nums md:border-l-0">
          {fmtPct(topePctFinanciero(a.pct_avance))}
        </td>
        {/* Fila 42: semáforo del % avance acumulado, con los mismos cortes y
            colores del semáforo de ejecución. Segunda vuelta 1.1: en su columna. */}
        <td className="px-1.5 py-1.5 text-center">
          <Dot grande tone={semDePct(a.pct_avance)} title="Semáforo del % avance acumulado" />
        </td>
        <td className="hidden border-l border-border px-1.5 py-1.5 text-right tabular-nums md:table-cell">
          {fmtUSD(a.saldo_usd)}
        </td>
      </tr>
      {lineasMeta?.map((l) => (
        <tr key={`${node.key}:meta:${l.n_meta}`} className="group border-b border-border text-xs hover:bg-muted/60">
          <td className="sticky left-0 z-10 w-[300px] min-w-[300px] max-w-[300px] bg-card px-2 py-1 group-hover:bg-tabla-hover">
            <div className="text-tabla-suave" style={{ paddingLeft: `${depth * 16 + 20}px` }}>
              Meta {l.n_meta}
              {/* METAS-MULT-08: medio de verificación de la meta, si tiene. */}
              {l.medio ? (
                <div className="text-[11px] leading-snug whitespace-normal break-words text-muted-foreground">
                  Medio de verificación: {l.medio}
                </div>
              ) : null}
            </div>
          </td>
          <td className="hidden border-l-2 border-border px-1.5 py-1 text-center tabular-nums md:table-cell">{fmtNum(l.meta)}</td>
          <td className="hidden w-[180px] min-w-[140px] max-w-[180px] px-1.5 py-1 text-left text-[11px] leading-snug whitespace-normal break-words text-tabla-suave md:table-cell">
            {l.unidad ?? "—"}
          </td>
          <td className="hidden px-1.5 py-1 text-center tabular-nums md:table-cell">{fmtNum(l.ejecutado)}</td>
          <td className="border-l-2 border-border px-1.5 py-1 text-right tabular-nums md:border-l-0">{fmtPct(l.pct)}</td>
          {/* METAS-MULT-05: semáforo de la meta, sobre su % con tope 0 a 100,
              con el mismo componente y los mismos cortes del semáforo físico. */}
          <td className="px-1.5 py-1 text-center">
            <Dot grande tone={semDePct(l.pct)} title="Semáforo del avance físico de la meta" />
          </td>
          <td colSpan={COL_COUNT - 6} />
        </tr>
      ))}
      {isActividad && socioIsOpen && entidadId && node.code && (
        <tr className="border-b border-border">
          <td
            colSpan={COL_COUNT}
            className="bg-tabla-nivel-1 px-4 py-3"
            style={{ paddingLeft: `${depth * 16 + 28}px` }}
          >
            <SocioDetalle entidadId={entidadId} actividadCode={node.code} />
          </td>
        </tr>
      )}
      {recursoIsOpen && entidadId && node.code && resultadoCode && productoCode && (
        <tr className="border-b border-border">
          <td
            colSpan={COL_COUNT}
            className="bg-tabla-nivel-1 px-4 py-3"
            style={{ paddingLeft: `${depth * 16 + 28}px` }}
          >
            <RecursoDetalle
              entidadId={entidadId}
              resultadoCode={resultadoCode}
              productoCode={productoCode}
              actividadCode={node.code}
              ejecutadoActividad={a.ejecutado_usd}
            />
          </td>
        </tr>
      )}
      {isOpen && node.children.map((c) => (
        <TreeRow key={c.key} node={c} depth={depth + 1} expanded={expanded} toggle={toggle} entidadId={entidadId} socioOpen={socioOpen} toggleSocio={toggleSocio} resultadoCode={resCodeHijos} productoCode={prodCodeHijos} mostrarRecurso={mostrarRecurso} recursoOpen={recursoOpen} toggleRecurso={toggleRecurso} fisico={fisico} metas={metas} />
      ))}
    </>
  );
}

export function AvanceEntidad({ entidadId }: { entidadId: string | null }) {
  const [fuente, setFuente] = useState<FuenteFiltro>("SECO");

  const q = useQuery({
    queryKey: ["v-avance-ejecucion", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_avance_ejecucion" as never)
        .select("*")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const rows = q.data ?? [];

  // METAS-MULT-03: metas de las actividades con varias metas. La vista de avance
  // viene por código (sin actividad_id): se cruza por código de resultado,
  // producto y actividad, leyendo las actividades de la entidad.
  const metasQ = useQuery({
    queryKey: ["avance-metas-actividad", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<MetasPorActividad> => {
      const out: MetasPorActividad = new Map();
      const { data: res, error: e1 } = await supabase.from("resultados").select("id, codigo").eq("entidad_id", entidadId!);
      if (e1) throw e1;
      const resCod = new Map((res ?? []).map((r) => [r.id, r.codigo]));
      if (!resCod.size) return out;
      const { data: prods, error: e2 } = await supabase.from("productos").select("id, codigo, resultado_id").in("resultado_id", Array.from(resCod.keys()));
      if (e2) throw e2;
      const prodDe = new Map((prods ?? []).map((p) => [p.id, p]));
      if (!prodDe.size) return out;
      const { data: acts, error: e3 } = await supabase.from("actividades").select("id, codigo, producto_id").in("producto_id", Array.from(prodDe.keys()));
      if (e3) throw e3;
      const ids = (acts ?? []).map((a) => a.id);
      const metas = await fetchMetasActividad(ids);
      const conVarias = (acts ?? []).filter((a) => (metas.get(a.id)?.length ?? 0) > 1);
      if (!conVarias.length) return out;
      const avances = await fetchAvanceMetasMes(conVarias.map((a) => a.id));
      const acum = new Map<string, number>();
      for (const r of avances) {
        const k = `${r.actividad_id}|${Number(r.n_meta)}`;
        acum.set(k, (acum.get(k) ?? 0) + Number(r.ejecutado ?? 0));
      }
      for (const a of conVarias) {
        const prod = prodDe.get(a.producto_id);
        if (!prod) continue;
        out.set(
          claveActividad(resCod.get(prod.resultado_id), prod.codigo, a.codigo),
          (metas.get(a.id) ?? []).map((m) => {
            const ejecutado = acum.get(`${a.id}|${Number(m.n_meta)}`) ?? 0;
            return { n_meta: Number(m.n_meta), unidad: m.unidad_medida, meta: m.meta, ejecutado, pct: pctMeta(ejecutado, m.meta), medio: m.medio_verificacion?.trim() ?? "" };
          }),
        );
      }
      return out;
    },
  });
  const metasPorActividad = useMemo<MetasPorActividad>(() => metasQ.data ?? new Map(), [metasQ.data]);
  const { tree, total } = useMemo(() => buildTree(rows, fuente), [rows, fuente]);

  // Meta trimestral financiera: Mec A y Mec B (misma vista, mismo cálculo).
  // "Acumulado" es la pantalla de siempre, sin cambios; un trimestre muestra meta
  // vs registrado en el trimestre, sin mezclar el acumulado. La vista ya trae el
  // mecanismo de cada fila (para el nombre del anexo de donde sale la meta).
  const metaQ = useQuery({
    queryKey: ["meta-trimestral-cumplimiento", entidadId],
    enabled: !!entidadId,
    queryFn: () => fetchMetaTrimestral(entidadId!),
  });
  const metaRows = useMemo(() => metaQ.data ?? [], [metaQ.data]);
  // META-REC-01: detalle por tipo de recurso (Mec A y, desde la P178, las 9
  // entidades Mec B). Entidad sin filas en esa vista: lista vacía y la pantalla
  // queda igual.
  const metaRecursoQ = useQuery({
    queryKey: ["meta-trimestral-cumplimiento", entidadId, "recurso"],
    enabled: !!entidadId,
    queryFn: () =>
      fetchMetaTrimestralRecurso(entidadId!).catch((e) => {
        // META-REC-01c: que la falla no quede en silencio (columna, permiso…).
        console.error("v_meta_trimestral_recurso_cumplimiento:", e);
        throw e;
      }),
  });
  const metaRecursoRows = useMemo(() => metaRecursoQ.data ?? [], [metaRecursoQ.data]);
  // Entidad sin meta cargada (p. ej. JNC): no hay selector.
  const periodosMeta = useMemo(() => periodosConMeta(metaRows), [metaRows]);
  const anexo = anexoMeta(metaRows[0]?.mecanismo);
  const [periodoSel, setPeriodoSel] = useState<string>("ACUMULADO");
  const modoTrimestre = periodoSel !== "ACUMULADO" && periodosMeta.includes(periodoSel);
  // Segunda vuelta 1.3: físico de resultados y productos, del corte del selector.
  const { indice: fisico } = useAvanceFisicoTarjetas(entidadId, modoTrimestre ? periodoSel : "ACUMULADO");
  const resultadoDesc = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const r of rows) if (r.resultado && !m.get(r.resultado)) m.set(r.resultado, r.resultado_desc);
    return m;
  }, [rows]);

  // expansion state — default: resultados+productos open, actividades closed
  const defaultExpanded = useMemo(() => {
    const s = new Set<string>();
    for (const r of tree) {
      s.add(r.key);
    }
    return s;
  }, [tree]);
  const [expanded, setExpanded] = useState<Set<string>>(defaultExpanded);
  // re-sync when fuente changes
  const [lastFuente, setLastFuente] = useState<FuenteFiltro>(fuente);
  if (lastFuente !== fuente) {
    setLastFuente(fuente);
    setExpanded(defaultExpanded);
  }

  const toggle = (k: string) =>
    setExpanded((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });

  // Estado de expansión del drill-down por socio (independiente de la jerarquía).
  const [socioOpen, setSocioOpen] = useState<Set<string>>(new Set());
  const toggleSocio = (k: string) =>
    setSocioOpen((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });

  // Estado del desglose por recurso (solo con el filtro SECO).
  const [recursoOpen, setRecursoOpen] = useState<Set<string>>(new Set());
  const toggleRecurso = (k: string) =>
    setRecursoOpen((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });

  const expandAll = () => {
    const s = new Set<string>();
    const walk = (n: Node) => { s.add(n.key); n.children.forEach(walk); };
    tree.forEach(walk);
    setExpanded(s);
  };
  const groupAll = () => setExpanded(new Set());

  const toneTotal = mapSem(total.semaforo_financiero);

  // Etiqueta "as-of" derivada del cliente: fecha de consulta, no un corte por periodo.
  const hoy = formatFechaNumerica(hoyLima());

  // Descarga: un solo Excel con TODAS las partidas, sin depender del filtro de
  // la pantalla (el filtro sirve para mirar; la descarga siempre trae todo).
  // Hojas: SECO (desglose por recurso / tipo de gasto), CM y CNM (desglose por
  // socio · tipo de gasto). Sin hoja Total.
  // Las filas de desglose son INFORMATIVAS: no se suman a subtotales ni totales;
  // los totales de cada hoja son los mismos que muestra la pantalla con ese filtro.
  // Montos del desglose tal cual vienen de las mismas
  // vistas que usa la pantalla (v_avance_consolidado_91 y
  // v_contrapartida_socio_actividad).
  // LOTE E1 ítem 9: el nombre de archivo usa el nombre de entidad; si no hay
  // filas, cae a "entidad" (nunca al UUID) para no exponer identificadores.
  const entidadNombre = rows[0]?.entidad ?? "entidad";
  const exportFilename = `avance_${safeSlug(entidadNombre)}_todas_las_partidas_${todayStamp()}`;
  // Armado del Excel movido a lib/avance-excel (lo comparte el Informe financiero trimestral).
  // METAS-MULT-11: el Excel lleva las mismas líneas por meta de la pantalla. Si
  // aún no cargaron, se esperan (y si fallan, la descarga falla: no sale a medias).
  const buildExcel = async () =>
    armarHojasAvance(entidadId, rows, metasQ.data ?? (await metasQ.refetch({ throwOnError: true })).data);

  return (
    <TooltipProvider delayDuration={200}>
    <div className="space-y-4">
      {/* Header: fuente toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {modoTrimestre ? (
            <>
              <h2 className="text-lg font-semibold">Cumplimiento de la meta del trimestre {etiquetaTrimestre(periodoSel)}</h2>
              <p className="text-xs text-muted-foreground">Meta financiera del trimestre ({anexo}) contra lo registrado en ese trimestre · solo lectura</p>
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold">Avance acumulado al {hoy}</h2>
              <p className="text-xs text-muted-foreground">Avance financiero y físico de la entidad · solo lectura</p>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {periodosMeta.length > 0 && (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Periodo</span>
              <select
                value={modoTrimestre ? periodoSel : "ACUMULADO"}
                onChange={(e) => {
                  setPeriodoSel(e.target.value);
                  // En un trimestre no hay "Total": cada partida se mira aparte.
                  if (e.target.value !== "ACUMULADO" && fuente === "TODAS") setFuente("SECO");
                }}
                className="rounded-md border border-border bg-card px-2 py-1.5 text-xs font-medium text-foreground"
                aria-label="Periodo: acumulado o meta de un trimestre"
              >
                <option value="ACUMULADO">Acumulado</option>
                {periodosMeta.map((p) => (
                  <option key={p} value={p}>Meta {etiquetaTrimestre(p)}</option>
                ))}
              </select>
            </label>
          )}
          <div className="inline-flex overflow-hidden rounded-md border border-border">
            {/* Sin botón "Total" (Luva, 25-oct-2026): sumar partidas confunde; cada
                partida se mira aparte. La descarga sigue trayendo todas. */}
            {(["SECO", "CM", "CNM"] as FuenteFiltro[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFuente(f)}
                className={`px-3 py-1.5 text-xs font-medium ${
                  fuente === f ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-muted"
                }`}
              >
                {f === "TODAS" ? "Total" : f}
              </button>
            ))}
          </div>
          {!modoTrimestre && (
          <ExportButton
            kind="excel"
            filename={exportFilename}
            label="Descargar Excel (SECO, CM y CNM por hoja)"
            build={buildExcel}
            disabled={rows.length === 0 || !entidadId}
          />
          )}
        </div>
      </div>

      {/* Fila 39: tarjetas de avance físico, según el periodo del selector. */}
      <AvanceFisicoTarjetas
        entidadId={entidadId}
        periodo={modoTrimestre ? periodoSel : "ACUMULADO"}
      />

      {modoTrimestre ? (
        <AvanceMetaTrimestral
          rows={metaRows}
          actividadesPlan={rows}
          recursoRows={metaRecursoRows}
          recursoError={metaRecursoQ.isError}
          periodo={periodoSel}
          fuente={fuente === "TODAS" ? "SECO" : fuente}
          resultadoDesc={resultadoDesc}
          anexo={anexo}
          fisico={fisico}
        />
      ) : (
      <>

      {/* KPIs */}
      {/* QW-02: el tono del semáforo va con el % ejecutado; el % avance
          acumulado (incluye lo comprometido) va sin color. */}
      {/* Filas 51 y 54: encabezado propio; ⓘ solo en Comprometido y Saldo; las
          tarjetas se acomodan al ancho (pasan a la fila siguiente). */}
      <section aria-label="Avance financiero" className="space-y-2">
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Avance financiero</div>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          <KPI label="Ppto. vigente" value={fmtUSD(total.ppto_vigente_usd)} />
          <KPI label="Ejecutado" value={fmtUSD(total.ejecutado_usd)} />
          <KPI label="% ejecutado" value={fmtPct(topePctFinanciero(total.pct_ejecucion))} tone={toneTotal} />
          <KPI label="Comprometido" value={fmtUSD(total.comprometido_usd)} hint={AYUDA.comprometido} />
          <KPI label="Avance acumulado" value={fmtUSD(total.avance_acumulado_usd)} sub={INCLUYE_COMPROMETIDO} />
          <KPI label="% avance acumulado" value={fmtPct(topePctFinanciero(total.pct_avance))} sub={INCLUYE_COMPROMETIDO} />
          <KPI label="Saldo" value={fmtUSD(total.saldo_usd)} hint={AYUDA.saldo} />
        </div>
      </section>
      {total.excedentes.length > 0 && (
        <div className="space-y-0.5">
          {total.excedentes.map((x) => (
            <AvisoExcedenteFinanciero key={x.fuente} fuente={x.fuente} monto={x.monto} conFuente />
          ))}
        </div>
      )}

      {/* ASESORA-16NOV fila 79: tarjetas de avance financiero por resultado, con
          el mismo estilo de las físicas. Salen del nivel resultado de
          v_avance_ejecucion, en la partida elegida (ejecutado ÷ vigente). */}
      {tree.some((n) => n.level === "resultado") && (
        <div className="flex flex-wrap gap-2">
          {tree
            .filter((n) => n.level === "resultado")
            .map((n) => {
              const tone = mapSem(n.agg.semaforo_financiero);
              const pctR = topePctFinanciero(n.agg.pct_ejecucion);
              return (
                <div
                  key={n.key}
                  className="min-w-[150px] max-w-[240px] flex-1 rounded-lg border border-border bg-card px-2.5 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground" title={n.desc ?? undefined}>
                      {n.code ?? "—"}
                    </span>
                    <span className="text-base font-semibold tabular-nums leading-none text-foreground">{fmtPct(pctR)}</span>
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: SEM_COLOR[tone] }}
                      role="img"
                      aria-label="Semáforo"
                    />
                  </div>
                  <p className="mt-1 text-[10px] font-medium leading-snug text-foreground tabular-nums">
                    {fmtUSD(n.agg.ejecutado_usd)} de {fmtUSD(n.agg.ppto_vigente_usd)}
                  </p>
                  <p className="text-[10px] leading-snug text-muted-foreground">Ejecutado ÷ presupuesto vigente · {fuente}</p>
                </div>
              );
            })}
        </div>
      )}

      {/* Fila 41: una sola leyenda de semáforo. Fila 53: siempre desplegada,
          con letra y puntos del tamaño del texto normal de la vista. */}
      <div className="rounded-md border border-border bg-card p-3">
        <div className="text-xs font-medium text-foreground">Leyenda de semáforo</div>
        <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: SEM_COLOR.rojo }} /> Rojo: {LEYENDA_SEMAFORO.rojo}</div>
          <div className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: SEM_COLOR.ambar }} /> Amarillo: {LEYENDA_SEMAFORO.amarillo}</div>
          <div className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: SEM_COLOR.verde }} /> Verde: {LEYENDA_SEMAFORO.verde}</div>
          <div className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: SEM_COLOR.gris }} /> Gris: sin dato</div>
        </div>
      </div>

      {/* Fila 53: los botones van debajo de la leyenda, justo antes de la tabla. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-muted-foreground">
          El avance mostrado incluye los meses guardados, aunque aún no se hayan enviado
        </div>
        <div className="flex gap-2 text-xs">
          <button type="button" onClick={expandAll} className="rounded border border-border px-2 py-1 hover:bg-muted">Expandir todo</button>
          <button type="button" onClick={groupAll} className="rounded border border-border px-2 py-1 hover:bg-muted">Agrupar todo</button>
        </div>
      </div>

      {/* Tree */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {q.isLoading ? (
          <div className="p-6 text-center text-sm text-muted-foreground">Cargando…</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">Sin avance registrado.</div>
        ) : (
          /* A1-a: el scroll vive acá (alto acotado + overflow en los dos ejes).
             Sin un contenedor que scrollee de verdad, `position: sticky` de la
             cabecera no se activa nunca: el que scrollea es la página. */
          <div className="max-h-[calc(100vh-18rem)] overflow-auto">
            {/* PED-109: líneas en filas y columnas, como una hoja de Excel. Bordes
                separados sin espacio (no colapsados): así la línea es de cada
                celda y viaja con la cabecera y la columna fijas al scrollear.
                Solo las celdas directas de esta tabla: los desgloses anidados
                no cambian. Las divisorias de bloque (border-l) se suman a la
                línea de la celda vecina y siguen leyéndose más gruesas. Color
                tabla-suave al 30 %: el de `border` casi no se distingue del
                fondo de la cabecera. */}
            <table className="w-max min-w-full border-separate border-spacing-0 text-xs [&>tbody>tr>td]:border-b [&>tbody>tr>td]:border-r [&>tbody>tr>td]:border-tabla-suave/30 [&>thead>tr>th]:border-b [&>thead>tr>th]:border-r [&>thead>tr>th]:border-tabla-suave/30">
              {/* A1-a: el fondo por BLOQUE de columnas va en <colgroup>: el fondo
                  de columna se pinta DEBAJO del de fila, así la jerarquía de
                  filas (resultado / producto) sigue leyéndose encima. Un <col>
                  por columna —no <col span>— porque abajo de `md` se ocultan
                  tres columnas y las siguientes corren un lugar. */}
              {/* Posiciones: 1 Resultado / Producto / Actividad · físico (md+: 2 a
                  5; menos de md: 2 y 3) · Vigente · franja A · franja
                  B · Saldo. Abajo de md se ocultan Meta y Ejecutado físicos,
                  Comprometido, Avance acumulado y Saldo, y las columnas
                  siguientes corren (md+: 14 columnas; menos de md: 9): el tono
                  acompaña a la columna que de verdad se pinta en cada ancho. */}
              {/* ASESORA-16NOV: una columna más en md+ (Unidad de medida, 15 en total);
                  abajo de md siguen visibles 9 y el tono corre igual que antes. */}
              <colgroup>
                <col />
                {/* Ejecución física: Meta · Unidad de medida · Ejecutado · % · semáforo */}
                <col className="bg-tabla-bloque-b" />
                <col className="bg-tabla-bloque-b" />
                <col className="bg-tabla-bloque-a md:bg-tabla-bloque-b" />
                <col className="bg-tabla-franja-ejec md:bg-tabla-bloque-b" />
                <col className="bg-tabla-franja-ejec md:bg-tabla-bloque-b" />
                {/* Vigente, sin franja. */}
                <col className="bg-tabla-franja-ejec md:bg-tabla-bloque-a" />
                {/* Franja A (ejecución): Ejecutado · % ejecutado · semáforo. */}
                <col className="bg-tabla-franja-avance md:bg-tabla-franja-ejec" />
                <col className="bg-tabla-franja-avance md:bg-tabla-franja-ejec" />
                <col className="bg-tabla-franja-ejec" />
                {/* Franja B (comprometido): Comprometido · Avance acumulado ·
                    % avance acumulado · semáforo. */}
                <col className="bg-tabla-franja-avance" />
                <col className="bg-tabla-franja-avance" />
                <col className="bg-tabla-franja-avance" />
                <col className="bg-tabla-franja-avance" />
                {/* Saldo: sin franja (solo md+). */}
                <col className="bg-tabla-bloque-a" />
              </colgroup>
              <thead>
                <tr className="border-b border-border text-[11px] uppercase tracking-wider text-tabla-suave">
                  {/* Esquina cabecera x columna congelada: el mayor z de las dos. */}
                  <th
                    rowSpan={3}
                    className="sticky left-0 top-0 z-30 w-[300px] min-w-[300px] bg-tabla-cabecera px-2 py-2 text-left align-bottom font-medium"
                  >
                    Resultado / Producto / Actividad
                  </th>
                  {/* Nivel 1: un solo agrupador. El colSpan cambia con el ancho
                      porque abajo de md se ocultan columnas (13 → 8). */}
                  <th
                    colSpan={14}
                    className="sticky top-0 z-20 hidden h-7 border-l-2 border-border bg-tabla-cabecera px-2 py-1 text-center font-medium md:table-cell"
                  >
                    Avance físico y financiero
                  </th>
                  <th
                    colSpan={8}
                    className="sticky top-0 z-20 h-7 border-l-2 border-border bg-tabla-cabecera px-2 py-1 text-center font-medium md:hidden"
                  >
                    Avance físico y financiero
                  </th>
                </tr>
                {/* Nivel 2 (segunda vuelta 1.1): franjas. Los textos 2A a 2E de
                    la hoja son las franjas, no los nombres de cada columna. La
                    moneda va aquí, así las columnas no repiten "PPTO" ni "(USD)". */}
                <tr className="border-b border-border text-[11px] uppercase tracking-wider">
                  <th colSpan={5} className={`${TH_FRANJA} hidden border-l-2 bg-tabla-cabecera text-tabla-suave md:table-cell`}>
                    Ejecución física
                  </th>
                  <th colSpan={2} className={`${TH_FRANJA} border-l-2 bg-tabla-cabecera text-tabla-suave md:hidden`}>
                    Ejecución física
                  </th>
                  {/* Filas 55 y 56: "Planificado" se oculta y "Vigente" queda como
                      la única columna del grupo; su encabezado ocupa las dos
                      filas (franja + columna) y lleva el ⓘ. */}
                  <th
                    rowSpan={2}
                    className="sticky top-7 z-20 border-l-2 border-border bg-tabla-cabecera px-2 py-1 text-center align-middle font-medium text-tabla-suave"
                  >
                    <ThAyuda texto={<DosLineas a="PPTO Planificado" b="Vigente (USD)" />} nombre="PPTO Planificado Vigente (USD)" ayuda={AYUDA.vigenteTabla} centro />
                  </th>
                  <th colSpan={3} className={`${TH_FRANJA} border-l ${FRANJA_A_TH}`}>
                    PPTO Ejecutado (USD)
                  </th>
                  <th colSpan={4} className={`${TH_FRANJA} hidden border-l text-tabla-suave md:table-cell ${FRANJA_B_TH}`}>
                    PPTO Comprometido (USD)
                  </th>
                  <th colSpan={2} className={`${TH_FRANJA} border-l text-tabla-suave md:hidden ${FRANJA_B_TH}`}>
                    PPTO Comprometido (USD)
                  </th>
                  {/* PED-111: "Saldo (USD)" y "Saldo" son un solo encabezado que
                      ocupa las dos filas (franja + columna). Solo md+. */}
                  <th
                    rowSpan={2}
                    className="sticky top-7 z-20 hidden border-l border-border bg-tabla-cabecera px-2 py-1 text-center align-middle font-medium text-tabla-suave md:table-cell"
                  >
                    <ThAyuda texto={<DosLineas a="Saldo disponible" b="(USD)" />} nombre="Saldo disponible (USD)" ayuda={AYUDA.saldoTabla} centro />
                  </th>
                </tr>
                {/* Nivel 3: columnas. top-[52px] = 28 (agrupadora) + 24
                    (franjas): las TRES filas quedan fijas, una debajo de la otra. */}
                <tr className="border-b border-border text-[11px] uppercase tracking-wider text-tabla-suave">
                  <th className={TH_FIJO + " hidden border-l-2 border-border text-center md:table-cell"}>Meta</th>
                  <th className={TH_FIJO + " hidden text-left md:table-cell"}>Unidad de medida</th>
                  <th className={TH_FIJO + " hidden text-center md:table-cell"}>Ejecutado</th>
                  {/* La divisoria del bloque físico vive en "Meta", que se oculta
                      abajo de md: ahí el bloque arranca en "Porcentaje ejecutado"
                      (PED-110) y la toma él. */}
                  <th className={TH_FIJO + " border-l-2 border-border text-right md:border-l-0"}>
                    <ThAyuda texto={<DosLineas a="Porcentaje" b="ejecutado" />} nombre="Porcentaje ejecutado" ayuda={AYUDA.pctFisico} />
                  </th>
                  <th className={TH_FIJO + " text-center"}><IconoSemaforo /></th>
                  <th className={TH_FIJO + ` border-l border-border text-right ${FRANJA_A_TH}`}>
                    <ThAyuda texto="Ejecutado" ayuda={AYUDA.ejecutado} />
                  </th>
                  {/* PED-107: "% ejecutado" y su semáforo van sin ⓘ en la tabla principal. */}
                  <th className={TH_FIJO + ` text-right ${FRANJA_A_TH}`}>% ejecutado</th>
                  <th className={TH_FIJO + ` text-center ${FRANJA_A_TH}`}><IconoSemaforo /></th>
                  <th className={TH_FIJO + ` hidden border-l border-border text-right md:table-cell ${FRANJA_B_TH}`}>
                    <ThAyuda texto="Comprometido" ayuda={AYUDA.comprometido} />
                  </th>
                  <th className={TH_FIJO + ` hidden text-right md:table-cell ${FRANJA_B_TH}`}>
                    <ThAyuda texto={<DosLineas a="Avance" b="acumulado" />} nombre="Avance acumulado" ayuda={AYUDA.avance} />
                  </th>
                  {/* PED-108: "% avance acumulado" y su semáforo van sin ⓘ en la tabla principal. */}
                  <th className={TH_FIJO + ` border-l border-border text-right md:border-l-0 ${FRANJA_B_TH}`}><DosLineas a="% avance" b="acumulado" /></th>
                  <th className={TH_FIJO + ` text-center ${FRANJA_B_TH}`}><IconoSemaforo /></th>
                </tr>
              </thead>
              <tbody>
                {tree.map((n) => (
                  <TreeRow key={n.key} node={n} depth={0} expanded={expanded} toggle={toggle} entidadId={entidadId} socioOpen={socioOpen} toggleSocio={toggleSocio} resultadoCode={null} productoCode={null} mostrarRecurso={fuente === "SECO"} recursoOpen={recursoOpen} toggleRecurso={toggleRecurso} fisico={fisico} metas={metasPorActividad} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
      )}
    </div>
    </TooltipProvider>
  );
}