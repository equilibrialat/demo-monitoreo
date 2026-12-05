import { supabase } from "@/integrations/supabase/client";

export function fmtSolesM(n: number): string {
  return `S/ ${(n / 1_000_000).toFixed(1)}M`;
}

export type EntidadDG = {
  id: string;
  nombre: string;
  mecanismo: "A" | "B";
  cadena_valor: string | null;
  region: string | null;
};

export async function fetchEntidadesDG(): Promise<EntidadDG[]> {
  const { data } = await supabase
    .from("entidades")
    .select("id, nombre, mecanismo, cadena_valor, region")
    .order("mecanismo")
    .order("nombre");
  return (data ?? []) as EntidadDG[];
}
