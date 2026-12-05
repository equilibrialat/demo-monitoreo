/**
 * ZOOM-36 — Etiquetas y descripciones de las categorías de gasto, para
 * explicarlas en las vistas de supervisión (tooltip al pasar el mouse).
 *
 * El catálogo es POR MECANISMO (CLAUDE.md): Mec A usa "Recurso"
 * (tipo_gasto_cat) y Mec B usa el enum tipo_gasto_categoria. Nunca unificar
 * en un solo enum. "servicios_terceros" existe en ambos catálogos.
 *
 * Los gastos operativos (marco lógico R0/P0/A0) no llevan reporte técnico:
 * son el rubro transversal/administrativo de la iniciativa.
 */

export type TipoGastoInfo = { label: string; descripcion: string };

/** Mec A — "Recurso" (tipo_gasto_cat). */
export const TIPO_GASTO_MEC_A: Record<string, TipoGastoInfo> = {
  honorarios: {
    label: "Honorarios",
    descripcion: "Pago a consultores y personal contratado para la iniciativa (recibos por honorarios).",
  },
  viajes_viaticos: {
    label: "Viajes y viáticos",
    descripcion: "Pasajes, alojamiento y alimentación por comisiones de servicio y trabajo de campo.",
  },
  servicios_terceros: {
    label: "Servicios de terceros",
    descripcion: "Servicios contratados a empresas o instituciones externas (estudios, eventos, impresiones, etc.).",
  },
  materiales: {
    label: "Materiales",
    descripcion: "Materiales e insumos necesarios para ejecutar las actividades.",
  },
};

/** Mec B — enum tipo_gasto_categoria (6 tipos). */
export const TIPO_GASTO_MEC_B: Record<string, TipoGastoInfo> = {
  remuneracion_equipo: {
    label: "Remuneración del equipo",
    descripcion: "Remuneración del equipo del proyecto: planilla y honorarios del personal propio.",
  },
  servicios_consultoria: {
    label: "Servicios de consultoría",
    descripcion: "Consultorías especializadas contratadas para el proyecto.",
  },
  servicios_terceros: {
    label: "Servicios de terceros",
    descripcion: "Servicios contratados a proveedores externos (eventos, transporte, análisis, etc.).",
  },
  gastos_gestion: {
    label: "Gastos de gestión",
    descripcion: "Gastos de gestión transversal y administración del proyecto (coordinación, soporte administrativo).",
  },
  bienes_consumo: {
    label: "Bienes de consumo",
    descripcion: "Bienes e insumos que se consumen con el uso durante la ejecución.",
  },
  equipos: {
    label: "Equipos",
    descripcion: "Equipos y bienes duraderos adquiridos para el proyecto.",
  },
};

/**
 * Info de una categoría. Si se conoce el mecanismo, busca en su catálogo;
 * si no, busca en ambos (para vistas mixtas como el CORE). Valor desconocido
 * → label = valor crudo, sin descripción (no inventar).
 */
export function tipoGastoInfo(valor: string | null | undefined, mecanismo?: "A" | "B"): TipoGastoInfo | null {
  if (!valor) return null;
  const a = TIPO_GASTO_MEC_A[valor];
  const b = TIPO_GASTO_MEC_B[valor];
  const hit = mecanismo === "A" ? a : mecanismo === "B" ? b : (a ?? b);
  return hit ?? { label: valor, descripcion: "" };
}
