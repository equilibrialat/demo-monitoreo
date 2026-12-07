import { supabase } from "@/integrations/supabase/client";
import { fetchCabecerasControl, type TipoReporte } from "@/lib/no-objecion";
import type { EstadoReporte } from "@/lib/reporte-shared";

/**
 * S2 · A5 (4-nov-2026). Estado de reportes de los paneles de supervisión desde
 * el motor de no objeción (`reporte_cabecera`), no desde `avance_operativo`
 * (sus 611 filas son mensuales y están todas en 'no_iniciado': los contadores
 * decían "No enviado" aunque hubiera reportes enviados).
 *
 * Estados del motor: no_iniciado, en_progreso, enviado, en_revision, observado,
 * aprobado. 'observado' es un estado propio (el 3-nov-2026 todos los enviados o
 * en revisión pasaron a 'observado', P59): nunca se muestra como "no enviado".
 * Sin cabecera en el periodo = 'no_iniciado'.
 *
 * Alcance: lo acota la RLS de reporte_cabecera (puede_ver_entidad).
 */

const ESTADOS: EstadoReporte[] = ["no_iniciado", "en_progreso", "enviado", "en_revision", "observado", "aprobado"];

export function normalizarEstado(e: string | null | undefined): EstadoReporte {
  return (ESTADOS as string[]).includes(e ?? "") ? (e as EstadoReporte) : "no_iniciado";
}

export type MapaEstados = Map<string, EstadoReporte>;

/** Estado por entidad y tipo de reporte en un periodo. Llave `${entidad_id}|${tipo}`. */
export async function fetchEstadosReporte(tipos: TipoReporte[], periodo: string): Promise<MapaEstados> {
  const cabs = await fetchCabecerasControl(tipos, periodo);
  const m: MapaEstados = new Map();
  cabs.forEach((c) => m.set(`${c.entidad_id}|${c.tipo_reporte}`, normalizarEstado(c.estado)));
  return m;
}

export function estadoDe(m: MapaEstados | undefined, entidadId: string, tipo: TipoReporte): EstadoReporte {
  return m?.get(`${entidadId}|${tipo}`) ?? "no_iniciado";
}

/** Enviado o en revisión: está en la cadena esperando a alguien. */
export function enCadena(e: EstadoReporte): boolean {
  return e === "enviado" || e === "en_revision";
}

/** Ya salió de la entidad alguna vez (enviado, en revisión, observado o aprobado). */
export function fueEnviado(e: EstadoReporte): boolean {
  return e === "enviado" || e === "en_revision" || e === "observado" || e === "aprobado";
}

export type ConteoEstados = Record<EstadoReporte, number>;

export function contarEstados(estados: EstadoReporte[]): ConteoEstados {
  const c: ConteoEstados = { no_iniciado: 0, en_progreso: 0, enviado: 0, en_revision: 0, observado: 0, aprobado: 0 };
  estados.forEach((e) => { c[e]++; });
  return c;
}

/**
 * S2 · L2 (4-nov-2026). % financiero por entidad = ejecutado ÷ presupuesto
 * vigente, total de las tres partidas (SECO + CM + CNM), desde `v_fichas_inicio`:
 * la misma cifra que ve la entidad en su Inicio (decisión de Luva: total, por
 * coherencia). Reemplaza a `v_resumen_validacion` (vista de mayo sobre el
 * presupuesto original y solo la carga histórica: una entidad salía en 44,94 %).
 * Tope de 100 al mostrar (F1B-07); los montos no se tocan. Sin presupuesto
 * vigente → null (neutro, nunca rojo).
 */
export type FinancieroEntidad = { ejecutado: number; vigente: number; pct: number | null };

export async function fetchFinancieroEntidades(entIds: string[]): Promise<Map<string, FinancieroEntidad>> {
  const out = new Map<string, FinancieroEntidad>();
  if (!entIds.length) return out;
  const { data, error } = await supabase
    .from("v_fichas_inicio")
    .select("entidad_id, ejecutado_usd, planificado_vigente_usd")
    .in("entidad_id", entIds);
  if (error) throw error;
  (data ?? []).forEach((r) => {
    if (!r.entidad_id) return;
    const ejecutado = Number(r.ejecutado_usd ?? 0);
    const vigente = Number(r.planificado_vigente_usd ?? 0);
    const pct = vigente > 0 ? Math.min((ejecutado / vigente) * 100, 100) : null;
    out.set(r.entidad_id, { ejecutado, vigente, pct: pct === null ? null : Math.round(pct * 10) / 10 });
  });
  return out;
}
