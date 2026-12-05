import { supabase } from "@/integrations/supabase/client";

/**
 * Meta trimestral financiera · Mec A y Mec B (Luva, 25-oct-2026).
 *
 * Fuente única: la vista `v_meta_trimestral_cumplimiento` (carril BD). Grano
 * actividad × partida × trimestre, desde 2026-Q3:
 *   - meta_usd: lo programado para ESE trimestre en el anexo de planificación
 *     (Anexo B en Mec B, Anexo 1 en Mec A).
 *   - ejecutado_usd: SOLO lo registrado en ese trimestre (sin regularizaciones).
 *   - regularizado_usd: registros del trimestre con nota de regularización;
 *     van aparte y NO suman al cumplimiento.
 *   - pct_cumplimiento: % real, sin tope (el tope de 100 % es del front).
 * Nunca se mezcla con el acumulado (vigente, saldo, comprometido): eso vive en
 * el modo "Acumulado" de Avance de ejecución.
 *
 * Mec A y Mec B se muestran igual (mismo grano y mismo cálculo). Entidades sin
 * meta cargada (p. ej. JNC): no hay selector ni % (meta 0).
 * La vista no está en los tipos generados, por eso el cast `as never`.
 *
 * META-REC-01: `v_meta_trimestral_recurso_cumplimiento` es el detalle de la
 * anterior por tipo de recurso (mismas columnas más `tipo_gasto`). Solo trae
 * entidades con meta por tipo de recurso; su suma por actividad × partida ×
 * trimestre es igual a la vista de arriba.
 */

export type FuenteMeta = "SECO" | "CM" | "CNM";

export interface MetaTrimestralRow {
  entidad_id: string;
  resultado: string | null;
  producto_id: string | null;
  actividad_id: string;
  actividad: string | null;
  actividad_desc: string | null;
  fuente: FuenteMeta;
  periodo: string;
  meta_usd: number | null;
  ejecutado_usd: number | null;
  regularizado_usd: number | null;
  n_registros: number | null;
  n_regularizaciones: number | null;
  pct_cumplimiento: number | null;
  sin_meta: boolean | null;
  mecanismo: "A" | "B" | null;
}

const COLUMNAS =
  "entidad_id, resultado, producto_id, actividad_id, actividad, actividad_desc, fuente, periodo, meta_usd, ejecutado_usd, regularizado_usd, n_registros, n_regularizaciones, pct_cumplimiento, sin_meta, mecanismo";

async function fetchVistaMeta<T>(
  vista: string,
  columnas: string,
  entidadId: string,
  periodo?: string,
): Promise<T[]> {
  const PAGINA = 1000;
  const out: T[] = [];
  for (let p = 0; ; p++) {
    let q = supabase
      .from(vista as never)
      .select(columnas)
      .eq("entidad_id", entidadId);
    if (periodo) q = q.eq("periodo", periodo);
    const { data, error } = await q.range(p * PAGINA, p * PAGINA + PAGINA - 1);
    if (error) throw error;
    const lote = (data ?? []) as unknown as T[];
    out.push(...lote);
    if (lote.length < PAGINA) break;
  }
  return out;
}

/** Filas de la vista para una entidad (opcionalmente un solo trimestre). Pagina de a 1000. */
export function fetchMetaTrimestral(
  entidadId: string,
  periodo?: string,
): Promise<MetaTrimestralRow[]> {
  return fetchVistaMeta<MetaTrimestralRow>(
    "v_meta_trimestral_cumplimiento",
    COLUMNAS,
    entidadId,
    periodo,
  );
}

/** Código que trae la vista para los registros sin tipo de recurso. */
export const SIN_TIPO_RECURSO = "sin_tipo";

/**
 * META-REC-01c: la vista del detalle NO tiene `mecanismo` (lectura P197). El
 * mecanismo se toma de las filas de la meta de actividad.
 */
export type MetaTrimestralRecursoRow = Omit<MetaTrimestralRow, "mecanismo"> & {
  /** Código de tipo_gasto_catalogo, o 'sin_tipo'. */
  tipo_gasto: string | null;
};

