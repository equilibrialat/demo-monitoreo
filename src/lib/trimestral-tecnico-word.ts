import type { Paragraph, Table } from "docx";

// MEL-TRIM-01: Word del trimestral técnico con el formato de Monitoreo (Responsable
// MEL, hoja "Formato_reporte_trimestral_"). Se repite por cada resultado:
//   1. "Resultado N" + nombre.
//   2. Resumen ejecutivo de logros (bullets): los "Principales logros del
//      trimestre" que la entidad escribe por producto (avance_trimestral_producto
//      .logros), uno por producto del resultado.
//   3. Por producto: Tabla 1 (resumen de actividades de los mensuales |
//      dificultades | medidas correctivas, a nivel de producto) y Tabla 2 (por
//      actividad: meta física, avance, %, presupuesto, avance de ejecución, %).
//   4. Productos de conocimiento del resultado (solo columnas que existen en BD).
// Al final, una vez por entidad: Datos de cobertura y Datos de innovación.
//
// Constructor PURO: recibe los datos ya leídos por la pantalla (no consulta BD)
// y devuelve los bloques del documento. Lo usan la descarga de la entidad y el
// consolidado de MEL (MEL-TRIM-02), que pone el informe de cada entidad en su
// propia sección, uno tras otro.

export type BloqueWord = Paragraph | Table;

export type FuenteMonto = {
  /** Etiqueta legible de la fuente (SECO / Contrapartida monetaria / …). */
  fuente: string;
  /** ppto_vigente_usd de v_avance_ejecucion (planificado ya reasignado). */
  vigente_usd: number;
  /** avance_acumulado_usd = ejecutado + comprometido (semántica bloqueada). */
  avance_usd: number;
  /** pct_avance = avance acumulado ÷ vigente (con tope de 100 para mostrar). */
  pct_avance: number | null;
};

export type ActividadTabla2 = {
  codigo: string;
  descripcion: string | null;
  meta: number | null;
  unidad: string | null;
  avance: number | null;
  pct_fisico: number | null;
  /** Una subfila por fuente; SECO y contrapartida nunca se suman. */
  fuentes: FuenteMonto[];
};

export type ProductoInforme = {
  codigo: string;
  descripcion: string | null;
  /** Fila 168: 'programado' = actividades programadas en el trimestre sin mensual enviado. */
  origen: "mensual" | "programado" | "ficha_manual";
  resumen_actividades: string;
  logros: string;
  dificultades: string;
  medidas_correctivas: string;
  actividades: ActividadTabla2[];
};

export type ConocimientoFila = {
  clasificacion: string | null;
  actividad: string | null;
  nombre: string | null;
  resumen_breve: string | null;
  estado: string | null;
  contribucion_principal: string | null;
  fecha_culminacion: string | null;
  url: string | null;
  publicable: boolean | null;
  canal_publicacion: string | null;
  observaciones: string | null;
};

export type ResultadoInforme = {
  codigo: string;
  descripcion: string;
  productos: ProductoInforme[];
  conocimiento: ConocimientoFila[];
};

export type InformeTrimestralTecnico = {
  entidadNombre: string;
  mecanismo: string | null;
  periodo: string;
  periodoLegible: string;
  /** Fila 170: resumen ejecutivo de la entidad en el trimestre (avance_trimestral_entidad). */
  resumenEjecutivo: string;
  /** "julio 2026: Enviado · agosto 2026: Observado · …" */
  estadoMensuales: string;
  resultados: ResultadoInforme[];
  cobertura: Array<{ tipo: string; cantidad: string; detalle: string }>;
  innovacion: Array<{ tipo: string; cantidad: string; estado: string; detalle: string }>;
};

const NAVY = "1C2A3A";
const GUION = "—";

function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return GUION;
  return Number(n).toLocaleString("es-PE", { maximumFractionDigits: 2 });
}
function fmtUSD(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return v.toLocaleString("es-PE", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}
function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return GUION;
  return `${Number(n).toFixed(1)}%`;
}
const texto = (s: string | null | undefined) => ((s ?? "").trim() ? (s as string).trim() : GUION);

/**
 * Estilos legibles del informe (pedido de Luva, 9-nov): letra grande y aire
 * entre líneas, sin adornos. Arial 13 pt, interlineado 1,4 y espacio entre
 * párrafos; títulos escalonados. Lo usan la descarga de la entidad y el
 * consolidado de MEL, para que se lean igual.
 */
