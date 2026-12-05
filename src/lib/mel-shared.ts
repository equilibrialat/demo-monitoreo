import { supabase } from "@/integrations/supabase/client";

export type MecEntidad = {
  id: string;
  nombre: string;
  mecanismo: "A" | "B";
  region: string | null;
  cadena_valor: string | null;
  fecha_inicio_convenio?: string | null;
  fecha_fin_convenio?: string | null;
};

export async function fetchAllEntidades(): Promise<MecEntidad[]> {
  const { data, error } = await supabase
    .from("entidades")
    .select("id, nombre, mecanismo, region, cadena_valor, fecha_inicio_convenio, fecha_fin_convenio")
    .order("mecanismo")
    .order("nombre");
  if (error) throw error;
  return (data ?? []) as MecEntidad[];
}

export function currentQuarter() {
  const d = new Date();
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}
export function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export function currentSemester() {
  const d = new Date();
  return `${d.getFullYear()}-S${d.getMonth() < 6 ? 1 : 2}`;
}
export function currentYear() {
  return String(new Date().getFullYear());
}

/** REC-04: entidades con contenido guardado del MENSUAL en el período (existe
 *  fila en avance_cabecera). Replica el fallback de la entidad: sin cabecera de
 *  gobernanza (motor), si hay contenido → "en progreso"; si no → "no iniciado". */
export async function fetchEntidadesConMensualIniciado(
  entidadIds: string[],
  periodo: string,
): Promise<Set<string>> {
  if (!entidadIds.length) return new Set();
  const { data } = await supabase
    .from("avance_cabecera")
    .select("entidad_id")
    .in("entidad_id", entidadIds)
    .eq("periodo", periodo);
  return new Set((data ?? []).map((r) => (r as { entidad_id: string }).entidad_id));
}

/** REC-04: entidades con contenido TÉCNICO del trimestral en el período (existe
 *  fila en avance_trimestral_producto). Replica el fallback `estadoGlobal` de la
 *  entidad para el trimestral técnico (el financiero NO tiene este fallback). */
export async function fetchEntidadesConTrimestralTecnicoIniciado(
  entidadIds: string[],
  periodo: string,
): Promise<Set<string>> {
  if (!entidadIds.length) return new Set();
  const { data: res } = await supabase.from("resultados").select("id, entidad_id").in("entidad_id", entidadIds);
  const resIds = (res ?? []).map((r) => r.id);
  if (!resIds.length) return new Set();
  const { data: prods } = await supabase.from("productos").select("id, resultado_id").in("resultado_id", resIds);
  const prodToEnt: Record<string, string> = {};
  (res ?? []).forEach((r) =>
    (prods ?? []).filter((p) => p.resultado_id === r.id).forEach((p) => { prodToEnt[p.id] = r.entidad_id; }),
  );
  const prodIds = Object.keys(prodToEnt);
  if (!prodIds.length) return new Set();
  const { data: atp } = await supabase
    .from("avance_trimestral_producto")
    .select("producto_id")
    .in("producto_id", prodIds)
    .eq("periodo", periodo);
  const set = new Set<string>();
  (atp ?? []).forEach((row) => {
    const e = prodToEnt[(row as { producto_id: string }).producto_id];
    if (e) set.add(e);
  });
  return set;
}

export async function fetchActMap(entidadIds: string[]) {
  if (!entidadIds.length) return { actIds: [] as string[], actToEnt: {} as Record<string, string> };
  const { data: res } = await supabase.from("resultados").select("id, entidad_id").in("entidad_id", entidadIds);
  const resIds = (res ?? []).map((r) => r.id);
  const { data: prods } = resIds.length
    ? await supabase.from("productos").select("id, resultado_id").in("resultado_id", resIds)
    : { data: [] as { id: string; resultado_id: string }[] };
  const prodIds = (prods ?? []).map((p) => p.id);
  const { data: acts } = prodIds.length
    ? await supabase.from("actividades").select("id, producto_id").in("producto_id", prodIds)
    : { data: [] as { id: string; producto_id: string }[] };
  const prodToEnt: Record<string, string> = {};
  (res ?? []).forEach((r) => (prods ?? []).filter((p) => p.resultado_id === r.id).forEach((p) => { prodToEnt[p.id] = r.entidad_id; }));
  const actToEnt: Record<string, string> = {};
  (acts ?? []).forEach((a) => { actToEnt[a.id] = prodToEnt[a.producto_id]; });
  return { actIds: (acts ?? []).map((a) => a.id), actToEnt };
}