import type * as ExcelJSTipos from "exceljs";
import {
  ROL_POR_PERFIL,
  UMBRAL_ALERTA_DIAS,
  normalizarMecanismo,
  type InformeEstado,
  type InformeHistorialNodo,
  type TipoInforme,
} from "@/lib/informes";
import { demoExcelJS } from "@/lib/demo-renombrar";

// INFORMES-1B-11. Excel con el estado de los informes de un trimestre, para la
// pantalla "Informes" (todos los roles). Toma como modelo el Excel que Luva armó
// a mano el 3-dic-2026 (6 hojas, mismos colores, anchos, filtros y paneles).
//
// Este archivo NO consulta la base: recibe las filas de `v_informe_estado` ya
// recortadas al alcance del usuario (mismo filtro que la tabla de la pantalla)
// y quién aprobó u observó, sacado de `v_informe_historial`. Tampoco importa
// React. ExcelJS llega como parámetro (build de navegador en la app).

type ExcelJSLib = typeof ExcelJSTipos;
type Hoja = ExcelJSTipos.Worksheet;

// ─── Trimestre que baja ─────────────────────────────────────────────────────

/** Primer año del programa que se ofrece en la descarga. */
const ANIO_INICIO_DESCARGA = 2026;

const MESES_TRIMESTRE: Record<number, string> = {
  1: "ene a mar",
  2: "abr a jun",
  3: "jul a set",
  4: "oct a dic",
};

/** "Q3 · jul a set". */
export function textoTrimestre(q: number): string {
  return `Q${q} · ${MESES_TRIMESTRE[q]}`;
}

/**
 * Años y trimestres que ofrece el menú de descarga, según el día de hoy en Lima
 * ('YYYY-MM-DD'). Desde 2026 hasta el año en curso, el más reciente primero;
 * de cada año, sus trimestres ya iniciados del más reciente al más antiguo.
 * No depende de los selectores de la pantalla.
 */
export function trimestresDisponibles(hoyLima: string): { anio: number; trimestres: number[] }[] {
  const anioHoy = Number(hoyLima.slice(0, 4));
  const qHoy = Math.ceil(Number(hoyLima.slice(5, 7)) / 3);
  const grupos: { anio: number; trimestres: number[] }[] = [];
  for (let anio = anioHoy; anio >= ANIO_INICIO_DESCARGA; anio--) {
    const ultimo = anio === anioHoy ? qHoy : 4;
    const trimestres: number[] = [];
    for (let q = ultimo; q >= 1; q--) trimestres.push(q);
    grupos.push({ anio, trimestres });
  }
  return grupos;
}

// ─── Fechas en hora de Lima ─────────────────────────────────────────────────

const TZ = "America/Lima";
const MES_CORTO = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "set",
  "oct",
  "nov",
  "dic",
];
const MES_LARGO = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "setiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

type PartesLima = { anio: string; mes: string; dia: string; hora: string; minuto: string };

function partesLima(d: Date): PartesLima {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { anio: v("year"), mes: v("month"), dia: v("day"), hora: v("hour"), minuto: v("minute") };
}

