import { supabase } from "@/integrations/supabase/client";

/**
 * ASESORA-16NOV · lectura de las vistas del lote de la asesora (P149 a P152,
 * verificadas el 16-nov-2026). El front no calcula nada: solo lee y muestra.
 *
 * Reglas de lo financiero (decisión de Luva, 16-nov-2026):
 *   - Principal: ejecutado ÷ vigente, con su semáforo.
 *   - Adicional: avance acumulado (ejecutado + comprometido) ÷ vigente, con su
 *     propio semáforo. Solo existe para el corte de hoy (el comprometido no
 *     tiene fecha por trimestre).
 *   - Fuente: SECO por defecto, con selector CM, CNM y Total.
 */

export type FuenteAvance = "SECO" | "CM" | "CNM" | "TOTAL";

export const FUENTES_AVANCE: { value: FuenteAvance; label: string }[] = [
  { value: "SECO", label: "SECO" },
  { value: "CM", label: "Contrapartida monetaria" },
  { value: "CNM", label: "Contrapartida no monetaria" },
  { value: "TOTAL", label: "Total" },
];

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// ── v_avance_mecanismo (P150) ────────────────────────────────────────────────

export type AvanceMecanismo = {
  fuente: FuenteAvance;
  vigente: number | null;
  ejecutado: number | null;
  pctEjecutado: number | null;
  comprometido: number | null;
  avanceAcum: number | null;
  pctAvanceAcum: number | null;
  pctFisico: number | null;
  nActConMeta: number;
  nActConAvance: number;
  nIniciativas: number;
};

export async function fetchAvanceMecanismo(mecanismo: "A" | "B"): Promise<Map<FuenteAvance, AvanceMecanismo>> {
  const { data, error } = await supabase
    .from("v_avance_mecanismo" as never)
    .select(
      "fuente, ppto_vigente_usd, ejecutado_usd, pct_ejecutado, comprometido_usd, avance_acum_usd, pct_avance_acum, pct_fisico, n_act_con_meta, n_act_con_avance, n_iniciativas",
    )
    .eq("mecanismo", mecanismo);
  if (error) throw error;
  const m = new Map<FuenteAvance, AvanceMecanismo>();
  ((data ?? []) as unknown as Record<string, unknown>[]).forEach((r) => {
    const fuente = String(r.fuente) as FuenteAvance;
    m.set(fuente, {
      fuente,
      vigente: num(r.ppto_vigente_usd),
      ejecutado: num(r.ejecutado_usd),
      pctEjecutado: num(r.pct_ejecutado),
      comprometido: num(r.comprometido_usd),
      avanceAcum: num(r.avance_acum_usd),
      pctAvanceAcum: num(r.pct_avance_acum),
      pctFisico: num(r.pct_fisico),
      nActConMeta: Number(r.n_act_con_meta ?? 0),
      nActConAvance: Number(r.n_act_con_avance ?? 0),
      nIniciativas: Number(r.n_iniciativas ?? 0),
    });
  });
  return m;
}

// ── v_avance_financiero_trimestre (P149) ─────────────────────────────────────

export type FinancieroTrimestre = {
  entidadId: string;
  fuente: FuenteAvance;
  periodo: string;
  esUltimo: boolean;
  vigente: number | null;
  ejecutadoTrimestre: number | null;
  ejecutadoAcum: number | null;
  pctEjecutadoAcum: number | null;
  comprometido: number | null;
  avanceAcum: number | null;
  pctAvanceAcum: number | null;
};

const SELECT_FIN_TRIM =
  "entidad_id, fuente, periodo_trimestre, es_ultimo, ppto_vigente_usd, ejecutado_trimestre_usd, ejecutado_acum_usd, pct_ejecutado_acum, comprometido_usd, avance_acum_usd, pct_avance_acum";

function mapFinTrim(r: Record<string, unknown>): FinancieroTrimestre {
  return {
    entidadId: String(r.entidad_id),
    fuente: String(r.fuente) as FuenteAvance,
    periodo: String(r.periodo_trimestre),
    esUltimo: r.es_ultimo === true,
    vigente: num(r.ppto_vigente_usd),
    ejecutadoTrimestre: num(r.ejecutado_trimestre_usd),
    ejecutadoAcum: num(r.ejecutado_acum_usd),
    pctEjecutadoAcum: num(r.pct_ejecutado_acum),
    comprometido: num(r.comprometido_usd),
    avanceAcum: num(r.avance_acum_usd),
    pctAvanceAcum: num(r.pct_avance_acum),
  };
}

/** Serie trimestral de una entidad y una fuente, en orden cronológico. */
export async function fetchFinancieroTrimestreEntidad(
  entidadId: string,
  fuente: FuenteAvance,
): Promise<FinancieroTrimestre[]> {
  const { data, error } = await supabase
    .from("v_avance_financiero_trimestre" as never)
    .select(SELECT_FIN_TRIM)
    .eq("entidad_id", entidadId)
    .eq("fuente", fuente)
    .order("periodo_trimestre");
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapFinTrim);
}

