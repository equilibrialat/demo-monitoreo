// ─────────────────────────────────────────────────────────────────────────────
// IMP-01 — Importador de comprobantes desde Excel (solo Mecanismo B).
//
// Este módulo SOLO lee y escribe archivos: arma `p_filas` para
// fn_importar_comprobantes, genera la plantilla v3 y el archivo de filas no
// cargadas. No valida contenido, no calcula trimestres, montos, TC ni saldos:
// todo eso lo decide la función de BD (con p_dry_run para la vista previa).
//
// IMP-01b — Una hoja por partida: "SECO" y "Contrapartida monetaria". La
// fuente no se escribe: sale de la hoja. Cada hoja es una llamada a la RPC.
//
// IMP-02 — Lo mismo sirve al importador Mec A (importar-comprobantes-mec-a.ts):
// lectura, plantilla y no cargadas reciben un `formato` (claves y hojas) y la
// plantilla además sus instrucciones y ejemplos. Por defecto, lo de Mec B: la
// salida para B es la misma de IMP-01b.
//
// IMP-01b (entregable) — Columna "Enlace del entregable" (url_entregable) en
// las dos hojas, después de "URL del sustento". Un archivo de la plantilla
// anterior, sin esa columna, se sigue leyendo (leerArchivoComprobantesB): la
// BD decide por fila (exige el enlace en filas de contrato).
//
// RETIRAR AL REGENERAR types.ts: fn_importar_comprobantes aún no está en
// src/integrations/supabase/types.ts; el retorno se tipa acá a mano
// (ResultadoImportacion) y la llamada va con `as never`.
// ─────────────────────────────────────────────────────────────────────────────
import * as XLSX from "xlsx";
import type { ClaseDocumento } from "@/lib/clase-documento";
import { demoWb } from "@/lib/demo-renombrar";

/** Las 25 claves de cada objeto de p_filas, siempre presentes. */
export const CLAVES_IMPORTACION = [
  "fuente",
  "socio",
  "tipo_registro",
  "num_contrato",
  "num_producto",
  "actividad",
  "tipo_gasto",
  "fecha",
  "clase_doc",
  "num_doc",
  "ruc",
  "proveedor",
  "concepto",
  "moneda",
  "num_remesa",
  "tc_pago",
  "valor_venta",
  "igv",
  "exonerado",
  "motivo_exoneracion",
  "total",
  "url_documento",
  "url_entregable",
  "plataforma_doc",
  "regularizacion",
] as const;

export type ClaveImportacion = (typeof CLAVES_IMPORTACION)[number];

export type Columna<K extends string = ClaveImportacion> = {
  header: string;
  clave: K;
  ancho: number;
};

// Columnas comunes a las dos hojas, en el orden de la plantilla. Socio va
// antes (solo contrapartida) y N° de remesa en medio (solo SECO).
const COL = {
  socio: { header: "Socio", clave: "socio", ancho: 28 },
  tipo_registro: { header: "Tipo de registro", clave: "tipo_registro", ancho: 18 },
  num_contrato: { header: "N° de contrato", clave: "num_contrato", ancho: 15 },
  num_producto: { header: "N° de producto", clave: "num_producto", ancho: 15 },
  actividad: { header: "Actividad", clave: "actividad", ancho: 11 },
  tipo_gasto: { header: "Tipo de gasto", clave: "tipo_gasto", ancho: 13 },
  fecha: { header: "Fecha de emisión", clave: "fecha", ancho: 16 },
  clase_doc: { header: "Clase de documento", clave: "clase_doc", ancho: 18 },
  num_doc: { header: "Serie y número", clave: "num_doc", ancho: 16 },
  ruc: { header: "RUC", clave: "ruc", ancho: 13 },
  proveedor: { header: "Proveedor", clave: "proveedor", ancho: 32 },
  concepto: { header: "Concepto", clave: "concepto", ancho: 60 },
  moneda: { header: "Moneda", clave: "moneda", ancho: 9 },
  num_remesa: { header: "N° de remesa", clave: "num_remesa", ancho: 13 },
  tc_pago: { header: "Tipo de cambio de pago", clave: "tc_pago", ancho: 22 },
  valor_venta: { header: "Valor de venta", clave: "valor_venta", ancho: 14 },
  igv: { header: "IGV", clave: "igv", ancho: 10 },
  exonerado: { header: "Exonerado", clave: "exonerado", ancho: 11 },
  motivo_exoneracion: { header: "Motivo de exoneración", clave: "motivo_exoneracion", ancho: 24 },
  total: { header: "Total", clave: "total", ancho: 12 },
  url_documento: { header: "URL del sustento", clave: "url_documento", ancho: 36 },
  url_entregable: { header: "Enlace del entregable", clave: "url_entregable", ancho: 36 },
  plataforma_doc: { header: "Plataforma", clave: "plataforma_doc", ancho: 12 },
  regularizacion: { header: "Regularización", clave: "regularizacion", ancho: 15 },
} satisfies Record<string, Columna>;

