// F4-FE — Tipos escritos a mano para la moneda del contrato (F4-BD).
//
// RETIRAR AL REGENERAR types.ts: src/integrations/supabase/types.ts todavía
// no trae contrato.moneda, contrato.tc_referencia, contrato_producto.monto_soles
// nullable, las columnas nuevas de v_entregable_saldo (moneda, saldo_moneda) ni
// la RPC fn_registrar_contrato. Cuando types.ts las traiga, reemplazar estos
// tipos por los generados y quitar los `as never` que los acompañan.

export type MonedaContrato = "PEN" | "USD";

/** p_contrato de fn_registrar_contrato. Los campos vacíos no se envían. */
export type RegistrarContratoCabecera = {
  entidad_id: string;
  num_contrato: string;
  proveedor_nombre: string;
  fuente: "SECO" | "CM";
  nombre_socio?: string;
  moneda?: MonedaContrato;
  /** Mec A en soles: TC SUNAT. Mec B: TC manual (va con `tc_nota`). */
  tc_referencia?: number;
  /** Mec B: remesa cuyo TC usa el contrato (sin `tc_referencia`). */
  tc_remesa_id?: string;
  /** Mec B: de dónde sale el TC manual (obligatoria con `tc_referencia`). */
  tc_nota?: string;
  clase?: string;
  proveedor_doc?: string;
  proveedor_doc_tipo?: string;
  objetivo?: string;
  fecha_inicio?: string;
  fecha_fin?: string;
  vigencia_fin?: string;
  tdr_id?: string;
};

/** Elemento de p_productos de fn_registrar_contrato. */
export type RegistrarContratoProducto = {
  actividad_id: string;
  tipo_gasto_cat_id: string;
  /** En la moneda del contrato. */
  monto: number;
  num_producto?: number;
  nombre?: string;
  plazo_limite_entrega?: string;
  ejecutado_pre_corte?: boolean;
};

/** Normaliza el valor de contrato.moneda / v_entregable_saldo.moneda. */
export function normMoneda(m: string | null | undefined): MonedaContrato {
  return (m ?? "").trim().toUpperCase() === "USD" ? "USD" : "PEN";
}

/** Símbolo corto de la moneda: "S/" o "USD". */
export function simboloMoneda(m: string | null | undefined): string {
  return normMoneda(m) === "USD" ? "USD" : "S/";
}

/**
 * Monto con su moneda, siempre a 2 decimales ("S/ 1,250.00", "USD 900.00").
 * saldo_moneda puede venir con 4 decimales desde la vista.
 */
export function fmtMontoMoneda(n: number | string | null | undefined, m: string | null | undefined): string {
  if (n == null || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const txt = v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${simboloMoneda(m)} ${txt}`;
}

/**
 * Fuente del contrato, desde sus productos: "SECO", "CM" o, en un contrato
 * antiguo que mezcla fuentes, "CM/SECO". Sin productos → "—".
 */
export function fuentesContrato(
  productos: { fuente: string | null }[] | null | undefined,
): string {
  const set = new Set((productos ?? []).map((p) => p.fuente).filter(Boolean));
  return [...set].sort().join("/") || "—";
}

// ── Edición de contrato (fn_editar_contrato, aún no está en types.ts) ───────
// Mismo esquema de claves que el registro. La entidad, el TDR de origen y
// `fecha_fin` no se cambian: no se mandan (si no vienen, la BD los conserva).

/** p_contrato de fn_editar_contrato. */
export type EditarContratoCabecera = Omit<
  RegistrarContratoCabecera,
  "entidad_id" | "tdr_id" | "fecha_fin"
>;

/**
 * Elemento de p_productos de fn_editar_contrato. Con `id` (contrato_producto.id)
 * se actualiza en el sitio; sin `id` se inserta y la BD le da el número.
 */
export type EditarContratoProducto = RegistrarContratoProducto & { id?: string };
