// ─────────────────────────────────────────────────────────────────────────────
// IMP-02 — Importador de comprobantes desde Excel, Mecanismo A.
//
// Solo lo propio de Mec A: claves de p_filas, columnas y hojas, ejemplos y
// texto de la hoja Instrucciones. Lectura, plantilla y archivo de no cargadas
// son los de la lib de Mec B (importar-comprobantes.ts) con este formato.
//
// Como en B, este módulo no valida contenido ni calcula trimestres, montos,
// T.C ni saldos: lo decide fn_importar_comprobantes_mec_a (p_dry_run para la
// vista previa).
//
// USD-MECA: columna Moneda (PEN o USD, vacía = PEN) y cada moneda en sus
// propias columnas. En una fila USD van DÓLARES, IGV (USD) y T.C; la función
// calcula los soles con el T.C.
// ─────────────────────────────────────────────────────────────────────────────
import * as XLSX from "xlsx";
import type { ClaseDocumento } from "@/lib/clase-documento";
import {
  ENLACE_EJEMPLO,
  filasTablaClases,
  leerArchivoComprobantes,
  normalizarEncabezado,
  PREFIJO_EJEMPLO,
  serialExcel,
  type Columna,
  type FilaImportacion,
  type FormatoImportacion,
  type HojaPartida,
  type LecturaArchivo,
  type LecturaHoja,
  type Partida,
  type PlantillaImportacion,
  type TipoGastoPlantilla,
  type ValorCelda,
} from "@/lib/importar-comprobantes";

/** Las 24 claves de cada objeto de p_filas, siempre presentes (null si vacía).
 *  `moneda` e `igv_usd` son opcionales para la función: moneda null = soles. */
export const CLAVES_IMPORTACION_MEC_A = [
  "fuente",
  "tipo_registro",
  "num_contrato",
  "num_producto",
  "actividad",
  "tipo_recurso",
  "socio",
  "fecha",
  "clase_doc",
  "num_doc",
  "ruc",
  "proveedor",
  "concepto",
  "pen",
  "igv",
  "exonerado",
  "motivo_exoneracion",
  "moneda",
  "tc",
  "usd",
  "igv_usd",
  "url_documento",
  "url_entregable",
  "regularizacion",
] as const;

export type ClaveImportacionMecA = (typeof CLAVES_IMPORTACION_MEC_A)[number];
export type FilaImportacionMecA = FilaImportacion<ClaveImportacionMecA>;
export type LecturaHojaMecA = LecturaHoja<ClaveImportacionMecA>;
export type HojaPartidaMecA = HojaPartida<ClaveImportacionMecA>;

const COL = {
  fecha: { header: "Fecha", clave: "fecha", ancho: 12 },
  ruc: { header: "RUC", clave: "ruc", ancho: 13 },
  proveedor: { header: "Proveedor", clave: "proveedor", ancho: 32 },
  tipo_registro: { header: "Tipo de registro", clave: "tipo_registro", ancho: 16 },
  num_contrato: { header: "N° de contrato", clave: "num_contrato", ancho: 15 },
  num_producto: { header: "N° de producto", clave: "num_producto", ancho: 15 },
  actividad: { header: "Actividad", clave: "actividad", ancho: 11 },
  tipo_recurso: { header: "Tipo de recurso", clave: "tipo_recurso", ancho: 15 },
  socio: { header: "Socio", clave: "socio", ancho: 28 },
  clase_doc: { header: "Tipo de comprobante", clave: "clase_doc", ancho: 19 },
  num_doc: { header: "Serie y número", clave: "num_doc", ancho: 16 },
  moneda: { header: "Moneda", clave: "moneda", ancho: 9 },
  tc: { header: "T.C", clave: "tc", ancho: 8 },
  pen: { header: "PEN (total)", clave: "pen", ancho: 12 },
  igv: { header: "IGV (S/)", clave: "igv", ancho: 10 },
  exonerado: { header: "Exonerado", clave: "exonerado", ancho: 11 },
  motivo_exoneracion: { header: "Motivo de exoneración", clave: "motivo_exoneracion", ancho: 24 },
  usd: { header: "DÓLARES (USD)", clave: "usd", ancho: 14 },
  igv_usd: { header: "IGV (USD)", clave: "igv_usd", ancho: 10 },
  concepto: { header: "Glosa", clave: "concepto", ancho: 60 },
  url_documento: { header: "URL del sustento", clave: "url_documento", ancho: 36 },
  url_entregable: { header: "Enlace del entregable", clave: "url_entregable", ancho: 36 },
  regularizacion: { header: "Regularización", clave: "regularizacion", ancho: 15 },
} satisfies Record<string, Columna<ClaveImportacionMecA>>;

