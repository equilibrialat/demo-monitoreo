import type * as ExcelJSTipos from "exceljs";
import { supabase } from "@/integrations/supabase/client";
import { bajarXlsx, cargarExcelJS, ordenarSheetPr, semaforo } from "@/lib/informe-financiero-excel";
import { esCodigoOperativo } from "@/lib/marco-logico";
import { colorAvance, LEYENDA_SEMAFORO, type ColorAvance } from "@/lib/semaforo";
import { topePctFinanciero } from "@/lib/excedente-financiero";
import { formatFechaNumerica, hoyLima } from "@/lib/fecha";
import { demoExcelJS } from "@/lib/demo-renombrar";

// Fila 189: descarga Excel del informe trimestral técnico de la entidad, con el
// formato que Fabiola Panduro (MEL, HELVETAS) envió el 25-nov-2026 y el estilo
// del informe financiero trimestral (ExcelJS con import dinámico y el arreglo
// de <sheetPr>, de lib/informe-financiero-excel).
//
// Todo se consulta AL HACER CLIC, filtrado por entidad y periodo: nada entra en
// la carga inicial de la pantalla. No llama a la IA ni escribe en la base: solo
// trae, suma y promedia lo guardado. Mismo código para Mec A y Mec B (las
// vistas ya entregan el USD de cada mecanismo).
//
// Ejecutado acumulado al cierre del trimestre Qn (por resultado, fuente SECO):
//   v_avance_ejecucion.ejecutado_usd (a hoy)
//   − Σ (ejecutado_usd + regularizado_usd) de v_meta_trimestral_cumplimiento
//     con periodo > Qn.
// El comprometido, el saldo y la proyección son a la fecha de descarga.

export type Hoja = ExcelJSTipos.Worksheet;
type Valor = string | number | ExcelJSTipos.CellRichTextValue | null | undefined;

export type ParamsInformeTecnico = { entidadId: string; periodo: string };

// ─── Estilo ─────────────────────────────────────────────────────────────────
export const FUENTE = "Arial";
export const TAM = 11;
export const C = {
  cabecera: "FF1F3864",
  blanco: "FFFFFFFF",
  gris: "FFD9D9D9",
  celeste: "FFDDEBF7",
  texto: "FF000000",
  borde: "FF7F7F7F",
};
export const GUION = "—";
const FMT_USD = "#,##0.00";
export const FMT_PCT = "0.0%";
export const FMT_NUM = "#,##0.##";
const FMT_ENT = "#,##0";
const ALTO_MAX = 409; // tope de Excel para el alto de una fila
const PRIMER_TRIMESTRE_FISICO = "2026-Q3"; // antes, el trimestre trae la carga histórica

const BORDE = { style: "thin", color: { argb: C.borde } } as const;
const BORDES = { top: BORDE, left: BORDE, bottom: BORDE, right: BORDE };

export type Opc = {
  negrita?: boolean;
  cursiva?: boolean;
  fondo?: string;
  color?: string;
  alin?: "left" | "center" | "right";
  vert?: "top" | "middle";
  fmt?: string;
  tam?: number;
  sinBorde?: boolean;
};

export const CAB: Opc = {
  negrita: true,
  fondo: C.cabecera,
  color: C.blanco,
  alin: "center",
  vert: "middle",
};
export const TOTAL: Opc = { negrita: true, fondo: C.gris };
export const PRODUCTO: Opc = { negrita: true, fondo: C.celeste };

function estilo(cell: ExcelJSTipos.Cell, o: Opc) {
  cell.font = {
    name: FUENTE,
    size: o.tam ?? TAM,
    bold: !!o.negrita,
    italic: !!o.cursiva,
    color: { argb: o.color ?? C.texto },
  };
  cell.alignment = { wrapText: true, vertical: o.vert ?? "top", horizontal: o.alin ?? "left" };
  if (o.fondo) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fondo } };
  if (!o.sinBorde) cell.border = BORDES;
  if (o.fmt) cell.numFmt = o.fmt;
}

/** Escribe una celda con su estilo. Los números van a la derecha. */
export function poner(ws: Hoja, r: number, c: number, v: Valor, o: Opc = {}) {
  const cell = ws.getCell(r, c);
  if (v !== null && v !== undefined && v !== "") cell.value = v as ExcelJSTipos.CellValue;
  estilo(cell, { ...o, alin: o.alin ?? (typeof v === "number" ? "right" : "left") });
}

/** Escribe un rango combinado (estilo y bordes en todas sus celdas). */
export function rango(ws: Hoja, r1: number, c1: number, r2: number, c2: number, v: Valor, o: Opc = {}) {
  const alin = o.alin ?? (typeof v === "number" ? "right" : "left");
  for (let r = r1; r <= r2; r++)
    for (let c = c1; c <= c2; c++) estilo(ws.getCell(r, c), { ...o, alin });
  if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
  if (v !== null && v !== undefined && v !== "")
    ws.getCell(r1, c1).value = v as ExcelJSTipos.CellValue;
}

/** Fila de encabezado azul. */
export function cabecera(ws: Hoja, r: number, textos: string[], c0 = 1) {
  textos.forEach((t, i) => poner(ws, r, c0 + i, t, CAB));
  ws.getRow(r).height = altoFila(textos.map((t, i) => [t, ws.getColumn(c0 + i).width ?? 12]));
}

/** "Código" en negrita y debajo la descripción. */
function codigoYDesc(codigo: string, desc: string | null | undefined): Valor {
  const d = (desc ?? "").trim();
  return {
    richText: [
      { font: { name: FUENTE, size: TAM, bold: true }, text: codigo },
      ...(d ? [{ font: { name: FUENTE, size: TAM }, text: `\n${d}` }] : []),
    ],
  };
}

/** Semáforo en color desde un % (0 a 100); sin dato, "—". */
function ponerSemaforo(ws: Hoja, r: number, c: number, pct: number | null, base: Opc = {}) {
  const s = semaforo(colorAvance(pct));
  if (!s) return poner(ws, r, c, GUION, { ...base, alin: "center" });
  poner(ws, r, c, s.texto, { negrita: true, fondo: s.fondo, color: s.letra, alin: "center" });
}

/** % (0 a 100) como celda con formato de porcentaje; sin dato, "—". */
export function ponerPct(ws: Hoja, r: number, c: number, pct: number | null, o: Opc = {}) {
  if (pct === null) return poner(ws, r, c, GUION, { ...o, alin: "center" });
  poner(ws, r, c, pct / 100, { ...o, fmt: FMT_PCT });
}

// ─── Altos de fila (texto con ajuste de línea) ──────────────────────────────
function lineasDe(texto: string, ancho: number): number {
  const porLinea = Math.max(4, Math.floor(ancho * 0.95));
  return texto.split("\n").reduce((s, p) => s + Math.max(1, Math.ceil(p.length / porLinea)), 0);
}
const altoDeLineas = (n: number) => Math.min(ALTO_MAX, Math.max(18, n * 15 + 6));
export function altoFila(celdas: Array<[string, number]>): number {
  return altoDeLineas(Math.max(1, ...celdas.map(([t, a]) => lineasDe(t, a))));
}
function textoDe(v: Valor): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return v.richText.map((p) => p.text).join("");
  return String(v);
}

// ─── Utilidades de datos ────────────────────────────────────────────────────
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
const cod = (s: string | null | undefined) => (s ?? "").trim();
const txt = (s: string | null | undefined) => ((s ?? "").trim() ? (s as string).trim() : GUION);
const cmpCod = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });
const prom = (xs: number[]): number | null =>
  xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
