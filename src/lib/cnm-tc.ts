import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * FE-B7 — soles y tipo de cambio digitado de las valorizaciones CNM.
 *
 * El TC digitado (P78) vive en `valorizaciones_cnm.tipo_cambio`. Las vistas de
 * lectura (v_valorizaciones_cnm, v_descarga_cnm) traen `tc_remesa`, que es otra
 * cosa. Para no romper el listado si una vista aún no expone el TC digitado,
 * se lee aparte, de la tabla, por id. Si esta consulta falla, el listado sigue
 * y solo esas columnas quedan en blanco.
 */
export type CnmSolesTc = { soles: number | null; tc: number | null };

export async function fetchCnmSolesTc(ids: string[]): Promise<Map<string, CnmSolesTc>> {
  const out = new Map<string, CnmSolesTc>();
  if (!ids.length) return out;
  const LOTE = 200;
  for (let i = 0; i < ids.length; i += LOTE) {
    const { data, error } = await supabase
      .from("valorizaciones_cnm")
      .select("id, costo_unitario_soles, tipo_cambio" as never)
      .in("id", ids.slice(i, i + LOTE));
    if (error) throw error;
    for (const r of (data ?? []) as unknown as {
      id: string;
      costo_unitario_soles: number | null;
      tipo_cambio: number | null;
    }[]) {
      out.set(r.id, { soles: r.costo_unitario_soles, tc: r.tipo_cambio });
    }
  }
  return out;
}

export function useCnmSolesTc(ids: string[]) {
  return useQuery({
    queryKey: ["cnm-soles-tc", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: () => fetchCnmSolesTc(ids),
    retry: false,
  });
}