export type Partida = "SECO" | "CM";

export type HojaPartida<K extends string = ClaveImportacion> = {
  partida: Partida;
  /** Nombre exacto de la hoja en la plantilla. */
  nombre: string;
  /** Rótulo corto para la pantalla. */
  corto: string;
  columnas: Columna<K>[];
};

/** Las dos hojas de la plantilla, en el orden de llamada (SECO primero). */
export const HOJAS_PARTIDA: HojaPartida[] = [
  {
    partida: "SECO",
    nombre: "SECO",
    corto: "SECO",
    columnas: [
      COL.tipo_registro,
      COL.num_contrato,
      COL.num_producto,
      COL.actividad,
      COL.tipo_gasto,
      COL.fecha,
      COL.clase_doc,
      COL.num_doc,
      COL.ruc,
      COL.proveedor,
      COL.concepto,
      COL.moneda,
      COL.num_remesa,
      COL.tc_pago,
      COL.valor_venta,
      COL.igv,
      COL.exonerado,
      COL.motivo_exoneracion,
      COL.total,
      COL.url_documento,
      COL.url_entregable,
      COL.plataforma_doc,
      COL.regularizacion,
    ],
  },
  {
    partida: "CM",
    nombre: "Contrapartida monetaria",
    corto: "Contrapartida",
    columnas: [
      COL.socio,
      COL.tipo_registro,
      COL.num_contrato,
      COL.num_producto,
      COL.actividad,
      COL.tipo_gasto,
      COL.fecha,
      COL.clase_doc,
      COL.num_doc,
      COL.ruc,
      COL.proveedor,
      COL.concepto,
      COL.moneda,
      COL.tc_pago,
      COL.valor_venta,
      COL.igv,
      COL.exonerado,
      COL.motivo_exoneracion,
      COL.total,
      COL.url_documento,
      COL.url_entregable,
      COL.plataforma_doc,
      COL.regularizacion,
    ],
  },
];

export const HOJA_POR_PARTIDA: Record<Partida, HojaPartida> = {
  SECO: HOJAS_PARTIDA[0],
  CM: HOJAS_PARTIDA[1],
};

/** Claves de p_filas y hojas de un importador. Cada hoja debe tener una
 *  columna con clave "concepto" (marca de ejemplo) y una "fecha"; "fuente" la
 *  pone la hoja. */
export type FormatoImportacion<K extends string = ClaveImportacion> = {
  claves: readonly K[];
  /** En el orden de llamada (SECO primero). */
  hojas: HojaPartida<K>[];
};

/** Formato Mec B (IMP-01b): el valor por defecto de la lectura y escritura. */
export const FORMATO_B: FormatoImportacion = { claves: CLAVES_IMPORTACION, hojas: HOJAS_PARTIDA };

// Default de los parámetros genéricos: con K = ClaveImportacion es FORMATO_B.
const formatoB = <K extends string>() => FORMATO_B as unknown as FormatoImportacion<K>;

/** Valor de una celda tal como lo entrega SheetJS (fechas como número de serie
 *  de Excel, porque el libro se lee con cellDates: false). */
export type ValorCelda = string | number | boolean | null;

/** Una fila de p_filas: el número real de fila en su hoja y todas las claves
 *  del formato (las 25 de Mec B por defecto). */
export type FilaImportacion<K extends string = ClaveImportacion> = { fila: number } & Record<
  K,
  ValorCelda
>;

