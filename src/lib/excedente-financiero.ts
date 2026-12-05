/**
 * F1B-07 — Decisión 3 (Luva, 21-oct-2026): el % financiero se muestra con tope
 * de 100 (el % y la barra); los montos no se tocan. Lo que pasa de 100 se
 * explica con el monto excedente, según la fuente:
 *   - SECO: sobregiro (aviso en rojo, con el monto).
 *   - CM / CNM: no es sobregiro, es un aporte adicional de los socios. Tono
 *     neutro, nunca rojo ni de alerta. Etiqueta: "Aporte adicional: USD X".
 * Excedente = avance acumulado (ejecutado + comprometido) − vigente, es decir,
 * el saldo negativo (saldo = vigente − avance acumulado).
 */

/** Monto que pasa del vigente (0 si no pasa). */
export function excedenteUsd(avanceUsd: number | null | undefined, vigenteUsd: number | null | undefined): number {
  const exceso = Number(avanceUsd ?? 0) - Number(vigenteUsd ?? 0);
  return exceso > 0.005 ? Math.round(exceso * 100) / 100 : 0;
}

/** % financiero con tope de 100 (solo para mostrar). */
export function topePctFinanciero(v: number | null | undefined): number | null {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
  return Math.min(Number(v), 100);
}

export function fmtMontoExcedente(n: number): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function esContrapartida(fuente: string | null | undefined): boolean {
  const f = (fuente ?? "").toUpperCase();
  return f === "CM" || f === "CNM";
}
