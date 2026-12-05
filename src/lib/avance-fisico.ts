import { supabase } from "@/integrations/supabase/client";

/**
 * F1B — Avance físico acumulado por entidad (fase 1b, 21-oct-2026).
 *
 * Fuente única de los paneles de supervisión: `ejecutado` mensual acumulado ÷
 * `actividades.meta_total`, ya calculado en BD con tope de 100 por actividad.
 *   - v_avance_fisico_entidad: una fila por entidad (acumulado a hoy).
 *   - v_avance_fisico_entidad_trimestre: lo mismo por periodo_trimestre 'YYYY-Qn'.
 * Ambas con security_invoker: cada rol ve lo que su RLS le permite.
 *
 * Las vistas aún no están en types.ts (los genera Lovable); se tipan acá.
 */

export type AvanceFisicoEntidad = {
  entidad_id: string;
  entidad: string | null;
  mecanismo: string | null;
  region: string | null;
  cadena_valor: string | null;
  is_demo: boolean | null;
  pct_fisico: number | null;
  n_actividades_con_meta: number | null;
  n_actividades_con_avance: number | null;
};

export type AvanceFisicoEntidadTrimestre = AvanceFisicoEntidad & {
  periodo_trimestre: string;
};

/** Nota obligatoria donde se muestre el acumulado físico (decisión 1, Luva 21-oct). */
export const NOTA_ACUMULADO_FISICO =
  "El acumulado incluye los meses guardados, aunque aún no se hayan enviado.";

/** Tope de 100 para cualquier % físico calculado en el cliente (decisión 2). */
export function topePct(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  return Math.min(Number(v), 100);
}

/** % físico mostrable de una fila: null si no hay fila o no hay avance aún. */
export function pctFisicoDe(row: AvanceFisicoEntidad | undefined): number | null {
  if (!row || !hayAvanceFisico(row)) return null;
  return row.pct_fisico === null ? null : topePct(Number(row.pct_fisico));
}

/** true si la entidad ya registró ejecutado en alguna actividad. */
export function hayAvanceFisico(row: AvanceFisicoEntidad | undefined): boolean {
  return Number(row?.n_actividades_con_avance ?? 0) > 0;
}

/** Acumulado por entidad, indexado por entidad_id. */
export async function fetchAvanceFisicoEntidad(
  entidadIds: string[],
): Promise<Map<string, AvanceFisicoEntidad>> {
  const map = new Map<string, AvanceFisicoEntidad>();
  if (!entidadIds.length) return map;
  const { data, error } = await supabase
    .from("v_avance_fisico_entidad" as never)
    .select("*")
    .in("entidad_id", entidadIds);
  if (error) throw error;
  for (const r of (data ?? []) as AvanceFisicoEntidad[]) map.set(r.entidad_id, r);
  return map;
}

/** Corte por trimestre; `periodos` vacío = todos los trimestres. */
export async function fetchAvanceFisicoEntidadTrimestre(
  entidadIds: string[],
  periodos: string[] = [],
): Promise<AvanceFisicoEntidadTrimestre[]> {
  if (!entidadIds.length) return [];
  let query = supabase
    .from("v_avance_fisico_entidad_trimestre" as never)
    .select("*")
    .in("entidad_id", entidadIds);
  if (periodos.length) query = query.in("periodo_trimestre", periodos);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as AvanceFisicoEntidadTrimestre[];
}