// ─── Retorno de fn_importar_comprobantes (tipo manual, ver encabezado) ──────
export type EstadoFilaImportacion = "ok" | "aviso" | "error";

export type ResultadoFilaImportacion = {
  fila: number;
  estado: EstadoFilaImportacion;
  motivo: string | null;
  periodo: string | null;
  comprobante_id: string | null;
};

export type ResultadoImportacion = {
  dry_run: boolean;
  resumen: {
    total: number;
    validas: number;
    con_aviso: number;
    rechazadas: number;
    cargadas: number;
  };
  filas: ResultadoFilaImportacion[];
};

// ─── Lectura del archivo ────────────────────────────────────────────────────

// Marcas diacríticas combinantes (U+0300–U+036F) que deja NFD. Escrito como
// texto escapado: en una regex literal el formateador las deja invisibles.
const DIACRITICOS = new RegExp("[\\u0300-\\u036f]", "g");

/**
 * Texto normalizado para comparar encabezados y nombres de hoja: sin espacios
 * sobrantes, sin tildes, en minúsculas, y "N°" / "Nº" / "No" / "Nro" al inicio
 * llevados a una sola forma. Se usa NFD (no NFKD) para que "º" no se
 * convierta en "o".
 */
export function normalizarEncabezado(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(DIACRITICOS, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(n\s*[°º]|nro\b\.?|no\b\.?)\s*/, "n° ");
}

export function celdaONull(v: unknown): ValorCelda {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim() === "" ? null : v;
  if (typeof v === "number" || typeof v === "boolean") return v;
  return String(v);
}

/** Fila de ejemplo de la plantilla: su Concepto empieza con "EJEMPLO". */
export function esFilaEjemplo(concepto: ValorCelda): boolean {
  return typeof concepto === "string" && concepto.trim().toLowerCase().startsWith("ejemplo");
}

/** Lectura de una hoja de partida presente en el archivo. */
export type LecturaHoja<K extends string = ClaveImportacion> = {
  partida: Partida;
  /** Filas a enviar (sin vacías ni de ejemplo). Vacío si hay `error`. */
  filas: FilaImportacion<K>[];
  /** Filas de ejemplo ignoradas. */
  ejemplos: number;
  /** Error de formato de la hoja (columna faltante): la hoja no se envía. */
  error: string | null;
};

export type LecturaArchivo<K extends string = ClaveImportacion> =
  | { ok: true; hojas: LecturaHoja<K>[] }
  | { ok: false; error: string };

export function leerHoja<K extends string = ClaveImportacion>(
  ws: XLSX.WorkSheet,
  hoja: HojaPartida<K>,
  claves: readonly K[] = formatoB<K>().claves,
): LecturaHoja<K> {
  const base = { partida: hoja.partida, filas: [], ejemplos: 0, error: null };
  const ref = ws["!ref"];
  if (!ref) {
    return {
      ...base,
      error: `La hoja ${hoja.nombre} no tiene la columna ${hoja.columnas[0].header}. No cambies los encabezados.`,
    };
  }
  // Fila 1-based del Excel donde empieza el rango usado de la hoja.
  const filaInicio = XLSX.utils.decode_range(ref).s.r + 1;
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });
  const encabezados = ((matriz[0] ?? []) as unknown[]).map((h) =>
    h == null ? "" : normalizarEncabezado(String(h)),
  );

  // Índice de cada columna de la hoja (si se repite, gana la primera). Otras
  // columnas (p. ej. "Motivo" del archivo de rechazadas) se ignoran.
  const indicePorClave = new Map<K, number>();
  for (const c of hoja.columnas) {
    const i = encabezados.indexOf(normalizarEncabezado(c.header));
    if (i < 0) {
      return {
        ...base,
        error: `La hoja ${hoja.nombre} no tiene la columna ${c.header}. No cambies los encabezados.`,
      };
    }
    indicePorClave.set(c.clave, i);
  }

  const filas: FilaImportacion<K>[] = [];
  let ejemplos = 0;
  for (let r = 1; r < matriz.length; r++) {
    const celdas = (matriz[r] ?? []) as unknown[];
    const fila = { fila: filaInicio + r } as FilaImportacion<K>;
    // Vista por nombre de clave para "concepto" y "fuente" (comunes a A y B).
    const porNombre = fila as unknown as Record<string, ValorCelda>;
    for (const k of claves) fila[k] = null as FilaImportacion<K>[K];
    let conDato = false;
    for (const [clave, i] of indicePorClave) {
      const v = celdaONull(celdas[i]);
      if (v !== null) conDato = true;
      fila[clave] = v as FilaImportacion<K>[K];
    }
    if (!conDato) continue;
    if (esFilaEjemplo(porNombre.concepto)) {
      ejemplos++;
      continue;
    }
    // La fuente sale de la hoja; Socio (SECO) y N° de remesa (contrapartida)
    // no tienen columna, quedan en null.
    porNombre.fuente = hoja.partida;
    filas.push(fila);
  }
  return { ...base, filas, ejemplos };
}

