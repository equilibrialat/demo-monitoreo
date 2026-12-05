import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { colorAvance, type ColorAvance } from "@/lib/semaforo";
import { topePct } from "@/lib/avance-fisico";

/**
 * Lectura única de `v_avance_fisico_tarjetas` (P110 + P115 + P137, security_invoker).
 *
 * Una fila por entidad × nivel × corte. Desde P137 el avance físico ya NO es
 * en cascada: cada nivel promedia directamente sus actividades con meta.
 *   - actividad = ejecutado ÷ meta total, tope 100;
 *   - producto  = promedio simple de sus actividades con meta;
 *   - resultado = promedio simple de todas sus actividades con meta;
 *   - entidad   = promedio simple de todas sus actividades con meta.
 * n_hijos: productos del resultado (nivel 'resultado') o resultados de la
 * entidad (nivel 'entidad'); vacío en 'producto'.
 * nivel: 'entidad' | 'resultado' | 'producto' (con producto_id).
 * corte: 'acumulado' o el trimestre como '2026-T3'.
 *
 * Nada se calcula aquí: el % viene de la vista. La usan las tarjetas y la
 * tabla de Avance de ejecución y el físico de Inicio, para que el número sea
 * el mismo en todas. La vista no está en los tipos generados (cast `as never`).
 */

export type AvanceFisicoTarjetaRow = {
  entidad_id: string;
  nivel: "entidad" | "resultado" | "producto";
  resultado_id: string | null;
  producto_id: string | null;
  corte: string;
  pct_fisico: number | null;
  n_act_con_meta: number | null;
  n_act_con_avance: number | null;
  /** Productos del resultado o resultados de la entidad; null en producto. */
  n_hijos: number | null;
};

export type ResultadoMarco = { id: string; codigo: string; descripcion: string | null };
export type ProductoMarco = { id: string; codigo: string; resultado_id: string };

export const CORTE_ACUMULADO = "acumulado";

// Junio de 2026 tiene la carga histórica: un trimestre anterior a 2026-T3
// mostraría como avance del trimestre todo lo acumulado.
const PRIMER_TRIMESTRE = "2026-T3";

/** Periodo del selector ('ACUMULADO' o '2026-Q3') → corte de la vista. */
export function corteDePeriodo(periodo: string | null | undefined): string {
  const m = /^(\d{4})-[QT]([1-4])$/.exec(periodo ?? "");
  return m ? `${m[1]}-T${m[2]}` : CORTE_ACUMULADO;
}

/** Clave de un producto por los códigos de su resultado y el propio. */
export function claveProducto(resultadoCodigo: string | null | undefined, productoCodigo: string | null | undefined) {
  return `${(resultadoCodigo ?? "").trim()}|${(productoCodigo ?? "").trim()}`;
}

export type FisicoMostrable = {
  /** % con tope de 100; null si la vista no trae fila o no trae %. */
  pct: number | null;
  /** Color del semáforo; null = gris (sin avance registrado: nunca rojo). */
  color: ColorAvance | null;
};

/** % y semáforo mostrables de una fila de la vista (misma regla en todas las pantallas). */
export function fisicoMostrable(fila: AvanceFisicoTarjetaRow | undefined): FisicoMostrable {
  if (!fila) return { pct: null, color: null };
  const pct = topePct(fila.pct_fisico === null ? null : Number(fila.pct_fisico));
  const conAvance = Number(fila.n_act_con_avance ?? 0) > 0;
  return { pct, color: conAvance ? colorAvance(pct) : null };
}

export type IndiceFisico = {
  entidad: AvanceFisicoTarjetaRow | undefined;
  /** Por resultado_id y por código de resultado ('R1'). */
  porResultadoId: Map<string, AvanceFisicoTarjetaRow>;
  porResultadoCodigo: Map<string, AvanceFisicoTarjetaRow>;
  /** Por producto_id y por claveProducto(código de resultado, código de producto). */
  porProductoId: Map<string, AvanceFisicoTarjetaRow>;
  porProductoCodigo: Map<string, AvanceFisicoTarjetaRow>;
};

