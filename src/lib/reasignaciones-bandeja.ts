// Bandeja de reasignaciones de los roles de la cadena de visado.
//
// Dos fuentes, ambas vistas vivas de la BD (el front solo lee, no recalcula):
// - Accionable: `v_paso_pendiente` (el peldaño de menor orden pendiente de cada
//   solicitud `enviada`), filtrado SIEMPRE por `perfil_requerido` y NUNCA por
//   entidad: los roles de cadena no tienen `entidad_id`, así que un filtro por
//   entidad los deja en cero. El mismo código sirve para la Asesora, Dirección
//   General y los roles de Mec B.
// - Informativo: `v_reasignacion_historial`, que trae todo lo que pasa en el
//   lote, incluidas las de monitoreo que se aplican directo (0 pasos).
//
// Los nombres de vistas no están en los tipos generados de Supabase como
// relaciones con filtro tipado; se consultan con `as never`, igual que el resto
// de pantallas de reasignaciones.

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PERFIL_LABEL, type PerfilUsuario } from "@/lib/perfiles";

/** Prefijo de query compartido: invalidarlo refresca la Sección A y el contador del menú. */
export const BANDEJA_PASOS_KEY = "bandeja-pasos";

export const BANDEJA_URL = "/dashboard/aprobacion/reasignaciones";

export type PasoPendiente = {
  paso_id: string;
  reasignacion_id: string;
  orden: number | null;
  es_paso_final: boolean | null;
  perfil_requerido: PerfilUsuario | null;
  bloqueado_por_seco: boolean | null;
  num_solicitud: number | null;
  titulo: string | null;
  entidad: string | null;
  mecanismo: "A" | "B" | null;
  solicitante_nombre: string | null;
  nivel: string | null;
  pct: number | null;
  monto_movido_usd: number | null;
  procedimiento: string | null;
  fecha_envio: string | null;
};

const PASO_COLS =
  "paso_id, reasignacion_id, orden, es_paso_final, perfil_requerido, bloqueado_por_seco, num_solicitud, titulo, entidad, mecanismo, solicitante_nombre, nivel, pct, monto_movido_usd, procedimiento, fecha_envio";

/**
 * Perfiles que nunca tienen un peldaño en la cadena de reasignaciones: ven el
 * feed en lectura, pero no visan. Para ellos no se consulta `v_paso_pendiente`
 * (la consulta es pesada y siempre volvería vacía) ni se muestra
 * "Pendientes de tu visto".
 */
// DEMO: Monitoreo da la no objeción de las reasignaciones (único peldaño).
const PERFILES_SIN_PELDANO: ReadonlyArray<string> = [
  "entidad_implementadora",
  "usuario_seco",
];

export function visaReasignaciones(perfil: PerfilUsuario | null | undefined): boolean {
  return !!perfil && !PERFILES_SIN_PELDANO.includes(perfil);
}

/** Sección A: peldaños pendientes del perfil del usuario logueado. */
export function usePasosPendientes(perfil: PerfilUsuario | null | undefined) {
  return useQuery({
    queryKey: [BANDEJA_PASOS_KEY, perfil, "lista"],
    enabled: visaReasignaciones(perfil),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_paso_pendiente" as never)
        .select(PASO_COLS)
        .eq("perfil_requerido", perfil!)
        .order("fecha_envio", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as PasoPendiente[];
    },
  });
}

/** Contador del ítem "Reasignaciones" del menú (mismo filtro que la Sección A). */
export function usePasosPendientesCount(perfil: PerfilUsuario | null | undefined) {
  return useQuery({
    queryKey: [BANDEJA_PASOS_KEY, perfil, "count"],
    enabled: visaReasignaciones(perfil),
    queryFn: async () => {
      const { count, error } = await supabase
        .from("v_paso_pendiente" as never)
        .select("paso_id", { count: "exact", head: true })
        .eq("perfil_requerido", perfil!);
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 180_000,
  });
}

// ── Etiqueta de estado del feed informativo ────────────────────────────────
// Solo traduce valores que ya vienen de las vistas (estado de
// v_reasignacion_historial, procedimiento vivo de v_reasignacion_clasificada,
// peldaño de v_paso_pendiente). No decide nada.

export type EtiquetaFeed = {
  texto: string;
  detalle?: string;
  variant: "default" | "secondary" | "destructive" | "outline";
  className?: string;
};

export function etiquetaFeed(
  estado: string | null,
  procedimientoVivo: string | null | undefined,
  pendiente: Pick<PasoPendiente, "orden" | "perfil_requerido"> | undefined,
): EtiquetaFeed {
  switch (estado) {
    case "aprobada":
      return procedimientoVivo === "monitoreo"
        ? {
            texto: "Informativa",
            detalle: "monitoreo · aplicada directo",
            variant: "outline",
            className: "border-sky-500 text-sky-700 dark:text-sky-300",
          }
        : {
            texto: "Aplicada",
            detalle: "cadena completa",
            variant: "default",
            className: "bg-emerald-600 text-white hover:bg-emerald-600",
          };
    case "enviada":
      return {
        texto: "En cadena",
        detalle: pendiente
          ? `${pendiente.orden != null ? `paso ${pendiente.orden} · ` : "en "}${
              pendiente.perfil_requerido
                ? (PERFIL_LABEL[pendiente.perfil_requerido] ?? pendiente.perfil_requerido)
                : "—"
            }`
          : undefined,
        variant: "secondary",
        className:
          "border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
      };
    case "observada":
      return {
        texto: "Observada",
        detalle: "devuelta a la entidad",
        variant: "outline",
        className: "border-rose-500 text-rose-700 dark:text-rose-300",
      };
    case "rechazada":
      return { texto: "Rechazada", variant: "destructive" };
    case "anulada":
      return { texto: "Anulada", variant: "destructive" };
    case "borrador":
      return { texto: "Borrador", variant: "outline" };
    default:
      return { texto: estado ?? "—", variant: "outline" };
  }
}