/**
 * Lee el .xlsx y arma p_filas por hoja de partida. Busca las hojas "SECO" y
 * "Contrapartida monetaria" por nombre normalizado; puede venir una o las
 * dos. En cada hoja la primera fila son los encabezados, y deben estar todas
 * sus columnas (si falta una, esa hoja no se envía).
 *
 * - Filas vacías y filas de ejemplo (Concepto empieza con "EJEMPLO"): no se
 *   mandan.
 * - Valores tal cual vienen de la celda (fechas como número de serie de Excel;
 *   texto como texto). Una celda con solo espacios cuenta como vacía.
 */
export function leerArchivoComprobantes<K extends string = ClaveImportacion>(
  buf: ArrayBuffer,
  formato: FormatoImportacion<K> = formatoB<K>(),
): LecturaArchivo<K> {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { cellDates: false });
  } catch {
    return {
      ok: false,
      error: "No se pudo leer el archivo. Sube un .xlsx generado desde la plantilla.",
    };
  }
  const hojas: LecturaHoja<K>[] = [];
  for (const hoja of formato.hojas) {
    const nombre = wb.SheetNames.find(
      (n) => normalizarEncabezado(n) === normalizarEncabezado(hoja.nombre),
    );
    if (nombre) hojas.push(leerHoja(wb.Sheets[nombre], hoja, formato.claves));
  }
  if (hojas.length === 0) {
    return {
      ok: false,
      error: "El archivo no tiene las hojas SECO ni Contrapartida monetaria. Usa la plantilla.",
    };
  }
  return { ok: true, hojas };
}

/** Columnas que un archivo Mec B puede no traer (plantilla anterior a
 *  IMP-01b entregable): si faltan, la clave va en null y la BD decide por
 *  fila. */
const COLUMNAS_TOLERADAS_B: ClaveImportacion[] = ["url_entregable"];

/**
 * Lectura Mec B: como leerArchivoComprobantes con FORMATO_B, pero una hoja sin
 * "Enlace del entregable" se lee igual (sin esa columna) en vez de rechazarse.
 */
export function leerArchivoComprobantesB(buf: ArrayBuffer): LecturaArchivo {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { cellDates: false });
  } catch {
    return leerArchivoComprobantes(buf);
  }
  const hojas = FORMATO_B.hojas.map((hoja) => {
    const nombre = wb.SheetNames.find(
      (n) => normalizarEncabezado(n) === normalizarEncabezado(hoja.nombre),
    );
    if (!nombre) return hoja;
    const fila1 = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nombre], {
      header: 1,
      raw: true,
      defval: null,
    })[0];
    const encabezados = new Set(
      ((fila1 ?? []) as unknown[]).map((h) => (h == null ? "" : normalizarEncabezado(String(h)))),
    );
    return {
      ...hoja,
      columnas: hoja.columnas.filter(
        (c) =>
          !COLUMNAS_TOLERADAS_B.includes(c.clave) ||
          encabezados.has(normalizarEncabezado(c.header)),
      ),
    };
  });
  return leerArchivoComprobantes(buf, { claves: FORMATO_B.claves, hojas });
}

// ─── Presentación de celdas (solo para mostrar) ─────────────────────────────

/** Fecha de la celda para MOSTRAR: un número de serie de Excel se formatea
 *  dd/mm/aaaa con el calendario de SheetJS (sin zona horaria); un texto se
 *  muestra tal cual. No interpreta nada para la carga. */