export function estilosInformeLegible() {
  return {
    default: {
      document: {
        run: { font: "Arial", size: 26 },
        paragraph: { spacing: { line: 336, after: 160 } },
      },
      heading1: {
        run: { font: "Arial", size: 40, bold: true, color: NAVY },
        paragraph: { spacing: { before: 240, after: 320 } },
      },
      heading2: {
        run: { font: "Arial", size: 34, bold: true, color: NAVY },
        paragraph: { spacing: { before: 480, after: 240 } },
      },
      heading3: {
        run: { font: "Arial", size: 30, bold: true, color: "333333" },
        paragraph: { spacing: { before: 360, after: 200 } },
      },
      heading4: {
        run: { font: "Arial", size: 28, bold: true, color: "333333" },
        paragraph: { spacing: { before: 320, after: 160 } },
      },
    },
  };
}

/** Página A4 horizontal con márgenes de 2 cm: las tablas de 7 a 11 columnas entran con letra grande. */
export function seccionInformeLegible(docx: typeof import("docx")) {
  return {
    page: {
      size: { orientation: docx.PageOrientation.LANDSCAPE },
      margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 },
    },
  };
}

/** Página A4 vertical con márgenes de 2 cm (informe mensual). */
export function seccionVerticalLegible() {
  return { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } };
}

/**
 * Ficha de dos columnas (etiqueta en gris | valor), con letra grande y aire
 * en las celdas. Para bloques con muchos campos (actividad del mensual).
 * `ancho` en twips: 9 638 = A4 vertical con márgenes de 2 cm.
 */
export function fichaLegible(docx: typeof import("docx"), filas: Array<[string, string]>, ancho = 9638) {
  const { Table, TableRow, TableCell, Paragraph, TextRun, WidthType, ShadingType } = docx;
  const parr = (s: string, bold = false) =>
    (s.trim() ? s : GUION).split(/\n/).map((l) => new Paragraph({
      spacing: { line: 300, after: 80 },
      children: [new TextRun({ text: l, bold, size: 24 })],
    }));
  const m = { top: 120, bottom: 120, left: 140, right: 140 };
  const wEt = Math.round(ancho * 0.3);
  return new Table({
    width: { size: ancho, type: WidthType.DXA },
    columnWidths: [wEt, ancho - wEt],
    layout: docx.TableLayoutType.FIXED,
    rows: filas.map(([et, val]) => new TableRow({ children: [
      new TableCell({ margins: m, shading: { type: ShadingType.CLEAR, color: "auto", fill: "E8EDF3" }, children: parr(et, true) }),
      new TableCell({ margins: m, children: parr(val) }),
    ] })),
  });
}

