import { supabase } from "@/integrations/supabase/client";

/**
 * METAS-MULT — actividades con varias metas físicas (P169, 18-nov-2026).
 *
 * La meta 1 sigue en `actividades` (unidad_medida, meta_total,
 * medio_verificacion) y su ejecutado mensual en `avance_operativo.ejecutado`.
 * Las metas 2 en adelante viven en `actividad_meta_adicional` y su ejecutado
 * mensual en `avance_meta_adicional` (UNIQUE actividad_meta_id + periodo).
 * Lectura unificada: `v_metas_actividad` (todas las metas, la 1 incluida) y
 * `v_avance_metas_mes` (ejecutado por actividad, meta y mes).
 *
 * Nada aquí depende de qué actividades tienen varias metas: sale de los datos.
 * Las tablas y vistas aún no están en types.ts (los genera Lovable); se tipan acá.
 */

/** Fila de v_metas_actividad: una por meta de cada actividad (la 1 incluida). */
export type MetaActividad = {
  actividad_id: string;
  n_meta: number;
  unidad_medida: string | null;
  meta: number | null;
  medio_verificacion: string | null;
};

/** Fila de actividad_meta_adicional (metas 2 en adelante). */
export type MetaAdicional = MetaActividad & { id: string };

/** Fila de avance_meta_adicional. */
export type AvanceMetaAdicional = {
  actividad_meta_id: string;
  periodo: string;
  ejecutado: number | null;
};

/** Fila de v_avance_metas_mes. */
export type AvanceMetaMes = {
  actividad_id: string;
  n_meta: number;
  periodo: string;
  ejecutado: number | null;
};

function agruparPorActividad<T extends { actividad_id: string; n_meta: number }>(filas: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const f of filas) {
    const arr = m.get(f.actividad_id) ?? [];
    arr.push(f);
    m.set(f.actividad_id, arr);
  }
  for (const arr of m.values()) arr.sort((a, b) => Number(a.n_meta) - Number(b.n_meta));
  return m;
}

/** Todas las metas (v_metas_actividad) por actividad, ordenadas por n_meta. */
export async function fetchMetasActividad(actividadIds: string[]): Promise<Map<string, MetaActividad[]>> {
  if (!actividadIds.length) return new Map();
  const { data, error } = await supabase
    .from("v_metas_actividad" as never)
    .select("actividad_id, n_meta, unidad_medida, meta, medio_verificacion")
    .in("actividad_id", actividadIds);
  if (error) throw error;
  return agruparPorActividad((data ?? []) as unknown as MetaActividad[]);
}

/** Metas 2 en adelante (actividad_meta_adicional) por actividad, ordenadas por n_meta. */
export async function fetchMetasAdicionales(actividadIds: string[]): Promise<Map<string, MetaAdicional[]>> {
  if (!actividadIds.length) return new Map();
  const { data, error } = await supabase
    .from("actividad_meta_adicional" as never)
    .select("id, actividad_id, n_meta, unidad_medida, meta, medio_verificacion")
    .in("actividad_id", actividadIds);
  if (error) throw error;
  return agruparPorActividad((data ?? []) as unknown as MetaAdicional[]);
}

/** Ejecutado mensual (todos los períodos) de las metas adicionales dadas. */
export async function fetchAvanceMetasAdicionales(metaIds: string[]): Promise<AvanceMetaAdicional[]> {
  if (!metaIds.length) return [];
  const { data, error } = await supabase
    .from("avance_meta_adicional" as never)
    .select("actividad_meta_id, periodo, ejecutado")
    .in("actividad_meta_id", metaIds);
  if (error) throw error;
  return (data ?? []) as unknown as AvanceMetaAdicional[];
}

/** Ejecutado por actividad, meta y mes (v_avance_metas_mes). */
export async function fetchAvanceMetasMes(actividadIds: string[]): Promise<AvanceMetaMes[]> {
  if (!actividadIds.length) return [];
  const { data, error } = await supabase
    .from("v_avance_metas_mes" as never)
    .select("actividad_id, n_meta, periodo, ejecutado")
    .in("actividad_id", actividadIds);
  if (error) throw error;
  return (data ?? []) as unknown as AvanceMetaMes[];
}

/** % de una meta: acumulado ÷ meta, con tope 0 a 100. Sin meta (> 0) → null. */
export function pctMeta(acumulado: number | null | undefined, meta: number | null | undefined): number | null {
  const m = Number(meta ?? 0);
  if (!Number.isFinite(m) || !(m > 0)) return null;
  const a = Number(acumulado ?? 0);
  if (!Number.isFinite(a)) return 0;
  return Math.min(100, Math.max(0, (a / m) * 100));
}

/**
 * % de la actividad con varias metas: promedio simple del % de cada meta (cada
 * una ya con tope 0 a 100). Misma regla de la BD. Sin ninguna meta válida → null.
 */
export function promedioPctMetas(pcts: Array<number | null>): number | null {
  const validos = pcts.filter((p): p is number => p !== null && Number.isFinite(p));
  if (!validos.length) return null;
  return validos.reduce((s, p) => s + p, 0) / validos.length;
}

/** Número de meta/ejecutado sin ruido de coma flotante (hasta 2 decimales). */
export function fmtNumMeta(n: number | null | undefined): string {
  if (n === null || n === undefined) return "0";
  const v = Number(n);
  if (!Number.isFinite(v)) return "0";
  return String(Math.round(v * 100) / 100);
}
