/**
 * F1 — Semáforo canónico de supervisión (lote B2).
 *
 * UNA definición de avance técnico/físico y UN juego de umbrales para todos
 * los paneles de supervisión (CORE, coordinador de cadenas, asesora, gestor,
 * MEL). Antes convivían 5 definiciones y 3 juegos de umbrales distintos.
 *
 * Definición canónica del avance técnico/físico (F1B, 21-oct-2026):
 *   pct = ejecutado mensual acumulado (avance_operativo.ejecutado, todos los
 *   meses guardados) ÷ actividades.meta_total, con tope de 100 por actividad.
 *   Lo calcula la BD: por actividad en v_avance_fisico_acum.pct_cumplimiento,
 *   por entidad en v_avance_fisico_entidad.pct_fisico y por entidad y
 *   trimestre en v_avance_fisico_entidad_trimestre (helpers en
 *   lib/avance-fisico). avance_operativo.ejec_meta/plan_meta ya no se usan.
 *   Cualquier % físico que se calcule en el cliente también lleva tope de 100.
 *
 * Estados sin dato (E0-4 — pre-arranque nada grita "atrasado"):
 *   - "sin_meta":   hay avance reportado pero sin meta física planificada
 *                   (plan = 0 / no numérico). N/A por diseño, no deuda.
 *   - "sin_avance": no hay filas de avance para el periodo. Neutro.
 *   Ninguno de los dos es rojo ni entra a promedios o conteos de alerta.
 *
 * UMBRALES APROBADOS (decisión de Paula, 17-sep-2026 · QW-01 / D-5):
 *   Solo hay dos semáforos en la plataforma: financiero (ejecutado ÷
 *   presupuesto vigente) y técnico/físico (avance acumulado ÷ meta total).
 *   Ambos con un solo rango:
 *     rojo < 45 · amarillo 45–65 (ambos inclusive) · verde > 65 (estricto).
 *   Es el mismo rango que usan las vistas de BD (SEM-03 a SEM-12).
 *   Este archivo es el ÚNICO lugar con estos números: las pantallas usan
 *   colorAvance() / colorAvanceRatio() y mapean a su propio tipo visual.
 *
 * NO consumir `semaforo_financiero='futuro'` de vistas de BD en pantallas de
 * supervisión hasta el fix del carril A (aviso A→B 2026-07-06, ítem 1b).
 */

export const UMBRALES_SEMAFORO = { verde: 65, amarillo: 45 } as const;

export type ColorAvance = "verde" | "amarillo" | "rojo";

/**
 * Helper único para pantallas: color del semáforo desde un % (0–100).
 * Sin dato (null/undefined/NaN) → null: la pantalla lo pinta gris neutro,
 * nunca rojo. verde es estricto (> 65; 65 exacto es amarillo).
 */
export function colorAvance(pct: number | null | undefined): ColorAvance | null {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null;
  if (pct > UMBRALES_SEMAFORO.verde) return "verde";
  if (pct >= UMBRALES_SEMAFORO.amarillo) return "amarillo";
  return "rojo";
}

/** Igual que colorAvance() pero para razones 0–1 (p. ej. 0.5 = 50 %). */
export function colorAvanceRatio(ratio: number | null | undefined): ColorAvance | null {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return null;
  return colorAvance(ratio * 100);
}

/** Leyenda estándar (misma redacción en todas las pantallas). */
export const LEYENDA_SEMAFORO: Record<ColorAvance, string> = {
  rojo: `menos de ${UMBRALES_SEMAFORO.amarillo} %`,
  amarillo: `de ${UMBRALES_SEMAFORO.amarillo} % a ${UMBRALES_SEMAFORO.verde} %`,
  verde: `más de ${UMBRALES_SEMAFORO.verde} %`,
};

export const LEYENDA_TITULO_FINANCIERO = "Financiero (ejecutado ÷ presupuesto vigente)";
export const LEYENDA_TITULO_FISICO = "Físico (avance acumulado ÷ meta total)";

export type SemaforoCanonico = "verde" | "amarillo" | "rojo" | "sin_meta" | "sin_avance";

/**
 * Semáforo desde un % ya calculado con pct() (null-safe).
 * `hayAvance=false` distingue "sin_avance" (sin filas del periodo) de
 * "sin_meta" (hay filas pero el plan no es numérico o es 0).
 */
export function semaforoDesdePct(
  valor: number | null | undefined,
  opts?: { hayAvance?: boolean },
): SemaforoCanonico {
  if (valor === null || valor === undefined) {
    return opts?.hayAvance === false ? "sin_avance" : "sin_meta";
  }
  return colorAvance(valor) ?? "sin_meta";
}

export const SEMAFORO_LABEL: Record<SemaforoCanonico, string> = {
  verde: "En curso",
  amarillo: "En observación",
  rojo: "Crítico",
  sin_meta: "Sin meta",
  sin_avance: "Sin avance aún",
};

/** Punto de color (h-2 w-2 rounded-full). Sin dato = neutro, nunca rojo. */
export const SEMAFORO_DOT: Record<SemaforoCanonico, string> = {
  verde: "bg-semaforo-verde",
  amarillo: "bg-semaforo-ambar",
  rojo: "bg-semaforo-rojo",
  sin_meta: "bg-muted-foreground/40",
  sin_avance: "bg-muted-foreground/40",
};

/** Color de texto para cifras. */
export const SEMAFORO_TEXT: Record<SemaforoCanonico, string> = {
  verde: "text-semaforo-verde",
  amarillo: "text-amber-700",
  rojo: "text-semaforo-rojo",
  sin_meta: "text-muted-foreground",
  sin_avance: "text-muted-foreground",
};

/** true solo para estados con dato (los que pueden promediar/alertar). */
export function esSemaforoConDato(s: SemaforoCanonico): s is "verde" | "amarillo" | "rojo" {
  return s === "verde" || s === "amarillo" || s === "rojo";
}

/**
 * Promedio null-safe de porcentajes: ignora null/undefined; si no queda
 * ninguno, devuelve null (la UI muestra "—", no 0%). Tope de 100 por valor
 * (F1B-05): un valor de 1.500 % cuenta como 100 %.
 */
export function promedioPct(valores: Array<number | null | undefined>): number | null {
  const conDato = valores.filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  if (!conDato.length) return null;
  return Math.round(conDato.reduce((s, v) => s + Math.min(v, 100), 0) / conDato.length);
}
