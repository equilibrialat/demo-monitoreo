// Tipos escritos a mano para CNM (valorizaciones_cnm y sus vistas).
//
// RETIRAR AL REGENERAR types.ts: src/integrations/supabase/types.ts va por
// detrás del esquema (HANDOFF v173 §3). La BD ya tiene en valorizaciones_cnm
// nombre_persona, costo_unitario_usd e importe_usd, y desembolso_id nullable;
// las vistas v_valorizaciones_cnm y v_descarga_cnm exponen las columnas
// nuevas. Cuando types.ts las traiga, reemplazar estos tipos por los generados
// y quitar los `as never` que los acompañan.

// Payload de insert en valorizaciones_cnm. importe_soles es GENERADA en BD:
// nunca se envía.
export type ValorizacionCnmInsert = {
  entidad_id: string;
  actividad_id: string;
  periodo: string;
  // Obligatoria (la BD rechaza null con CNM_MSG_FECHA).
  fecha_inicio: string;
  fecha_fin: string | null;
  tipo_gasto: string;
  cargo: string | null;
  // Obligatorio en el formulario para registros nuevos (Mec A y Mec B),
  // validado con nombrePersonaValido; la columna es nullable por las filas
  // históricas.
  nombre_persona: string;
  descripcion: string | null;
  socio: string;
  unidad_medida: string;
  cantidad: number;
  costo_unitario_soles?: number;
  // FE-B4 (P78): tipo de cambio digitado por la entidad. Con soles y TC, el
  // trigger deriva costo_unitario_usd e importe_usd.
  tipo_cambio?: number | null;
  costo_unitario_usd?: number;
  importe_usd?: number;
  desembolso_id: string | null;
  // Solo si fecha_inicio < FECHA_CORTE_REGULARIZACION; si no, null.
  nota_regularizacion: string | null;
  // Enlace opcional al sustento (archivo o carpeta) y su plataforma; mismos
  // nombres que en comprobantes. Columnas nulables.
  url_documento?: string | null;
  plataforma_doc?: string | null;
};

// Fila de v_valorizaciones_cnm (LEFT JOIN a remesa: el CNM Mec A aparece con
// num_remesa / tc_remesa nulos). importe_usd puede ser nulo en filas viejas:
// se muestra "—", no se recalcula en el frontend.
export type ValorizacionCnmVistaRow = {
  id: string;
  entidad_id: string;
  actividad_id: string | null;
  periodo: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  tipo_gasto: string | null;
  cargo: string | null;
  nombre_persona: string | null;
  descripcion: string | null;
  socio: string | null;
  unidad_medida: string | null;
  costo_unitario_soles: number | null;
  costo_unitario_usd: number | null;
  cantidad: number | null;
  importe_soles: number | null;
  desembolso_id: string | null;
  num_remesa: string | null;
  tc_remesa: number | null;
  importe_usd: number | null;
  // Desempate del N° de ítem (solo si el select lo pide).
  created_at?: string | null;
};

// Fila de v_descarga_cnm (descarga "Detalle" del Excel CNM). gasto_usd toma
// importe_usd primero y, si falta, soles / TC de remesa (lo resuelve la vista).
export type CnmDescargaRow = Record<string, unknown> & {
  socio: string | null;
  cargo: string | null;
  nombre_persona: string | null;
  descripcion: string | null;
  actividad: string | null;
  tipo_gasto: string | null;
  unidad_medida: string | null;
  costo_unitario_soles: number | null;
  cantidad: number | null;
  gasto_neto_soles: number | null;
  gasto_usd: number | null;
};

// Textos del CNM: nunca se envía "" (ni solo espacios). Vacío tras recortar →
// null.
export function textoONull(s: string): string | null {
  const t = s.trim();
  return t === "" ? null : t;
}

// Nombre de la persona: recortado y con al menos dos letras (\p{L}: acepta
// tildes y ñ). Devuelve null si no es válido ("", "0", "12", …).
export function nombrePersonaValido(s: string): string | null {
  const t = s.trim();
  const letras = t.match(/\p{L}/gu)?.length ?? 0;
  return letras >= 2 ? t : null;
}

// Mensajes de fn_check_linea_valorizacion (BD-REG-CNM), copiados literal para
// que el aviso del formulario coincida con el error de la base.
export const CNM_MSG_REGULARIZACION =
  "Regularización: indica en la nota por qué registras un gasto de otro periodo";
export const CNM_MSG_FECHA = "Indica la fecha de inicio de la valorización";
export const CNM_MSG_NOMBRE = "Escribe el nombre de la persona (al menos 2 letras)";
// FE-B4 a B7 (8-nov-2026): la contrapartida se registra en soles con tipo de
// cambio digitado (CM y CNM). La plataforma no calcula ni propone el TC.
export const CNM_MSG_SOLES_TC =
  "Registra la valorización en soles: costo unitario S/, cantidad y tipo de cambio mayores a 0";

/** Nota fija junto al campo de tipo de cambio (texto literal por mecanismo). */
export function notaTipoCambio(mecanismo: "A" | "B" | null | undefined): string {
  // Notas 3 y 5 (prueba 8-nov): texto de Luva y sugerencia de 3 decimales (no bloquea).
  return mecanismo === "A"
    ? "Promedio de los tipos de cambio usados en el cofinanciamiento SECO. Se sugiere usar 3 decimales."
    : "Tipo de cambio usado en el financiamiento SECO durante el trimestre (el de la remesa). Se sugiere usar 3 decimales.";
}

/** Leyenda para registros de contrapartida sin soles o sin TC (anteriores al cambio). */
export const LEYENDA_PREVIO_CAMBIO = "Registrado previo al cambio (8-nov-2026)";

/** true si el registro de contrapartida no tiene soles o no tiene TC. */
export function esPrevioAlCambio(soles: unknown, tc: unknown): boolean {
  const vacio = (v: unknown) => v === null || v === undefined || v === "" || Number(v) === 0;
  return vacio(soles) || vacio(tc);
}

export const CNM_MSG_USD =
  "Registra la valorización en USD: costo unitario y cantidad mayores a 0";

// Nota de regularización: al menos 10 caracteres sin contar los espacios de
// los extremos (misma regla que la BD). Devuelve la nota recortada o null.
export function notaRegularizacionValida(s: string): string | null {
  const t = s.trim();
  return t.length >= 10 ? t : null;
}

// Fecha fin de la valorización: obligatoria en el formulario (la BD la iguala
// a fecha_inicio si llega vacía) y nunca antes del inicio.
export const CNM_MSG_FECHA_FIN = "Indica la fecha de fin de la valorización";
export const CNM_MSG_FIN_ANTES_INICIO =
  "La fecha de fin no puede ser anterior a la fecha de inicio";
