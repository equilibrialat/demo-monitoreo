import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Catálogo de clases de documento (tabla clase_documento, RLS: SELECT para
// authenticated). Las reglas de captura (RUC, serie, IGV) se leen de acá: no
// se escriben a mano en los formularios.
//
// RETIRAR AL REGENERAR types.ts: la tabla aún no está en
// src/integrations/supabase/types.ts; por eso el tipo es manual y la lectura
// va con `as never` (mismo patrón que lib/cnm-tipos.ts).
export type ClaseDocumento = {
  codigo: string;
  etiqueta: string;
  exige_ruc: boolean;
  exige_serie: boolean;
  admite_igv: boolean;
  admite_total: boolean;
  es_sistema: boolean;
  activo: boolean;
  orden: number | null;
  ayuda: string | null;
  // Presentación de los campos serie / RUC en el formulario de comprobante
  // (Mec B). Solo deciden si el campo se ve y con qué etiqueta; la
  // obligatoriedad sigue en exige_serie / exige_ruc.
  mostrar_serie: boolean;
  etiqueta_serie: string | null;
  mostrar_ruc: boolean;
  etiqueta_ruc: string | null;
};

// Lee el catálogo completo (incluye inactivas y de sistema, p. ej.
// RESUMEN_MENSUAL) para poder mostrar la etiqueta de registros viejos.
// `captura` son las que se ofrecen al registrar: activo AND NOT es_sistema,
// ya ordenadas por `orden`.
export function useClaseDocumento() {
  const q = useQuery({
    queryKey: ["clase-documento"],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<ClaseDocumento[]> => {
      const { data, error } = await supabase
        .from("clase_documento" as never)
        .select("codigo, etiqueta, exige_ruc, exige_serie, admite_igv, admite_total, es_sistema, activo, orden, ayuda, mostrar_serie, etiqueta_serie, mostrar_ruc, etiqueta_ruc")
        .order("orden" as never);
      if (error) throw error;
      return (data ?? []) as unknown as ClaseDocumento[];
    },
  });
  const { captura, porCodigo } = useMemo(() => {
    const todas = q.data ?? [];
    return {
      captura: todas.filter((c) => c.activo && !c.es_sistema),
      porCodigo: new Map(todas.map((c) => [c.codigo, c])),
    };
  }, [q.data]);
  return { isLoading: q.isLoading, isError: q.isError, captura, porCodigo };
}

// Etiqueta para mostrar un clase_doc guardado. Si el código no está en el
// catálogo (texto libre histórico) se muestra tal cual.
export function etiquetaClaseDoc(
  codigo: string | null | undefined,
  porCodigo: Map<string, ClaseDocumento>,
): string {
  if (!codigo) return "—";
  return porCodigo.get(codigo)?.etiqueta ?? codigo;
}
