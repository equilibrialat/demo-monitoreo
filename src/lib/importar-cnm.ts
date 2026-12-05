// ─────────────────────────────────────────────────────────────────────────────
// IMP-03 — Importador de valorizaciones CNM desde Excel (Mec A y Mec B).
//
// Una sola hoja de datos ("Contrapartida no monetaria") y una sola RPC para los
// dos mecanismos: fn_importar_valorizaciones_cnm. Lo único que cambia por
// mecanismo es el rótulo del tipo ("Tipo de recurso" en A, "Tipo de gasto" en
// B) y la leyenda de tipos, que sale de tipo_gasto_catalogo del mecanismo.
//
// Este módulo SOLO lee y escribe archivos: arma `p_filas`, genera la plantilla y
// el archivo de filas no cargadas. No valida contenido ni calcula trimestres,
// importes ni saldos: todo eso lo decide la función de BD (p_dry_run para la
// vista previa).
//
// Independiente de los importadores de comprobantes: las utilidades que hacen
// falta (normalizar encabezados, celdas, fechas, ejemplo) están copiadas acá
// para no tocar importar-comprobantes.ts.
//
// RETIRAR AL REGENERAR types.ts: fn_importar_valorizaciones_cnm aún no está en
// src/integrations/supabase/types.ts; el retorno se tipa acá a mano
// (ResultadoImportacionCnm) y la llamada va con `as never`.
// ─────────────────────────────────────────────────────────────────────────────
import * as XLSX from "xlsx";
import type { EstadoFilaImportacion, ValorCelda } from "@/lib/importar-comprobantes";
import { demoWb } from "@/lib/demo-renombrar";

export type MecanismoCnm = "A" | "B";

/** Nombre exacto de la hoja de datos (plantilla y no cargadas). */
export const HOJA_CNM = "Contrapartida no monetaria";

/** Las 14 claves de cada objeto de p_filas, siempre presentes (null si vacía).
 *  FE-B4 (P78): "costo_unitario_usd" pasó a "costo_unitario_soles" + "tipo_cambio";
 *  el USD lo deriva la base. */
export const CLAVES_CNM = [
  "socio",
  "actividad",
  "tipo",
  "fecha_inicio",
  "fecha_fin",
  "nombre_persona",
  "cargo",
  "descripcion",
  "unidad_medida",
  "cantidad",
  "costo_unitario_soles",
  "tipo_cambio",
  "nota_regularizacion",
  "url_documento",
] as const;

export type ClaveCnm = (typeof CLAVES_CNM)[number];

export type FilaCnm = { fila: number } & Record<ClaveCnm, ValorCelda>;

type ColumnaCnm = { header: string; clave: ClaveCnm; ancho: number };

/** Rótulo del tipo por mecanismo (columna, leyenda y pantalla). */
export function rotuloTipo(mecanismo: MecanismoCnm): string {
  return mecanismo === "A" ? "Tipo de recurso" : "Tipo de gasto";
}

/** Las 14 columnas de la hoja, en el orden de la plantilla. */
export function columnasCnm(mecanismo: MecanismoCnm): ColumnaCnm[] {
  return [
    { header: "Socio", clave: "socio", ancho: 32 },
    { header: "Actividad", clave: "actividad", ancho: 11 },
    { header: rotuloTipo(mecanismo), clave: "tipo", ancho: 15 },
    { header: "Fecha de inicio", clave: "fecha_inicio", ancho: 14 },
    { header: "Fecha de fin", clave: "fecha_fin", ancho: 14 },
    { header: "Nombre de la persona", clave: "nombre_persona", ancho: 24 },
    { header: "Cargo", clave: "cargo", ancho: 18 },
    { header: "Descripción", clave: "descripcion", ancho: 48 },
    { header: "Unidad de medida", clave: "unidad_medida", ancho: 16 },
    { header: "Cantidad", clave: "cantidad", ancho: 10 },
    { header: "Costo unitario S/", clave: "costo_unitario_soles", ancho: 18 },
    { header: "Tipo de cambio", clave: "tipo_cambio", ancho: 15 },
    { header: "Nota de regularización", clave: "nota_regularizacion", ancho: 40 },
    { header: "Enlace al sustento", clave: "url_documento", ancho: 36 },
  ];
}

const CLAVES_FECHA: ClaveCnm[] = ["fecha_inicio", "fecha_fin"];

// ─── Retorno de fn_importar_valorizaciones_cnm (tipo manual, ver encabezado) ─
export type ResultadoFilaCnm = {
  fila: number;
  estado: EstadoFilaImportacion;
  motivo: string | null;
  valorizacion_id: string | null;
  periodo: string | null;
  importe_usd: number | null;
};

