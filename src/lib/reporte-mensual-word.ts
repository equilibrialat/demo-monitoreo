import type { Paragraph, Table } from "docx";
import { estilosInformeLegible } from "@/lib/trimestral-tecnico-word";
import {
  COLUMNAS_MENSUAL,
  GUION_MENSUAL,
  SIN_ACTIVIDADES_MENSUAL,
  TITULO_TABLA_MENSUAL,
  type ReporteMensualDatos,
} from "@/lib/reporte-mensual-datos";

// Word del reporte mensual técnico con el formato del Programa (Fabiola Panduro,
// 17-nov-2026): hoja horizontal con cabecera en una fila, resumen ejecutivo y
// panorama del mes lado a lado, tabla por resultado, producto y actividad, y
// próximos pasos en una sola caja (acuerdo del 20-nov).
//
// Constructor PURO: recibe el contenido ya armado (lib/reporte-mensual-datos).
// Letra 11 en todo el documento, también en las celdas; títulos con los estilos
// legibles del trimestral.

const NAVY = "1F3864";
const GRIS = "D9D9D9";
const CELESTE = "DDEBF7";
const TAM = 22; // 11 pt
// A4 horizontal con márgenes estrechos (1,27 cm): ancho útil en twips.
const MARGEN = 720;
const ANCHO = 16838 - 2 * MARGEN;
// Columnas de la tabla: las de texto largo más anchas, las numéricas angostas.
const ANCHOS_TABLA = [900, 1390, 800, 1000, 720, 800, 940, 2428, 1620, 1740, 1460, 1600];

/** Estilos del documento: los legibles del trimestral, con letra base de 11. */
export function estilosReporteMensual() {
  const base = estilosInformeLegible();
  return {
    default: {
      ...base.default,
      document: {
        run: { font: "Arial", size: TAM },
        paragraph: { spacing: { line: 300, after: 120 } },
      },
    },
  };
}

/** Página A4 horizontal con márgenes estrechos. */
export function seccionReporteMensual(docx: typeof import("docx")) {
  return {
    page: {
      size: { orientation: docx.PageOrientation.LANDSCAPE },
      margin: { top: MARGEN, bottom: MARGEN, left: MARGEN, right: MARGEN },
    },
  };
}

const fmtNum = (v: number | string) =>
  typeof v === "number" ? v.toLocaleString("es-PE", { maximumFractionDigits: 2 }) : v;
const fmtPct = (p: number | null) => (p === null ? GUION_MENSUAL : `${p.toFixed(1)} %`);

/** Bloques del reporte mensual de UNA entidad. */
export function armarBloquesReporteMensual(
  docx: typeof import("docx"),
  d: ReporteMensualDatos,
): Array<Paragraph | Table> {
  const { Paragraph, HeadingLevel, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType } = docx;
  const out: Array<Paragraph | Table> = [];
  const margenes = { top: 80, bottom: 80, left: 60, right: 60 };

  type OpcCelda = { negrita?: boolean; fondo?: string; color?: string; span?: number; centro?: boolean; cursiva?: boolean };
  const parrafos = (s: string, o: OpcCelda = {}) =>
    s.split(/\n/).map((l) => new Paragraph({
      alignment: o.centro ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { line: 276, after: 60 },
      children: [new TextRun({ text: l, bold: o.negrita, italics: o.cursiva, color: o.color, size: TAM })],
    }));
  const celda = (contenido: string | InstanceType<typeof Paragraph>[], o: OpcCelda = {}) =>
    new TableCell({
      columnSpan: o.span,
      margins: margenes,
      shading: o.fondo ? { type: ShadingType.CLEAR, color: "auto", fill: o.fondo } : undefined,
      children: typeof contenido === "string" ? parrafos(contenido, o) : contenido,
    });
  const cab = (s: string, span?: number) => celda(s, { negrita: true, fondo: NAVY, color: "FFFFFF", centro: true, span });
  const tabla = (anchos: number[], rows: InstanceType<typeof TableRow>[]) =>
    new Table({
      width: { size: anchos.reduce((a, b) => a + b, 0), type: WidthType.DXA },
      columnWidths: anchos,
      layout: docx.TableLayoutType.FIXED,
      rows,
    });
  const espacio = () => new Paragraph({ spacing: { after: 120 }, children: [] });

  // 1. Título.
  out.push(new Paragraph({ text: d.titulo, heading: HeadingLevel.HEADING_1 }));

  // 2. Cabecera en una fila.
  const anchosCab = [2700, 2000, 3200, 2000, ANCHO - 9900];
  out.push(tabla(anchosCab, [
    new TableRow({
      children: d.cabecera.map(([etiqueta, valor]) => celda([
        ...parrafos(etiqueta, { negrita: true, color: NAVY }),
        ...parrafos(valor),
      ])),
    }),
  ]));
  out.push(espacio());

  // 3. Resumen ejecutivo y panorama del mes, lado a lado.
  const anchoPanorama = 5600;
  out.push(tabla([ANCHO - anchoPanorama, anchoPanorama], [
    new TableRow({ tableHeader: true, children: [cab("Resumen ejecutivo"), cab("Panorama del mes")] }),
    new TableRow({
      children: [
        celda(d.resumenEjecutivo),
        celda([
          ...d.panorama.map(([etiqueta, n]) => new Paragraph({
            spacing: { line: 276, after: 60 },
            children: [
              new TextRun({ text: `${etiqueta}: `, size: TAM }),
              new TextRun({ text: String(n), bold: true, size: TAM }),
            ],
          })),
          ...parrafos(d.leyendaPanorama, { cursiva: true, color: "555555" }),
        ]),
      ],
    }),
  ]));

  // 4. Actividades reportadas por resultado y producto.
  out.push(new Paragraph({ text: TITULO_TABLA_MENSUAL, heading: HeadingLevel.HEADING_2 }));
  if (!d.grupos.length) {
    out.push(new Paragraph({ text: SIN_ACTIVIDADES_MENSUAL }));
  } else {
    const n = COLUMNAS_MENSUAL.length;
    const filas: InstanceType<typeof TableRow>[] = [
      new TableRow({ tableHeader: true, children: COLUMNAS_MENSUAL.map((h) => cab(h)) }),
    ];
    d.grupos.forEach((g) => {
      filas.push(new TableRow({ children: [celda(g.resultado, { negrita: true, fondo: GRIS, span: n })] }));
      g.productos.forEach((p) => {
        filas.push(new TableRow({ children: [celda(p.producto, { negrita: true, fondo: CELESTE, span: n })] }));
        p.actividades.forEach((a) => {
          filas.push(new TableRow({
            children: [
              celda(a.codigo),
              celda(a.actividad),
              celda(fmtNum(a.meta)),
              celda(a.unidad),
              celda(fmtNum(a.ejecMes)),
              celda(fmtNum(a.acum)),
              celda(fmtPct(a.pct)),
              celda(a.descripcion),
              celda(a.dificultades),
              celda(a.oportunidades),
              celda(a.medidas),
              celda(a.conocimiento),
            ],
          }));
        });
      });
    });
    out.push(tabla(ANCHOS_TABLA, filas));
  }

  // 5. Próximos pasos: una sola caja.
  out.push(new Paragraph({ text: "Próximos pasos", heading: HeadingLevel.HEADING_2 }));
  out.push(tabla([ANCHO], [new TableRow({ children: [celda(d.proximosPasos)] })]));

  return out;
}