/** % financiero (parte ÷ total) con tope de 100, como en la plataforma
 *  (regla del 21-oct-2026). Los montos no se tocan. */
const pctDe = (parte: number, total: number): number | null =>
  total > 0 ? topePctFinanciero((parte / total) * 100) : null;

const MESES = [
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
const MESES_CORTOS = [
  "Ene.",
  "Feb.",
  "Mar.",
  "Abr.",
  "May.",
  "Jun.",
  "Jul.",
  "Ago.",
  "Set.",
  "Oct.",
  "Nov.",
  "Dic.",
];
const ESTADO_MENSUAL: Record<string, string> = {
  no_iniciado: "sin iniciar",
  en_progreso: "en elaboración",
  enviado: "enviado",
  en_revision: "en revisión",
  observado: "observado",
  aprobado: "aprobado",
};
/** Mensuales cuyo texto entra en "Lo reportado en los mensuales". */
const MENSUAL_CON_TEXTO = new Set(["enviado", "en_revision", "aprobado", "observado"]);

function mesesDelTrimestre(periodo: string): string[] {
  const [y, q] = periodo.split("-Q").map(Number);
  const ini = ((q ?? 1) - 1) * 3 + 1;
  return [ini, ini + 1, ini + 2].map((m) => `${y}-${String(m).padStart(2, "0")}`);
}
const indiceMes = (mes: string) => Number(mes.slice(5, 7)) - 1;

/** Lee todas las filas de una consulta, de a 1000. */
export async function todas<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const PAGINA = 1000;
  const out: T[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await consulta(p * PAGINA, p * PAGINA + PAGINA - 1);
    if (error) throw error;
    const lote = (data ?? []) as T[];
    out.push(...lote);
    if (lote.length < PAGINA) break;
  }
  return out;
}
export async function una<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw error;
  return data as T;
}

// ─── Tipos de las lecturas ──────────────────────────────────────────────────
type Entidad = { id: string; nombre: string; nombre_informe: string | null };
type Resultado = { id: string; codigo: string; descripcion: string | null };
type Producto = { id: string; codigo: string; descripcion: string | null; resultado_id: string };
type Actividad = {
  id: string;
  codigo: string;
  descripcion: string | null;
  producto_id: string;
  unidad_medida: string | null;
  meta_total: number | null;
  requiere_reporte_tecnico: boolean;
};
type CabCobertura = {
  beneficiarios_directos: number | null;
  beneficiarios_indirectos: number | null;
  regiones: string | null;
  n_regiones: number | null;
};
type CabReporte = {
  tipo_reporte: string;
  periodo: string;
  estado: string;
  autor_nombre: string | null;
  autor_cargo: string | null;
  enviado_at: string | null;
};
type Tarjeta = { nivel: string; resultado_id: string | null; pct_fisico: number | null };
type Tecnico = {
  actividad_id: string | null;
  periodo_trimestre: string | null;
  ejec_trimestre: number | null;
  acumulado: number | null;
  pct_cumplimiento: number | null;
};
type Meta = {
  resultado: string | null;
  periodo: string | null;
  meta_usd: number | null;
  ejecutado_usd: number | null;
  regularizado_usd: number | null;
};
type Avance = {
  nivel: string | null;
  resultado: string | null;
  producto: string | null;
  actividad: string | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
  avance_acumulado_usd: number | null;
};
type Insumo = { producto_id: string | null; producto: string | null };
type Narrativa = {
  producto_id: string;
  logros: string | null;
  oportunidades: string | null;
  dificultades: string | null;
  medidas_correctivas: string | null;
};
type AvanceMes = { actividad_id: string; periodo: string; descripcion_avance: string | null };
type Conocimiento = {
  actividad_id: string;
  nombre: string | null;
  clasificacion: string | null;
  estado: string | null;
  contribucion_principal: string | null;
  fecha_culminacion: string | null;
  url: string | null;
  publicable: boolean | null;
  canal_publicacion: string | null;
  resumen_breve: string | null;
  autoria: string | null;
  publico_destinatario: string | null;
};
type Linea = {
  region_id: string;
  categoria_id: string;
  bloque: string;
  hombres: number | null;
  mujeres: number | null;
  hombres_capacitados: number | null;
  mujeres_capacitadas: number | null;
  temas_capacitacion: string | null;
  cantidad: number | null;
  parcelas: number | null;
  hectareas: number | null;
  practica: string | null;
  /** Fila 201: texto "Especificar" de Superficie "Otros"; null en las demás. */
  otro_especificar: string | null;
};
type Region = { id: string; nombre: string; orden: number | null };
type Categoria = { id: string; nombre: string; orden: number | null; pide_parcelas: boolean };
type Innovacion = {
  id: string | null;
  grupo: string | null;
  orden: number | null;
  tipo_innovacion: string | null;
  otro_especificar: string | null;
  cantidad: number | null;
  estado: string | null;
  detalle: string | null;
};
type CoberturaAnterior = {
  tipo_cobertura: string | null;
  cantidad: number | null;
  unidad: string | null;
  detalle: string | null;
};

type Datos = Awaited<ReturnType<typeof leerDatos>>;

