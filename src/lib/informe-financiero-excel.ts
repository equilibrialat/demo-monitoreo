import type * as ExcelJSTipos from "exceljs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { demoExcelJS } from "@/lib/demo-renombrar";

// Escritura con formato del Informe financiero trimestral (ExcelJS).
//
// lib/informe-financiero-trimestral arma cada hoja como un MODELO (títulos,
// cabecera, filas con su estilo y nivel) desde los mismos datos de siempre;
// este archivo solo lo escribe con el formato que Administración dio
// conforme el 20-nov-2026 (prototipo sobre una entidad 2026-Q3): colores por nivel,
// semáforo, bordes, paneles fijos, niveles plegables, impresión y las filas
// TOTAL con SUBTOTAL(9, …) más su valor calculado.
//
// ExcelJS (build de navegador) se carga con import dinámico solo al descargar:
// no entra en la carga inicial ni en el bundle del servidor (Worker).
//
// No importa Supabase ni React.

type ExcelJSLib = typeof ExcelJSTipos;
type Hoja = ExcelJSTipos.Worksheet;
export type Celda = string | number | null | undefined;

/** Build de navegador de ExcelJS, en un chunk aparte, solo cuando se pide. */
export async function cargarExcelJS(): Promise<ExcelJSLib> {
  // Constante en el build: en el del servidor (SSR / Worker de Cloudflare) el
  // import se descarta y ExcelJS no entra al bundle del Worker.
  const mod = (import.meta.env.SSR ? null : await import("exceljs/dist/exceljs.min.js")) as
    | ({ default?: ExcelJSLib } & ExcelJSLib)
    | null;
  if (!mod) throw new Error("ExcelJS solo se carga en el navegador.");
  return mod.default ?? mod;
}

// ─── Paleta aprobada (hex del kickoff 2026-11-22) ───────────────────────────
const C = {
  cabecera: "FF1F3A5F",
  resultado: "FF1F3A5F",
  producto: "FF3D6A99",
  actividad: "FFD6E4F0",
  tipoTotal: "FFEEF4FA",
  total: "FF0F2238",
  blanco: "FFFFFFFF",
  textoOscuro: "FF1F3A5F",
  texto: "FF333333",
  borde: "FFC9D6E3",
  titulo: "FF1F3A5F",
  subtitulo: "FF3D6A99",
  generado: "FF777777",
  nota: "FF555555",
};

export const PESTANA = {
  resumen: "FF1F3A5F",
  avance: "FF3D6A99",
  detalle: "FF2E7D6B",
  guia: "FF9AA5B1",
} as const;

/**
 * Estilo de una fila:
 *   res / prod / act  Resultado, Producto, Actividad (y sus TOTAL)
 *   tipoTotal         TOTAL de tipo de gasto / recurso (Detalle)
 *   plano             tipo de gasto, socio, registros y datos sin nivel
 *   total             TOTAL general / fila Total del Resumen
 *   cabecera          segunda cabecera dentro de la hoja (Resumen)
 *   subtitulo         subtítulo de la meta (Resumen)
 *   guia              fila de la hoja Guía
 */
export type EstiloFila =
  | "res"
  | "prod"
  | "act"
  | "tipoTotal"
  | "plano"
  | "total"
  | "cabecera"
  | "subtitulo"
  | "guia";

export type FilaModelo = {
  v: Celda[];
  estilo: EstiloFila;
  /** Nivel de agrupación de la fila (outline). */
  nivel?: number;
  /** Sangría de la columna `colSangria` (o de la etiqueta combinada). */
  sangria?: number;
  /** Combina la etiqueta desde la columna A hasta esta columna (1 = A). */
  combinarHasta?: number;
  /**
   * Fila TOTAL: en las columnas `sumables`, SUBTOTAL(9, …) sobre las filas
   * del modelo `desde`..`hasta` (índices en `filas`), con su valor calculado.
   */
  suma?: { desde: number; hasta: number };
  sinBorde?: boolean;
  /** Formato numérico propio de esta fila (si difiere del de la columna). */
  formatos?: (string | undefined)[];
};

