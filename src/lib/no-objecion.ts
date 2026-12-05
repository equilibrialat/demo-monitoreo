import { supabase } from "@/integrations/supabase/client";

// Motor de NO OBJECIÓN (REC-01). Las tablas/vistas/RPC de este motor
// (reporte_cabecera, reporte_paso, v_reporte_paso_pendiente, v_reporte_traza,
// fn_enviar_reporte, fn_visar_reporte_paso, fn_observar_reporte_paso) se crearon
// en Lovable y NO están en los tipos generados de Supabase; se accede con cast
// (`as never`), siguiendo el mismo patrón que reasignaciones (v_paso_pendiente).

// "semestral" y "anual" entraron al motor en P73/P75 (8-nov-2026).
export type TipoReporte = "mensual" | "trimestral" | "trimestral_financiero" | "semestral" | "anual";
export type SeccionReporte = "tecnica" | "financiera" | "conciliacion";

// REC-06b: etiqueta legible de la sección de una observación (mapeo de UI; el
// valor almacenado en el motor no cambia). Se usa como chip en los historiales y
// en la vista de la entidad para que se vea en qué parte cayó la observación.
export const SECCION_LABEL: Record<SeccionReporte, string> = {
  // Nota 28 (prueba 8-nov): el nombre de lo que la entidad tiene que corregir.
  tecnica: "Reporte técnico",
  financiera: "Informe financiero trimestral",
  conciliacion: "Auxiliar de bancos y conciliación bancaria",
};

/** Etiqueta legible de la sección; null si no hay sección (no renderiza chip). */
export function seccionLabel(seccion: SeccionReporte | null | undefined): string | null {
  if (!seccion) return null;
  return SECCION_LABEL[seccion] ?? seccion;
}

export type PasoPendiente = {
  paso_id: string;
  cabecera_id: string;
  tipo_reporte: TipoReporte;
  periodo: string;
  orden: number;
  perfil_requerido: string;
  es_paso_final: boolean;
  entidad_id: string;
  entidad: string | null;
  mecanismo: "A" | "B" | null;
  estado: string;
  enviado_at: string | null;
  autor_nombre: string | null;
};

export type ReporteCabecera = {
  id: string;
  entidad_id: string;
  tipo_reporte: TipoReporte;
  periodo: string;
  estado: string;
  enviado_at: string | null;
  autor_id: string | null;
  autor_nombre: string | null;
  autor_cargo: string | null;
  aprobador_id: string | null;
  aprobador_nombre: string | null;
  comentarios_decision: string | null;
  fecha_decision: string | null;
};

export type ReporteEvento = {
  id: string;
  cabecera_id: string;
  orden_paso: number | null;
  perfil: string | null;
  accion: string;
  seccion: SeccionReporte | null;
  actor_id: string | null;
  actor_nombre: string | null;
  comentarios: string | null;
  created_at: string;
};

/** Enviar (o reenviar tras observación) un reporte. El servidor valida que quien
 *  llama es la entidad dueña y REINICIA la cadena en el peldaño 1. */
export async function enviarReporte(entidadId: string, tipo: TipoReporte, periodo: string) {
  const { data, error } = await supabase.rpc("fn_enviar_reporte" as never, {
    p_entidad_id: entidadId,
    p_tipo_reporte: tipo,
    p_periodo: periodo,
  } as never);
  if (error) throw error;
  return data as unknown as ReporteCabecera;
}

/** Dar no objeción del peldaño pendiente. El servidor valida perfil + alcance. */
export async function visarPaso(pasoId: string, comentarios?: string | null) {
  const { data, error } = await supabase.rpc("fn_visar_reporte_paso" as never, {
    p_paso_id: pasoId,
    p_comentarios: comentarios ?? null,
  } as never);
  if (error) throw error;
  return data;
}

/** Observar = devolver con comentario (desbloquea a la entidad). En trimestral se
 *  ancla a una sección; en mensual `seccion` va nulo. */
export async function observarPaso(
  pasoId: string,
  comentarios: string,
  seccion?: SeccionReporte | null,
) {
  const { data, error } = await supabase.rpc("fn_observar_reporte_paso" as never, {
    p_paso_id: pasoId,
    p_comentarios: comentarios,
    p_seccion: seccion ?? null,
  } as never);
  if (error) throw error;
  return data;
}

/** Bandeja: peldaños accionables para un perfil (uno por reporte). El scope de
 *  entidades lo acota la RLS de reporte_cabecera (puede_ver_entidad). */