// ─── Lecturas (todas filtradas por entidad y periodo) ───────────────────────
async function leerDatos({ entidadId, periodo }: ParamsInformeTecnico) {
  const meses = mesesDelTrimestre(periodo);
  const corte = periodo.replace("-Q", "-T");

  const [
    entidad,
    resultados,
    cabCobertura,
    cabeceras,
    resumen,
    tarjetas,
    tecnico,
    metas,
    avances,
    insumo,
    formatoNuevo,
    innovaciones,
  ] = await Promise.all([
    una<Entidad>(
      supabase.from("entidades").select("id, nombre, nombre_informe").eq("id", entidadId).single(),
    ),
    una<Resultado[]>(
      supabase.from("resultados").select("id, codigo, descripcion").eq("entidad_id", entidadId),
    ),
    una<CabCobertura | null>(
      supabase
        .from("v_cobertura_v2_cabecera" as never)
        .select("beneficiarios_directos, beneficiarios_indirectos, regiones, n_regiones")
        .eq("entidad_id", entidadId)
        .maybeSingle(),
    ),
    una<CabReporte[]>(
      supabase
        .from("reporte_cabecera" as never)
        .select("tipo_reporte, periodo, estado, autor_nombre, autor_cargo, enviado_at")
        .eq("entidad_id", entidadId)
        .in("tipo_reporte", ["trimestral", "mensual"])
        .in("periodo", [periodo, ...meses]),
    ),
    una<{ resumen_ejecutivo: string | null } | null>(
      supabase
        .from("avance_trimestral_entidad" as never)
        .select("resumen_ejecutivo")
        .eq("entidad_id", entidadId)
        .eq("periodo", periodo)
        .maybeSingle(),
    ),
    una<Tarjeta[]>(
      supabase
        .from("v_avance_fisico_tarjetas" as never)
        .select("nivel, resultado_id, pct_fisico")
        .eq("entidad_id", entidadId)
        .eq("corte", corte)
        .in("nivel", ["entidad", "resultado"]),
    ),
    todas<Tecnico>((d, h) =>
      supabase
        .from("v_avance_trimestral_tecnico")
        .select("actividad_id, periodo_trimestre, ejec_trimestre, acumulado, pct_cumplimiento")
        .eq("entidad_id", entidadId)
        .lte("periodo_trimestre", periodo)
        .range(d, h),
    ),
    todas<Meta>((d, h) =>
      supabase
        .from("v_meta_trimestral_cumplimiento" as never)
        .select("resultado, periodo, meta_usd, ejecutado_usd, regularizado_usd")
        .eq("entidad_id", entidadId)
        .eq("fuente", "SECO")
        .gte("periodo", periodo)
        .range(d, h),
    ),
    todas<Avance>((d, h) =>
      supabase
        .from("v_avance_ejecucion" as never)
        .select(
          "nivel, resultado, producto, actividad, ppto_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd, avance_acumulado_usd",
        )
        .eq("entidad_id", entidadId)
        .eq("fuente", "SECO")
        .in("nivel", ["resultado", "actividad"])
        .range(d, h),
    ),
    una<Insumo[]>(
      supabase
        .from("v_trimestral_insumo_producto" as never)
        .select("producto_id, producto")
        .eq("entidad_id", entidadId)
        .eq("periodo_trimestre", periodo),
    ),
    una<boolean | null>(
      supabase.rpc("fn_trimestral_formato_nuevo" as never, { p_periodo: periodo } as never),
    ),
    una<Innovacion[]>(
      supabase
        .from("v_innovacion_trimestral" as never)
        .select("id, grupo, orden, tipo_innovacion, otro_especificar, cantidad, estado, detalle")
        .eq("entidad_id", entidadId)
        .eq("periodo_trimestre", periodo),
    ),
  ]);

  // Marco lógico de la entidad.
  const resIds = resultados.map((r) => r.id);
  const productos = resIds.length
    ? await una<Producto[]>(
        supabase
          .from("productos")
          .select("id, codigo, descripcion, resultado_id")
          .in("resultado_id", resIds),
      )
    : [];
  const prodIds = productos.map((p) => p.id);
  const actividades = prodIds.length
    ? await todas<Actividad>((d, h) =>
        supabase
          .from("actividades")
          .select(
            "id, codigo, descripcion, producto_id, unidad_medida, meta_total, requiere_reporte_tecnico",
          )
          .in("producto_id", prodIds)
          .range(d, h),
      )
    : [];
  const actIds = actividades.map((a) => a.id);

  const esNuevo = formatoNuevo === true;
  const [narrativas, avancesMes, conocimiento, lineas, coberturaAnterior] = await Promise.all([
    prodIds.length
      ? una<Narrativa[]>(
          supabase
            .from("avance_trimestral_producto")
            .select("producto_id, logros, oportunidades, dificultades, medidas_correctivas")
            .in("producto_id", prodIds)
            .eq("periodo", periodo),
        )
      : [],
    actIds.length
      ? todas<AvanceMes>((d, h) =>
          supabase
            .from("avance_operativo")
            .select("actividad_id, periodo, descripcion_avance")
            .in("actividad_id", actIds)
            .in("periodo", meses)
            .range(d, h),
        )
      : [],
    actIds.length
      ? una<Conocimiento[]>(
          supabase
            .from("producto_conocimiento")
            .select(
              "actividad_id, nombre, clasificacion, estado, contribucion_principal, fecha_culminacion, url, publicable, canal_publicacion, resumen_breve, autoria, publico_destinatario" as never,
            )
            .in("actividad_id", actIds)
            .in("periodo_registro", meses),
        )
      : [],
    esNuevo
      ? una<Linea[]>(
          supabase
            .from("cobertura_trimestral_v2" as never)
            .select(
              "region_id, categoria_id, bloque, hombres, mujeres, hombres_capacitados, mujeres_capacitadas, temas_capacitacion, cantidad, parcelas, hectareas, practica, otro_especificar",
            )
            .eq("entidad_id", entidadId)
            .eq("periodo_trimestre", periodo),
        )
      : [],
    esNuevo
      ? []
      : una<CoberturaAnterior[]>(
          supabase
            .from("v_cobertura_trimestral" as never)
            .select("tipo_cobertura, cantidad, unidad, detalle")
            .eq("entidad_id", entidadId)
            .eq("periodo_trimestre", periodo),
        ),
  ]);

  // Catálogos de las líneas de cobertura (solo los que aparecen).
  const regionIds = Array.from(new Set(lineas.map((l) => l.region_id)));
  const catIds = Array.from(new Set(lineas.map((l) => l.categoria_id)));
  const [regiones, categorias] = await Promise.all([
    regionIds.length
      ? una<Region[]>(
          supabase
            .from("region" as never)
            .select("id, nombre, orden")
            .in("id", regionIds),
        )
      : [],
    catIds.length
      ? una<Categoria[]>(
          supabase
            .from("cobertura_categoria" as never)
            .select("id, nombre, orden, pide_parcelas")
            .in("id", catIds),
        )
      : [],
  ]);

  return {
    periodo,
    meses,
    entidad,
    resultados,
    productos,
    actividades,
    cabCobertura,
    cabeceras,
    resumen: resumen?.resumen_ejecutivo ?? "",
    tarjetas,
    tecnico,
    metas,
    avances,
    insumo,
    narrativas,
    avancesMes,
    conocimiento,
    esNuevo,
    lineas,
    regiones,
    categorias,
    innovaciones: innovaciones.filter((i) => i.id || i.cantidad != null || i.estado || i.detalle),
    coberturaAnterior,
    hoy: formatFechaNumerica(hoyLima()),
  };
}

// ─── Hojas ──────────────────────────────────────────────────────────────────
export function nuevaHoja(
  wb: ExcelJSTipos.Workbook,
  nombre: string,
  anchos: number[],
  congelar?: { x: number; y: number },
): Hoja {
  const ws = wb.addWorksheet(nombre, {
    views: [
      {
        state: congelar ? "frozen" : "normal",
        xSplit: congelar?.x ?? 0,
        ySplit: congelar?.y ?? 0,
        showGridLines: false,
        zoomScale: 90,
      },
    ],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      ...(congelar?.y ? { printTitlesRow: `${congelar.y}:${congelar.y}` } : {}),
    },
  });
  anchos.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  return ws;
}

export function titulo(ws: Hoja, r: number, texto: string, nCols: number, tam = 14) {
  rango(ws, r, 1, r, nCols, texto, {
    negrita: true,
    tam,
    sinBorde: true,
    vert: "middle",
    color: C.cabecera,
  });
  ws.getRow(r).height = tam >= 14 ? 24 : 20;
}

/** Nota al pie: celda combinada a lo ancho, sin borde. */
export function nota(ws: Hoja, r: number, texto: string, nCols: number) {
  rango(ws, r, 1, r, nCols, texto, { sinBorde: true, cursiva: true });
  let ancho = 0;
  for (let c = 1; c <= nCols; c++) ancho += ws.getColumn(c).width ?? 12;
  ws.getRow(r).height = altoFila([[texto, ancho]]);
}

/** Último registro del físico por actividad (trimestre más reciente ≤ Qn) y el del trimestre. */
function indiceFisico(d: Datos) {
  const ultimo = new Map<string, Tecnico>();
  const delTrimestre = new Map<string, Tecnico>();
  for (const t of d.tecnico) {
    if (!t.actividad_id || !t.periodo_trimestre) continue;
    const prev = ultimo.get(t.actividad_id);
    if (!prev || (prev.periodo_trimestre ?? "") < t.periodo_trimestre)
      ultimo.set(t.actividad_id, t);
    if (t.periodo_trimestre === d.periodo) delTrimestre.set(t.actividad_id, t);
  }
  const conMeta = (a: Actividad) => num(a.meta_total) > 0;
  /** % físico acumulado de la actividad, con tope de 100; sin fila, 0. */
  const pct = (a: Actividad) => Math.min(100, Math.max(0, num(ultimo.get(a.id)?.pct_cumplimiento)));
  return { ultimo, delTrimestre, conMeta, pct };
}