export type HojaModelo = {
  nombre: string;
  pestana: string;
  /** Filas 1 a 4. Vacío: la cabecera va en la fila 1 (Guía). */
  titulos: string[];
  /** Nota de la fila 5 (cursiva gris). */
  nota?: string;
  /** Títulos combinados a lo ancho (por omisión, sí). */
  combinarTitulos?: boolean;
  cabecera: string[];
  altoCabecera: number;
  filas: FilaModelo[];
  /** Formato numérico por columna (solo celdas numéricas). */
  formatos: (string | undefined)[];
  anchos: number[];
  centradas?: number[];
  semaforos?: number[];
  colSangria?: number;
  /** Paneles fijos: columnas y filas fijas. */
  congelar?: { x: number; y: number };
  sumables?: number[];
  niveles?: number;
};

// ─── Utilidades ─────────────────────────────────────────────────────────────
export function letraCol(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const esNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const BORDE = { style: "thin", color: { argb: C.borde } } as const;
const BORDES = { top: BORDE, left: BORDE, bottom: BORDE, right: BORDE };
const relleno = (argb: string): ExcelJSTipos.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});

const ESTILO: Record<
  Exclude<EstiloFila, "cabecera" | "subtitulo" | "guia">,
  { fondo?: string; letra: string; negrita: boolean }
> = {
  res: { fondo: C.resultado, letra: C.blanco, negrita: true },
  prod: { fondo: C.producto, letra: C.blanco, negrita: true },
  act: { fondo: C.actividad, letra: C.textoOscuro, negrita: true },
  tipoTotal: { fondo: C.tipoTotal, letra: C.textoOscuro, negrita: true },
  plano: { letra: C.texto, negrita: false },
  total: { fondo: C.total, letra: C.blanco, negrita: true },
};

const SEMAFORO: Record<string, { texto: string; fondo: string; letra: string }> = {
  verde: { texto: "Verde", fondo: "FFC6EFCE", letra: "FF006100" },
  amarillo: { texto: "Amarillo", fondo: "FFFFEB9C", letra: "FF9C5700" },
  rojo: { texto: "Rojo", fondo: "FFFFC7CE", letra: "FF9C0006" },
};
const SIN_DATO = { texto: "Sin dato", fondo: "FFEDEDED", letra: "FF666666" };

/** Semáforo capitalizado ("Verde", "Amarillo", "Rojo", "Sin dato"). */
export function semaforo(v: unknown) {
  const s = String(v ?? "")
    .trim()
    .toLowerCase();
  if (!s) return null;
  return SEMAFORO[s] ?? SIN_DATO;
}

/** Alto estimado de una fila con texto ajustado (la Guía). */
function altoTexto(textos: [string, number][]): number {
  let lineas = 1;
  for (const [t, ancho] of textos) {
    const porLinea = Math.max(1, Math.floor(ancho * 1.15));
    const n = t.split("\n").reduce((s, p) => s + Math.max(1, Math.ceil(p.length / porLinea)), 0);
    lineas = Math.max(lineas, n);
  }
  return Math.max(15, lineas * 12.75 + 2);
}