export type ResultadoImportacionCnm = {
  dry_run: boolean;
  mecanismo: string | null;
  resumen: {
    total: number;
    validas: number;
    con_aviso: number;
    rechazadas: number;
    cargadas: number;
  };
  filas: ResultadoFilaCnm[];
};

// ─── Utilidades de celda (copiadas de importar-comprobantes.ts) ─────────────

// Marcas diacríticas combinantes (U+0300–U+036F) que deja NFD. Escrito como
// texto escapado: en una regex literal el formateador las deja invisibles.
const DIACRITICOS = new RegExp("[\\u0300-\\u036f]", "g");

/** Texto normalizado para comparar encabezados y nombres de hoja: sin
 *  espacios sobrantes, sin tildes y en minúsculas. */
export function normalizarEncabezado(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(DIACRITICOS, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function celdaONull(v: unknown): ValorCelda {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim() === "" ? null : v;
  if (typeof v === "number" || typeof v === "boolean") return v;
  return String(v);
}

export const PREFIJO_EJEMPLO = "EJEMPLO (borra esta fila): ";
const ENLACE_EJEMPLO = "https://drive.google.com/ejemplo";

/** Fila de ejemplo de la plantilla: su Descripción empieza con "EJEMPLO". */
function esFilaEjemplo(descripcion: ValorCelda): boolean {
  return typeof descripcion === "string" && descripcion.trim().toLowerCase().startsWith("ejemplo");
}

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

/** Número de serie de Excel de un día de calendario (aritmética en UTC, sin
 *  zona horaria). Solo para escribir las fechas de los ejemplos. */
function serialExcel(anio: number, mes: number, dia: number): number {
  return (Date.UTC(anio, mes - 1, dia) - Date.UTC(1899, 11, 30)) / 86400000;
}

// ─── Lectura del archivo ────────────────────────────────────────────────────

// Encabezado normalizado → clave. El tipo acepta los dos rótulos, así un
// archivo con el rótulo del otro mecanismo se lee igual.
const CLAVE_POR_ENCABEZADO = new Map<string, ClaveCnm>([
  ...columnasCnm("A").map((c) => [normalizarEncabezado(c.header), c.clave] as const),
  [normalizarEncabezado(rotuloTipo("B")), "tipo"],
]);

export type LecturaCnm =
  | { ok: true; filas: FilaCnm[]; ejemplos: number }
  | { ok: false; error: string };

/**
 * Lee la hoja "Contrapartida no monetaria" y arma p_filas. La primera fila son
 * los encabezados; deben estar las 13 columnas (si falta una, no se envía
 * nada). Otras columnas (p. ej. "Motivo" del archivo de no cargadas) se
 * ignoran.
 *
 * - Filas vacías y filas de ejemplo (Descripción empieza con "EJEMPLO"): no se
 *   mandan.
 * - Valores tal cual vienen de la celda (fechas como número de serie de Excel;
 *   texto como texto). Una celda con solo espacios cuenta como vacía.
 */
export function leerArchivoCnm(buf: ArrayBuffer): LecturaCnm {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { cellDates: false });
  } catch {
    return {
      ok: false,
      error: "No se pudo leer el archivo. Sube un .xlsx generado desde la plantilla.",
    };
  }
  const nombre = wb.SheetNames.find(
    (n) => normalizarEncabezado(n) === normalizarEncabezado(HOJA_CNM),
  );
  if (!nombre) {
    return {
      ok: false,
      error: `El archivo no tiene la hoja ${HOJA_CNM}. Usa la plantilla.`,
    };
  }
  const ws = wb.Sheets[nombre];
  const ref = ws["!ref"];
  if (!ref) {
    return { ok: false, error: `La hoja ${HOJA_CNM} está vacía. Usa la plantilla.` };
  }
  // Fila 1-based del Excel donde empieza el rango usado de la hoja.
  const filaInicio = XLSX.utils.decode_range(ref).s.r + 1;
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });

  // Índice de cada clave (si se repite, gana la primera).
  const indicePorClave = new Map<ClaveCnm, number>();
  ((matriz[0] ?? []) as unknown[]).forEach((h, i) => {
    const clave = h == null ? undefined : CLAVE_POR_ENCABEZADO.get(normalizarEncabezado(String(h)));
    if (clave && !indicePorClave.has(clave)) indicePorClave.set(clave, i);
  });
  const faltan = columnasCnm("A").filter((c) => !indicePorClave.has(c.clave));
  if (faltan.length > 0) {
    const nombres = faltan.map((c) => (c.clave === "tipo" ? "Tipo de recurso / Tipo de gasto" : c.header));
    return {
      ok: false,
      error: `La hoja ${HOJA_CNM} no tiene la columna ${nombres.join(", ")}. No cambies los encabezados.`,
    };
  }

  const filas: FilaCnm[] = [];
  let ejemplos = 0;
  for (let r = 1; r < matriz.length; r++) {
    const celdas = (matriz[r] ?? []) as unknown[];
    const fila = { fila: filaInicio + r } as FilaCnm;
    let conDato = false;
    for (const k of CLAVES_CNM) {
      const v = celdaONull(celdas[indicePorClave.get(k)!]);
      if (v !== null) conDato = true;
      fila[k] = v;
    }
    if (!conDato) continue;
    if (esFilaEjemplo(fila.descripcion)) {
      ejemplos++;
      continue;
    }
    filas.push(fila);
  }
  return { ok: true, filas, ejemplos };
}

