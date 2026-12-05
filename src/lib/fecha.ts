// ─────────────────────────────────────────────────────────────────────────────
// Fechas "solo día", sin corrimiento de zona horaria.
//
// EL PROBLEMA. Las columnas `date` de la base ('YYYY-MM-DD') no tienen hora ni
// zona: son un día de calendario. `new Date("2026-06-22")` NO las lee así — el
// estándar obliga a interpretar ese literal como MEDIANOCHE UTC. Al pintarlo en
// America/Lima (UTC-5) queda el 21/06/2026 19:00, y la pantalla muestra un día
// menos del que está guardado.
//
// EL CAMINO DE VUELTA tiene el mismo defecto al revés: `toISOString()` convierte
// a UTC antes de recortar, así que una fecha local de la mañana en Lima vuelve a
// la base con el día anterior. Por eso `formatFechaBD` arma el string con los
// componentes LOCALES y `toISOString()` no aparece en este módulo.
//
// QUÉ NO CUBRE. Las columnas `timestamptz` (`created_at`, `enviado_at`,
// `ultimo_movimiento_at`, `aprobado_at`…) sí traen instante y zona: para esas
// `new Date()` acierta y no hay nada que corregir. `parseFechaLocal` las rechaza
// a propósito (devuelve null) para no recortarles la hora y cambiarles el día;
// los formateadores de abajo las detectan y las mandan por el camino normal.
// ─────────────────────────────────────────────────────────────────────────────

/** 'YYYY-MM-DD' exacto: lo que devuelve una columna `date` y lo que espera un
 *  <input type="date">. Un timestamp ISO no matchea (tiene 'T' y más cola). */
const SOLO_DIA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parsea una fecha 'YYYY-MM-DD' como día LOCAL (medianoche en la zona del
 * navegador), no como instante UTC.
 *
 * Devuelve null si el string es vacío/null, si no tiene exactamente la forma
 * 'YYYY-MM-DD' (un timestamp `timestamptz` cae acá: no es una fecha "solo día"),
 * o si el día no existe en el calendario (31/02 y similares, que `new Date`
 * rodaría silenciosamente al mes siguiente).
 */
export function parseFechaLocal(s: string | null | undefined): Date | null {
  if (!s) return null;
  const m = SOLO_DIA_RE.exec(s.trim());
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const d = new Date(anio, mes - 1, dia);
  // `new Date(2026, 1, 31)` no falla: rueda al 3 de marzo. Se compara de vuelta
  // para rechazar la fecha inexistente en vez de mostrar otra.
  if (d.getFullYear() !== anio || d.getMonth() !== mes - 1 || d.getDate() !== dia) {
    return null;
  }
  return d;
}

/**
 * Serializa un Date a 'YYYY-MM-DD' con sus componentes LOCALES, que es lo que
 * espera una columna `date`. Nunca usa `toISOString()`: eso pasa por UTC y
 * devuelve el día anterior para cualquier hora local antes de las 05:00 en Lima.
 */