// ─── Escritura de una hoja ──────────────────────────────────────────────────
function escribirHoja(wb: ExcelJSTipos.Workbook, m: HojaModelo): Hoja {
  const nCols = Math.max(m.cabecera.length, 1);
  const filaCab = m.titulos.length ? 6 : 1;
  const ws = wb.addWorksheet(m.nombre, {
    properties: { tabColor: { argb: m.pestana }, outlineLevelRow: m.niveles ?? 0 },
    views: [
      {
        state: m.congelar ? "frozen" : "normal",
        xSplit: m.congelar?.x ?? 0,
        ySplit: m.congelar?.y ?? 0,
        showGridLines: false,
        zoomScale: 90,
      },
    ],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: `${filaCab}:${filaCab}`,
    },
  });
  ws.properties.outlineProperties = { summaryBelow: false, summaryRight: false };
  m.anchos.forEach((w, c) => (ws.getColumn(c + 1).width = w));

  // Títulos (filas 1 a 4) y nota (fila 5).
  m.titulos.forEach((t, i) => {
    const fila = ws.getRow(i + 1);
    const cell = fila.getCell(1);
    cell.value = t;
    cell.font =
      i === 0
        ? { bold: true, size: 14, color: { argb: C.titulo } }
        : i < 3
          ? { bold: true, size: 10, color: { argb: C.subtitulo } }
          : { italic: true, size: 9, color: { argb: C.generado } };
    if (nCols > 1 && m.combinarTitulos !== false) ws.mergeCells(i + 1, 1, i + 1, nCols);
    if (i === 0) fila.height = 22;
  });
  if (m.nota) {
    const cell = ws.getRow(5).getCell(1);
    cell.value = m.nota;
    cell.font = { italic: true, size: 9, color: { argb: C.nota } };
  }

  // Cabecera.
  const escribirCabecera = (nFila: number, textos: Celda[], hasta = nCols) => {
    const fila = ws.getRow(nFila);
    for (let c = 0; c < hasta; c++) {
      const cell = fila.getCell(c + 1);
      const v = textos[c];
      if (v != null && v !== "") cell.value = v;
      cell.font = { bold: true, size: 10, color: { argb: C.blanco } };
      cell.fill = relleno(C.cabecera);
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = BORDES;
    }
    fila.height = m.altoCabecera;
  };
  escribirCabecera(filaCab, m.cabecera);

  const centradas = new Set(m.centradas ?? []);
  const semaforos = new Set(m.semaforos ?? []);
  const sumables = m.sumables ?? [];
  const nFila = (i: number) => filaCab + 1 + i;

  m.filas.forEach((f, i) => {
    const r = nFila(i);
    const fila = ws.getRow(r);
    if (f.nivel) fila.outlineLevel = f.nivel;
    if (f.estilo === "cabecera") {
      // Segunda tabla de la hoja (Resumen): solo sus columnas llevan cabecera.
      escribirCabecera(r, f.v, f.v.length);
      for (let c = f.v.length + 1; c <= nCols; c++) {
        fila.getCell(c).font = { size: 10, color: { argb: C.texto } };
        fila.getCell(c).border = BORDES;
      }
      return;
    }

    // Valores.
    for (let c = 0; c < nCols; c++) {
      const v = f.v[c];
      if (v == null || v === "") continue;
      const cell = fila.getCell(c + 1);
      cell.value = v;
      const fmt = f.formatos ? f.formatos[c] : m.formatos[c];
      if (esNum(v) && fmt) cell.numFmt = fmt;
    }

    // Filas TOTAL: SUBTOTAL(9, rango) con el valor calculado (suma de las
    // filas de datos del rango, que es lo que devuelve SUBTOTAL: no cuenta
    // los SUBTOTAL anidados).
    if (f.suma) {
      const { desde, hasta } = f.suma;
      for (const c of sumables) {
        let s = 0;
        for (let k = desde; k <= hasta; k++) {
          const g = m.filas[k]!;
          if (g.suma) continue;
          const v = g.v[c];
          if (esNum(v)) s += v;
        }
        const L = letraCol(c);
        const cell = fila.getCell(c + 1);
        cell.value = { formula: `SUBTOTAL(9,${L}${nFila(desde)}:${L}${nFila(hasta)})`, result: s };
        cell.numFmt = m.formatos[c] ?? "#,##0.00";
      }
    }

    // Estilo.
    if (f.estilo === "subtitulo") {
      fila.getCell(1).font = { bold: true, size: 12, color: { argb: C.titulo } };
      for (let c = 2; c <= nCols; c++)
        fila.getCell(c).font = { size: 10, color: { argb: C.texto } };
    } else if (f.estilo === "guia") {
      for (let c = 1; c <= nCols; c++) {
        const cell = fila.getCell(c);
        if (c === 1) cell.font = { bold: true, size: 10, color: { argb: C.textoOscuro } };
        else if (!f.sinBorde) cell.font = { size: 10, color: { argb: C.texto } };
        if (c >= 3 || !f.sinBorde) cell.alignment = { vertical: "top", wrapText: c >= 3 };
      }
      fila.height = altoTexto(
        [2, 3].map((c) => [String(f.v[c] ?? ""), m.anchos[c] ?? 60] as [string, number]),
      );
    } else {
      const e = ESTILO[f.estilo];
      for (let c = 1; c <= nCols; c++) {
        const cell = fila.getCell(c);
        cell.font = { bold: e.negrita, size: 10, color: { argb: e.letra } };
        if (e.fondo) cell.fill = relleno(e.fondo);
        if (centradas.has(c - 1) && f.estilo === "plano") cell.alignment = { horizontal: "center" };
      }
      if (f.sangria && m.colSangria != null && !f.combinarHasta) {
        fila.getCell(m.colSangria + 1).alignment = { indent: f.sangria };
      }
    }

    // Semáforo: sobre el estilo de la fila.
    for (const c of semaforos) {
      const s = semaforo(f.v[c]);
      if (!s) continue;
      const cell = fila.getCell(c + 1);
      cell.value = s.texto;
      cell.fill = relleno(s.fondo);
      cell.font = { bold: true, size: 10, color: { argb: s.letra } };
      cell.alignment = { horizontal: "center" };
    }

    if (!f.sinBorde) for (let c = 1; c <= nCols; c++) fila.getCell(c).border = BORDES;

    // Etiqueta combinada de las filas TOTAL.
    if (f.combinarHasta && f.combinarHasta > 1) {
      ws.mergeCells(r, 1, r, f.combinarHasta);
      if (f.estilo !== "total")
        fila.getCell(1).alignment = { vertical: "middle", indent: f.sangria || undefined };
    }
  });
  return ws;
}