// Hoja 1 · Panorama del trimestre (fila 208: antes "Informe")
function hojaInforme(wb: ExcelJSTipos.Workbook, d: Datos) {
  const N = 15;
  const ws = nuevaHoja(
    wb,
    "Panorama del trimestre",
    [46, 13, 13, 15, 17, 17, 11, 17, 17, 11, 15, 18, 17, 17, 11],
    { x: 1, y: 0 },
  );
  const qn = `Q${d.periodo.split("-Q")[1] ?? ""}`;
  const nombreEntidad = cod(d.entidad.nombre_informe) || d.entidad.nombre;
  let r = 1;
  titulo(ws, r, `Informe trimestral técnico · ${nombreEntidad}`, N);

  // Cabecera: una fila de títulos y una de datos.
  const cabTri = d.cabeceras.find(
    (c) => c.tipo_reporte === "trimestral" && c.periodo === d.periodo,
  );
  const autor = [cod(cabTri?.autor_nombre), cod(cabTri?.autor_cargo)].filter(Boolean).join(", ");
  const fecha = cabTri?.enviado_at ? formatFechaNumerica(cabTri.enviado_at) : `${d.hoy} (borrador)`;
  const campos: Array<[string, string, number, number]> = [
    ["Entidad implementadora", nombreEntidad, 1, 1],
    ["Proyecto / iniciativa", d.entidad.nombre, 2, 5],
    ["Región", cod(d.cabCobertura?.regiones), 6, 8],
    ["Trimestre", d.periodo, 9, 10],
    ["Autor (nombre y cargo)", autor, 11, 13],
    ["Fecha", fecha, 14, 15],
  ];
  r = 3;
  const ancho = (c1: number, c2: number) => {
    let a = 0;
    for (let c = c1; c <= c2; c++) a += ws.getColumn(c).width ?? 12;
    return a;
  };
  for (const [t, v, c1, c2] of campos) {
    rango(ws, r, c1, r, c2, t, CAB);
    rango(ws, r + 1, c1, r + 1, c2, v, { vert: "middle" });
  }
  ws.getRow(r).height = 20;
  ws.getRow(r + 1).height = altoFila(campos.map(([, v, c1, c2]) => [v, ancho(c1, c2)]));

  // Reportes mensuales considerados.
  r = 6;
  const mensuales = d.meses
    .map((m) => {
      const cab = d.cabeceras.find((c) => c.tipo_reporte === "mensual" && c.periodo === m);
      const estado = cab ? (ESTADO_MENSUAL[cab.estado] ?? cab.estado) : "sin reporte";
      return `${MESES[indiceMes(m)]} [${estado}]`;
    })
    .join(" · ");
  poner(ws, r, 1, "Reportes mensuales considerados", { ...CAB, alin: "left" });
  rango(ws, r, 2, r, N, mensuales, { vert: "middle" });
  ws.getRow(r).height = 20;

  // Resumen ejecutivo.
  r = 8;
  rango(ws, r, 1, r, N, "RESUMEN EJECUTIVO", { ...CAB, alin: "left" });
  const resumen = txt(d.resumen);
  rango(ws, r + 1, 1, r + 1, N, resumen);
  ws.getRow(r + 1).height = altoFila([[resumen, ancho(1, N)]]);

  // 1. Panorama del trimestre: encabezado de tres niveles.
  r = 11;
  titulo(ws, r, "1. PANORAMA DEL TRIMESTRE", N, 12);
  const h = r + 1;
  rango(ws, h, 1, h + 2, 1, "Resultado intermedio", CAB);
  rango(ws, h, 2, h, 4, "EJECUCIÓN FÍSICA", CAB);
  rango(ws, h, 5, h, N, "EJECUCIÓN FINANCIERA (PPTO SECO)", CAB);
  rango(ws, h + 1, 2, h + 1, 4, "Avance físico (actividades)", CAB);
  rango(ws, h + 1, 5, h + 1, 7, `Ejecución presupuestal del trimestre ${qn}`, CAB);
  rango(
    ws,
    h + 1,
    8,
    h + 1,
    11,
    `Ejecución presupuestal acumulada Fase III al cierre del ${qn}`,
    CAB,
  );
  rango(ws, h + 1, 12, h + 2, 12, "Presupuesto comprometido con contratos (USD)", CAB);
  rango(ws, h + 1, 13, h + 2, 13, "Saldo disponible (USD)", CAB);
  rango(
    ws,
    h + 1,
    14,
    h + 1,
    15,
    "Proyección de ejecución acumulada (ejecutado + comprometido)",
    CAB,
  );
  const nivel3: Array<[number, string]> = [
    [2, `Trimestre ${qn} (%)`],
    [3, `Acumulado al ${qn} (%)`],
    [4, "Semáforo de ejecución acumulada"],
    [5, "PPTO planificado (USD)"],
    [6, "PPTO ejecutado (USD)"],
    [7, "%"],
    [8, "PPTO planificado vigente (USD)"],
    [9, "PPTO ejecutado acumulado (USD)"],
    [10, "%"],
    [11, "Semáforo de ejecución acumulada"],
    [14, "USD"],
    [15, "%"],
  ];
  for (const [c, t] of nivel3) poner(ws, h + 2, c, t, CAB);
  ws.getRow(h).height = 20;
  ws.getRow(h + 1).height = 48;
  ws.getRow(h + 2).height = 48;

  // Cálculo por resultado.
  const fis = indiceFisico(d);
  const prodRes = new Map(d.productos.map((p) => [p.id, p.resultado_id]));
  const actsTecnicas = d.actividades.filter((a) => !esCodigoOperativo(a.codigo) && fis.conMeta(a));
  const conFisicoTrimestre = d.periodo >= PRIMER_TRIMESTRE_FISICO;
  const tarjetaRes = new Map(
    d.tarjetas
      .filter((t) => t.nivel === "resultado" && t.resultado_id)
      .map((t) => [t.resultado_id!, t]),
  );
  const tarjetaEntidad = d.tarjetas.find((t) => t.nivel === "entidad");

  type Fin = {
    plan: number;
    ejecT: number;
    vig: number;
    ejecHoy: number;
    posterior: number;
    comp: number;
    saldo: number;
    proy: number;
  };
  const finVacio = (): Fin => ({
    plan: 0,
    ejecT: 0,
    vig: 0,
    ejecHoy: 0,
    posterior: 0,
    comp: 0,
    saldo: 0,
    proy: 0,
  });
  const finPorRes = new Map<string, Fin>();
  const finDe = (codigo: string) => {
    const k = cod(codigo);
    if (!finPorRes.has(k)) finPorRes.set(k, finVacio());
    return finPorRes.get(k)!;
  };
  for (const m of d.metas) {
    const f = finDe(m.resultado ?? "");
    const ejec = num(m.ejecutado_usd) + num(m.regularizado_usd);
    if (m.periodo === d.periodo) {
      f.plan += num(m.meta_usd);
      f.ejecT += ejec;
    } else if ((m.periodo ?? "") > d.periodo) f.posterior += ejec;
  }
  for (const a of d.avances) {
    if (a.nivel !== "resultado") continue;
    const f = finDe(a.resultado ?? "");
    f.vig += num(a.ppto_vigente_usd);
    f.ejecHoy += num(a.ejecutado_usd);
    f.comp += num(a.comprometido_usd);
    f.saldo += num(a.saldo_usd);
    f.proy += num(a.avance_acumulado_usd);
  }

  const ordenados = [...d.resultados].sort((a, b) => cmpCod(a.codigo, b.codigo));
  const filas = [
    ...ordenados.filter((x) => !esCodigoOperativo(x.codigo)),
    ...ordenados.filter((x) => esCodigoOperativo(x.codigo)),
  ];
  const tot = finVacio();

  const filaFin = (fila: number, f: Fin, o: Opc) => {
    const ejecCierre = f.ejecHoy - f.posterior;
    poner(ws, fila, 5, r2(f.plan), { ...o, fmt: FMT_USD });
    poner(ws, fila, 6, r2(f.ejecT), { ...o, fmt: FMT_USD });
    if (f.plan > 0) ponerPct(ws, fila, 7, pctDe(f.ejecT, f.plan), o);
    else poner(ws, fila, 7, "Sin meta", { ...o, alin: "center" });
    poner(ws, fila, 8, r2(f.vig), { ...o, fmt: FMT_USD });
    poner(ws, fila, 9, r2(ejecCierre), { ...o, fmt: FMT_USD });
    const pctAcum = pctDe(ejecCierre, f.vig);
    ponerPct(ws, fila, 10, pctAcum, o);
    ponerSemaforo(ws, fila, 11, pctAcum, o);
    poner(ws, fila, 12, r2(f.comp), { ...o, fmt: FMT_USD });
    poner(ws, fila, 13, r2(f.saldo), { ...o, fmt: FMT_USD });
    poner(ws, fila, 14, r2(f.proy), { ...o, fmt: FMT_USD });
    ponerPct(ws, fila, 15, pctDe(f.proy, f.vig), o);
  };

  r = h + 3;
  for (const res of filas) {
    const operativo = esCodigoOperativo(res.codigo);
    const etiqueta = operativo
      ? "R0 · Gastos operativos"
      : `${cod(res.codigo)} · ${cod(res.descripcion)}`;
    poner(ws, r, 1, etiqueta, { vert: "middle" });
    if (operativo) {
      for (const c of [2, 3, 4]) poner(ws, r, c, GUION, { alin: "center" });
    } else {
      const acts = actsTecnicas.filter((a) => prodRes.get(a.producto_id) === res.id);
      const acum = prom(acts.map(fis.pct));
      ponerPct(
        ws,
        r,
        2,
        conFisicoTrimestre ? Math.min(100, num(tarjetaRes.get(res.id)?.pct_fisico)) : null,
      );
      ponerPct(ws, r, 3, acum);
      ponerSemaforo(ws, r, 4, acum);
    }
    const f = finDe(res.codigo);
    filaFin(r, f, {});
    (Object.keys(tot) as Array<keyof Fin>).forEach((k) => (tot[k] += f[k]));
    ws.getRow(r).height = altoFila([[etiqueta, 46]]);
    r++;
  }

  // Total del proyecto.
  const acumTotal = prom(actsTecnicas.map(fis.pct));
  poner(ws, r, 1, "Total del proyecto*", TOTAL);
  ponerPct(
    ws,
    r,
    2,
    conFisicoTrimestre ? Math.min(100, num(tarjetaEntidad?.pct_fisico)) : null,
    TOTAL,
  );
  ponerPct(ws, r, 3, acumTotal, TOTAL);
  ponerSemaforo(ws, r, 4, acumTotal, TOTAL);
  filaFin(r, tot, TOTAL);
  ws.getRow(r).height = 20;

  r += 2;
  for (const t of [
    "*El total del proyecto para la ejecución física se calcula con el promedio del porcentaje de avance de las actividades del proyecto/iniciativa. Para la ejecución financiera se calcula en base a la sumatoria del presupuesto planificado o ejecutado, según corresponda.",
    "R0 corresponde a los gastos operativos de la iniciativa: suma al avance financiero y no tiene avance técnico, por eso no aparece en el avance a nivel de producto.",
    `El comprometido, el saldo y la proyección se muestran a la fecha de descarga (${d.hoy}); el ejecutado acumulado, al cierre del trimestre.`,
  ]) {
    nota(ws, r, t, N);
    r++;
  }

  // Fila 209: leyenda del semáforo, con los cortes y colores de lib/semaforo.
  r++;
  rango(ws, r, 1, r, 3, "Leyenda del semáforo", { ...CAB, alin: "left" });
  ws.getRow(r).height = 20;
  r++;
  for (const c of ["rojo", "amarillo", "verde"] as ColorAvance[]) {
    const s = semaforo(c)!;
    poner(ws, r, 1, s.texto, { negrita: true, fondo: s.fondo, color: s.letra, alin: "center" });
    rango(ws, r, 2, r, 3, LEYENDA_SEMAFORO[c], { vert: "middle" });
    ws.getRow(r).height = 18;
    r++;
  }
}