/** Columnas en el orden de la plantilla; Socio solo en contrapartida. */
function columnas(conSocio: boolean): Columna<ClaveImportacionMecA>[] {
  return [
    COL.fecha,
    COL.ruc,
    COL.proveedor,
    COL.tipo_registro,
    COL.num_contrato,
    COL.num_producto,
    COL.actividad,
    COL.tipo_recurso,
    ...(conSocio ? [COL.socio] : []),
    COL.clase_doc,
    COL.num_doc,
    COL.moneda,
    COL.tc,
    COL.pen,
    COL.igv,
    COL.exonerado,
    COL.motivo_exoneracion,
    COL.usd,
    COL.igv_usd,
    COL.concepto,
    COL.url_documento,
    COL.url_entregable,
    COL.regularizacion,
  ];
}

/** Las dos hojas de datos, en el orden de llamada (SECO primero). Mismos
 *  nombres que en Mec B. */
export const HOJAS_PARTIDA_MEC_A: HojaPartidaMecA[] = [
  { partida: "SECO", nombre: "SECO", corto: "SECO", columnas: columnas(false) },
  {
    partida: "CM",
    nombre: "Contrapartida monetaria",
    corto: "Contrapartida",
    columnas: columnas(true),
  },
];

export const HOJA_POR_PARTIDA_MEC_A: Record<Partida, HojaPartidaMecA> = {
  SECO: HOJAS_PARTIDA_MEC_A[0],
  CM: HOJAS_PARTIDA_MEC_A[1],
};

export const FORMATO_MEC_A: FormatoImportacion<ClaveImportacionMecA> = {
  claves: CLAVES_IMPORTACION_MEC_A,
  hojas: HOJAS_PARTIDA_MEC_A,
};

/** Columnas que una plantilla anterior a USD-MECA no trae: si faltan, la
 *  clave va en null (moneda null = soles). */
const COLUMNAS_TOLERADAS_MEC_A: ClaveImportacionMecA[] = ["moneda", "igv_usd"];
/** Encabezado de IGV en la plantilla anterior ("IGV", hoy "IGV (S/)"). */
const ENCABEZADO_IGV_ANTERIOR = "IGV";

/**
 * Lectura Mec A. Acepta la plantilla actual y la anterior a USD-MECA (sin
 * Moneda ni IGV (USD), con el encabezado "IGV"): cada hoja se lee con las
 * columnas que trae.
 */
export function leerArchivoComprobantesMecA(
  buf: ArrayBuffer,
): LecturaArchivo<ClaveImportacionMecA> {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { cellDates: false });
  } catch {
    return leerArchivoComprobantes(buf, FORMATO_MEC_A);
  }
  const hojas = HOJAS_PARTIDA_MEC_A.map((hoja) => {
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
    const tiene = (header: string) => encabezados.has(normalizarEncabezado(header));
    return {
      ...hoja,
      columnas: hoja.columnas
        .filter((c) => !COLUMNAS_TOLERADAS_MEC_A.includes(c.clave) || tiene(c.header))
        .map((c) =>
          c.clave === "igv" && !tiene(c.header) && tiene(ENCABEZADO_IGV_ANTERIOR)
            ? { ...c, header: ENCABEZADO_IGV_ANTERIOR }
            : c,
        ),
    };
  });
  return leerArchivoComprobantes(buf, { claves: FORMATO_MEC_A.claves, hojas });
}

// Ejemplos ficticios. Actividad ilustrativa; el Tipo de recurso se escribe con
// el número (`orden`) del código en el catálogo Mec A vigente.
const ACTIVIDAD_EJEMPLO = "A111";
const ENLACE_ENTREGABLE_EJEMPLO = "https://drive.google.com/ejemplo-entregable";