/** Escribe el libro completo y devuelve los bytes del .xlsx. */
export async function escribirLibro(hojas: HojaModelo[]): Promise<Uint8Array> {
  const ExcelJS = await cargarExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Plataforma de monitoreo";
  wb.created = new Date();
  for (const h of hojas) escribirHoja(wb, h);
  demoExcelJS(wb);
  const buffer = await wb.xlsx.writeBuffer();
  return ordenarSheetPr(new Uint8Array(buffer as ArrayBuffer));
}

// ─── Orden de <sheetPr> (Excel) ─────────────────────────────────────────────
// ExcelJS 4.4.0 escribe <pageSetUpPr> antes de <outlinePr> dentro de
// <sheetPr>. El esquema OOXML (CT_SheetPr) exige tabColor, outlinePr,
// pageSetUpPr: Excel marca el libro como dañado (LibreOffice y Google Sheets lo
// abren igual). Se reordenan los hijos en cada hoja, sin quitar ninguno: se
// conservan el ajuste de impresión (fitToPage) y la opción de niveles
// (summaryBelow = 0).
const ORDEN_SHEETPR = ["tabColor", "outlinePr", "pageSetUpPr"] as const;
const HOJA_XML = /^xl\/worksheets\/sheet\d+\.xml$/;

function ordenarHijosSheetPr(xml: string): string {
  return xml.replace(
    /<sheetPr\b([^>]*)>([\s\S]*?)<\/sheetPr>/,
    (todo, attrs: string, hijos: string) => {
      const piezas = new Map<string, string>();
      const resto = hijos.replace(
        /<(tabColor|outlinePr|pageSetUpPr)\b[^>]*\/>/g,
        (el, nombre: string) => {
          piezas.set(nombre, el);
          return "";
        },
      );
      // Algo que no sabemos ordenar (hijo con contenido u otro elemento): no se toca.
      if (resto.trim() || piezas.size === 0) return todo;
      const ordenados = ORDEN_SHEETPR.map((n) => piezas.get(n) ?? "").join("");
      return `<sheetPr${attrs}>${ordenados}</sheetPr>`;
    },
  );
}

/** Reordena <sheetPr> en cada hoja del .xlsx y lo vuelve a comprimir. */
export function ordenarSheetPr(bytes: Uint8Array): Uint8Array {
  const archivos = unzipSync(bytes);
  for (const nombre of Object.keys(archivos)) {
    if (!HOJA_XML.test(nombre)) continue;
    const xml = strFromU8(archivos[nombre]!);
    const corregido = ordenarHijosSheetPr(xml);
    if (corregido !== xml) archivos[nombre] = strToU8(corregido);
  }
  return zipSync(archivos);
}

/** Descarga los bytes del .xlsx en el navegador. */
export function bajarXlsx(bytes: Uint8Array, nombre: string) {
  const blob = new Blob([bytes as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