// Hoja 2 · Avance por producto
function hojaProductos(wb: ExcelJSTipos.Workbook, d: Datos) {
  // Fila 210: sin la columna "Avance de meta física en el trimestre".
  const ANCHOS = [24, 44, 36, 36, 30, 56, 16, 14, 12, 18, 18, 14];
  const N = ANCHOS.length;
  const ws = nuevaHoja(wb, "Avance por producto", ANCHOS, { x: 0, y: 2 });
  titulo(ws, 1, "2. AVANCE A NIVEL DE PRODUCTO", N, 12);
  cabecera(ws, 2, [
    "Producto",
    "Cumplimiento del producto y contribución al resultado",
    "Dificultades o cuellos de botella",
    "Medidas adoptadas",
    "Actividad",
    "Lo reportado en los mensuales",
    "Meta física",
    "Avance de meta física acumulado",
    "% de avance de meta física",
    "Presupuesto planificado PPTO SECO (vigente, USD)",
    "Avance de ejecución (USD)",
    "% de avance de ejecución presupuestal",
  ]);

  const fis = indiceFisico(d);
  const resPorId = new Map(d.resultados.map((x) => [x.id, x]));
  const prodPorId = new Map(d.productos.map((p) => [p.id, p]));
  const narr = new Map(d.narrativas.map((n) => [n.producto_id, n]));

  // Financiero por actividad (SECO): clave producto|actividad, como la pantalla.
  const finAct = new Map<string, { vig: number; avance: number }>();
  for (const a of d.avances) {
    if (a.nivel !== "actividad") continue;
    const k = `${cod(a.producto)}|${cod(a.actividad)}`;
    const f = finAct.get(k) ?? { vig: 0, avance: 0 };
    f.vig += num(a.ppto_vigente_usd);
    f.avance += num(a.avance_acumulado_usd);
    finAct.set(k, f);
  }

  // Texto de los mensuales por actividad (solo meses con mensual enviado u observado).
  const mesesConTexto = d.meses.filter((m) =>
    MENSUAL_CON_TEXTO.has(
      d.cabeceras.find((c) => c.tipo_reporte === "mensual" && c.periodo === m)?.estado ?? "",
    ),
  );
  const reportado = (actId: string) => {
    const lineas = mesesConTexto.flatMap((m) => {
      const t = cod(
        d.avancesMes.find((x) => x.actividad_id === actId && x.periodo === m)?.descripcion_avance,
      );
      return t ? [`${MESES_CORTOS[indiceMes(m)]}: ${t}`] : [];
    });
    return lineas.length ? lineas.join("\n") : "Sin reporte en el trimestre";
  };

  // Productos del trimestre: los de la pantalla (v_trimestral_insumo_producto), sin operativos.
  const productos = Array.from(new Set(d.insumo.map((i) => i.producto_id)))
    .map((id) => (id ? prodPorId.get(id) : undefined))
    .filter((p): p is Producto => !!p)
    .filter(
      (p) =>
        !esCodigoOperativo(p.codigo) && !esCodigoOperativo(resPorId.get(p.resultado_id)?.codigo),
    )
    .sort((a, b) => cmpCod(a.codigo, b.codigo));
  const resultados = d.resultados
    .filter((x) => productos.some((p) => p.resultado_id === x.id))
    .sort((a, b) => cmpCod(a.codigo, b.codigo));

  let r = 3;
  if (!productos.length) {
    rango(ws, r, 1, r, N, "No hay productos en el informe de este trimestre", {});
    r++;
  }
  for (const res of resultados) {
    const n = Number(cod(res.codigo).replace(/\D/g, ""));
    const etiqueta = `${cod(res.codigo)} · Resultado intermedio${n ? ` ${n}` : ""}: ${cod(res.descripcion)}`;
    rango(ws, r, 1, r, N, etiqueta, { ...TOTAL, vert: "middle" });
    ws.getRow(r).height = altoFila([[etiqueta, ANCHOS.reduce((s, a) => s + a, 0)]]);
    r++;

    for (const p of productos.filter((x) => x.resultado_id === res.id)) {
      const acts = d.actividades
        .filter(
          (a) =>
            a.producto_id === p.id && a.requiere_reporte_tecnico && !esCodigoOperativo(a.codigo),
        )
        .sort((a, b) => cmpCod(a.codigo, b.codigo));
      const nr = narr.get(p.id);
      const oportunidades = cod(nr?.oportunidades);
      const cumplimiento =
        [cod(nr?.logros), oportunidades ? `Oportunidades identificadas: ${oportunidades}` : ""]
          .filter(Boolean)
          .join("\n\n") || GUION;
      const celdasProducto: Valor[] = [
        codigoYDesc(cod(p.codigo), p.descripcion),
        cumplimiento,
        txt(nr?.dificultades),
        txt(nr?.medidas_correctivas),
      ];
      const nFilas = Math.max(1, acts.length);
      const ini = r;
      celdasProducto.forEach((v, i) => rango(ws, ini, i + 1, ini + nFilas - 1, i + 1, v));
      // Alto que piden las celdas combinadas del producto, repartido entre sus filas.
      const lineasProducto = Math.max(
        ...celdasProducto.map((v, i) => lineasDe(textoDe(v), ANCHOS[i]!)),
      );
      const minPorFila = Math.ceil(lineasProducto / nFilas);

      let sumVig = 0;
      let sumAvance = 0;
      const pcts: number[] = [];
      if (!acts.length) {
        for (let c = 5; c <= N; c++) poner(ws, r, c, GUION, { alin: "center" });
        ws.getRow(r).height = altoDeLineas(minPorFila);
        r++;
      }
      for (const a of acts) {
        const conMeta = fis.conMeta(a);
        const ult = fis.ultimo.get(a.id);
        const fin = finAct.get(`${cod(p.codigo)}|${cod(a.codigo)}`) ?? { vig: 0, avance: 0 };
        const etiquetaAct = codigoYDesc(cod(a.codigo), a.descripcion);
        const textoMeses = reportado(a.id);
        const meta = conMeta
          ? `${num(a.meta_total).toLocaleString("es-PE", { maximumFractionDigits: 2 })} ${cod(a.unidad_medida)}`.trim()
          : GUION;
        poner(ws, r, 5, etiquetaAct);
        poner(ws, r, 6, textoMeses);
        poner(ws, r, 7, meta);
        poner(ws, r, 8, num(ult?.acumulado), { fmt: FMT_NUM });
        ponerPct(ws, r, 9, conMeta ? fis.pct(a) : null);
        poner(ws, r, 10, r2(fin.vig), { fmt: FMT_USD });
        poner(ws, r, 11, r2(fin.avance), { fmt: FMT_USD });
        ponerPct(ws, r, 12, pctDe(fin.avance, fin.vig));
        if (conMeta) pcts.push(fis.pct(a));
        sumVig += fin.vig;
        sumAvance += fin.avance;
        ws.getRow(r).height = altoDeLineas(
          Math.max(
            minPorFila,
            lineasDe(textoDe(etiquetaAct), ANCHOS[4]!),
            lineasDe(textoMeses, ANCHOS[5]!),
          ),
        );
        r++;
      }

      rango(ws, r, 1, r, 8, `Avance del producto ${cod(p.codigo)}`, PRODUCTO);
      ponerPct(ws, r, 9, prom(pcts), PRODUCTO);
      poner(ws, r, 10, r2(sumVig), { ...PRODUCTO, fmt: FMT_USD });
      poner(ws, r, 11, r2(sumAvance), { ...PRODUCTO, fmt: FMT_USD });
      ponerPct(ws, r, 12, pctDe(sumAvance, sumVig), PRODUCTO);
      ws.getRow(r).height = 20;
      r++;
    }
  }

  nota(
    ws,
    r + 1,
    "Avance de ejecución = ejecutado + comprometido, como en la plataforma, a la fecha de descarga. Avance del producto: el físico es el promedio de sus actividades (cada una hasta 100%) y el financiero es la suma de sus actividades.",
    N,
  );
}