// ─── Escritura de archivos ──────────────────────────────────────────────────

/** Fila de tipo_gasto_catalogo del mecanismo (activos, por orden). */
export type TipoCnmPlantilla = { codigo: string; etiqueta: string; orden: number | null };

/** Hoja de datos: encabezados, filas en el orden de las columnas, fechas con
 *  formato dd/mm/aaaa y anchos de columna. */
function hojaDatos(mecanismo: MecanismoCnm, filas: ValorCelda[][], extra: string[] = []) {
  const cols = columnasCnm(mecanismo);
  const ws = XLSX.utils.aoa_to_sheet([[...cols.map((c) => c.header), ...extra], ...filas]);
  const iFechas = cols.flatMap((c, i) => (CLAVES_FECHA.includes(c.clave) ? [i] : []));
  for (let r = 1; r <= filas.length; r++) {
    for (const c of iFechas) {
      const cel = ws[XLSX.utils.encode_cell({ r, c })];
      if (cel && cel.t === "n") cel.z = "dd/mm/yyyy";
    }
  }
  ws["!cols"] = [...cols.map((c) => ({ wch: c.ancho })), ...extra.map(() => ({ wch: 60 }))];
  return ws;
}

function filaDeHoja(mecanismo: MecanismoCnm, valores: Partial<Record<ClaveCnm, ValorCelda>>) {
  return columnasCnm(mecanismo).map((c) => valores[c.clave] ?? null);
}

/** Tres ejemplos ficticios. El tipo es el número del primer tipo activo del
 *  catálogo del mecanismo. */
function ejemplosCnm(tipos: TipoCnmPlantilla[]): Partial<Record<ClaveCnm, ValorCelda>>[] {
  const comun = {
    socio: "Nombre del socio como figura en la plataforma",
    actividad: "A111",
    tipo: tipos[0]?.orden ?? null,
    nombre_persona: "María Pérez",
    cargo: "Especialista",
    url_documento: ENLACE_EJEMPLO,
  };
  return [
    {
      ...comun,
      fecha_inicio: serialExcel(2026, 7, 1),
      fecha_fin: serialExcel(2026, 7, 31),
      descripcion: `${PREFIJO_EJEMPLO}asistencia técnica a productores en julio`,
      unidad_medida: "Hora",
      cantidad: 40,
      costo_unitario_soles: 92.5,
      tipo_cambio: 3.7,
    },
    {
      ...comun,
      fecha_inicio: serialExcel(2026, 8, 14),
      fecha_fin: serialExcel(2026, 8, 14),
      descripcion: `${PREFIJO_EJEMPLO}jornada de campo de un solo día`,
      unidad_medida: "Jornal",
      cantidad: 1,
      costo_unitario_soles: 111,
      tipo_cambio: 3.7,
    },
    {
      ...comun,
      fecha_inicio: serialExcel(2026, 5, 4),
      fecha_fin: serialExcel(2026, 5, 29),
      descripcion: `${PREFIJO_EJEMPLO}apoyo en talleres de mayo`,
      unidad_medida: "Día",
      cantidad: 5,
      costo_unitario_soles: 222,
      tipo_cambio: 3.7,
      nota_regularizacion: "Gasto de mayo registrado tarde: el acta se firmó en agosto",
    },
  ];
}