function aFecha(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "18-11-2026 17:06" (Lima). */
function fechaHora(s: string | null | undefined): string {
  const d = aFecha(s);
  if (!d) return "";
  const p = partesLima(d);
  return `${p.dia}-${p.mes}-${p.anio} ${p.hora}:${p.minuto}`;
}

/** "18-11" (Lima). */
function diaMes(s: string | null | undefined): string {
  const d = aFecha(s);
  if (!d) return "";
  const p = partesLima(d);
  return `${p.dia}-${p.mes}`;
}

/** Días calendario (Lima) entre la fecha dada y el corte. */
function diasHastaCorte(s: string | null | undefined, corte: Date): number | null {
  const d = aFecha(s);
  if (!d) return null;
  const a = partesLima(d);
  const b = partesLima(corte);
  const ua = Date.UTC(Number(a.anio), Number(a.mes) - 1, Number(a.dia));
  const ub = Date.UTC(Number(b.anio), Number(b.mes) - 1, Number(b.dia));
  return Math.round((ub - ua) / 86_400_000);
}

/** "04-dic-2026, 17:55" (Lima). */
function corteTexto(corte: Date): string {
  const p = partesLima(corte);
  return `${p.dia}-${MES_CORTO[Number(p.mes) - 1]}-${p.anio}, ${p.hora}:${p.minuto}`;
}

/** "04-dic-2026" (Lima). */
function corteDia(corte: Date): string {
  const p = partesLima(corte);
  return `${p.dia}-${MES_CORTO[Number(p.mes) - 1]}-${p.anio}`;
}

/** `Estado_informes_Q3_2026_corte_2026-12-04_1755.xlsx`. */
export function nombreArchivoEstado(q: number, anio: number, corte: Date): string {
  const p = partesLima(corte);
  return `Estado_informes_Q${q}_${anio}_corte_${p.anio}-${p.mes}-${p.dia}_${p.hora}${p.minuto}.xlsx`;
}

// ─── Columnas de informe ────────────────────────────────────────────────────

export type ColumnaInforme = {
  etiqueta: string;
  tipo: TipoInforme;
  anio: number;
  periodoNum: number;
  /** Uno de los tres mensuales del Q (no el mes del Q siguiente). */
  mensualDelQ: boolean;
};

function claveFila(entidadId: string, tipo: string, anio: number, periodoNum: number) {
  return `${entidadId}|${tipo}|${anio}|${periodoNum}`;
}

/**
 * Columnas del Excel: los 3 mensuales del Q, el primer mes del Q siguiente (solo
 * si existe en `v_informe_estado`), el técnico y el financiero del Q.
 */
export function columnasInforme(q: number, anio: number, filas: InformeEstado[]): ColumnaInforme[] {
  const cols: ColumnaInforme[] = [];
  for (let i = 0; i < 3; i++) {
    const mes = (q - 1) * 3 + 1 + i;
    cols.push({
      etiqueta: `Mensual ${MES_CORTO[mes - 1]} (Q${q})`,
      tipo: "mensual",
      anio,
      periodoNum: mes,
      mensualDelQ: true,
    });
  }
  const sigMes = q === 4 ? 1 : q * 3 + 1;
  const sigAnio = q === 4 ? anio + 1 : anio;
  const existe = filas.some(
    (f) => f.tipo_informe === "mensual" && f.anio === sigAnio && f.periodo_num === sigMes,
  );
  if (existe) {
    cols.push({
      etiqueta: `Mensual ${MES_CORTO[sigMes - 1]} (Q${Math.ceil(sigMes / 3)})`,
      tipo: "mensual",
      anio: sigAnio,
      periodoNum: sigMes,
      mensualDelQ: false,
    });
  }
  cols.push({
    etiqueta: `Técnico Q${q}`,
    tipo: "trimestral",
    anio,
    periodoNum: q,
    mensualDelQ: false,
  });
  cols.push({
    etiqueta: `Financiero Q${q}`,
    tipo: "trimestral_financiero",
    anio,
    periodoNum: q,
    mensualDelQ: false,
  });
  return cols;
}

// ─── Estado, color y quién decidió ──────────────────────────────────────────

export type EstadoExcel =
  | "aprobado"
  | "en_revision"
  | "enviado"
  | "observado"
  | "en_elaboracion"
  | "sin_iniciar";

const ORDEN_ESTADOS: EstadoExcel[] = [
  "aprobado",
  "en_revision",
  "enviado",
  "observado",
  "en_elaboracion",
  "sin_iniciar",
];

const TEXTO_ESTADO: Record<EstadoExcel, string> = {
  aprobado: "Aprobado",
  en_revision: "En revisión",
  enviado: "Enviado",
  observado: "Observado",
  en_elaboracion: "En elaboración",
  sin_iniciar: "Sin iniciar",
};

const RELLENO_ESTADO: Record<EstadoExcel, string> = {
  aprobado: "A9D08E",
  en_revision: "BDD7EE",
  enviado: "C6EFCE",
  observado: "F8CBAD",
  en_elaboracion: "FFF2CC",
  sin_iniciar: "FFFFFF",
};

const LEYENDA: Record<EstadoExcel, string> = {
  aprobado: "El último paso de la ruta le dio la no objeción o lo validó.",
  en_revision: "Ya pasó un paso de revisión y está en el siguiente.",
  enviado: "Espera la primera revisión.",
  observado: "Devuelto a la entidad con una observación (ver hoja Observaciones).",
  en_elaboracion: "La entidad guardó al menos un dato del periodo y no lo ha enviado.",
  sin_iniciar: "No hay ningún dato guardado del periodo.",
};

const NOTA_SIN_DATOS =
  '"Llegó sin datos": se envió o aprobó, pero ese periodo no tiene información guardada.';

export function estadoExcel(f: InformeEstado): EstadoExcel {
  if (f.estado === "aprobado") return "aprobado";
  if (f.estado === "enviado") return f.estado_ruta === "en_revision" ? "en_revision" : "enviado";
  if (f.estado === "observado") return "observado";
  if (f.estado === "en_elaboracion") return "en_elaboracion";
  return "sin_iniciar";
}

function llegoSinDatos(e: EstadoExcel, f: InformeEstado): boolean {
  return (
    (e === "aprobado" || e === "en_revision" || e === "enviado" || e === "observado") &&
    f.tiene_datos === false
  );
}

const SIN_REGISTRO = "Sin registro";
const ENTIDAD = "Entidad implementadora";

/**
 * Rol de quien aprobó (accion aprobado o visado) u observó (accion observado):
 * de la última `version` del informe, el último nodo `evento` con esa acción.
 * null si el historial no lo trae.
 */
export function rolDecision(
  nodos: Pick<InformeHistorialNodo, "tipo_nodo" | "version" | "accion" | "rol" | "secuencia">[],
  estado: "aprobado" | "observado",
): string | null {
  if (nodos.length === 0) return null;
  const ultima = nodos.reduce((m, n) => Math.max(m, n.version ?? 1), 1);
  const acciones = estado === "aprobado" ? ["aprobado", "visado"] : ["observado"];
  const evento = nodos
    .filter(
      (n) =>
        n.tipo_nodo === "evento" &&
        (n.version ?? 1) === ultima &&
        n.accion !== null &&
        acciones.includes(n.accion),
    )
    .sort((a, b) => a.secuencia - b.secuencia)
    .pop();
  return evento?.rol?.trim() || null;
}

/** Datos ya resueltos de un informe (una celda del Excel). */
type Celda = {
  f: InformeEstado;
  estado: EstadoExcel;
  quien: string;
  sinDatos: boolean;
  dias: number | null;
};

function resolverCelda(f: InformeEstado, decisiones: Map<string, string>, corte: Date): Celda {
  const estado = estadoExcel(f);
  let quien: string;
  let dias: number | null = null;
  switch (estado) {
    case "aprobado":
      quien =
        (f.cabecera_id ? decisiones.get(f.cabecera_id) : undefined) ??
        (f.con_quien_rol?.trim() || SIN_REGISTRO);
      dias = diasHastaCorte(f.fecha_ultimo_estado, corte);
      break;
    case "observado":
      quien =
        (f.cabecera_id ? decisiones.get(f.cabecera_id) : undefined) ??
        (f.observado_por_perfil ? ROL_POR_PERFIL[f.observado_por_perfil] : undefined) ??
        SIN_REGISTRO;
      dias = f.dias;
      break;
    case "enviado":
    case "en_revision":
      quien = f.con_quien_rol?.trim() || SIN_REGISTRO;
      dias = f.dias;
      break;
    default:
      quien = ENTIDAD;
  }
  return { f, estado, quien, sinDatos: llegoSinDatos(estado, f), dias };
}

/** Días en rojo: el informe espera a un aprobador y pasa el umbral de la pantalla. */
function diasEnRojo(c: Celda): boolean {
  return (
    (c.estado === "enviado" || c.estado === "en_revision") &&
    c.dias !== null &&
    c.dias > UMBRAL_ALERTA_DIAS
  );
}

/** Comentario recortado a `max` caracteres sin partir palabra, con " (…)". */
export function recortarComentario(texto: string | null | undefined, max = 200): string {
  const t = (texto ?? "").trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const espacio = corte.search(/\s\S*$/);
  const base = (espacio > 0 ? corte.slice(0, espacio) : corte).trimEnd();
  return `${base} (…)`;
}

// ─── Modelo por entidad ─────────────────────────────────────────────────────

type MecBloque = "A" | "B" | "-";

type EntidadExcel = {
  id: string;
  nombre: string;
  mec: MecBloque;
  /** Una celda por columna (null si la vista no trae ese informe). */
  celdas: (Celda | null)[];
};

const ORDEN_MEC: MecBloque[] = ["A", "B", "-"];

function nombreBloque(m: MecBloque): string {
  return m === "-" ? "Sin mecanismo" : `Mecanismo ${m}`;
}

function compararTexto(a: string, b: string): number {
  return a.localeCompare(b, "es", { sensitivity: "base" });
}

export type DatosEstadoExcel = {
  anio: number;
  q: number;
  corte: Date;
  /**
   * Filas de `v_informe_estado` YA recortadas al alcance del usuario (las del
   * año elegido y, si el Q es el 4, las de enero del año siguiente).
   */
  filas: InformeEstado[];
  /** cabecera_id → rol de quien aprobó u observó (de `v_informe_historial`). */
  decisiones: Map<string, string>;
};

function armarEntidades(d: DatosEstadoExcel, columnas: ColumnaInforme[]): EntidadExcel[] {
  const idx = new Map<string, InformeEstado>();
  const entidades = new Map<string, { nombre: string; mec: MecBloque }>();
  for (const f of d.filas) {
    idx.set(claveFila(f.entidad_id, f.tipo_informe, f.anio, f.periodo_num), f);
    if (f.anio === d.anio && !entidades.has(f.entidad_id)) {
      entidades.set(f.entidad_id, {
        nombre: f.entidad,
        mec: normalizarMecanismo(f.mecanismo) ?? "-",
      });
    }
  }
  return [...entidades.entries()]
    .map(([id, e]) => ({
      id,
      nombre: e.nombre,
      mec: e.mec,
      celdas: columnas.map((c) => {
        const f = idx.get(claveFila(id, c.tipo, c.anio, c.periodoNum));
        return f ? resolverCelda(f, d.decisiones, d.corte) : null;
      }),
    }))
    .sort(
      (a, b) =>
        ORDEN_MEC.indexOf(a.mec) - ORDEN_MEC.indexOf(b.mec) || compararTexto(a.nombre, b.nombre),
    );
}

/** cabecera_id de los informes aprobados u observados de las columnas del Excel. */
export function cabecerasConDecision(anio: number, q: number, filas: InformeEstado[]): string[] {
  const columnas = columnasInforme(q, anio, filas);
  const claves = new Set(columnas.map((c) => `${c.tipo}|${c.anio}|${c.periodoNum}`));
  const ids = new Set<string>();
  for (const f of filas) {
    if (!f.cabecera_id) continue;
    if (f.estado !== "aprobado" && f.estado !== "observado") continue;
    if (claves.has(`${f.tipo_informe}|${f.anio}|${f.periodo_num}`)) ids.add(f.cabecera_id);
  }
  return [...ids];
}

// ─── Estilos ────────────────────────────────────────────────────────────────

const AZUL_CABECERA = "1F4E78";
const ROJO_DIAS = "FF7C80";

function relleno(hex: string): ExcelJSTipos.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb: `FF${hex}` } };
}