export function fechaCeldaParaMostrar(v: ValorCelda | undefined): string {
  if (v == null) return "";
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return String(v);
    return `${String(d.d).padStart(2, "0")}/${String(d.m).padStart(2, "0")}/${d.y}`;
  }
  return String(v);
}

// ─── Escritura de archivos ──────────────────────────────────────────────────

/** Número de serie de Excel de un día de calendario (aritmética en UTC, sin
 *  zona horaria). Solo para escribir las fechas de los ejemplos. */
export function serialExcel(anio: number, mes: number, dia: number): number {
  return (Date.UTC(anio, mes - 1, dia) - Date.UTC(1899, 11, 30)) / 86400000;
}

/** Hoja de datos de una partida: encabezados, filas (en el orden de sus
 *  columnas), Fecha con formato dd/mm/aaaa y anchos de columna. */
export function hojaDatos<K extends string = ClaveImportacion>(
  hoja: HojaPartida<K>,
  filas: ValorCelda[][],
  extra: string[] = [],
): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet([[...hoja.columnas.map((c) => c.header), ...extra], ...filas]);
  const iFecha = hoja.columnas.findIndex((c) => c.clave === "fecha");
  for (let r = 1; r <= filas.length; r++) {
    const cel = ws[XLSX.utils.encode_cell({ r, c: iFecha })];
    if (cel && cel.t === "n") cel.z = "dd/mm/yyyy";
  }
  ws["!cols"] = [
    ...hoja.columnas.map((c) => ({ wch: c.ancho })),
    ...extra.map(() => ({ wch: 60 })),
  ];
  return ws;
}

/** Fila en el orden de columnas de la hoja, a partir de valores por clave. */
export function filaDeHoja<K extends string = ClaveImportacion>(
  hoja: HojaPartida<K>,
  valores: Partial<Record<K, ValorCelda>>,
): ValorCelda[] {
  return hoja.columnas.map((c) => valores[c.clave] ?? null);
}

/** Fila de tipo_gasto_catalogo (del mecanismo del importador, activos, por
 *  orden). */
export type TipoGastoPlantilla = { codigo: string; etiqueta: string; orden: number | null };

export const ENLACE_EJEMPLO = "https://drive.google.com/ejemplo";
const ENLACE_ENTREGABLE_EJEMPLO = "https://drive.google.com/ejemplo-entregable";
export const PREFIJO_EJEMPLO = "EJEMPLO (borra esta fila): ";

/** Ejemplos ficticios sembrados en cada hoja. El Tipo de gasto se escribe con
 *  el número (`orden`) del código en el catálogo vigente; si el código no
 *  está, la celda queda vacía. */
