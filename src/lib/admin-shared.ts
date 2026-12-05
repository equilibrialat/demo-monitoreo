import { supabase } from "@/integrations/supabase/client";

export function currentQuarter(d = new Date()): string {
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}

export type EntidadRow = {
  id: string;
  nombre: string;
  mecanismo: "A" | "B";
  cadena_valor: string | null;
  region: string | null;
  contrapartida_comprometida: number | null;
  ppto_total_seco: number | null;
  estado: string;
};

export async function fetchEntidades(): Promise<EntidadRow[]> {
  const { data, error } = await supabase
    .from("entidades")
    .select("id, nombre, mecanismo, cadena_valor, region, contrapartida_comprometida, ppto_total_seco, estado")
    .order("mecanismo")
    .order("nombre");
  if (error) throw error;
  return (data ?? []) as EntidadRow[];
}

export function fmtSoles(n: number | null | undefined): string {
  if (n == null || isNaN(Number(n))) return "—";
  return `S/ ${Number(n).toLocaleString("es-PE", { maximumFractionDigits: 0 })}`;
}

export function fmtUSD(n: number | null | undefined): string {
  if (n == null || isNaN(Number(n))) return "—";
  return `USD ${Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}