/** Corte de hoy (último trimestre) de varias entidades en una fuente. Llave: entidad_id. */
export async function fetchFinancieroHoy(
  entidadIds: string[],
  fuente: FuenteAvance = "SECO",
): Promise<Map<string, FinancieroTrimestre>> {
  const m = new Map<string, FinancieroTrimestre>();
  if (!entidadIds.length) return m;
  const { data, error } = await supabase
    .from("v_avance_financiero_trimestre" as never)
    .select(SELECT_FIN_TRIM)
    .in("entidad_id", entidadIds)
    .eq("fuente", fuente)
    .eq("es_ultimo", true);
  if (error) throw error;
  ((data ?? []) as unknown as Record<string, unknown>[]).forEach((r) => {
    const f = mapFinTrim(r);
    m.set(f.entidadId, f);
  });
  return m;
}

// ── v_avance_fisico_entidad_trimestre (ya existía) ───────────────────────────

export type FisicoTrimestre = { periodo: string; pctFisico: number | null; nConMeta: number; nConAvance: number };

/** Acumulado físico al cierre de cada trimestre (desde 2026-Q1), en orden cronológico. */
export async function fetchFisicoTrimestreEntidad(entidadId: string): Promise<FisicoTrimestre[]> {
  const { data, error } = await supabase
    .from("v_avance_fisico_entidad_trimestre" as never)
    .select("periodo_trimestre, pct_fisico, n_actividades_con_meta, n_actividades_con_avance")
    .eq("entidad_id", entidadId)
    .order("periodo_trimestre");
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[])
    .map((r) => ({
      periodo: String(r.periodo_trimestre),
      pctFisico: num(r.pct_fisico),
      nConMeta: Number(r.n_actividades_con_meta ?? 0),
      nConAvance: Number(r.n_actividades_con_avance ?? 0),
    }))
    .filter((r) => r.periodo >= "2026-Q1");
}

// ── v_productos_vencidos (P151) ──────────────────────────────────────────────

export type TcTipo = "contrato" | "contrato_usd" | "calculado" | "sin_tc";

export type ProductoVencido = {
  entidad: string;
  numContrato: string;
  numProducto: number;
  producto: string | null;
  fechaVencimiento: string | null;
  diasVencido: number | null;
  montoSoles: number | null;
  montoUsd: number | null;
  tc: number | null;
  tcTipo: TcTipo;
  ranking: number;
};

export async function fetchProductosVencidos(mecanismo: "A" | "B"): Promise<ProductoVencido[]> {
  const { data, error } = await supabase
    .from("v_productos_vencidos" as never)
    .select(
      "entidad, num_contrato, num_producto, producto, fecha_vencimiento, dias_vencido, monto_soles, monto_usd, tc, tc_tipo, ranking_mecanismo",
    )
    .eq("mecanismo", mecanismo)
    .order("ranking_mecanismo");
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
    entidad: String(r.entidad ?? ""),
    numContrato: String(r.num_contrato ?? ""),
    numProducto: Number(r.num_producto ?? 0),
    producto: (r.producto as string | null) ?? null,
    fechaVencimiento: (r.fecha_vencimiento as string | null) ?? null,
    diasVencido: num(r.dias_vencido),
    montoSoles: num(r.monto_soles),
    montoUsd: num(r.monto_usd),
    tc: num(r.tc),
    tcTipo: (String(r.tc_tipo ?? "sin_tc") as TcTipo),
    ranking: Number(r.ranking_mecanismo ?? 0),
  }));
}

/** TC al costado del monto, según su origen (decisión de Luva, 16-nov-2026). */
export function etiquetaTc(p: Pick<ProductoVencido, "tc" | "tcTipo">): string {
  switch (p.tcTipo) {
    case "contrato":
      return p.tc !== null ? `TC ${p.tc}` : "—";
    case "calculado":
      return p.tc !== null ? `TC ${p.tc} (calculado)` : "—";
    case "contrato_usd":
      return "Contrato en USD";
    default:
      return "—";
  }
}

// ── v_estado_reporte_mensual (P152) ──────────────────────────────────────────

export type EstadoMensual = "sin_avance" | "en_elaboracion" | "enviado" | "en_revision" | "observado" | "aprobado";

const ESTADOS_MENSUAL: EstadoMensual[] = ["sin_avance", "en_elaboracion", "enviado", "en_revision", "observado", "aprobado"];

export type FilaEstadoMensual = { estado: EstadoMensual; sinDatos: boolean };

/** Estado del reporte mensual por entidad en un mes (YYYY-MM). Llave: entidad_id. */
export async function fetchEstadoMensual(periodo: string): Promise<Map<string, FilaEstadoMensual>> {
  const { data, error } = await supabase
    .from("v_estado_reporte_mensual" as never)
    .select("entidad_id, estado, sin_datos")
    .eq("periodo", periodo);
  if (error) throw error;
  const m = new Map<string, FilaEstadoMensual>();
  ((data ?? []) as unknown as Record<string, unknown>[]).forEach((r) => {
    const e = String(r.estado ?? "");
    m.set(String(r.entidad_id), {
      estado: (ESTADOS_MENSUAL as string[]).includes(e) ? (e as EstadoMensual) : "sin_avance",
      sinDatos: r.sin_datos === true,
    });
  });
  return m;
}

// ── Formato ──────────────────────────────────────────────────────────────────

/** Monto en pantalla con "USD" delante y 2 decimales (regla de moneda en pantalla). */
export function fmtUsdPantalla(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  return `USD ${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** % con un decimal, mismo formato que Avance de ejecución (27.4%). null → "—". */
export function fmtPct1(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
  return `${Number(n).toFixed(1)}%`;
}