function titulo(h: Hoja, fila: number, texto: string, tamano: number) {
  const c = h.getCell(fila, 1);
  c.value = texto;
  c.font = { bold: true, size: tamano };
}

function cabecera(h: Hoja, fila: number, textos: string[]) {
  const r = h.getRow(fila);
  r.height = 30;
  textos.forEach((t, i) => {
    const c = r.getCell(i + 1);
    c.value = t;
    c.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    c.fill = relleno(AZUL_CABECERA);
    c.alignment = { wrapText: true, horizontal: "center", vertical: "middle" };
  });
}

function anchos(h: Hoja, valores: number[]) {
  valores.forEach((w, i) => {
    h.getColumn(i + 1).width = w;
  });
}

type Valor = string | number | null;

/** Escribe una fila del cuerpo: letra 11, ajuste de línea, alineada arriba. */
function filaCuerpo(h: Hoja, fila: number, valores: Valor[]): ExcelJSTipos.Row {
  const r = h.getRow(fila);
  valores.forEach((v, i) => {
    const c = r.getCell(i + 1);
    c.value = v === null || v === "" ? null : v;
    c.font = { size: 11 };
    c.alignment = { wrapText: true, vertical: "top" };
  });
  return r;
}

function pintar(c: ExcelJSTipos.Cell, hex: string) {
  c.fill = relleno(hex);
}

