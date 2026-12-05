import { supabase } from "@/integrations/supabase/client";

export async function fetchMecAEntidades() {
  const { data, error } = await supabase
    .from("entidades")
    .select("id, nombre, region, cadena_valor, mecanismo, fecha_inicio_convenio, fecha_fin_convenio")
    .eq("mecanismo", "A")
    .order("nombre");
  if (error) throw error;
  return data ?? [];
}

export async function fetchMecBEntidades() {
  const { data, error } = await supabase
    .from("entidades")
    .select("id, nombre, region, cadena_valor, mecanismo, fecha_inicio_convenio, fecha_fin_convenio")
    .eq("mecanismo", "B")
    .order("nombre");
  if (error) throw error;
  return data ?? [];
}

export async function fetchActividadesPorEntidad(entidadIds: string[]) {
  if (!entidadIds.length) return { acts: [], actToEnt: {} as Record<string, string> };
  const { data: res } = await supabase.from("resultados").select("id, entidad_id").in("entidad_id", entidadIds);
  const resIds = (res ?? []).map((r) => r.id);
  const { data: prods } = resIds.length
    ? await supabase.from("productos").select("id, resultado_id").in("resultado_id", resIds)
    : { data: [] as { id: string; resultado_id: string }[] };
  const prodIds = (prods ?? []).map((p) => p.id);
  const { data: acts } = prodIds.length
    ? await supabase.from("actividades").select("id, producto_id, codigo, descripcion").in("producto_id", prodIds)
    : { data: [] as { id: string; producto_id: string; codigo: string; descripcion: string }[] };
  const prodToEnt: Record<string, string> = {};
  (res ?? []).forEach((r) => (prods ?? []).filter((p) => p.resultado_id === r.id).forEach((p) => { prodToEnt[p.id] = r.entidad_id; }));
  const actToEnt: Record<string, string> = {};
  (acts ?? []).forEach((a) => { actToEnt[a.id] = prodToEnt[a.producto_id]; });
  return { acts: acts ?? [], actToEnt };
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