function ejemplos(
  partida: Partida,
  tipos: TipoGastoPlantilla[],
): Partial<Record<ClaveImportacion, ValorCelda>>[] {
  const num = (codigo: string) => tipos.find((t) => t.codigo === codigo)?.orden ?? null;
  const comun = {
    moneda: "PEN",
    exonerado: "NO",
    plataforma_doc: "Drive",
    regularizacion: "NO",
    url_documento: ENLACE_EJEMPLO,
  };
  if (partida === "SECO") {
    return [
      {
        ...comun,
        tipo_registro: "Contrato",
        num_contrato: "045-2026",
        num_producto: 2,
        fecha: serialExcel(2026, 8, 14),
        clase_doc: "FAC",
        num_doc: "F001-00001234",
        ruc: "20123456789",
        proveedor: "Consultora Ejemplo S.A.C.",
        concepto: `${PREFIJO_EJEMPLO}pago del producto 2, informe de diagnóstico`,
        num_remesa: "03",
        url_entregable: ENLACE_ENTREGABLE_EJEMPLO,
        valor_venta: 10000,
        igv: 1800,
        total: 11800,
      },
      {
        ...comun,
        tipo_registro: "Gasto directo",
        actividad: "A111",
        tipo_gasto: num("servicios_consultoria"),
        fecha: serialExcel(2026, 8, 20),
        clase_doc: "RHP",
        num_doc: "E001-00000045",
        ruc: "10456789012",
        proveedor: "Ana Pérez Ríos",
        concepto: `${PREFIJO_EJEMPLO}asesoría legal de agosto`,
        num_remesa: "03",
        valor_venta: 2500,
        igv: 0,
        total: 2500,
      },
      {
        ...comun,
        tipo_registro: "Gasto directo",
        actividad: "A121",
        tipo_gasto: num("gastos_gestion"),
        fecha: serialExcel(2026, 8, 22),
        clase_doc: "D/J",
        num_doc: "S/N",
        proveedor: "Juan Quispe Mamani",
        concepto: `${PREFIJO_EJEMPLO}movilidad local, taller en la región`,
        num_remesa: "03",
        valor_venta: 60,
        igv: 0,
        total: 60,
      },
      {
        ...comun,
        tipo_registro: "Gasto directo",
        actividad: "A121",
        tipo_gasto: num("gastos_gestion"),
        fecha: serialExcel(2026, 8, 31),
        clase_doc: "GB",
        proveedor: "Banco de Crédito del Perú",
        concepto: `${PREFIJO_EJEMPLO}ITF y comisión de agosto`,
        num_remesa: "03",
        valor_venta: 12.5,
        igv: 0,
        total: 12.5,
      },
    ];
  }
  const socio = "Cooperativa Ejemplo";
  return [
    {
      ...comun,
      socio,
      tipo_registro: "Contrato",
      num_contrato: "052-2026",
      num_producto: 1,
      fecha: serialExcel(2026, 8, 15),
      clase_doc: "FAC",
      num_doc: "F002-00000310",
      ruc: "20498765432",
      proveedor: "Servicios Técnicos Ejemplo S.A.C.",
      concepto: `${PREFIJO_EJEMPLO}pago del producto 1, capacitación en poscosecha`,
      url_entregable: ENLACE_ENTREGABLE_EJEMPLO,
      valor_venta: 5000,
      igv: 900,
      total: 5900,
    },
    {
      ...comun,
      socio,
      tipo_registro: "Gasto directo",
      actividad: "A112",
      tipo_gasto: num("bienes_consumo"),
      fecha: serialExcel(2026, 8, 18),
      clase_doc: "B/V",
      num_doc: "B001-00002345",
      ruc: "20601234567",
      proveedor: "Agroinsumos Ejemplo E.I.R.L.",
      concepto: `${PREFIJO_EJEMPLO}compra de sacos para acopio`,
      valor_venta: 840,
      igv: 0,
      total: 840,
    },
    {
      ...comun,
      socio,
      tipo_registro: "Gasto directo",
      actividad: "A112",
      tipo_gasto: num("gastos_gestion"),
      fecha: serialExcel(2026, 8, 28),
      clase_doc: "REN",
      num_doc: "REN-014",
      proveedor: "María Torres Huamán",
      concepto: `${PREFIJO_EJEMPLO}rendición de viáticos de campo`,
      valor_venta: 380,
      igv: 0,
      total: 380,
    },
  ];
}

export function reglaCampo(exige: boolean, mostrar: boolean, etiqueta: string | null): string {
  const base = exige ? "Obligatorio" : mostrar === false ? "No va" : "Opcional";
  return etiqueta && base !== "No va" ? `${base} (${etiqueta})` : base;
}

/** Tabla de clases de documento de la hoja Instrucciones: encabezado y una
 *  fila por clase con lo que pide (RUC, serie, IGV). Común a A y B. */
export function filasTablaClases(clases: ClaseDocumento[]): ValorCelda[][] {
  const filas: ValorCelda[][] = [["Código", "Nombre", "RUC", "Serie y número", "IGV", "Nota"]];
  for (const c of clases) {
    filas.push([
      c.codigo,
      c.etiqueta,
      reglaCampo(c.exige_ruc, c.mostrar_ruc, c.etiqueta_ruc),
      reglaCampo(c.exige_serie, c.mostrar_serie, c.etiqueta_serie),
      c.admite_igv ? "Sí" : "No",
      c.ayuda ?? "",
    ]);
  }
  return filas;
}