function textoCorte(d: DatosEstadoExcel) {
  return `Corte: ${corteTexto(d.corte)}`;
}

// ─── Hojas ──────────────────────────────────────────────────────────────────

function hojaDetalle(
  wb: ExcelJSTipos.Workbook,
  d: DatosEstadoExcel,
  cols: ColumnaInforme[],
  ents: EntidadExcel[],
) {
  const h = wb.addWorksheet("Detalle (filtrable)", {
    views: [{ state: "frozen", xSplit: 3, ySplit: 3, topLeftCell: "D4" }],
  });
  // 9.01 y no 9: ExcelJS omite el ancho 9 (lo toma por el de defecto).
  anchos(h, [6, 22, 18, 28, 32, 17, 6, 17, 9.01, 70]);
  titulo(
    h,
    1,
    `Estado de cada informe, una fila por entidad e informe. ${textoCorte(d)}. Usa los filtros de la fila 3.`,
    12,
  );
  cabecera(h, 3, [
    "Mec",
    "Entidad",
    "Informe",
    "Estado",
    "Con quién está / quién decidió",
    "Desde",
    "Días",
    "Enviado por la entidad",
    "Llegó sin datos",
    "Comentario de la observación",
  ]);
  let fila = 4;
  for (const e of ents) {
    e.celdas.forEach((c, k) => {
      if (!c) return;
      const r = filaCuerpo(h, fila, [
        e.mec === "-" ? "" : e.mec,
        e.nombre,
        cols[k].etiqueta,
        TEXTO_ESTADO[c.estado],
        c.quien,
        c.estado === "sin_iniciar" ? "" : fechaHora(c.f.fecha_ultimo_estado),
        c.dias,
        fechaHora(c.f.enviado_at),
        c.sinDatos ? "sí" : "",
        c.estado === "observado" ? (c.f.observacion_texto ?? "").trim() : "",
      ]);
      pintar(r.getCell(4), RELLENO_ESTADO[c.estado]);
      if (diasEnRojo(c)) pintar(r.getCell(7), ROJO_DIAS);
      fila++;
    });
  }
  h.autoFilter = { from: { row: 3, column: 1 }, to: { row: Math.max(3, fila - 1), column: 10 } };
}

