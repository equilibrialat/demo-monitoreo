/**
 * DEMO-56 · Valor del programa que cerró Monitoreo (paso 3, consolidado_mel anual).
 *
 * El Tablero de control y Fortalecimiento de capacidades muestran este valor
 * para que cuadren con "Valor del programa". Si un indicador todavía no está
 * consolidado, se cae a la suma del último período con no objeción por entidad
 * y la pantalla lo dice.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ValorPrograma = { valor: number; anio: number };

export function useValorPrograma() {
  return useQuery({
    queryKey: ["valor-programa-consolidado"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("consolidado_mel")
        .select("indicador_codigo, anio, valor_consolidado")
        .eq("tipo_periodo", "anual")
        .is("numero_periodo", null)
        .not("valor_consolidado", "is", null)
        .order("anio", { ascending: false });
      if (error) throw error;
      const m = new Map<string, ValorPrograma>();
      for (const r of (data ?? []) as { indicador_codigo: string; anio: number; valor_consolidado: number }[]) {
        if (!m.has(r.indicador_codigo)) m.set(r.indicador_codigo, { valor: Number(r.valor_consolidado), anio: r.anio });
      }
      return m;
    },
    staleTime: 60_000,
  });
}

/** Valor a mostrar: el consolidado si existe; si no, el respaldo (último período por entidad). */
export function valorMostrado(
  codigo: string,
  consolidados: Map<string, ValorPrograma> | undefined,
  respaldo: Map<string, number>,
): { valor: number | null; consolidado: boolean; anio: number | null } {
  const c = consolidados?.get(codigo);
  if (c) return { valor: c.valor, consolidado: true, anio: c.anio };
  return { valor: respaldo.get(codigo) ?? null, consolidado: false, anio: null };
}