export async function fetchPasosPendientes(
  tipo: TipoReporte,
  perfil: string,
): Promise<PasoPendiente[]> {
  const { data, error } = await supabase
    .from("v_reporte_paso_pendiente" as never)
    .select("*")
    .eq("tipo_reporte", tipo)
    .eq("perfil_requerido", perfil)
    .order("enviado_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as PasoPendiente[];
}

/** Bandeja multi-tipo: peldaños accionables para un perfil sobre varios tipos de
 *  reporte (p. ej. un revisor técnico que también revisa el financiero). */
export async function fetchPasosPendientesTipos(
  tipos: TipoReporte[],
  perfil: string,
): Promise<PasoPendiente[]> {
  const { data, error } = await supabase
    .from("v_reporte_paso_pendiente" as never)
    .select("*")
    .in("tipo_reporte", tipos as unknown as string[])
    .eq("perfil_requerido", perfil)
    .order("enviado_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as PasoPendiente[];
}

/** Cabecera de gobernanza de un reporte (estado + bloqueo). */
export async function fetchCabecera(
  entidadId: string,
  tipo: TipoReporte,
  periodo: string,
): Promise<ReporteCabecera | null> {
  const { data, error } = await supabase
    .from("reporte_cabecera" as never)
    .select("*")
    .eq("entidad_id", entidadId)
    .eq("tipo_reporte", tipo)
    .eq("periodo", periodo)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as unknown as ReporteCabecera | null;
}

/** Reportes de una entidad devueltos (estado 'observado'), cualquier período.
 *  Alimenta el banner de observación de la entidad, independiente del mes que
 *  tenga seleccionado. */
export async function fetchReportesObservados(
  entidadId: string,
  tipo: TipoReporte,
): Promise<ReporteCabecera[]> {
  const { data, error } = await supabase
    .from("reporte_cabecera" as never)
    .select("*")
    .eq("entidad_id", entidadId)
    .eq("tipo_reporte", tipo)
    .eq("estado", "observado")
    .order("fecha_decision", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ReporteCabecera[];
}

/** Reportes de una entidad APROBADOS recientemente (estado 'aprobado'), acotados
 *  por `fecha_decision >= desdeISO`. Alimenta el aviso informativo de la campana
 *  (REC-05): como no hay tabla de "leídos", el aviso de aprobación se auto-expira
 *  con la ventana temporal. El scope de entidades lo acota la RLS de
 *  reporte_cabecera (puede_ver_entidad). */
export async function fetchReportesAprobadosRecientes(
  entidadId: string,
  tipos: TipoReporte[],
  desdeISO: string,
): Promise<ReporteCabecera[]> {
  const { data, error } = await supabase
    .from("reporte_cabecera" as never)
    .select("*")
    .eq("entidad_id", entidadId)
    .in("tipo_reporte", tipos as unknown as string[])
    .eq("estado", "aprobado")
    .gte("fecha_decision", desdeISO)
    .order("fecha_decision", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ReporteCabecera[];
}

/** Traza de decisiones de un reporte (historial). */
export async function fetchTraza(cabeceraId: string): Promise<ReporteEvento[]> {
  const { data, error } = await supabase
    .from("v_reporte_traza" as never)
    .select("*")
    .eq("cabecera_id", cabeceraId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ReporteEvento[];
}

// ── REC-04: lectura del motor para el tablero de control del MEL ───────────────
// SOLO LECTURA. El MEL observa el estado del circuito; NUNCA visa ni observa (no
// se le exponen fn_visar/fn_observar). El scope de entidades lo acota la RLS del
// motor (reporte_cabecera + puede_ver_entidad, que da TRUE para el MEL).

/** Cabeceras del motor (una por entidad × tipo) de un período, para los tipos
 *  pedidos. Devuelve TODO lo que la RLS deje ver (el MEL ve todas las entidades). */
export async function fetchCabecerasControl(
  tipos: TipoReporte[],
  periodo: string,
): Promise<ReporteCabecera[]> {
  const { data, error } = await supabase
    .from("reporte_cabecera" as never)
    .select("*")
    .in("tipo_reporte", tipos as unknown as string[])
    .eq("periodo", periodo);
  if (error) throw error;
  return (data ?? []) as unknown as ReporteCabecera[];
}

/** Peldaño activo ("en manos de quién ahora") de cada reporte en vuelo del
 *  período, SIN filtrar por perfil (a diferencia de la bandeja de revisor). Un
 *  reporte en 'enviado'/'en_revision' tiene exactamente un peldaño activo; los
 *  'observado'/'aprobado' no aparecen (no hay revisor pendiente). */
export async function fetchPasosActivos(
  tipos: TipoReporte[],
  periodo: string,
): Promise<PasoPendiente[]> {
  const { data, error } = await supabase
    .from("v_reporte_paso_pendiente" as never)
    .select("*")
    .in("tipo_reporte", tipos as unknown as string[])
    .eq("periodo", periodo);
  if (error) throw error;
  return (data ?? []) as unknown as PasoPendiente[];
}

/** Eventos de OBSERVACIÓN ('quién observó') de un lote de cabeceras, más
 *  recientes primero. El llamador toma el primero por cabecera_id como la última
 *  observación. Evita el N+1 de pedir la traza completa por reporte. */
export async function fetchUltimasObservaciones(
  cabeceraIds: string[],
): Promise<ReporteEvento[]> {
  if (cabeceraIds.length === 0) return [];
  const { data, error } = await supabase
    .from("v_reporte_traza" as never)
    .select("*")
    .in("cabecera_id", cabeceraIds)
    .eq("accion", "observado")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ReporteEvento[];
}