function textoCeldaEntidad(c: Celda): string {
  const fecha = diaMes(c.f.fecha_ultimo_estado);
  let linea = "";
  switch (c.estado) {
    case "aprobado":
      linea = `Aprobó: ${c.quien}${fecha ? ` · ${fecha}` : ""}`;
      break;
    case "enviado":
    case "en_revision":
      linea = `Con: ${c.quien}${fecha ? ` · desde ${fecha}` : ""}`;
      break;
    case "observado":
      linea = `Observó: ${c.quien}${fecha ? ` · ${fecha}` : ""}. Con la entidad`;
      break;
    default:
      return TEXTO_ESTADO[c.estado];
  }
  if (c.sinDatos) linea += " · llegó sin datos";
  return `${TEXTO_ESTADO[c.estado]}\n${linea}`;
}

function bloquesMec(ents: EntidadExcel[]): [MecBloque, EntidadExcel[]][] {
  return ORDEN_MEC.map(
    (m) => [m, ents.filter((e) => e.mec === m)] as [MecBloque, EntidadExcel[]],
  ).filter(([, lista]) => lista.length > 0);
}

function rangoMeses(cols: ColumnaInforme[]): string {
  const mensuales = cols.filter((c) => c.tipo === "mensual");
  const desde = MES_LARGO[mensuales[0].periodoNum - 1];
  const hasta = MES_LARGO[mensuales[mensuales.length - 1].periodoNum - 1];
  return `${desde} a ${hasta}`;
}

