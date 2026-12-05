import { supabase } from "@/integrations/supabase/client";

export async function fetchMecBEntidades(region?: string | null) {
  let q = supabase
    .from("entidades")
    .select("id, nombre, region, cadena_valor, mecanismo")
    .eq("mecanismo", "B")
    .order("nombre");
  if (region) q = q.eq("region", region);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}