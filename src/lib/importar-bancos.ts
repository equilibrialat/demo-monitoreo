// ─────────────────────────────────────────────────────────────────────────────
// IMP-04 — Importador del auxiliar de bancos desde Excel (solo Mec B, fuente
// SECO). Dos hojas de datos ("Movimientos" y "Saldos de apertura") y una sola
// llamada a fn_importar_auxiliar_bancos con las dos.
//
// Este módulo SOLO lee y escribe archivos: arma `p_movimientos` y
// `p_aperturas`, genera la plantilla y el archivo de filas no cargadas. No
// valida contenido ni calcula meses, montos, saldos, duplicados ni candados:
// todo eso lo decide la función de BD (p_dry_run para la vista previa).
//
// Si a una hoja con filas le falta una columna, la clave no viaja en sus
// objetos y la BD rechaza el archivo con "Falta la columna …".
//
// Reusa (sin modificarlas) las utilidades de celda de importar-comprobantes.ts.
//
// RETIRAR AL REGENERAR types.ts: fn_importar_auxiliar_bancos aún no está en
// src/integrations/supabase/types.ts; el retorno se tipa acá a mano
// (ResultadoImportacionBancos) y la llamada va con `as never`.
// ─────────────────────────────────────────────────────────────────────────────
import * as XLSX from "xlsx";
import {
  celdaONull,
  esFilaEjemplo,
  normalizarEncabezado,
  PREFIJO_EJEMPLO,
  serialExcel,
  type EstadoFilaImportacion,
  type ValorCelda,
} from "@/lib/importar-comprobantes";
import { demoWb } from "@/lib/demo-renombrar";

/** Nombres exactos de las hojas de datos (plantilla y no cargadas). */
export const HOJA_MOVIMIENTOS = "Movimientos";
export const HOJA_APERTURAS = "Saldos de apertura";

export const CLAVES_MOVIMIENTO = [
  "fecha",
  "num_operacion",
  "razon_social",
  "concepto",
  "ingreso",
  "salida",
] as const;
export const CLAVES_APERTURA = ["mes", "saldo_apertura"] as const;

export type ClaveMovimiento = (typeof CLAVES_MOVIMIENTO)[number];
export type ClaveApertura = (typeof CLAVES_APERTURA)[number];

/** Objeto de p_movimientos / p_aperturas: `fila` (número de fila del Excel) y
 *  una clave por columna presente en la hoja (null si la celda está vacía). */
export type FilaBancos<K extends string> = { fila: number } & Partial<Record<K, ValorCelda>>;
export type FilaMovimiento = FilaBancos<ClaveMovimiento>;
export type FilaApertura = FilaBancos<ClaveApertura>;

type Columna<K extends string> = { header: string; clave: K; ancho: number; formato?: string };

const FORMATO_FECHA = "dd/mm/yyyy";
const FORMATO_MONTO = "#,##0.00";
const FORMATO_TEXTO = "@";

export const COLUMNAS_MOVIMIENTO: Columna<ClaveMovimiento>[] = [
  { header: "Fecha", clave: "fecha", ancho: 12, formato: FORMATO_FECHA },
  { header: "N° de operación", clave: "num_operacion", ancho: 16 },
  { header: "Razón social", clave: "razon_social", ancho: 30 },
  { header: "Concepto", clave: "concepto", ancho: 52 },
  { header: "Ingreso", clave: "ingreso", ancho: 14, formato: FORMATO_MONTO },
  { header: "Salida", clave: "salida", ancho: 14, formato: FORMATO_MONTO },
];

export const COLUMNAS_APERTURA: Columna<ClaveApertura>[] = [
  // Texto: así "2026-10" no se convierte en fecha al escribirlo en Excel.
  { header: "Mes", clave: "mes", ancho: 36, formato: FORMATO_TEXTO },
  { header: "Saldo de apertura", clave: "saldo_apertura", ancho: 18, formato: FORMATO_MONTO },
];

// ─── Formato de celdas de fecha para el payload ────────────────────────────
// Solo cambia la FORMA del valor (número de serie o Date → texto), nunca su
// contenido: el mes, la validez y el candado los decide la BD. Componentes UTC
// (sin zona horaria del navegador), así una fecha no se corre un día.