export function formatFechaBD(d: Date | null | undefined): string | null {
  if (!d || Number.isNaN(d.getTime())) return null;
  const anio = String(d.getFullYear()).padStart(4, "0");
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

/** Hoy, en 'YYYY-MM-DD' local. Comparable de forma lexicográfica contra
 *  cualquier otro 'YYYY-MM-DD' (el orden del string ES el cronológico), que es
 *  la manera más barata de decidir "vigente vs. vencido" sin tocar zonas. */
export function hoyFechaBD(): string {
  return formatFechaBD(new Date())!;
}

/**
 * Convierte cualquier string de fecha a Date para CÁLCULOS de días:
 *   · 'YYYY-MM-DD' → día local (sin corrimiento).
 *   · cualquier otra cosa (timestamp con zona) → `new Date` normal, que ya
 *     ubica bien el instante.
 * Devuelve null si no se puede interpretar.
 */
function parseParaMostrar(s: string | null | undefined): Date | null {
  const soloDia = parseFechaLocal(s);
  if (soloDia) return soloDia;
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Zona de la plataforma. Perú no tiene horario de verano: siempre UTC-5. */
const TZ_LIMA = "America/Lima";

/**
 * Formatea para MOSTRAR, sin depender del huso ni del idioma del navegador:
 *   · 'YYYY-MM-DD' → ese día de calendario tal cual (se arma en UTC y se pinta
 *     en UTC, así ninguna zona lo corre).
 *   · timestamp con zona → el instante pintado en hora de Lima.
 * Siempre `es-PE`: día antes que mes, nunca mm/dd/aaaa.
 */
function formatear(
  s: string | null | undefined,
  opts: Intl.DateTimeFormatOptions,
): string | null {
  const soloDia = parseFechaLocal(s);
  if (soloDia) {
    const utc = new Date(Date.UTC(soloDia.getFullYear(), soloDia.getMonth(), soloDia.getDate()));
    return new Intl.DateTimeFormat("es-PE", { ...opts, timeZone: "UTC" }).format(utc);
  }
  // Forma 'YYYY-MM-DD' pero día inexistente (31/02): `new Date` lo rodaría al
  // mes siguiente; mejor el fallback que otra fecha.
  if (!s || SOLO_DIA_RE.test(s.trim())) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("es-PE", { ...opts, timeZone: TZ_LIMA }).format(d);
}

/** "22 jun. 2026". Formato corto de tablas (contratos, Kanban, remesas…). */
export function formatFechaCorta(s: string | null | undefined, fallback = "—"): string {
  return formatear(s, { day: "2-digit", month: "short", year: "numeric" }) ?? fallback;
}

/** "22/06/2026". Formato numérico. Para un timestamp, el día en hora de Lima. */
export function formatFechaNumerica(s: string | null | undefined, fallback = "—"): string {
  return formatear(s, { day: "2-digit", month: "2-digit", year: "numeric" }) ?? fallback;
}

/** "22/06/2026, 14:30" en hora de Lima. Para timestamps (`created_at`,
 *  `enviado_at`, `fecha_decision`…); una fecha solo-día sale sin corrimiento
 *  y con 00:00. */
export function formatFechaHora(s: string | null | undefined, fallback = "—"): string {
  return (
    formatear(s, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }) ?? fallback
  );
}

/**
 * 'YYYY-MM-DD' del día en Lima al que corresponde un timestamp. Para precargar
 * un <input type="date"> desde una columna `timestamptz` sin el corrimiento de
 * `.slice(0, 10)` (que recorta el día UTC, no el de Lima). Un 'YYYY-MM-DD'
 * entra y sale igual. "" si no se puede interpretar.
 */
export function fechaLimaDeTimestamp(s: string | null | undefined): string {
  if (!s) return "";
  if (parseFechaLocal(s)) return s.trim();
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  return diaLima(d);
}

/** Último segundo del día 'YYYY-MM-DD' en Lima, como timestamp ISO con zona
 *  explícita (-05:00): lo que se guarda en una columna `timestamptz` que
 *  significa "hasta el fin de ese día". `fechaLimaDeTimestamp` lo devuelve al
 *  mismo día. */
export function finDeDiaLima(dia: string): string {
  return `${dia}T23:59:59-05:00`;
}

/**
 * Primeros 10 caracteres ('YYYY-MM-DD') de una columna `timestamptz` que en
 * realidad guarda un día (se escribe con una fecha y la BD la deja en
 * medianoche UTC, p. ej. `alertas.fecha_objetivo`). Leerla como instante la
 * pintaría en Lima el día anterior. "" si no empieza con una fecha válida.
 */
export function diaDeTimestampUTC(s: string | null | undefined): string {
  const dia = (s ?? "").trim().slice(0, 10);
  return parseFechaLocal(dia) ? dia : "";
}

function diaLima(d: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ_LIMA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return `${v("year")}-${v("month")}-${v("day")}`;
}

/**
 * Días calendario completos desde HOY (medianoche local) hasta la fecha dada.
 * Negativo si ya pasó, 0 si vence hoy. `Infinity` cuando no hay fecha, para que
 * "sin vencimiento" nunca dispare una alerta de vencimiento.
 *
 * Los dos extremos se normalizan a medianoche LOCAL, así que el resultado no
 * depende de la hora a la que se abra la pantalla ni del huso del navegador.
 */
export function diasHastaFecha(s: string | null | undefined): number {
  const d = parseParaMostrar(s);
  if (!d) return Infinity;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const fin = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((fin.getTime() - hoy.getTime()) / 86400000);
}

/**
 * Trimestre 'YYYY-QN' de una fecha 'YYYY-MM-DD', por parseo de texto (sin
 * `Date`, así no hay zona horaria que corra el día): Q = ⌈MM/3⌉. Es la misma
 * regla que aplica la BD (`fn_periodo_desde_fecha`) para ubicar el registro.
 * Devuelve "" si el string no es una fecha 'YYYY-MM-DD' con mes válido.
 */
export function periodoDesdeFecha(s: string): string {
  const m = SOLO_DIA_RE.exec((s ?? "").trim());
  if (!m) return "";
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return "";
  return `${m[1]}-Q${Math.ceil(mes / 3)}`;
}

/** Hoy en America/Lima, 'YYYY-MM-DD'. La BD rechaza fechas posteriores a este
 *  día (hora de Lima), así que es el `max` de los inputs de fecha del registro,
 *  sin depender del huso del navegador. */
export function hoyLima(): string {
  return diaLima(new Date());
}

/** "22 jun 2026" o "22 jun 2026 – 25 jun 2026". Un solo día si el fin falta o
 *  es igual al inicio. */
export function formatRangoFechaCorta(
  inicio: string | null | undefined,
  fin: string | null | undefined,
): string {
  if (!fin || fin === inicio) return formatFechaCorta(inicio);
  if (!inicio) return formatFechaCorta(fin);
  return `${formatFechaCorta(inicio)} – ${formatFechaCorta(fin)}`;
}