// Hoja 3 · Productos de conocimiento
function hojaConocimiento(wb: ExcelJSTipos.Workbook, d: Datos) {
  const ANCHOS = [20, 34, 16, 44, 26, 24, 24, 16, 15, 34, 22];
  const N = ANCHOS.length;
  const ws = nuevaHoja(wb, "Productos de conocimiento", ANCHOS, { x: 0, y: 3 });
  titulo(ws, 1, "3. PRODUCTOS DE CONOCIMIENTO, COBERTURA E INNOVACIONES", N, 12);
  titulo(ws, 2, "Productos de conocimiento del trimestre", N, 11);
  cabecera(ws, 3, [
    "Clasificación",
    "Nombre del producto",
    "Cód. producto / actividad",
    "Resumen breve (máx. 300 caracteres)",
    "Contribución principal",
    "Público destinatario",
    "Autoría / coautoría",
    "Estado",
    "Fecha de culminación",
    "Enlace",
    "¿Se prevé su publicación? (canal)",
  ]);
  const actPorId = new Map(d.actividades.map((a) => [a.id, a]));
  const prodPorId = new Map(d.productos.map((p) => [p.id, p]));
  const codigoDe = (pc: Conocimiento) => {
    const a = actPorId.get(pc.actividad_id);
    return [cod(a ? prodPorId.get(a.producto_id)?.codigo : ""), cod(a?.codigo)]
      .filter(Boolean)
      .join(" · ");
  };
  const filas = d.conocimiento
    .map((pc) => ({ pc, codigo: codigoDe(pc) }))
    .sort((a, b) => cmpCod(a.codigo, b.codigo) || cmpCod(cod(a.pc.nombre), cod(b.pc.nombre)));
  let r = 4;
  if (!filas.length) {
    rango(ws, r, 1, r, N, "No se registraron productos de conocimiento en el trimestre", {});
    return;
  }
  for (const { pc, codigo } of filas) {
    const canal = cod(pc.canal_publicacion);
    const publicacion =
      pc.publicable === true
        ? canal
          ? `Sí · ${canal}`
          : "Sí"
        : pc.publicable === false
          ? "No"
          : GUION;
    const v = [
      txt(pc.clasificacion),
      txt(pc.nombre),
      codigo || GUION,
      txt(pc.resumen_breve),
      txt(pc.contribucion_principal),
      txt(pc.publico_destinatario),
      txt(pc.autoria),
      txt(pc.estado),
      pc.fecha_culminacion ? formatFechaNumerica(pc.fecha_culminacion) : GUION,
      txt(pc.url),
      publicacion,
    ];
    v.forEach((x, i) => poner(ws, r, i + 1, x));
    ws.getRow(r).height = altoFila(v.map((x, i) => [x, ANCHOS[i]!]));
    r++;
  }
}