const COLUMNAS_RECURSO =
  "entidad_id, resultado, producto_id, actividad_id, actividad, actividad_desc, fuente, periodo, meta_usd, ejecutado_usd, regularizado_usd, n_registros, n_regularizaciones, pct_cumplimiento, sin_meta, tipo_gasto";

/** Detalle por tipo de recurso. Entidad sin meta por tipo de recurso → lista vacía. */
export function fetchMetaTrimestralRecurso(entidadId: string): Promise<MetaTrimestralRecursoRow[]> {
  return fetchVistaMeta<MetaTrimestralRecursoRow>(
    "v_meta_trimestral_recurso_cumplimiento",
    COLUMNAS_RECURSO,
    entidadId,
  );
}

/** Trimestres que tienen meta cargada (> 0), en orden. Sin meta → lista vacía. */
export function periodosConMeta(rows: MetaTrimestralRow[]): string[] {
  const s = new Set<string>();
  for (const r of rows) if (Number(r.meta_usd ?? 0) > 0) s.add(r.periodo);
  return Array.from(s).sort();
}

const MESES_TRIMESTRE: Record<string, string> = {
  "1": "ene-mar",
  "2": "abr-jun",
  "3": "jul-set",
  "4": "oct-dic",
};

/** '2026-Q3' → 'jul-set 2026'. Si no calza el formato, se devuelve tal cual. */
export function etiquetaTrimestre(periodo: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(periodo ?? "");
  if (!m) return periodo;
  return `${MESES_TRIMESTRE[m[2]!]} ${m[1]}`;
}

/**
 * Gastos de gestión: Mec B cuelgan de R0/P0 con actividades GA-xx / GA-Xxx;
 * Mec A son las actividades A0-01, A0-02, A0-03 (gestor, coordinador, equipo).
 */
export function esGastoGestion(r: { resultado: string | null; actividad: string | null }): boolean {
  return r.resultado === "R0" || /^GA/i.test(r.actividad ?? "") || /^A0-/i.test(r.actividad ?? "");
}

/** Anexo de planificación de donde sale la meta, según el mecanismo. */
export function anexoMeta(mecanismo: "A" | "B" | null | undefined): string {
  return mecanismo === "A" ? "Anexo 1" : mecanismo === "B" ? "Anexo B" : "anexo de planificación";
}

export interface SumaMeta {
  meta: number;
  ejecutado: number;
  regularizado: number;
  nRegistros: number;
  nRegularizaciones: number;
  /** % real (sin tope). null si la meta es 0: no se muestra %. */
  pct: number | null;
  /** Hay gasto pero no hay meta en esta partida / nivel. */
  sinMeta: boolean;
}

type FilaSumable = Pick<
  MetaTrimestralRow,
  "meta_usd" | "ejecutado_usd" | "regularizado_usd" | "n_registros" | "n_regularizaciones"
>;

export function sumarMeta(rows: FilaSumable[]): SumaMeta {
  let meta = 0,
    ejecutado = 0,
    regularizado = 0,
    nRegistros = 0,
    nRegularizaciones = 0;
  for (const r of rows) {
    meta += Number(r.meta_usd ?? 0);
    ejecutado += Number(r.ejecutado_usd ?? 0);
    regularizado += Number(r.regularizado_usd ?? 0);
    nRegistros += Number(r.n_registros ?? 0);
    nRegularizaciones += Number(r.n_regularizaciones ?? 0);
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  meta = r2(meta);
  ejecutado = r2(ejecutado);
  regularizado = r2(regularizado);
  return {
    meta,
    ejecutado,
    regularizado,
    nRegistros,
    nRegularizaciones,
    pct: meta > 0 ? (ejecutado / meta) * 100 : null,
    sinMeta: meta === 0 && ejecutado > 0,
  };
}

/**
 * Exceso sobre la meta del trimestre que se muestra como monto.
 * Decisión de Luva (25-oct-2026): en SECO, si pasa de la meta, llega a 100 %
 * y nada más (no hay monto). En CM / CNM el exceso es "Aporte adicional".
 */
export function aporteAdicionalTrimestre(fuente: FuenteMeta, s: SumaMeta): number {
  if (fuente === "SECO" || s.meta <= 0) return 0;
  const exceso = s.ejecutado - s.meta;
  return exceso > 0.005 ? Math.round(exceso * 100) / 100 : 0;
}