function filasInstruccionesB(
  clases: ClaseDocumento[],
  tipos: TipoGastoPlantilla[],
): ValorCelda[][] {
  const filas: ValorCelda[][] = [];
  const t = (...lineas: string[]) => lineas.forEach((l) => filas.push([l]));
  const vacia = () => filas.push([]);

  t(
    "Importar comprobantes a la plataforma de monitoreo (Mecanismo B)",
    "Llena cada partida en su hoja: SECO (cofinanciamiento SECO) y Contrapartida monetaria. La contrapartida no monetaria NO va en este archivo: se registra en su formulario de valorización.",
  );
  vacia();
  t(
    "ANTES DE LLENAR: dos cosas deben estar registradas en la plataforma",
    '1. Tus remesas (menú Remesas). Anota el N° de cada remesa: se usa en la columna "N° de remesa".',
    "2. Tus contratos y acuerdos de servicio, con todos sus productos (menú Contratos). Marca como pre-corte los productos ya pagados antes del 30/06/2026. Anota el N° de contrato y el N° de cada producto.",
    "Las filas que mencionen una remesa, un contrato o un producto que no esté registrado no se cargan.",
  );
  vacia();
  t(
    "EN QUÉ TRIMESTRE QUEDA CADA COMPROBANTE",
    "La fecha de emisión decide el trimestre.",
    "· Si el trimestre de la fecha está abierto, el comprobante se registra en ese trimestre.",
    "· Si ya está cerrado (fecha anterior al 01/07/2026, o financiero enviado, en revisión o aprobado), se registra en el trimestre que elegiste en la pantalla como regularización, con una nota automática.",
    "· No se aceptan fechas posteriores a hoy.",
    "La vista previa muestra en qué trimestre queda cada fila antes de importar.",
  );
  vacia();
  t(
    'CÓMO LLENAR LAS HOJAS "SECO" Y "Contrapartida monetaria"',
    "Una fila por comprobante, desde la fila 2. No cambies los encabezados ni el orden de las columnas.",
    "Cada hoja trae ejemplos ficticios en las primeras filas para que veas qué va en cada campo. Escribe tus comprobantes debajo o encima de ellos. Las filas cuyo Concepto empieza con EJEMPLO no se cargan aunque no las borres.",
    'Tipo de registro (en la plataforma se ve como "Clasificación"):',
    "  · Contrato o Acuerdo de servicios: llena N° de contrato, N° de producto y Enlace del entregable (el enlace al producto entregado por el proveedor), y deja VACÍOS Actividad y Tipo de gasto (la plataforma los toma del producto).",
    "  · Gasto directo (todo lo que no sale de un contrato: rendiciones, declaraciones juradas, gastos bancarios, compras sueltas): llena Actividad y Tipo de gasto y deja VACÍOS N° de contrato, N° de producto y Enlace del entregable.",
    "N° de contrato: exactamente como está registrado en Contratos.",
    "Hoja SECO: N° de remesa: escríbelo exactamente como está registrado en Remesas (número o nombre, por ejemplo «Remesa de prueba 1»). No lleva Socio.",
    "Hoja Contrapartida monetaria: llena Socio con el nombre tal como aparece en tu planificación. No lleva N° de remesa. Tipo de cambio de pago es obligatorio: el tipo de cambio usado en el financiamiento SECO durante el trimestre (el de la remesa). Se sugiere usar 3 decimales.",
    "Actividad: el código tal como aparece en tu planificación (por ejemplo A111).",
    "Tipo de gasto (solo Gasto directo): escribe el número.",
  );
  filas.push(["N°", "Nombre"]);
  for (const tg of tipos) filas.push([tg.orden, tg.etiqueta]);
  vacia();
  t("Clase de documento: escribe el código. Lo que pide cada clase:");
  filas.push(...filasTablaClases(clases));
  vacia();
  t(
    "Montos: en la moneda de la columna Moneda (PEN o USD). Valor de venta es el subtotal sin IGV de la factura (en SUNAT: Valor de venta u Op. gravada). IGV es el monto (0 si la clase no lleva IGV o si es exonerado). Total = Valor de venta + IGV.",
    "Tipo de cambio de pago: obligatorio si el comprobante es en dólares en la hoja SECO, y siempre en contrapartida.",
    "Exonerado: SI o NO. Si es SI, IGV en 0 y llena Motivo de exoneración.",
    "URL del sustento y Plataforma: obligatorios (enlace al documento y dónde está: Drive, OneDrive…).",
    "Regularización: SI o NO. La plataforma decide sola según la fecha (ver arriba). Si escribes SI y el trimestre de la fecha está abierto, se registra en ese trimestre, sin nota.",
    "Un comprobante pagado con dos remesas distintas no se importa: regístralo a mano en Agregar comprobante.",
  );
  vacia();
  t(
    "CÓMO SUBIR",
    "1. Menú Importar comprobantes: elige el trimestre que estás reportando y sube el archivo con una o las dos hojas llenas. Verás cada fila con su número, el trimestre donde queda y su estado: verde (se carga), amarillo (se carga con aviso), rojo (no se carga) y el motivo.",
    "2. Importar filas correctas: entran solo las verdes y amarillas.",
    '3. Descargar filas no cargadas: baja un archivo con solo las rojas y una columna "Motivo". Corrígelas ahí mismo y vuelve a subir ese archivo. No hace falta borrar la columna Motivo.',
    '4. Si subes de nuevo un comprobante que ya entró, la plataforma lo marca "Ya registrado" y no lo duplica.',
    "5. Si el financiero del trimestre ya fue enviado, no se puede importar hasta que te lo devuelvan como observado.",
  );
  return filas;
}

