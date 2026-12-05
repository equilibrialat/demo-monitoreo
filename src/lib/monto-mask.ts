// MEC-A-39: máscara de presentación es-PE para inputs de monto.
//
// Formato decidido por Luva: coma para miles, punto decimal (1,234.56).
// La máscara es SOLO presentación: `limpiarMonto` mantiene en el state un
// string numérico crudo (sin comas), de modo que el parseFloat/Number que
// arma el payload no cambia. Invariante "lo que se envía = lo que se muestra":
// guardar el mismo monto con o sin máscara produce EXACTAMENTE el mismo número.
//
// Uso en un <input type="text" inputMode="decimal">:
//   value={formatMontoDisplay(estado)}
//   onChange={(e) => setEstado(limpiarMonto(e.target.value))}

/**
 * Normaliza lo tipeado/pegado a un string numérico crudo: solo dígitos y, a lo
 * sumo, un punto decimal. Elimina las comas de miles y cualquier otro símbolo,
 * colapsa puntos múltiples al primero y quita ceros a la izquierda redundantes.
 * El resultado es directamente parseable por parseFloat/Number sin cambios.
 */
export function limpiarMonto(input: string): string {
  if (!input) return "";
  // Solo dígitos y puntos (esto descarta las comas de miles y demás símbolos).
  let s = input.replace(/[^\d.]/g, "");
  // Conserva únicamente el primer punto.
  const firstDot = s.indexOf(".");
  if (firstDot !== -1) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, "");
  }
  // Quita ceros a la izquierda del entero, dejando al menos un dígito ("00"→"0",
  // "007"→"7", "0.5"→"0.5"). No toca la parte decimal ni un punto final.
  const dot = s.indexOf(".");
  const intPart = dot === -1 ? s : s.slice(0, dot);
  const rest = dot === -1 ? "" : s.slice(dot);
  const intClean = intPart.replace(/^0+(?=\d)/, "");
  return intClean + rest;
}

/**
 * Formatea un string numérico crudo (el que vive en el state) para mostrarlo con
 * separador de miles es-PE (coma) y punto decimal. Preserva los decimales tal
 * como se tipearon (no trunca ni redondea) y respeta un punto final mientras se
 * escribe ("1234." → "1,234."). Cadena vacía → cadena vacía.
 */
export function formatMontoDisplay(raw: string | null | undefined): string {
  if (raw === "" || raw === null || raw === undefined) return "";
  const hasDot = raw.includes(".");
  const dot = raw.indexOf(".");
  const intPart = hasDot ? raw.slice(0, dot) : raw;
  const decPart = hasDot ? raw.slice(dot + 1) : "";
  // Separador de miles sobre la parte entera (sin depender de Number para no
  // perder precisión ni alterar ceros ya normalizados por limpiarMonto).
  const intFmt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return hasDot ? `${intFmt}.${decPart}` : intFmt;
}
