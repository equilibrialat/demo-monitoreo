/**
 * S2 (reconexión de vistas, 4-nov-2026) · periodo por defecto de los paneles de
 * supervisión (CORE, cadenas, asesora, MEL, Administración, Dirección).
 *
 * Decisión de Luva (4-nov-2026): los Inicios abren en el ÚLTIMO TRIMESTRE
 * CERRADO (el que se está reportando) y en el MES ANTERIOR, con selector. El
 * "trimestre actual" quedaba siempre vacío, porque el reporte de un trimestre
 * se envía después de cerrarlo.
 *
 * Los selectores arrancan en jul-set 2026: los trimestrales anteriores se
 * eliminaron de la plataforma (la ejecución hasta junio entró como carga
 * histórica acumulada).
 */

export const PRIMER_TRIMESTRE_PLATAFORMA = "2026-Q3";
export const PRIMER_MES_PLATAFORMA = "2026-07";

function trimestreDe(d: Date): { y: number; q: number } {
  return { y: d.getFullYear(), q: Math.floor(d.getMonth() / 3) + 1 };
}

function fmtTrim(y: number, q: number) {
  return `${y}-Q${q}`;
}

/** Trimestre en curso ('YYYY-QN'). */
export function trimestreEnCurso(hoy: Date = new Date()): string {
  const { y, q } = trimestreDe(hoy);
  return fmtTrim(y, q);
}

/** Último trimestre cerrado ('YYYY-QN'): en nov-2026 → 2026-Q3. */
export function ultimoTrimestreCerrado(hoy: Date = new Date()): string {
  const { y, q } = trimestreDe(hoy);
  return q === 1 ? fmtTrim(y - 1, 4) : fmtTrim(y, q - 1);
}

/** Mes anterior ('YYYY-MM'): en nov-2026 → 2026-10. */
export function mesAnterior(hoy: Date = new Date()): string {
  const d = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Trimestres del selector: desde jul-set 2026 hasta el trimestre en curso, el más reciente primero. */
export function trimestresSelector(hoy: Date = new Date()): string[] {
  const out: string[] = [];
  const [y0, q0] = PRIMER_TRIMESTRE_PLATAFORMA.split("-Q").map(Number);
  const fin = trimestreDe(hoy);
  let y = y0!;
  let q = q0!;
  while (y < fin.y || (y === fin.y && q <= fin.q)) {
    out.push(fmtTrim(y, q));
    q++;
    if (q > 4) { q = 1; y++; }
  }
  if (!out.length) out.push(ultimoTrimestreCerrado(hoy));
  return out.reverse();
}

/** Meses del selector: desde julio 2026 hasta el mes en curso, el más reciente primero. */
export function mesesSelector(hoy: Date = new Date()): string[] {
  const out: string[] = [];
  const [y0, m0] = PRIMER_MES_PLATAFORMA.split("-").map(Number);
  let y = y0!;
  let m = m0!;
  const yf = hoy.getFullYear();
  const mf = hoy.getMonth() + 1;
  while (y < yf || (y === yf && m <= mf)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  if (!out.length) out.push(mesAnterior(hoy));
  return out.reverse();
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const TRIM = { "1": "ene-mar", "2": "abr-jun", "3": "jul-set", "4": "oct-dic" } as Record<string, string>;

/** '2026-Q3' → 'jul-set 2026'. */
export function etiquetaTrim(periodo: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(periodo ?? "");
  return m ? `${TRIM[m[2]!]} ${m[1]}` : periodo;
}

/** '2026-10' → 'oct 2026'. */
export function etiquetaMes(periodo: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(periodo ?? "");
  if (!m) return periodo;
  return `${MESES[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** Etiqueta de cualquier periodo del motor (mes o trimestre). */
export function etiquetaPeriodo(periodo: string): string {
  return /-Q/.test(periodo) ? etiquetaTrim(periodo) : etiquetaMes(periodo);
}

/**
 * Llave de orden cronológico para mezclar meses y trimestres: el trimestre va
 * justo después de su último mes ('2026-Q3' → '2026-09~'). El orden de texto
 * plano dejaba '2026-Q3' por encima de '2026-11'.
 */
export function ordenPeriodo(periodo: string): string {
  const q = /^(\d{4})-Q([1-4])$/.exec(periodo ?? "");
  if (q) return `${q[1]}-${String(Number(q[2]) * 3).padStart(2, "0")}~`;
  return periodo ?? "";
}