function hojaEstadoPorEntidad(
  wb: ExcelJSTipos.Workbook,
  d: DatosEstadoExcel,
  cols: ColumnaInforme[],
  ents: EntidadExcel[],
) {
  const h = wb.addWorksheet("Estado por entidad", {
    views: [{ state: "frozen", xSplit: 1, ySplit: 5, topLeftCell: "B6" }],
  });
  anchos(h, [26, ...cols.map(() => 27)]);
  titulo(
    h,
    1,
    `Estado de los informes mensuales (${rangoMeses(cols)}) y trimestrales del Q${d.q} ${d.anio}`,
    13,
  );
  h.getCell(2, 1).value =
    `${textoCorte(d)}. Cada celda dice el estado y, debajo, con qué aprobador está y desde qué fecha.`;

  let fila = 4;
  for (const [mec, lista] of bloquesMec(ents)) {
    titulo(h, fila, nombreBloque(mec), 12);
    cabecera(h, fila + 1, ["Entidad", ...cols.map((c) => c.etiqueta)]);
    fila += 2;
    for (const e of lista) {
      const r = h.getRow(fila);
      r.height = 46;
      const nombre = r.getCell(1);
      nombre.value = e.nombre;
      nombre.font = { size: 11 };
      nombre.alignment = { vertical: "middle", wrapText: true };
      e.celdas.forEach((c, k) => {
        const x = r.getCell(k + 2);
        x.font = { size: 11 };
        x.alignment = { wrapText: true, horizontal: "center", vertical: "middle" };
        if (!c) return;
        x.value = textoCeldaEntidad(c);
        pintar(x, RELLENO_ESTADO[c.estado]);
      });
      fila++;
    }
    fila++;
  }

  // Leyenda al pie (una fila en blanco después del último bloque).
  const ley = h.getCell(fila, 1);
  ley.value = "Leyenda";
  ley.font = { bold: true, size: 11 };
  fila++;
  for (const e of ORDEN_ESTADOS) {
    const a = h.getCell(fila, 1);
    a.value = TEXTO_ESTADO[e];
    a.font = { size: 11 };
    a.alignment = { wrapText: true };
    pintar(a, RELLENO_ESTADO[e]);
    const b = h.getCell(fila, 2);
    b.value = LEYENDA[e];
    b.font = { size: 11 };
    fila++;
  }
  const nota = h.getCell(fila, 1);
  nota.value = NOTA_SIN_DATOS;
  nota.font = { size: 11 };
}

function hojaResumen(
  wb: ExcelJSTipos.Workbook,
  d: DatosEstadoExcel,
  cols: ColumnaInforme[],
  ents: EntidadExcel[],
) {
  const h = wb.addWorksheet("Resumen");
  anchos(h, [30, ...cols.map(() => 17)]);
  titulo(h, 1, "Cantidad de entidades por estado", 13);
  h.getCell(2, 1).value = textoCorte(d);

  let fila = 4;
  for (const [mec, lista] of bloquesMec(ents)) {
    titulo(h, fila, `${nombreBloque(mec)} (${lista.length} entidades)`, 12);
    cabecera(h, fila + 1, ["Estado", ...cols.map((c) => c.etiqueta)]);
    fila += 2;
    const conteo = (e: EstadoExcel, k: number) =>
      lista.filter((x) => x.celdas[k]?.estado === e).length;
    for (const e of ORDEN_ESTADOS) {
      const n = cols.map((_, k) => conteo(e, k));
      if (n.every((x) => x === 0)) continue;
      const a = h.getCell(fila, 1);
      a.value = TEXTO_ESTADO[e];
      a.font = { size: 11 };
      pintar(a, RELLENO_ESTADO[e]);
      n.forEach((x, k) => {
        const c = h.getCell(fila, k + 2);
        c.value = x === 0 ? null : x;
        c.font = { size: 11 };
        c.alignment = { horizontal: "center" };
      });
      fila++;
    }
    const t = h.getCell(fila, 1);
    t.value = "Total";
    t.font = { bold: true, size: 11 };
    cols.forEach((_, k) => {
      const c = h.getCell(fila, k + 2);
      c.value = lista.filter((x) => x.celdas[k] !== null).length;
      c.font = { bold: true, size: 11 };
      c.alignment = { horizontal: "center" };
    });
    fila += 2;
  }
}

