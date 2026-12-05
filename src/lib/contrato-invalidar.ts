import type { QueryClient } from "@tanstack/react-query";
import { QK_AVISOS_CONTRATO } from "@/lib/campana-avisos-contrato";
import { QK_KANBAN_ALERTAS, QK_KANBAN_RECEPCION } from "@/lib/contratos-kanban";
import { QK_TABLERO_F } from "@/lib/tablero-productos";
import {
  QK_TDR,
  QK_TDR_CAMPANA,
  QK_TDR_CONTRATOS,
  QK_TDR_DETALLE,
  QK_TDR_NUMEROS,
} from "@/lib/tdr";

// Claves de React Query que leen `contrato` / `contrato_producto` (o vistas que
// los suman). Después de editar o eliminar un contrato se invalidan todas: el
// cambio lo hace la BD y cada pantalla vuelve a leer lo suyo.
const CLAVES_CONTRATO: readonly string[] = [
  // Tablero de contratos de la entidad y el formulario
  "contratos-entidad-v2",
  "contrato-productos-con-comprobante",
  "contrato-edicion",
  "contrato-edicion-con-comprobante",
  "ultimo-contrato-herencia",
  // Saldos por entregable
  "entregable-saldos",
  // Líneas de captura (saldo por línea)
  "lineas-captura",
  // Alertas de producto (campana) y recepción ("En revisión" de Contratos)
  QK_KANBAN_ALERTAS,
  QK_KANBAN_RECEPCION,
  // Tablero de productos, opción F
  QK_TABLERO_F,
  // Comprobante Mec A
  "mecA-contratos",
  "mecA-productos",
  "mecA-entregable-saldo",
  // Comprobante Mec B (cascada contrato → entregable y saldos del trimestral)
  "cascade-contratos",
  "cascade-entregables",
  "fin-b-saldo",
  "fin-b-avance",
  // Inicio de la entidad
  "v_fichas_inicio",
  "v_fichas_inicio_fuente",
  "v_alertas_contrato_inicio",
  "v_desglose_inicio",
  "v_avance_ejecucion_producto",
  // Presupuesto y avance de ejecución
  "v-avance-fin",
  "v-avance-ejecucion",
  // TDR (un contrato que nace de un TDR lo marca convertido)
  QK_TDR,
  QK_TDR_CONTRATOS,
  QK_TDR_CAMPANA,
  QK_TDR_DETALLE,
  QK_TDR_NUMEROS,
  // Alertas (avisos de contrato de la campana)
  QK_AVISOS_CONTRATO,
  // Repositorio de entregables
  "repo-entregables",
  // TC del contrato (aviso de remesa agotada) y saldo en vivo del formulario
  "contrato-tc-aviso",
  "saldo-lineas-contrato",
];

export function invalidarTrasCambioContrato(qc: QueryClient) {
  for (const k of CLAVES_CONTRATO) qc.invalidateQueries({ queryKey: [k] });
}
