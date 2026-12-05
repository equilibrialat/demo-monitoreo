import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Porcentaje seguro (criterio E0-2): devuelve null si el denominador es 0,
 * null o undefined — nunca NaN/Infinity. La UI debe renderizar null como "—".
 */
export function pct(num: number | null | undefined, den: number | null | undefined): number | null {
  const d = Number(den ?? 0);
  if (!d) return null;
  return (Number(num ?? 0) / d) * 100;
}

/** Formatea un porcentaje calculado con pct(); null/no-finito → "—". */
export function fmtPct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}
