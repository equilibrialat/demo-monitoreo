// Utilidades del marco lógico (resultados → productos → actividades).

/**
 * Identifica códigos del marco lógico que corresponden a gastos operativos:
 * el Resultado "R0" y sus productos "P0.x" / actividades "A0.x.x".
 *
 * Estos rubros no responden al marco lógico de resultados-productos-actividades
 * normales (son otro tipo, ligado a gastos operativos) y no llevan reporte
 * técnico agrupado, por lo que se excluyen de los avances técnicos trimestrales.
 *
 * Se considera operativo cuando el primer grupo numérico, tras el prefijo
 * opcional R/P/A, es cero — admite uno o más ceros para soportar nomenclaturas
 * equivalentes según la entidad (p. ej. hay entidades que usan "R00", "P000"): "R0",
 * "R00", "P0.2", "P000.1", "A0.1.3", "A000.1". No coincide con códigos como
 * "R10", "P1.0", "R01" o "A1.0.2".
 */
export function esCodigoOperativo(codigo: string | null | undefined): boolean {
  if (!codigo) return false;
  return /^[A-Za-z]*\s*0+(?:\D|$)/.test(codigo.trim());
}