/** Bloques del informe trimestral técnico de UNA entidad, en el formato de Monitoreo. */
export function armarBloquesTrimestralTecnico(
  docx: typeof import("docx"),
  d: InformeTrimestralTecnico,
): BloqueWord[] {
  const { Paragraph, HeadingLevel, TextRun, Table, TableRow, TableCell, WidthType, ShadingType } = docx;
  const out: BloqueWord[] = [];

  // Celda con varias líneas (los saltos de línea del texto se respetan).
  const parrafos = (s: string, bold = false, color?: string) =>
    s.split(/\n/).map((l) => new Paragraph({
      spacing: { line: 300, after: 80 },
      children: [new TextRun({ text: l, bold, color, size: 24 })],
    }));
  const celda = (s: string, opts: { head?: boolean; rowSpan?: number } = {}) =>
    new TableCell({
      rowSpan: opts.rowSpan,
      margins: { top: 120, bottom: 120, left: 140, right: 140 },
      shading: opts.head ? { type: ShadingType.CLEAR, color: "auto", fill: NAVY } : undefined,
      children: parrafos(s, !!opts.head, opts.head ? "FFFFFF" : undefined),
    });
  const filaHead = (headers: string[]) =>
    new TableRow({ tableHeader: true, children: headers.map((h) => celda(h, { head: true })) });
  // Con `anchos` (en twips, suman el ancho útil de 14 570) la tabla usa columnas
  // fijas: las de texto largo más anchas, para que las palabras no se corten.
  const tabla = (headers: string[], rows: string[][], anchos?: number[]) =>
    new Table({
      width: anchos ? { size: anchos.reduce((a, b) => a + b, 0), type: WidthType.DXA } : { size: 100, type: WidthType.PERCENTAGE },
      columnWidths: anchos,
      layout: anchos ? docx.TableLayoutType.FIXED : undefined,
      rows: [filaHead(headers), ...rows.map((r) => new TableRow({ children: r.map((c) => celda(c)) }))],
    });
  const nota = (s: string) =>
    new Paragraph({ spacing: { before: 160, after: 240 }, children: [new TextRun({ text: s, italics: true, color: "555555", size: 22 })] });
  const etiqueta = (s: string) =>
    new Paragraph({ spacing: { before: 320, after: 120 }, children: [new TextRun({ text: s, bold: true, size: 26 })] });

  out.push(new Paragraph({ text: `Informe trimestral técnico — ${d.entidadNombre}`, heading: HeadingLevel.HEADING_1 }));
  out.push(nota(`${d.periodoLegible} (${d.periodo})${d.mecanismo ? ` · Mecanismo ${d.mecanismo}` : ""}`));
  out.push(new Paragraph({ children: [
    new TextRun({ text: "Reportes mensuales del trimestre: ", bold: true }),
    new TextRun({ text: d.estadoMensuales }),
  ]}));
  out.push(nota("Solo entran los meses enviados. Un mes observado o en borrador no aporta productos hasta que se envíe."));

  // Fila 170: resumen ejecutivo, antes de los resultados.
  out.push(new Paragraph({ text: "Resumen ejecutivo", heading: HeadingLevel.HEADING_2 }));
  if (d.resumenEjecutivo.trim()) {
    d.resumenEjecutivo.trim().split(/\n/).forEach((l) => out.push(new Paragraph({ text: l })));
  } else {
    out.push(nota("Sin resumen ejecutivo."));
  }

  if (!d.resultados.length) {
    out.push(new Paragraph({ text: "Sin productos reportados en el trimestre." }));
  }

  d.resultados.forEach((r) => {
    out.push(new Paragraph({
      text: r.descripcion ? `Resultado ${r.codigo} — ${r.descripcion}` : `Resultado ${r.codigo}`,
      heading: HeadingLevel.HEADING_2,
    }));

    // 2. Resumen ejecutivo: logros por producto, en bullets.
    out.push(new Paragraph({ text: "Resumen ejecutivo de los principales logros", heading: HeadingLevel.HEADING_3 }));
    const conLogros = r.productos.filter((p) => p.logros.trim());
    if (conLogros.length) {
      conLogros.forEach((p) => {
        out.push(new Paragraph({
          bullet: { level: 0 },
          children: [
            new TextRun({ text: `Producto ${p.codigo}: `, bold: true }),
            new TextRun({ text: p.logros.trim() }),
          ],
        }));
      });
    } else {
      out.push(new Paragraph({ text: GUION }));
    }

    // 3. Productos del resultado.
    r.productos.forEach((p) => {
      out.push(new Paragraph({
        text: p.descripcion ? `Producto ${p.codigo} — ${p.descripcion}` : `Producto ${p.codigo}`,
        heading: HeadingLevel.HEADING_3,
      }));
      out.push(nota(`Resultado de referencia: ${r.codigo}${r.descripcion ? ` — ${r.descripcion}` : ""}`));
      if (p.origen === "ficha_manual") out.push(nota("Sin reporte mensual en el trimestre (ficha manual)."));
      if (p.origen === "programado") out.push(nota("Programado en el trimestre, sin reporte mensual enviado."));

      out.push(etiqueta("Tabla 1"));
      out.push(tabla(
        [
          `Resumen de actividades de los informes mensuales del producto ${p.codigo}`,
          `Dificultades (a nivel de producto ${p.codigo})`,
          `Medidas correctivas (a nivel de producto ${p.codigo})`,
        ],
        [[texto(p.resumen_actividades), texto(p.dificultades), texto(p.medidas_correctivas)]],
      ));

      out.push(etiqueta("Tabla 2"));
      const head = [
        "Actividades", "Meta física", "Avance de meta física", "% de avance de meta física",
        "Presupuesto planificado (vigente)", "Avance de ejecución", "% de avance de ejecución presupuestal",
      ];
      const filas: InstanceType<typeof TableRow>[] = [filaHead(head)];
      p.actividades.forEach((a) => {
        const nombre = [a.codigo, a.descripcion].filter(Boolean).join(" — ") || GUION;
        const meta = a.meta != null ? `${fmtNum(a.meta)}${a.unidad ? ` ${a.unidad}` : ""}` : GUION;
        const fisicas = [nombre, meta, fmtNum(a.avance), fmtPct(a.pct_fisico)];
        const subs = a.fuentes.length ? a.fuentes : null;
        if (!subs) {
          filas.push(new TableRow({ children: [...fisicas, GUION, GUION, GUION].map((c) => celda(c)) }));
          return;
        }
        // Subfilas por fuente: la actividad y el físico ocupan todas las subfilas.
        subs.forEach((f, i) => {
          const fin = [`${f.fuente}: ${fmtUSD(f.vigente_usd)}`, `${f.fuente}: ${fmtUSD(f.avance_usd)}`, `${f.fuente}: ${fmtPct(f.pct_avance)}`];
          const celdas = i === 0
            ? [...fisicas.map((c) => celda(c, { rowSpan: subs.length })), ...fin.map((c) => celda(c))]
            : fin.map((c) => celda(c));
          filas.push(new TableRow({ children: celdas }));
        });
      });
      if (!p.actividades.length) {
        filas.push(new TableRow({ children: [GUION, GUION, GUION, GUION, GUION, GUION, GUION].map((c) => celda(c)) }));
      }
      out.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: filas }));
      out.push(nota(
        "Físico acumulado al cierre del trimestre. Presupuesto y avance de ejecución acumulados a la fecha de descarga, "
        + "por fuente (SECO y contrapartida no se suman); avance de ejecución = ejecutado + comprometido.",
      ));
    });

    // 4. Productos de conocimiento del resultado.
    out.push(new Paragraph({ text: `Productos de conocimiento Resultado ${r.codigo}`, heading: HeadingLevel.HEADING_3 }));
    if (r.conocimiento.length) {
      // Una ficha por producto (etiqueta | valor, en dos pares por fila): con
      // 11 campos y letra grande, una sola tabla ancha corta las palabras.
      const etiq = (s: string) => new TableCell({
        margins: { top: 120, bottom: 120, left: 140, right: 140 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "E8EDF3" },
        children: parrafos(s, true),
      });
      const val = (s: string, columnSpan?: number) => new TableCell({
        margins: { top: 120, bottom: 120, left: 140, right: 140 },
        columnSpan,
        children: parrafos(s),
      });
      const ANCHOS = [2600, 4685, 2600, 4685];
      r.conocimiento.forEach((c, k) => {
        out.push(etiqueta(`${k + 1}. ${texto(c.nombre)}`));
        out.push(new Table({
          width: { size: 14570, type: WidthType.DXA },
          columnWidths: ANCHOS,
          layout: docx.TableLayoutType.FIXED,
          rows: [
            new TableRow({ children: [etiq("Resumen breve"), val(texto(c.resumen_breve), 3)] }),
            new TableRow({ children: [etiq("Clasificación"), val(texto(c.clasificacion)), etiq("Código de actividad"), val(texto(c.actividad))] }),
            new TableRow({ children: [etiq("Estado"), val(texto(c.estado)), etiq("Contribución principal"), val(texto(c.contribucion_principal))] }),
            new TableRow({ children: [etiq("Fecha de culminación"), val(texto(c.fecha_culminacion)), etiq("Enlace"), val(texto(c.url))] }),
            new TableRow({ children: [
              etiq("¿Se prevé su publicación?"), val(c.publicable === true ? "Sí" : c.publicable === false ? "No" : GUION),
              etiq("Canal de publicación"), val(texto(c.canal_publicacion)),
            ] }),
            new TableRow({ children: [etiq("Observaciones"), val(texto(c.observaciones), 3)] }),
          ],
        }));
      });
    } else {
      out.push(new Paragraph({ text: GUION }));
    }
  });

  // 5. Cobertura e innovación (una vez por entidad y trimestre).
  out.push(new Paragraph({ text: "Datos de cobertura", heading: HeadingLevel.HEADING_2 }));
  out.push(d.cobertura.length
    ? tabla(["Tipo", "Cantidad", "Detalle"], d.cobertura.map((c) => [c.tipo, c.cantidad, c.detalle]))
    : new Paragraph({ text: GUION }));
  out.push(new Paragraph({ text: "Datos de innovación", heading: HeadingLevel.HEADING_2 }));
  out.push(d.innovacion.length
    ? tabla(["Tipo", "Cantidad", "Estado", "Detalle"], d.innovacion.map((c) => [c.tipo, c.cantidad, c.estado, c.detalle]))
    : new Paragraph({ text: GUION }));

  return out;
}