// Tabla simple: encabezado, filas y (opcional) fila Total. Devuelve la fila siguiente.
function tabla(
  ws: Hoja,
  r: number,
  cab: string[],
  filas: Array<Array<string | number>>,
  o: { total?: Array<string | number>; fmts?: Array<string | undefined>; vacio: string },
): number {
  cabecera(ws, r, cab);
  r++;
  if (!filas.length) {
    rango(ws, r, 1, r, cab.length, o.vacio, {});
    return r + 2;
  }
  const escribir = (v: Array<string | number>, base: Opc) => {
    v.forEach((x, i) =>
      poner(ws, r, i + 1, x, { ...base, fmt: typeof x === "number" ? o.fmts?.[i] : undefined }),
    );
    ws.getRow(r).height = altoFila(v.map((x, i) => [String(x), ws.getColumn(i + 1).width ?? 12]));
    r++;
  };
  filas.forEach((f) => escribir(f, {}));
  if (o.total) escribir(o.total, TOTAL);
  return r + 1;
}

const SIN_REGISTROS = "Sin registros en el trimestre";

/** Líneas de un bloque con su región y categoría, en el orden de la plataforma. */
function lineasDeBloque(d: Datos, bloque: string) {
  const reg = new Map(d.regiones.map((x) => [x.id, x]));
  const cat = new Map(d.categorias.map((x) => [x.id, x]));
  return d.lineas
    .filter((l) => l.bloque === bloque)
    .map((l) => ({ l, region: reg.get(l.region_id), categoria: cat.get(l.categoria_id) }))
    .sort(
      (a, b) =>
        num(a.region?.orden) - num(b.region?.orden) ||
        cmpCod(a.region?.nombre ?? "", b.region?.nombre ?? "") ||
        num(a.categoria?.orden) - num(b.categoria?.orden) ||
        cmpCod(a.l.otro_especificar ?? "", b.l.otro_especificar ?? ""),
    );
}

// Hoja 4 · Cobertura (resumen tipo × región)
function hojaCobertura(wb: ExcelJSTipos.Workbook, d: Datos) {
  const ws = nuevaHoja(wb, "Cobertura", [40, ...Array(40).fill(14)]);
  titulo(ws, 1, "Cobertura del trimestre", 6, 12);
  const cab = d.cabCobertura;
  const pendiente = cab?.beneficiarios_directos == null;
  let r = 3;
  poner(ws, r, 1, "N° de beneficiarios directos", CAB);
  rango(ws, r, 2, r, 3, "N° de beneficiarios indirectos (directos × 4)", CAB);
  rango(ws, r, 4, r, 7, "Regiones de la entidad", CAB);
  ws.getRow(r).height = 34;
  r++;
  poner(ws, r, 1, pendiente ? "Pendiente del Programa" : num(cab?.beneficiarios_directos), {
    fmt: FMT_ENT,
    alin: "left",
  });
  rango(ws, r, 2, r, 3, pendiente ? "Pendiente del Programa" : num(cab?.beneficiarios_indirectos), {
    fmt: FMT_ENT,
    alin: "left",
  });
  rango(ws, r, 4, r, 7, txt(cab?.regiones));
  ws.getRow(r).height = altoFila([[txt(cab?.regiones), 56]]);
  r += 2;

  const unaRegion = num(cab?.n_regiones) <= 1;

  /** Cuadro tipo × región de un bloque. `campos`: columnas bajo cada región. */
  const cuadro = (
    tituloBloque: string,
    bloque: string,
    etiquetaTipo: string,
    campos: Array<{ t: string; v: (l: Linea) => number; fmt: string }>,
    extra?: (ls: Linea[], c: Categoria) => string | null,
  ) => {
    titulo(ws, r, tituloBloque, 6, 11);
    r++;
    const ls = lineasDeBloque(d, bloque);
    if (!ls.length) {
      rango(ws, r, 1, r, 3, SIN_REGISTROS, {});
      r += 2;
      return;
    }
    const regiones = unaRegion
      ? []
      : Array.from(
          new Map(ls.filter((x) => x.region).map((x) => [x.region!.id, x.region!])).values(),
        );
    const cats = Array.from(
      new Map(ls.filter((x) => x.categoria).map((x) => [x.categoria!.id, x.categoria!])).values(),
    ).sort((a, b) => num(a.orden) - num(b.orden));
    const grupos: Array<{ nombre: string; id: string | null }> = [
      ...regiones.map((x) => ({ nombre: x.nombre, id: x.id as string | null })),
      { nombre: "Total", id: null },
    ];
    const k = campos.length;
    // Encabezado: región (combinada sobre sus columnas) y, si hay varias, sus subcolumnas.
    const dosNiveles = k > 1;
    rango(ws, r, 1, dosNiveles ? r + 1 : r, 1, etiquetaTipo, CAB);
    grupos.forEach((g, gi) => {
      const c1 = 2 + gi * k;
      rango(ws, r, c1, r, c1 + k - 1, g.nombre, CAB);
      if (dosNiveles) campos.forEach((cm, i) => poner(ws, r + 1, c1 + i, cm.t, CAB));
    });
    ws.getRow(r).height = 20;
    r += dosNiveles ? 2 : 1;

    const fila = (
      etiqueta: string,
      de: (l: Linea, c?: Categoria) => boolean,
      c: Categoria | null,
      o: Opc,
    ) => {
      poner(ws, r, 1, etiqueta, o);
      let alto = 1;
      grupos.forEach((g, gi) => {
        const sel = ls
          .filter((x) => (g.id === null || x.l.region_id === g.id) && de(x.l))
          .map((x) => x.l);
        campos.forEach((cm, i) => {
          const suma = sel.reduce((s, l) => s + cm.v(l), 0);
          const nota2 = c && extra ? extra(sel, c) : null;
          if (nota2) {
            poner(
              ws,
              r,
              2 + gi * k + i,
              `${suma.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n${nota2}`,
              { ...o, alin: "right" },
            );
            alto = 2;
          } else poner(ws, r, 2 + gi * k + i, suma, { ...o, fmt: cm.fmt });
        });
      });
      ws.getRow(r).height = Math.max(altoFila([[etiqueta, 40]]), altoDeLineas(alto));
      r++;
    };
    for (const c of cats) fila(c.nombre, (l) => l.categoria_id === c.id, c, {});
    fila("Total", () => true, null, TOTAL);
    r++;
  };

  cuadro("Personas", "personas", "Tipo de persona", [
    { t: "H benef.", v: (l) => num(l.hombres), fmt: FMT_ENT },
    { t: "M benef.", v: (l) => num(l.mujeres), fmt: FMT_ENT },
    { t: "H capac.", v: (l) => num(l.hombres_capacitados), fmt: FMT_ENT },
    { t: "M capac.", v: (l) => num(l.mujeres_capacitadas), fmt: FMT_ENT },
  ]);
  cuadro("Organizaciones", "organizaciones", "Tipo de organización", [
    { t: "Cantidad", v: (l) => num(l.cantidad), fmt: FMT_ENT },
  ]);
  cuadro(
    "Superficie intervenida (área en ha)",
    "superficie",
    "Tipo de superficie",
    [{ t: "Área (ha)", v: (l) => num(l.hectareas), fmt: FMT_USD }],
    (ls, c) =>
      c.pide_parcelas
        ? `${ls.reduce((s, l) => s + num(l.parcelas), 0).toLocaleString("es-PE")} parcelas`
        : null,
  );
}