function ejemplosMecA(
  partida: Partida,
  tipos: TipoGastoPlantilla[],
): Partial<Record<ClaveImportacionMecA, ValorCelda>>[] {
  const num = (codigo: string, respaldo: number) =>
    tipos.find((t) => t.codigo === codigo)?.orden ?? respaldo;
  const comun = { exonerado: "NO", regularizacion: "NO", url_documento: ENLACE_EJEMPLO };
  // Ejemplos en soles: Moneda PEN; IGV (USD) vacío.
  const enSoles = { ...comun, moneda: "PEN" };
  const contrato = {
    ...enSoles,
    fecha: serialExcel(2026, 8, 15),
    ruc: "10456789012",
    proveedor: "EJEMPLO Consultora Pérez",
    tipo_registro: "Contrato",
    num_contrato: "109-2026",
    num_producto: 2,
    clase_doc: "RHP",
    num_doc: "E001-45",
    tc: 3.442,
    pen: 5000,
    igv: 0,
    usd: 1452.64,
    concepto: `${PREFIJO_EJEMPLO}pago producto 2`,
    url_entregable: ENLACE_ENTREGABLE_EJEMPLO,
  };
  if (partida === "SECO") {
    return [
      contrato,
      {
        ...enSoles,
        fecha: serialExcel(2026, 8, 15),
        proveedor: "Banco de Crédito del Perú",
        tipo_registro: "Gasto directo",
        actividad: ACTIVIDAD_EJEMPLO,
        tipo_recurso: num("servicios_terceros", 3),
        clase_doc: "GB",
        tc: 3.442,
        pen: 28.5,
        igv: 0,
        usd: 8.28,
        concepto: `${PREFIJO_EJEMPLO}comisión CCI`,
      },
      {
        ...enSoles,
        fecha: serialExcel(2026, 8, 30),
        ruc: "20508565934",
        proveedor: "EJEMPLO Supermercado SAC",
        tipo_registro: "Gasto directo",
        actividad: ACTIVIDAD_EJEMPLO,
        tipo_recurso: num("servicios_terceros", 3),
        clase_doc: "FAC",
        num_doc: "F001-1234",
        tc: 3.444,
        pen: 85,
        igv: 12.97,
        usd: 24.68,
        concepto: `${PREFIJO_EJEMPLO}refrigerios taller`,
      },
      {
        // Contrato en dólares: DÓLARES, IGV (USD) y T.C; PEN (total) e
        // IGV (S/) vacíos (se calculan).
        ...comun,
        fecha: serialExcel(2026, 9, 10),
        ruc: "20601234567",
        proveedor: "EJEMPLO Consultores Andinos SAC",
        tipo_registro: "Contrato",
        num_contrato: "115-2026",
        num_producto: 1,
        clase_doc: "FAC",
        num_doc: "F001-310",
        moneda: "USD",
        tc: 3.45,
        usd: 2000,
        igv_usd: 305.08,
        concepto: `${PREFIJO_EJEMPLO}pago producto 1 (contrato en dólares)`,
        url_entregable: ENLACE_ENTREGABLE_EJEMPLO,
      },
    ];
  }
  const socio = "Escribe el socio como figura en la planificación";
  return [
    {
      ...enSoles,
      fecha: serialExcel(2026, 8, 20),
      ruc: "20123456789",
      proveedor: "EJEMPLO Imprenta SAC",
      tipo_registro: "Gasto directo",
      actividad: ACTIVIDAD_EJEMPLO,
      tipo_recurso: num("materiales", 4),
      socio,
      clase_doc: "FAC",
      num_doc: "F002-77",
      tc: 3.4,
      pen: 236,
      igv: 36,
      usd: 69.41,
      concepto: `${PREFIJO_EJEMPLO}materiales de taller`,
    },
    { ...contrato, socio },
    {
      // Gasto directo en dólares.
      ...comun,
      fecha: serialExcel(2026, 9, 12),
      ruc: "20601234567",
      proveedor: "EJEMPLO Consultores Andinos SAC",
      tipo_registro: "Gasto directo",
      actividad: ACTIVIDAD_EJEMPLO,
      tipo_recurso: num("servicios_terceros", 3),
      socio,
      clase_doc: "FAC",
      num_doc: "E002-15",
      moneda: "USD",
      tc: 3.4,
      usd: 118,
      igv_usd: 18,
      concepto: `${PREFIJO_EJEMPLO}servicio en dólares`,
    },
  ];
}