const MS_DIA = 86400000;
const EPOCA_EXCEL_UTC = Date.UTC(1899, 11, 30);
const dos = (n: number) => String(n).padStart(2, "0");

/** Día de calendario de una celda de fecha: un Date tal cual o un número de
 *  serie de Excel (la parte de hora se descarta). */
function diaUTC(v: number | Date): Date {
  return v instanceof Date ? v : new Date(EPOCA_EXCEL_UTC + Math.floor(v) * MS_DIA);
}

/** Texto: espacios recortados (vacío → null). Otro valor: celdaONull. */
function textoRecortado(v: unknown): ValorCelda {
  if (typeof v === "string") return v.trim() === "" ? null : v.trim();
  return celdaONull(v);
}

/** Mes de "Saldos de apertura" para p_aperturas: una fecha (Date o número de
 *  serie) → 'AAAA-MM' con componentes UTC; un texto, recortado y tal cual.
 *  Nunca un Date ni un número. */
export function mesParaEnviar(v: unknown): ValorCelda {
  if (v instanceof Date || typeof v === "number") {
    const d = diaUTC(v);
    if (Number.isNaN(d.getTime())) return String(v);
    return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}`;
  }
  const t = textoRecortado(v);
  return t === null || typeof t === "string" ? t : String(t);
}

/** Fecha de "Movimientos" para p_movimientos: una fecha (Date o número de
 *  serie) → 'AAAA-MM-DD' con componentes UTC; un texto, recortado y tal cual.
 *  Nunca un Date ni un número. */
export function fechaParaEnviar(v: unknown): ValorCelda {
  if (v instanceof Date || typeof v === "number") {
    const d = diaUTC(v);
    if (Number.isNaN(d.getTime())) return String(v);
    return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
  }
  const t = textoRecortado(v);
  return t === null || typeof t === "string" ? t : String(t);
}

const FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Las dos hojas de datos. `claveEjemplo`: la columna cuyo texto "EJEMPLO…"
 *  marca la fila de ejemplo (esFilaEjemplo). `formatear`: forma con la que
 *  viaja una celda de esa columna (por defecto, celdaONull). */
type HojaBancos<K extends string> = {
  nombre: string;
  columnas: Columna<K>[];
  claveEjemplo: K;
  formatear?: Partial<Record<K, (v: unknown) => ValorCelda>>;
};

const HOJA_MOV: HojaBancos<ClaveMovimiento> = {
  nombre: HOJA_MOVIMIENTOS,
  columnas: COLUMNAS_MOVIMIENTO,
  claveEjemplo: "concepto",
  formatear: { fecha: fechaParaEnviar },
};
const HOJA_APE: HojaBancos<ClaveApertura> = {
  nombre: HOJA_APERTURAS,
  columnas: COLUMNAS_APERTURA,
  claveEjemplo: "mes",
  formatear: { mes: mesParaEnviar },
};

// ─── Retorno de fn_importar_auxiliar_bancos (tipo manual, ver encabezado) ──
export type ResultadoFilaBancos = {
  hoja: string;
  fila: number;
  estado: EstadoFilaImportacion;
  motivo: string | null;
  id: string | null;
  periodo: string | null;
  tipo: string | null;
  monto: number | null;
};

export type ResultadoImportacionBancos = {
  dry_run: boolean;
  resumen: {
    total: number;
    validas: number;
    con_aviso: number;
    rechazadas: number;
    cargadas: number;
  };
  meses: string[];
  filas: ResultadoFilaBancos[];
};

export type HojaResultado = "movimientos" | "aperturas";

/** A qué hoja del archivo pertenece una fila del resultado: la RPC devuelve
 *  en `hoja` exactamente "Movimientos" o "Saldos de apertura". Otro valor →
 *  null (la pantalla lo muestra tal cual y no lo asigna a ninguna hoja). */
export function hojaDeResultado(hoja: string | null | undefined): HojaResultado | null {
  if (hoja === HOJA_MOVIMIENTOS) return "movimientos";
  if (hoja === HOJA_APERTURAS) return "aperturas";
  return null;
}

// ─── Lectura del archivo ────────────────────────────────────────────────────

type LecturaHoja<K extends string> = {
  /** La hoja está en el archivo. */
  presente: boolean;
  filas: FilaBancos<K>[];
  ejemplos: number;
};

export type LecturaBancos =
  | {
      ok: true;
      movimientos: FilaMovimiento[];
      aperturas: FilaApertura[];
      ejemplos: number;
    }
  | { ok: false; error: string };

function leerHojaBancos<K extends string>(wb: XLSX.WorkBook, hoja: HojaBancos<K>): LecturaHoja<K> {
  const nombre = wb.SheetNames.find(
    (n) => normalizarEncabezado(n) === normalizarEncabezado(hoja.nombre),
  );
  const ws = nombre ? wb.Sheets[nombre] : undefined;
  if (!ws) return { presente: false, filas: [], ejemplos: 0 };
  const ref = ws["!ref"];
  if (!ref) return { presente: true, filas: [], ejemplos: 0 };
  // Fila 1-based del Excel donde empieza el rango usado de la hoja.
  const filaInicio = XLSX.utils.decode_range(ref).s.r + 1;
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });

  // Encabezado normalizado → clave; índice de cada clave presente (si se
  // repite, gana la primera). Otras columnas (p. ej. "Motivo") se ignoran.
  const clavePorEncabezado = new Map(
    hoja.columnas.map((c) => [normalizarEncabezado(c.header), c.clave] as const),
  );
  const indicePorClave = new Map<K, number>();
  ((matriz[0] ?? []) as unknown[]).forEach((h, i) => {
    const clave = h == null ? undefined : clavePorEncabezado.get(normalizarEncabezado(String(h)));
    if (clave && !indicePorClave.has(clave)) indicePorClave.set(clave, i);
  });

  const filas: FilaBancos<K>[] = [];
  let ejemplos = 0;
  for (let r = 1; r < matriz.length; r++) {
    const celdas = (matriz[r] ?? []) as unknown[];
    const fila = { fila: filaInicio + r } as FilaBancos<K>;
    let conDato = false;
    for (const [k, i] of indicePorClave) {
      const v = (hoja.formatear?.[k] ?? celdaONull)(celdas[i]);
      if (v !== null) conDato = true;
      (fila as Record<string, ValorCelda>)[k] = v;
    }
    if (!conDato) continue;
    if (esFilaEjemplo(fila[hoja.claveEjemplo] ?? null)) {
      ejemplos++;
      continue;
    }
    filas.push(fila);
  }
  return { presente: true, filas, ejemplos };
}

/**
 * Lee las hojas "Movimientos" y "Saldos de apertura" y arma p_movimientos y
 * p_aperturas. En cada hoja la primera fila son los encabezados.
 *
 * - Basta con una de las dos hojas; la que no está va como lista vacía.
 * - Filas vacías y de ejemplo (Concepto o Mes empieza con "EJEMPLO"): no se
 *   mandan.
 * - Valores tal cual vienen de la celda (fechas como número de serie de Excel;
 *   texto como texto). Una celda con solo espacios cuenta como vacía.
 */
export function leerArchivoBancos(buf: ArrayBuffer): LecturaBancos {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { cellDates: false });
  } catch {
    return {
      ok: false,
      error: "No se pudo leer el archivo. Sube un .xlsx generado desde la plantilla.",
    };
  }
  const mov = leerHojaBancos(wb, HOJA_MOV);
  const ape = leerHojaBancos(wb, HOJA_APE);
  if (!mov.presente && !ape.presente) {
    return {
      ok: false,
      error: `El archivo no tiene la hoja ${HOJA_MOVIMIENTOS} ni la hoja ${HOJA_APERTURAS}. Usa la plantilla.`,
    };
  }
  return {
    ok: true,
    movimientos: mov.filas,
    aperturas: ape.filas,
    ejemplos: mov.ejemplos + ape.ejemplos,
  };
}

// ─── Escritura de archivos ──────────────────────────────────────────────────

/** Hoja de datos: encabezados, filas en el orden de las columnas, formatos
 *  (fecha dd/mm/aaaa, montos, texto) y anchos de columna. `vacias`: filas en
 *  blanco con el formato de la columna ya puesto (para la plantilla). */
function hojaDatos<K extends string>(
  hoja: HojaBancos<K>,
  filas: ValorCelda[][],
  extra: string[] = [],
  vacias = 0,
): XLSX.WorkSheet {
  const cols = hoja.columnas;
  const ws = XLSX.utils.aoa_to_sheet([[...cols.map((c) => c.header), ...extra], ...filas]);
  cols.forEach((c, ci) => {
    if (!c.formato) return;
    for (let r = 1; r <= filas.length + vacias; r++) {
      const dir = XLSX.utils.encode_cell({ r, c: ci });
      const cel = ws[dir];
      if (cel) {
        // Una fecha que viajó como 'AAAA-MM-DD' vuelve a ser fecha de Excel en
        // el archivo de no cargadas (se ve dd/mm/aaaa y se puede resubir).
        const iso = c.formato === FORMATO_FECHA && cel.t === "s" ? FECHA_ISO.exec(cel.v) : null;
        if (iso) {
          cel.t = "n";
          cel.v = serialExcel(Number(iso[1]), Number(iso[2]), Number(iso[3]));
        }
        if (c.formato === FORMATO_TEXTO || cel.t === "n") cel.z = c.formato;
      } else if (c.formato === FORMATO_TEXTO && r > filas.length) {
        ws[dir] = { t: "s", v: "", z: FORMATO_TEXTO };
      }
    }
  });
  if (vacias > 0) {
    const rango = XLSX.utils.decode_range(ws["!ref"]!);
    rango.e.r = Math.max(rango.e.r, filas.length + vacias);
    ws["!ref"] = XLSX.utils.encode_range(rango);
  }
  ws["!cols"] = [...cols.map((c) => ({ wch: c.ancho })), ...extra.map(() => ({ wch: 60 }))];
  return ws;
}

function filaDeHoja<K extends string>(
  hoja: HojaBancos<K>,
  valores: Partial<Record<K, ValorCelda>>,
) {
  return hoja.columnas.map((c) => valores[c.clave] ?? null);
}

/** Filas no cargadas: las hojas "Movimientos" y "Saldos de apertura" con los
 *  valores ORIGINALES de cada fila rechazada y una columna final "Motivo" (que
 *  el lector ignora al resubir). Van las dos hojas aunque una quede vacía. */
export function descargarFilasNoCargadasBancos(
  nombreArchivo: string,
  movimientos: { original: FilaMovimiento; motivo: string | null }[],
  aperturas: { original: FilaApertura; motivo: string | null }[],
): void {
  const wb = XLSX.utils.book_new();
  const aoaMov = movimientos.map(({ original, motivo }) => [
    ...filaDeHoja(HOJA_MOV, original),
    motivo ?? "",
  ]);
  const aoaApe = aperturas.map(({ original, motivo }) => [
    ...filaDeHoja(HOJA_APE, original),
    motivo ?? "",
  ]);
  XLSX.utils.book_append_sheet(wb, hojaDatos(HOJA_MOV, aoaMov, ["Motivo"]), HOJA_MOVIMIENTOS);
  XLSX.utils.book_append_sheet(wb, hojaDatos(HOJA_APE, aoaApe, ["Motivo"]), HOJA_APERTURAS);
  XLSX.writeFile(demoWb(wb), nombreArchivo);
}

// ─── Plantilla ──────────────────────────────────────────────────────────────

/** Tres movimientos de ejemplo (ingreso de remesa, pago a proveedor e ITF):
 *  su Concepto empieza con "EJEMPLO (borra esta fila)", así no se cargan. */
function ejemplosMovimiento(): Partial<Record<ClaveMovimiento, ValorCelda>>[] {
  return [
    {
      fecha: serialExcel(2026, 7, 1),
      num_operacion: "000123",
      razon_social: "Organización administradora (demo)",
      concepto: `${PREFIJO_EJEMPLO}ingreso de la remesa N° 3`,
      ingreso: 85000,
    },
    {
      fecha: serialExcel(2026, 7, 8),
      num_operacion: "000145",
      razon_social: "Proveedor Agrícola S.A.C.",
      concepto: `${PREFIJO_EJEMPLO}pago de la factura F001-245 (insumos)`,
      salida: 4720,
    },
    {
      fecha: serialExcel(2026, 7, 8),
      razon_social: "Banco",
      concepto: `${PREFIJO_EJEMPLO}ITF del pago anterior`,
      salida: 0.2,
    },
  ];
}

/** Un saldo de apertura de ejemplo: el Mes empieza con "EJEMPLO", así no se
 *  carga (esFilaEjemplo sobre la columna Mes) y muestra el formato AAAA-MM. */
function ejemplosApertura(): Partial<Record<ClaveApertura, ValorCelda>>[] {
  return [{ mes: `${PREFIJO_EJEMPLO}2026-07`, saldo_apertura: 12500 }];
}

function instruccionesBancos(): ValorCelda[][] {
  const filas: ValorCelda[][] = [];
  const t = (...lineas: string[]) => lineas.forEach((l) => filas.push([l]));
  const vacia = () => filas.push([]);

  t(
    "Importar el auxiliar de bancos a la plataforma de monitoreo (Mecanismo B · Fuente SECO · Soles)",
    "El archivo tiene dos hojas de datos: Movimientos y Saldos de apertura. Puedes llenar una o las dos. No cambies los encabezados ni el orden de las columnas.",
    "Las filas de ejemplo (Concepto o Mes que empieza con EJEMPLO) no se cargan aunque no las borres.",
  );
  vacia();
  t(
    `HOJA "${HOJA_MOVIMIENTOS}"`,
    "Una fila por movimiento del libro bancos, en el orden del libro, desde la fila 2. El auxiliar respeta ese orden.",
    "Fecha: dd/mm/aaaa. El mes del movimiento sale de la fecha: un mismo archivo puede traer varios meses. No se aceptan fechas futuras.",
    "N° de operación: el del estado de cuenta. Ayuda a no duplicar: sin él, se compara el concepto.",
    "Razón social: quien paga o recibe (opcional).",
    "Concepto: descripción del movimiento (obligatorio).",
    "Ingreso o Salida: el monto en soles, en positivo, en UNA sola de las dos columnas por fila. Deja la otra vacía.",
  );
  vacia();
  t(
    `HOJA "${HOJA_APERTURAS}"`,
    "Un mes por fila. Mes: formato AAAA-MM (por ejemplo 2026-10). Saldo de apertura: en soles.",
    "Si el mes ya tenía saldo de apertura, se reemplaza (la vista previa lo avisa en amarillo).",
  );
  vacia();
  t(
    "LO QUE NO SE IMPORTA",
    "La conciliación bancaria (saldo según banco y partidas) se sigue llenando en su pantalla.",
    "Si el financiero del trimestre ya fue enviado (o está en revisión o aprobado), no se puede importar ningún mes de ese trimestre.",
  );
  vacia();
  t(
    "CÓMO SUBIR",
    "1. Menú Importar auxiliar de bancos: sube el archivo. Verás cada fila con su hoja, su número, el mes y su estado: verde (se carga), amarillo (se carga con aviso), rojo (no se carga) y el motivo.",
    "2. Importar filas correctas: entran solo las verdes y amarillas.",
    '3. Descargar filas no cargadas: baja un archivo con solo las rojas de las dos hojas y una columna "Motivo". Corrígelas ahí mismo y vuelve a subir ese archivo. No hace falta borrar la columna Motivo.',
    '4. Un movimiento ya cargado se rechaza como "Ya registrado": puedes volver a subir el mismo archivo sin duplicar.',
  );
  return filas;
}

function hojaInstrucciones(filas: ValorCelda[][]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(filas);
  // Los párrafos se desbordan hacia la derecha porque las celdas vecinas están
  // vacías.
  ws["!cols"] = [{ wch: 40 }, { wch: 30 }];
  return ws;
}

/** Filas en blanco con formato de texto en Mes (Saldos de apertura). */
const FILAS_CON_FORMATO = 60;

/** Plantilla: "Instrucciones", "Movimientos" (3 ejemplos) y "Saldos de
 *  apertura" (1 ejemplo). */
export function descargarPlantillaBancos(nombreArchivo: string): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hojaInstrucciones(instruccionesBancos()), "Instrucciones");
  const mov = ejemplosMovimiento().map((v) => filaDeHoja(HOJA_MOV, v));
  XLSX.utils.book_append_sheet(wb, hojaDatos(HOJA_MOV, mov), HOJA_MOVIMIENTOS);
  const ape = ejemplosApertura().map((v) => filaDeHoja(HOJA_APE, v));
  XLSX.utils.book_append_sheet(wb, hojaDatos(HOJA_APE, ape, [], FILAS_CON_FORMATO), HOJA_APERTURAS);
  XLSX.writeFile(demoWb(wb), nombreArchivo);
}