function filasInnovacion(d: Datos): Array<Array<string | number>> {
  return [...d.innovaciones]
    .sort((a, b) => cmpCod(a.grupo ?? "", b.grupo ?? "") || num(a.orden) - num(b.orden))
    .map((i) => [
      txt(i.grupo),
      txt(i.tipo_innovacion),
      txt(i.otro_especificar),
      i.cantidad == null ? GUION : num(i.cantidad),
      txt(i.estado),
      txt(i.detalle),
    ]);
}
const CAB_INNOVACION = [
  "Grupo",
  "Tipo",
  "Especificar (si es Otros)",
  "Cantidad",
  "Estado",
  "Descripción",
];

// Hoja 5 · Cobertura detalle e innovaciones
function hojaDetalle(wb: ExcelJSTipos.Workbook, d: Datos) {
  const ws = nuevaHoja(wb, "Cobertura detalle e innovación", [22, 34, 26, 16, 16, 44, 16, 16, 44]);
  let r = 1;
  titulo(ws, r, "Detalle de cobertura del trimestre", 9, 12);

  r = 3;
  titulo(ws, r, "Personas", 9, 11);
  const per = lineasDeBloque(d, "personas");
  const sumP = (f: (l: Linea) => number) => per.reduce((s, x) => s + f(x.l), 0);
  r = tabla(
    ws,
    r + 1,
    [
      "Región",
      "Tipo de persona",
      "Hombres beneficiados",
      "Hombres capacitados",
      "Mujeres beneficiadas",
      "Mujeres capacitadas",
      "Personas beneficiadas (H+M)",
      "Personas capacitadas (H+M)",
      "Temas de capacitación",
    ],
    per.map(({ l, region, categoria }) => [
      txt(region?.nombre),
      txt(categoria?.nombre),
      num(l.hombres),
      num(l.hombres_capacitados),
      num(l.mujeres),
      num(l.mujeres_capacitadas),
      num(l.hombres) + num(l.mujeres),
      num(l.hombres_capacitados) + num(l.mujeres_capacitadas),
      txt(l.temas_capacitacion),
    ]),
    {
      vacio: SIN_REGISTROS,
      fmts: Array(9).fill(FMT_ENT),
      total: [
        "Total",
        "",
        sumP((l) => num(l.hombres)),
        sumP((l) => num(l.hombres_capacitados)),
        sumP((l) => num(l.mujeres)),
        sumP((l) => num(l.mujeres_capacitadas)),
        sumP((l) => num(l.hombres) + num(l.mujeres)),
        sumP((l) => num(l.hombres_capacitados) + num(l.mujeres_capacitadas)),
        "",
      ],
    },
  );

  titulo(ws, r, "Organizaciones", 9, 11);
  const org = lineasDeBloque(d, "organizaciones");
  r = tabla(
    ws,
    r + 1,
    ["Región", "Tipo de organización", "Cantidad"],
    org.map(({ l, region, categoria }) => [
      txt(region?.nombre),
      txt(categoria?.nombre),
      num(l.cantidad),
    ]),
    {
      vacio: SIN_REGISTROS,
      fmts: Array(3).fill(FMT_ENT),
      total: ["Total", "", org.reduce((s, x) => s + num(x.l.cantidad), 0)],
    },
  );

  titulo(ws, r, "Superficie intervenida", 9, 11);
  const sup = lineasDeBloque(d, "superficie");
  r = tabla(
    ws,
    r + 1,
    [
      "Región",
      "Tipo de superficie",
      "Especificar",
      "N° de parcelas",
      "Área (ha)",
      "Práctica promovida por el proyecto/iniciativa",
    ],
    sup.map(({ l, region, categoria }) => [
      txt(region?.nombre),
      txt(categoria?.nombre),
      txt(l.otro_especificar),
      categoria?.pide_parcelas ? num(l.parcelas) : GUION,
      num(l.hectareas),
      txt(l.practica),
    ]),
    {
      vacio: SIN_REGISTROS,
      fmts: [undefined, undefined, undefined, FMT_ENT, FMT_USD, undefined],
      total: [
        "Total",
        "",
        "",
        sup.reduce((s, x) => s + num(x.l.parcelas), 0),
        sup.reduce((s, x) => s + num(x.l.hectareas), 0),
        "",
      ],
    },
  );

  titulo(ws, r, "Innovaciones y transferencia tecnológica", 9, 12);
  tabla(ws, r + 1, CAB_INNOVACION, filasInnovacion(d), {
    vacio: SIN_REGISTROS,
    fmts: Array(6).fill(FMT_NUM),
  });
}

// Trimestres con el formato anterior: una sola hoja con lo registrado tal cual.
function hojaFormatoAnterior(wb: ExcelJSTipos.Workbook, d: Datos) {
  const ws = nuevaHoja(wb, "Cobertura e innovaciones", [30, 34, 26, 16, 20, 50]);
  titulo(ws, 1, "Registrado antes del cambio de formato", 6, 12);
  let r = 3;
  titulo(ws, r, "Cobertura", 6, 11);
  r = tabla(
    ws,
    r + 1,
    ["Tipo de cobertura", "Cantidad", "Unidad", "Detalle"],
    d.coberturaAnterior.map((c) => [
      txt(c.tipo_cobertura),
      c.cantidad == null ? GUION : num(c.cantidad),
      txt(c.unidad),
      txt(c.detalle),
    ]),
    { vacio: SIN_REGISTROS, fmts: Array(4).fill(FMT_NUM) },
  );
  titulo(ws, r, "Innovaciones y transferencia tecnológica", 6, 11);
  tabla(ws, r + 1, CAB_INNOVACION, filasInnovacion(d), {
    vacio: SIN_REGISTROS,
    fmts: Array(6).fill(FMT_NUM),
  });
}

// ─── Entrada ────────────────────────────────────────────────────────────────
export function nombreArchivoInformeTecnico(entidad: string, periodo: string): string {
  const limpio = entidad
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `Informe_trimestral_tecnico_${limpio || "entidad"}_${periodo}.xlsx`;
}

/** Arma el .xlsx del informe trimestral técnico de la entidad. */
export async function armarInformeTrimestralTecnico(
  p: ParamsInformeTecnico,
): Promise<{ bytes: Uint8Array; entidad: string }> {
  const [d, ExcelJS] = await Promise.all([leerDatos(p), cargarExcelJS()]);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Plataforma de monitoreo";
  wb.created = new Date();
  hojaInforme(wb, d);
  hojaProductos(wb, d);
  hojaConocimiento(wb, d);
  if (d.esNuevo) {
    hojaCobertura(wb, d);
    hojaDetalle(wb, d);
  } else hojaFormatoAnterior(wb, d);
  demoExcelJS(wb);
  const buffer = await wb.xlsx.writeBuffer();
  return {
    bytes: ordenarSheetPr(new Uint8Array(buffer as ArrayBuffer)),
    entidad: cod(d.entidad.nombre_informe) || d.entidad.nombre,
  };
}

/** Arma y descarga el informe (una descarga por llamada). */
export async function descargarInformeTrimestralTecnico(p: ParamsInformeTecnico): Promise<void> {
  const { bytes, entidad } = await armarInformeTrimestralTecnico(p);
  bajarXlsx(bytes, nombreArchivoInformeTecnico(entidad, p.periodo));
}
