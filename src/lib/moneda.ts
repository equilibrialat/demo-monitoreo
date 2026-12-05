/**
 * Formato de moneda en pantalla (hoja de pedidos, fila 25; dólares con "USD" según la fila 52):
 *   - junto a un monto, el símbolo va DELANTE de la cifra: "USD 1,250.00" en
 *     dólares y "S/ 1,250.00" en soles;
 *   - donde se nombra el tipo de moneda (encabezados, columnas) va el código:
 *     "USD" o "PEN".
 * Solo presentación: no redondea ni cambia ningún cálculo, y no se usa en las
 * descargas.
 */
function conSimbolo(simbolo: string, n: number | null | undefined, decimales: number): string {
  const v = Number(n ?? 0);
  const valor = Number.isFinite(v) ? v : 0;
  const cifra = Math.abs(valor).toLocaleString("en-US", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  });
  return `${valor < 0 ? "-" : ""}${simbolo} ${cifra}`;
}

/** Monto en dólares: "USD 1,250.00" (negativo: "-USD 1,250.00"). */
export function montoUSD(n: number | null | undefined, decimales = 2): string {
  return conSimbolo("USD", n, decimales);
}

/** Monto en soles: "S/ 1,250.00" (negativo: "-S/ 1,250.00"). */
export function montoPEN(n: number | null | undefined, decimales = 2): string {
  return conSimbolo("S/", n, decimales);
}