function hojaInstrucciones(filas: ValorCelda[][]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(filas);
  // Columna A angosta (números y códigos de las tablas); los párrafos se
  // desbordan hacia la derecha porque las celdas vecinas están vacías.
  ws["!cols"] = [{ wch: 14 }, { wch: 34 }, { wch: 24 }, { wch: 24 }, { wch: 10 }, { wch: 50 }];
  return ws;
}

/** Contenido de la plantilla de un importador: formato, texto de la hoja
 *  Instrucciones y ejemplos sembrados por hoja. */
export type PlantillaImportacion<K extends string = ClaveImportacion> = {
  formato: FormatoImportacion<K>;
  instrucciones: (clases: ClaseDocumento[], tipos: TipoGastoPlantilla[]) => ValorCelda[][];
  ejemplos: (partida: Partida, tipos: TipoGastoPlantilla[]) => Partial<Record<K, ValorCelda>>[];
};

const PLANTILLA_B: PlantillaImportacion = {
  formato: FORMATO_B,
  instrucciones: filasInstruccionesB,
  ejemplos,
};

/** Plantilla v3: "Instrucciones" (armada desde los catálogos), "SECO" y
 *  "Contrapartida monetaria" con sus ejemplos sembrados. Por defecto la de
 *  Mec B. */
export function descargarPlantillaComprobantes<K extends string = ClaveImportacion>(
  nombreArchivo: string,
  clases: ClaseDocumento[],
  tipos: TipoGastoPlantilla[],
  plantilla: PlantillaImportacion<K> = PLANTILLA_B as unknown as PlantillaImportacion<K>,
): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    hojaInstrucciones(plantilla.instrucciones(clases, tipos)),
    "Instrucciones",
  );
  for (const hoja of plantilla.formato.hojas) {
    const filas = plantilla.ejemplos(hoja.partida, tipos).map((v) => filaDeHoja(hoja, v));
    XLSX.utils.book_append_sheet(wb, hojaDatos(hoja, filas), hoja.nombre);
  }
  XLSX.writeFile(demoWb(wb), nombreArchivo);
}

/** Filas no cargadas: hojas "SECO" y "Contrapartida monetaria" con sus
 *  encabezados, los valores ORIGINALES de cada fila rechazada y una columna
 *  final "Motivo" (que el lector ignora al resubir). Una hoja sin rechazadas
 *  va con solo encabezados. */
export function descargarFilasNoCargadas<K extends string = ClaveImportacion>(
  nombreArchivo: string,
  filas: { partida: Partida; original: FilaImportacion<K>; motivo: string | null }[],
  formato: FormatoImportacion<K> = formatoB<K>(),
): void {
  const wb = XLSX.utils.book_new();
  for (const hoja of formato.hojas) {
    const aoa = filas
      .filter((f) => f.partida === hoja.partida)
      .map(({ original, motivo }) => [...filaDeHoja(hoja, original), motivo ?? ""]);
    XLSX.utils.book_append_sheet(wb, hojaDatos(hoja, aoa, ["Motivo"]), hoja.nombre);
  }
  XLSX.writeFile(demoWb(wb), nombreArchivo);
}