function hojaMensualesAprobados(
  wb: ExcelJSTipos.Workbook,
  d: DatosEstadoExcel,
  cols: ColumnaInforme[],
  ents: EntidadExcel[],
) {
  const h = wb.addWorksheet(`Mensuales Q${d.q} aprobados`, {
    views: [{ state: "frozen", xSplit: 2, ySplit: 4, topLeftCell: "C5" }],
  });
  // Sin el mes del Q siguiente.
  const idx = cols
    .map((c, k) => ({ c, k }))
    .filter(({ c }) => c.tipo !== "mensual" || c.mensualDelQ);
  anchos(h, [6, 22, 12, ...idx.map(() => 22)]);
  const meses = idx.filter(({ c }) => c.mensualDelQ).map(({ c }) => MES_LARGO[c.periodoNum - 1]);
  titulo(
    h,
    1,
    `Mensuales del Q${d.q} (${meses[0]}, ${meses[1]} y ${meses[2]}) aprobados por entidad`,
    13,
  );
  h.getCell(2, 1).value =
    `La propuesta de redacción con IA del trimestral técnico se activa cuando los tres mensuales del Q${d.q} están aprobados.`;
  cabecera(h, 4, ["Mec", "Entidad", "Aprobados (de 3)", ...idx.map(({ c }) => c.etiqueta)]);

  const filas = ents
    .map((e) => ({
      e,
      aprobados: idx.filter(({ c, k }) => c.mensualDelQ && e.celdas[k]?.estado === "aprobado")
        .length,
    }))
    .sort(
      (a, b) =>
        ORDEN_MEC.indexOf(a.e.mec) - ORDEN_MEC.indexOf(b.e.mec) ||
        b.aprobados - a.aprobados ||
        compararTexto(a.e.nombre, b.e.nombre),
    );
  let fila = 5;
  for (const { e, aprobados } of filas) {
    const r = filaCuerpo(h, fila, [
      e.mec === "-" ? "" : e.mec,
      e.nombre,
      `${aprobados} de 3`,
      ...idx.map(({ k }) => {
        const c = e.celdas[k];
        return c ? TEXTO_ESTADO[c.estado] : "";
      }),
    ]);
    pintar(r.getCell(3), aprobados === 3 ? "A9D08E" : aprobados > 0 ? "FFF2CC" : "FFFFFF");
    idx.forEach(({ k }, j) => {
      const c = e.celdas[k];
      if (c) pintar(r.getCell(4 + j), RELLENO_ESTADO[c.estado]);
    });
    fila++;
  }
  h.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, fila - 1), column: 3 + idx.length },
  };
}