function instruccionesCnm(mecanismo: MecanismoCnm, tipos: TipoCnmPlantilla[]): ValorCelda[][] {
  const filas: ValorCelda[][] = [];
  const t = (...lineas: string[]) => lineas.forEach((l) => filas.push([l]));
  const vacia = () => filas.push([]);
  const tipo = rotuloTipo(mecanismo);

  t(
    `Importar valorizaciones de contrapartida no monetaria (CNM) a la plataforma de monitoreo (Mecanismo ${mecanismo})`,
    `Llena la hoja "${HOJA_CNM}": una fila por valorización, desde la fila 2. No cambies los encabezados ni el orden de las columnas.`,
    "La hoja trae ejemplos ficticios en las primeras filas. Las filas cuya Descripción empieza con EJEMPLO no se cargan aunque no las borres.",
  );
  vacia();
  t(
    "ANTES DE IMPORTAR",
    `La línea del socio (actividad + ${tipo.toLowerCase()}) debe existir en la plataforma y tener presupuesto. Si está en cero, primero haz la reasignación en la plataforma.`,
  );
  vacia();
  t(
    "CÓMO LLENAR CADA COLUMNA",
    "Socio: cópialo como figura en la plataforma. Se reconoce aunque cambien mayúsculas o tildes.",
    "Actividad: el código tal como figura en la plataforma (por ejemplo A111).",
    `${tipo}: escribe el número (N · nombre):`,
  );
  for (const tg of tipos) filas.push([`${tg.orden ?? ""} · ${tg.etiqueta}`]);
  vacia();
  t(
    "Fecha de inicio y Fecha de fin: dd/mm/aaaa, las dos obligatorias. Si es un solo día, pon la misma fecha en las dos. No se aceptan fechas futuras.",
    "Nombre de la persona: quien aportó el trabajo. Cargo y Descripción ayudan a identificar la valorización.",
    "Unidad de medida: Jornal, Día, Hora, Mes o Global. Si la dejas vacía, se toma Hora.",
    "Cantidad y Costo unitario S/: el importe en USD lo calcula la plataforma (Costo unitario S/ × Cantidad ÷ Tipo de cambio). No hay columna de importe.",
    mecanismo === "A"
      ? "Tipo de cambio (obligatorio): promedio de los tipos de cambio usados en el cofinanciamiento SECO. Se sugiere usar 3 decimales."
      : "Tipo de cambio (obligatorio): tipo de cambio usado en el financiamiento SECO durante el trimestre (el de la remesa). Se sugiere usar 3 decimales.",
    "Nota de regularización: solo para gastos de un trimestre ya cerrado, con al menos 10 caracteres. Si la dejas vacía, la plataforma pone una nota automática.",
    "Enlace al sustento: enlace al archivo o carpeta del sustento (opcional).",
  );
  vacia();
  t(
    "EN QUÉ TRIMESTRE QUEDA CADA VALORIZACIÓN",
    "El trimestre de cada fila sale de la Fecha de fin. La vista previa muestra en qué trimestre queda cada fila antes de importar.",
  );
  vacia();
  t(
    "CÓMO SUBIR",
    "1. Menú Importar valorizaciones CNM: elige el trimestre que estás reportando y sube el archivo. Verás cada fila con su número, el trimestre donde queda y su estado: verde (se carga), amarillo (se carga con aviso), rojo (no se carga) y el motivo.",
    "2. Importar filas correctas: entran solo las verdes y amarillas.",
    '3. Descargar filas no cargadas: baja un archivo con solo las rojas y una columna "Motivo". Corrígelas ahí mismo y vuelve a subir ese archivo. No hace falta borrar la columna Motivo.',
    '4. Una fila igual a otra ya registrada (actividad, socio, tipo, fechas, persona e importe) se rechaza como "Ya registrado": puedes volver a subir el mismo archivo sin duplicar.',
    "5. Si el financiero del trimestre ya fue enviado, no se puede importar hasta que te lo devuelvan como observado.",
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

/** Plantilla: "Instrucciones" (leyenda de tipos desde el catálogo) y
 *  "Contrapartida no monetaria" con tres ejemplos. */
export function descargarPlantillaCnm(
  nombreArchivo: string,
  mecanismo: MecanismoCnm,
  tipos: TipoCnmPlantilla[],
): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hojaInstrucciones(instruccionesCnm(mecanismo, tipos)), "Instrucciones");
  const filas = ejemplosCnm(tipos).map((v) => filaDeHoja(mecanismo, v));
  XLSX.utils.book_append_sheet(wb, hojaDatos(mecanismo, filas), HOJA_CNM);
  XLSX.writeFile(demoWb(wb), nombreArchivo);
}

/** Filas no cargadas: la hoja "Contrapartida no monetaria" con los valores
 *  ORIGINALES de cada fila rechazada y una columna final "Motivo" (que el
 *  lector ignora al resubir). */
export function descargarFilasNoCargadasCnm(
  nombreArchivo: string,
  mecanismo: MecanismoCnm,
  filas: { original: FilaCnm; motivo: string | null }[],
): void {
  const wb = XLSX.utils.book_new();
  const aoa = filas.map(({ original, motivo }) => [...filaDeHoja(mecanismo, original), motivo ?? ""]);
  XLSX.utils.book_append_sheet(wb, hojaDatos(mecanismo, aoa, ["Motivo"]), HOJA_CNM);
  XLSX.writeFile(demoWb(wb), nombreArchivo);
}