function instruccionesMecA(clases: ClaseDocumento[], tipos: TipoGastoPlantilla[]): ValorCelda[][] {
  const filas: ValorCelda[][] = [];
  const t = (...lineas: string[]) => lineas.forEach((l) => filas.push([l]));
  const vacia = () => filas.push([]);

  t(
    "Importar comprobantes a la plataforma SeCompetitivo (Mecanismo A)",
    "Llena cada partida en su hoja: SECO (cofinanciamiento SECO) y Contrapartida monetaria. La contrapartida no monetaria (CNM) NO va en este archivo: se registra en su formulario.",
  );
  vacia();
  t(
    "ANTES DE LLENAR: registra tus contratos en la plataforma",
    "Registra antes en la plataforma los contratos con todos sus productos (menú Contratos). Las filas que mencionen un contrato o un producto que no esté registrado no se cargan.",
    "N° de contrato: basta el número y el año (por ejemplo 109-2026). La plataforma lo encuentra aunque esté registrado como N° 109-2026-SeCompetitivo (Fase III).",
  );
  vacia();
  t(
    "EN QUÉ TRIMESTRE QUEDA CADA COMPROBANTE",
    "La fecha decide el trimestre.",
    "· Si el trimestre de la fecha está abierto, el comprobante se registra en ese trimestre.",
    "· Si ya está cerrado, se registra en el trimestre que estás reportando (el que elegiste en la pantalla), con una nota de regularización automática.",
    "La vista previa muestra en qué trimestre queda cada fila antes de importar.",
  );
  vacia();
  t(
    'CÓMO LLENAR LAS HOJAS "SECO" Y "Contrapartida monetaria"',
    "Una fila por comprobante, desde la fila 2. No cambies los encabezados ni el orden de las columnas.",
    "Cada hoja trae ejemplos ficticios en las primeras filas para que veas qué va en cada campo. Escribe tus comprobantes debajo o encima de ellos. Las filas cuya Glosa empieza con EJEMPLO no se cargan aunque no las borres.",
    "Tipo de registro:",
    "  · Contrato: llena N° de contrato, N° de producto y Enlace del entregable (obligatorio), y deja VACÍOS Actividad y Tipo de recurso (la plataforma los toma del producto).",
    "  · Gasto directo (todo lo que no sale de un contrato): llena Actividad y Tipo de recurso, y deja VACÍOS N° de contrato, N° de producto y Enlace del entregable.",
    "Hoja SECO: no lleva Socio.",
    "Hoja Contrapartida monetaria: llena Socio con el nombre tal como figura en tu planificación.",
    "Actividad: el código tal como aparece en tu planificación (por ejemplo A111).",
    "Tipo de recurso (solo Gasto directo): escribe el número.",
  );
  filas.push(["N°", "Nombre"]);
  for (const tg of tipos) filas.push([tg.orden, tg.etiqueta]);
  vacia();
  t("Tipo de comprobante: escribe el código. Lo que pide cada tipo:");
  filas.push(...filasTablaClases(clases));
  vacia();
  t(
    "Montos en soles: PEN (total) es el TOTAL del comprobante, en soles. T.C y DÓLARES (USD) se copian tal como figuran en el reporte de pagos: no se calculan. Si DÓLARES no coincide con PEN ÷ T.C, la plataforma avisa pero carga.",
    "Montos en dólares: ver MONEDA DEL COMPROBANTE, abajo.",
    "Exonerado: SI o NO (vacío = NO). Si es SI, IGV en 0 y llena Motivo de exoneración.",
    "Regularización: SI o NO (vacío = NO). La plataforma decide sola según la fecha (ver arriba).",
    "URL del sustento: enlace al comprobante.",
  );
  vacia();
  t(
    "MONEDA DEL COMPROBANTE",
    "Cada comprobante se registra en la moneda en que fue emitido. Escribe PEN o USD en la columna Moneda (vacío = PEN) y llena solo las columnas de esa moneda:",
    "· Comprobante en soles (PEN): llena PEN (total), IGV (S/), T.C y DÓLARES (USD) como figuran en tu reporte de pagos. Deja vacío IGV (USD).",
    "· Comprobante en dólares (USD): llena DÓLARES (USD), IGV (USD) y T.C tal como figuran en el comprobante. Deja vacíos PEN (total) e IGV (S/): la plataforma calcula los soles con el T.C.",
    "· El IGV va en 0 si el comprobante no lleva IGV (recibo por honorarios, boleta, gasto bancario, declaración jurada) o si es exonerado.",
    "· Si una fila trae datos en las columnas de la otra moneda, no se carga y el motivo te dice qué columna dejar vacía.",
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

/** Plantilla Mec A: Instrucciones, SECO y Contrapartida monetaria. */
export const PLANTILLA_MEC_A: PlantillaImportacion<ClaveImportacionMecA> = {
  formato: FORMATO_MEC_A,
  instrucciones: instruccionesMecA,
  ejemplos: ejemplosMecA,
};