function hojaBandeja(
  wb: ExcelJSTipos.Workbook,
  d: DatosEstadoExcel,
  cols: ColumnaInforme[],
  ents: EntidadExcel[],
) {
  const h = wb.addWorksheet("Bandeja de aprobadores");
  anchos(h, [26, 6, 20, 18, 22, 20, 7, 20]);
  titulo(h, 1, "Informes que esperan validación o aprobación, por aprobador", 13);
  h.getCell(2, 1).value =
    `Enviados o en revisión. "Días" = días que lleva con ese aprobador al ${corteDia(d.corte)}. En rojo, más de ${UMBRAL_ALERTA_DIAS} días.`;
  cabecera(h, 4, [
    "Aprobador",
    "Mec",
    "Entidad",
    "Informe",
    "Estado",
    "Con el aprobador desde",
    "Días",
    "Enviado por la entidad",
  ]);

  const items: { e: EntidadExcel; c: Celda; col: ColumnaInforme }[] = [];
  for (const e of ents) {
    e.celdas.forEach((c, k) => {
      if (c && (c.estado === "enviado" || c.estado === "en_revision"))
        items.push({ e, c, col: cols[k] });
    });
  }
  items.sort((a, b) => compararTexto(a.c.quien, b.c.quien) || (b.c.dias ?? -1) - (a.c.dias ?? -1));

  let fila = 5;
  for (const { e, c, col } of items) {
    const estado = `${c.estado === "en_revision" ? "En revisión" : "Enviado"}${c.sinDatos ? " (sin datos)" : ""}`;
    const r = filaCuerpo(h, fila, [
      c.quien,
      e.mec === "-" ? "" : e.mec,
      e.nombre,
      col.etiqueta,
      estado,
      fechaHora(c.f.fecha_ultimo_estado),
      c.dias,
      fechaHora(c.f.enviado_at),
    ]);
    if (diasEnRojo(c)) pintar(r.getCell(7), ROJO_DIAS);
    fila++;
  }
  h.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(4, fila - 1), column: 8 } };

  // Resumen por aprobador.
  fila++;
  const res = h.getCell(fila, 1);
  res.value = "Resumen";
  res.font = { bold: true, size: 11 };
  fila++;
  cabecera(h, fila, ["Aprobador", "Informes", `Más de ${UMBRAL_ALERTA_DIAS} días`]);
  fila++;
  const porAprobador = new Map<string, { n: number; tarde: number }>();
  for (const { c } of items) {
    const a = porAprobador.get(c.quien) ?? { n: 0, tarde: 0 };
    a.n++;
    if (diasEnRojo(c)) a.tarde++;
    porAprobador.set(c.quien, a);
  }
  for (const [aprobador, a] of porAprobador) {
    filaCuerpo(h, fila, [aprobador, a.n, a.tarde]);
    fila++;
  }
}

function hojaObservaciones(
  wb: ExcelJSTipos.Workbook,
  cols: ColumnaInforme[],
  ents: EntidadExcel[],
) {
  const h = wb.addWorksheet("Observaciones");
  anchos(h, [6, 20, 18, 22, 17, 6, 17, 70]);
  titulo(h, 1, "Informes observados: quién observó y cuándo", 13);
  h.getCell(2, 1).value =
    "Los comentarios largos se recortan; el texto completo está en la plataforma.";
  cabecera(h, 4, [
    "Mec",
    "Entidad",
    "Informe",
    "Quién observó",
    "Fecha",
    "Días",
    "Enviado por la entidad",
    "Comentario",
  ]);
  let fila = 5;
  for (const e of ents) {
    e.celdas.forEach((c, k) => {
      if (!c || c.estado !== "observado") return;
      filaCuerpo(h, fila, [
        e.mec === "-" ? "" : e.mec,
        e.nombre,
        cols[k].etiqueta,
        c.quien,
        fechaHora(c.f.fecha_ultimo_estado),
        c.dias,
        fechaHora(c.f.enviado_at),
        recortarComentario(c.f.observacion_texto),
      ]);
      fila++;
    });
  }
  h.autoFilter = { from: { row: 4, column: 1 }, to: { row: Math.max(4, fila - 1), column: 8 } };
}

/** Arma el libro de 6 hojas y devuelve los bytes del .xlsx. */
export async function escribirEstadoInformes(
  ExcelJS: ExcelJSLib,
  d: DatosEstadoExcel,
): Promise<Uint8Array> {
  const cols = columnasInforme(d.q, d.anio, d.filas);
  const ents = armarEntidades(d, cols);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Plataforma de monitoreo";
  wb.created = d.corte;
  hojaDetalle(wb, d, cols, ents);
  hojaEstadoPorEntidad(wb, d, cols, ents);
  hojaResumen(wb, d, cols, ents);
  hojaMensualesAprobados(wb, d, cols, ents);
  hojaBandeja(wb, d, cols, ents);
  hojaObservaciones(wb, cols, ents);
  demoExcelJS(wb);
  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