const INDICE_VACIO: IndiceFisico = {
  entidad: undefined,
  porResultadoId: new Map(),
  porResultadoCodigo: new Map(),
  porProductoId: new Map(),
  porProductoCodigo: new Map(),
};

/**
 * Filas de la vista + códigos del marco lógico de la entidad, y el índice del
 * corte pedido. `periodo` es el del selector ('ACUMULADO' o '2026-Q3').
 */
export function useAvanceFisicoTarjetas(entidadId: string | null | undefined, periodo: string = "ACUMULADO") {
  const corte = corteDePeriodo(periodo);
  const trimestral = corte !== CORTE_ACUMULADO;

  const filasQ = useQuery({
    queryKey: ["v-avance-fisico-tarjetas", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<AvanceFisicoTarjetaRow[]> => {
      const { data, error } = await supabase
        .from("v_avance_fisico_tarjetas" as never)
        .select("entidad_id, nivel, resultado_id, producto_id, corte, pct_fisico, n_act_con_meta, n_act_con_avance, n_hijos")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      return (data ?? []) as unknown as AvanceFisicoTarjetaRow[];
    },
  });

  // La vista trae resultado_id y producto_id, no sus códigos.
  const marcoQ = useQuery({
    queryKey: ["avance-fisico-tarjetas-marco", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<{ resultados: ResultadoMarco[]; productos: ProductoMarco[] }> => {
      const { data: resultados, error } = await supabase
        .from("resultados")
        .select("id, codigo, descripcion")
        .eq("entidad_id", entidadId!)
        .order("codigo");
      if (error) throw error;
      const ids = (resultados ?? []).map((r) => r.id);
      if (!ids.length) return { resultados: [], productos: [] };
      const { data: productos, error: errorProd } = await supabase
        .from("productos")
        .select("id, codigo, resultado_id")
        .in("resultado_id", ids);
      if (errorProd) throw errorProd;
      return { resultados: resultados ?? [], productos: productos ?? [] };
    },
  });

  const indice = useMemo((): IndiceFisico => {
    const filas = filasQ.data ?? [];
    if (!filas.length || (trimestral && corte < PRIMER_TRIMESTRE)) return INDICE_VACIO;
    const delCorte = filas.filter((f) => f.corte === corte);
    const resCodigo = new Map((marcoQ.data?.resultados ?? []).map((r) => [r.id, r.codigo.trim()]));
    const prodPorId = new Map((marcoQ.data?.productos ?? []).map((p) => [p.id, p]));
    const idx: IndiceFisico = {
      entidad: delCorte.find((f) => f.nivel === "entidad"),
      porResultadoId: new Map(),
      porResultadoCodigo: new Map(),
      porProductoId: new Map(),
      porProductoCodigo: new Map(),
    };
    for (const f of delCorte) {
      if (f.nivel === "resultado" && f.resultado_id) {
        idx.porResultadoId.set(f.resultado_id, f);
        const cod = resCodigo.get(f.resultado_id);
        if (cod) idx.porResultadoCodigo.set(cod, f);
      } else if (f.nivel === "producto" && f.producto_id) {
        idx.porProductoId.set(f.producto_id, f);
        const p = prodPorId.get(f.producto_id);
        const codRes = p ? resCodigo.get(p.resultado_id) : undefined;
        if (p && codRes) idx.porProductoCodigo.set(claveProducto(codRes, p.codigo), f);
      }
    }
    return idx;
  }, [filasQ.data, marcoQ.data, corte, trimestral]);

  return {
    corte,
    trimestral,
    filas: filasQ.data ?? [],
    resultados: marcoQ.data?.resultados ?? [],
    indice,
    isLoading: filasQ.isLoading,
    isError: filasQ.isError,
  };
}
