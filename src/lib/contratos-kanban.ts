import { supabase } from "@/integrations/supabase/client";

// ─────────────────────────────────────────────────────────────────────────────
// Productos de contrato: etapas, alertas de la campana y marca "En revisión".
//
// TABLERO-F-05: la pantalla del Kanban se retiró (la reemplaza el tablero de
// productos, src/lib/tablero-productos.ts). Aquí queda solo lo que siguen
// usando Contratos y la campana: el diccionario de etapas, la lectura de
// v_alertas_producto_inicio y de la recepción (v_kanban_productos) y la marca
// (fn_marcar_producto_recibido). Los objetos del Kanban siguen en la base.
//
// Ninguna vista filtra por usuario: el alcance lo da la RLS.
// ─────────────────────────────────────────────────────────────────────────────

export type Etapa =
  | "planificado"
  | "en_ejecucion"
  | "en_revision_entidad"
  | "espera_no_objecion"
  | "conforme"
  | "reportado";

export type DestinatarioAlerta = "entidad" | "helvetas";

/** Fila de `v_alertas_producto_inicio`. */
export type AlertaProductoInicio = {
  entidad_id: string;
  entidad: string | null;
  mecanismo: string | null;
  contrato_producto_id: string;
  contrato_id: string;
  num_contrato: string | null;
  num_producto: number | null;
  producto: string | null;
  proveedor_nombre: string | null;
  monto_soles: number | null;
  etapa: Etapa | string;
  fecha_vencimiento: string | null;
  /** 'por_vencer' | 'vencido' | 'recibido_sin_registro' en la rama `entidad`
   *  ('recibido_sin_registro': `fecha_vencimiento` es la fecha de recepción);
   *  'vencido_sin_entrega' en la rama `helvetas`. Comparar por igualdad contra 'vencido' deja fuera a todo
   *  el Programa. */
  estado_alerta: string | null;
  dias_restantes: number | null;
  /** Solo es un dato en la rama `helvetas`, donde vale
   *  `fn_dias_habiles(plazo_limite_entrega, hoy)`. En la rama `entidad` la vista
   *  pone un `0` literal para alinear el UNION: NO es "cero días hábiles". */
  dias_habiles_vencido: number | null;
  destinatario: DestinatarioAlerta | string;
};

// ── Diccionario de etapas ────────────────────────────────────────────────────
// Ordenado: el orden del array es el orden del flujo. Los
// valores técnicos no se tocan; acá solo se mapean a etiqueta legible (misma
// convención que los estados de reasignación y reporte).

export const ETAPAS: { key: Etapa; label: string }[] = [
  { key: "planificado", label: "Planificado" },
  { key: "en_ejecucion", label: "En ejecución" },
  { key: "en_revision_entidad", label: "En revisión por la entidad" },
  { key: "espera_no_objecion", label: "En espera de no objeción" },
  { key: "conforme", label: "Conforme" },
  { key: "reportado", label: "Reportado" },
];

const ETAPA_LABEL = new Map<string, string>(ETAPAS.map((e) => [e.key, e.label]));
// No es una etapa del flujo: es el cierre histórico (ejecutado pre-corte).
ETAPA_LABEL.set("cerrado_pre_corte", "Cerrado pre-corte");

/** Etiqueta legible de una etapa o columna. Fallback al valor crudo: si la base
 *  incorpora una etapa nueva, la UI la muestra tal cual en vez de dejar un hueco. */
export function etapaLabel(key: string | null | undefined): string {
  if (!key) return "—";
  return ETAPA_LABEL.get(key) ?? key;
}

// ── Lecturas ─────────────────────────────────────────────────────────────────

/** Alertas de inicio por producto (campana). El destinatario lo filtra quien llama. */
export async function fetchAlertasProducto(): Promise<AlertaProductoInicio[]> {
  const { data, error } = await supabase
    .from("v_alertas_producto_inicio" as never)
    .select("*");
  // Nota 17 (prueba 8-nov): Mec A también tiene tablero (P77), así que sus
  // alertas de producto también llegan; el alcance lo da la RLS.
  if (error) throw error;
  return (data ?? []) as unknown as AlertaProductoInicio[];
}

// ── Escritura ────────────────────────────────────────────────────────────────

/** Marca "Recibido" de un producto (fn_marcar_producto_recibido). La BD aplica
 *  las reglas: true en etapa 1-2 mueve a "En revisión por la entidad"; true en
 *  3-5 corrige la fecha; false solo desde la etapa 3. El error sube con el
 *  mensaje de la BD tal cual. */
export async function marcarProductoRecibido(
  productoId: string,
  recibido: boolean,
  fecha: string | null,
): Promise<unknown> {
  const { data, error } = await supabase.rpc(
    "fn_marcar_producto_recibido" as never,
    { p_producto_id: productoId, p_recibido: recibido, p_fecha: fecha } as never,
  );
  if (error) throw new Error(error.message);
  return data;
}

/** Recepción por producto de una entidad (columna "Recibido" de la tabla de
 *  contratos). Sin filtro de mecanismo: la marca vale para Mec A y Mec B. */
export type RecepcionProducto = {
  contrato_producto_id: string;
  fecha_recepcion: string | null;
  dias_atraso_recepcion: number | null;
};

export async function fetchRecepcionProductos(opts?: {
  entidadId?: string | null;
}): Promise<Map<string, RecepcionProducto>> {
  let q = supabase
    .from("v_kanban_productos" as never)
    .select("contrato_producto_id, fecha_recepcion, dias_atraso_recepcion");
  if (opts?.entidadId) q = q.eq("entidad_id" as never, opts.entidadId as never);
  const { data, error } = await q;
  if (error) throw error;
  const m = new Map<string, RecepcionProducto>();
  for (const r of (data ?? []) as unknown as RecepcionProducto[]) m.set(r.contrato_producto_id, r);
  return m;
}

// ── Claves de query compartidas ──────────────────────────────────────────────
// Un solo lugar para que la invalidación de las alertas y de la recepción no se
// desincronice entre Contratos y la campana.

export const QK_KANBAN_ALERTAS = "kanban-alertas-producto";
export const QK_KANBAN_RECEPCION = "kanban-recepcion-productos";
