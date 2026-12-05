import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// REAS-F3b-13 — Rótulo del tipo de una línea desde tipo_gasto_catalogo (por
// mecanismo y tipo_gasto_cat), no desde el texto libre recursos_ppto.tipo_gasto:
// las líneas cargadas y las abiertas con fn_abrir_linea guardan textos
// distintos para el mismo tipo. Solo presentación; no toca datos.

type CatalogoRow = { codigo: string; etiqueta: string; orden: number | null };

/**
 * En Mec B se antepone el número de la categoría (columna `orden`), porque las
 * entidades la reconocen por ese número ("2- Servicios de consultoría"). Si la
 * etiqueta ya trae número, no se duplica.
 */
export function formatoEtiquetaTipo(
  mecanismo: "A" | "B" | null,
  etiqueta: string,
  orden: number | null,
): string {
  if (mecanismo !== "B" || orden == null || /^\s*\d+\s*-/.test(etiqueta)) return etiqueta;
  return `${orden}- ${etiqueta}`;
}

function normMecanismo(m: string | null | undefined): "A" | "B" | null {
  const v = (m ?? "").trim().toUpperCase();
  return v === "A" || v === "B" ? v : null;
}

/**
 * Devuelve `(codigo, respaldo?) => rótulo`. Si el código no está en el
 * catálogo (o aún no cargó), devuelve el respaldo o el código tal cual.
 */
export function useEtiquetaTipoGasto(mecanismo: string | null | undefined) {
  const mec = normMecanismo(mecanismo);
  const q = useQuery({
    queryKey: ["tipo-gasto-etiquetas", mec],
    enabled: !!mec,
    queryFn: async (): Promise<CatalogoRow[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", mec!);
      if (error) throw error;
      return (data ?? []) as CatalogoRow[];
    },
  });
  const data = q.data;
  return useCallback(
    (codigo: string | null | undefined, respaldo?: string | null): string => {
      const c = (codigo ?? "").trim();
      const row = c ? data?.find((r) => r.codigo === c) : undefined;
      if (row) return formatoEtiquetaTipo(mec, row.etiqueta, row.orden);
      return respaldo ?? c;
    },
    [data, mec],
  );
}

type CatalogoPorIdRow = CatalogoRow & { id: string; mecanismo: string };

/**
 * Rótulo del tipo de gasto/recurso a partir de su uuid de catálogo
 * (`contrato_producto.tipo_gasto_cat_id`). Trae el catálogo de AMBOS
 * mecanismos, porque el tablero de Administración mezcla contratos A y B.
 * Si el id no está en el catálogo (o aún no cargó) devuelve null.
 */
export function useEtiquetaTipoGastoPorId() {
  const q = useQuery({
    queryKey: ["tipo-gasto-etiquetas-por-id"],
    queryFn: async (): Promise<CatalogoPorIdRow[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("id, codigo, etiqueta, orden, mecanismo");
      if (error) throw error;
      return (data ?? []) as CatalogoPorIdRow[];
    },
    staleTime: 10 * 60_000,
  });
  const data = q.data;
  return useCallback(
    (id: string | null | undefined): string | null => {
      if (!id) return null;
      const row = data?.find((r) => r.id === id);
      if (!row) return null;
      return formatoEtiquetaTipo(normMecanismo(row.mecanismo), row.etiqueta, row.orden);
    },
    [data],
  );
}
