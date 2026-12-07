import { supabase } from "@/integrations/supabase/client";
import type { ExcelSheet } from "@/lib/export";
import type { Row as AvanceRow } from "@/lib/avance-arbol";
import { armarHojasAvance } from "@/lib/avance-excel";
import {
  cargarContextoDetalle,
  filasGuia,
  letra,
  prepararDetalleFinanciero,
  type Col,
  type ContextoDetalle,
  type Fila,
  type MecanismoDetalle,
  type PartidaDetalle,
} from "@/lib/detalle-financiero";
import {
  bajarXlsx,
  escribirLibro,
  PESTANA,
  type Celda,
  type FilaModelo,
  type HojaModelo,
} from "@/lib/informe-financiero-excel";
import { etiquetaTrimestre, fetchMetaTrimestral, sumarMeta } from "@/lib/meta-trimestral";
import { claveLinea, ejecutadoPosterior, type LineaPosterior } from "@/lib/ejecutado-posterior";
import { colorAvance } from "@/lib/semaforo";

// Informe financiero trimestral: UN Excel por entidad y trimestre, con el
// armado que Administración hizo a mano sobre nuestras descargas para
// una entidad, jul-set 2026 y pidió que saliera así de la plataforma
// (claude/NOTA_Excel_informe_trimestral_2026-10-26.md). Hojas:
//   Resumen           fichas por partida (vigente, ejecutado, comprometido,
//                     avance, saldo, %) con fila Total, y la meta del trimestre.
//   Avance SECO/CM/CNM las mismas hojas del Excel de Avance de ejecución
//                     (lib/avance-excel), con títulos y el Ejecutado partido en
//                     "al cierre del trimestre anterior" + "en el trimestre" +
//                     "acumulado". "En el trimestre" = suma de los comprobantes
//                     del trimestre que traen las hojas de Detalle (misma fuente).
//   Detalle SECO/CM/CNM las columnas vigentes del detalle financiero por
//                     partida (lib/detalle-financiero), agrupadas por resultado,
//                     producto, actividad y tipo de gasto / recurso, con una fila
//                     TOTAL arriba de cada bloque y una columna "Observaciones"
//                     vacía para la revisión.
//   Consolidado SECO  comprobantes SECO del trimestre por Resultado > Actividad
//                     (tabla fija; reemplaza la tabla dinámica de Administración).
//   Comprobantes en USD (solo Mec B) cada comprobante en dólares con su
//                     diferencial cambiario, por tipo de comprobante.
//   Guía SECO/CM/CNM  guía de columnas de cada detalle.
// Mec A: mismas hojas sin "Comprobantes en USD" (no hay diferencial de TC).
//
// Formato (kickoff FE 2026-11-22, prototipo sobre una entidad 2026-Q3 que Administración dio
// conforme el 20-nov sin ajustes): colores por nivel, semáforo, bordes,
// paneles fijos, niveles plegables e impresión. Se escribe con ExcelJS
// (lib/informe-financiero-excel, import dinámico al descargar). Los datos y las
// columnas no cambian: solo el orden de las filas del Detalle, sus filas TOTAL
// y el ítem, que en este informe se renumera 1, 2, 3… en el orden agrupado.
//
// Corte del trimestre (kickoff FE 2026-11-25): las vistas de avance suman todo
// lo registrado a hoy; al ejecutado acumulado se le resta lo de periodos
// posteriores al trimestre (lib/ejecutado-posterior, misma regla que
// v_linea_saldo) y con eso se recalculan avance, saldo, % y semáforo. El
// comprometido queda a hoy (no hay vista de compromisos con periodo).
//
// Solo lee vistas y tablas existentes: entidades, v_avance_ejecucion y las
// vistas que ya usan Avance de ejecución, el detalle financiero y la meta
// trimestral. Sin objetos nuevos en BD.
//
// FRENO conocido: el nombre interno de la iniciativa ("Bean to bar" para
// una entidad) no existe en BD; la cabecera lleva entidad y cadena de valor.

export type ParamsInforme = {
  entidadId: string;
  entidadNombre?: string;
  mecanismo: MecanismoDetalle;
  periodo: string;
  ctx?: ContextoDetalle;
};

// ─── Trimestre ──────────────────────────────────────────────────────────────
const MESES_LARGO = [
  ["ENERO", "MARZO"],
  ["ABRIL", "JUNIO"],
  ["JULIO", "SETIEMBRE"],
  ["OCTUBRE", "DICIEMBRE"],
];

function datosTrimestre(periodo: string) {
  const m = /^(\d{4})-Q([1-4])$/.exec(periodo);
  const anio = m ? Number(m[1]) : NaN;
  const q = m ? Number(m[2]) : NaN;
  if (!m) {
    return { largo: periodo, corto: periodo, cierreAnterior: "trimestre anterior" };
  }
  const [mIni, mFin] = MESES_LARGO[q - 1]!;
  // Último día del trimestre anterior (día/mes/año).
  const finAnterior = new Date(Date.UTC(anio, (q - 1) * 3, 0));
  const dd = String(finAnterior.getUTCDate()).padStart(2, "0");
  const mm = String(finAnterior.getUTCMonth() + 1).padStart(2, "0");
  return {
    largo: `${mIni} - ${mFin} ${anio}`,
    corto: etiquetaTrimestre(periodo),
    cierreAnterior: `${dd}/${mm}/${finAnterior.getUTCFullYear()}`,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const num = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));
const esNum = (v: unknown): v is number => typeof v === "number" && !Number.isNaN(v);
const txt = (v: unknown) => (v == null ? "" : String(v).trim());

function fechaHoyLima(): string {
  const p = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date());
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${v("day")}/${v("month")}/${v("year")}`;
}

// ─── Formatos y anchos (kickoff §3.4) ───────────────────────────────────────
const FMT = {
  monto: "#,##0.00",
  pct: "0.0",
  tc: "0.000",
  costoUnitario: "#,##0.0000",
  cantidad: "#,##0.##",
} as const;

function formatoCol(c: Col, titulo: string): string | undefined {
  if (titulo.startsWith("Costo unitario")) return FMT.costoUnitario;
  return c.formato ? FMT[c.formato] : undefined;
}

const ANCHO_10 = new Set([
  "Código",
  "Ítem",
  "Fuente",
  "Resultado",
  "Producto",
  "Actividad",
  "Período",
]);
const ANCHO_30 = new Set(["Proveedor", "Socio", "Cargo", "Unidad", "Observaciones", "Registro"]);
const ANCHO_24 = new Set(["Tipo de gasto", "Recurso", "Tipo de comprobante"]);

/** Ancho de columna por su encabezado. */
function ancho(titulo: string): number {
  if (titulo === "Nivel") return 12;
  if (ANCHO_10.has(titulo)) return 10;
  if (titulo === "Concepto" || titulo === "Partida") return 50;
  if (titulo.startsWith("Descripción")) return 45;
  if (ANCHO_30.has(titulo) || titulo.startsWith("Nombre") || titulo.startsWith("Motivo")) return 30;
  if (ANCHO_24.has(titulo)) return 24;
  if (titulo.startsWith("URL")) return 28;
  return 15;
}

/** Columnas centradas del Detalle y de Comprobantes en USD. */
const centradas = (cab: string[]) =>
  cab
    .map((h, i) =>
      ANCHO_10.has(h) && h !== "Código"
        ? i
        : h.startsWith("Moneda") || h.startsWith("Exonerado") || h === "N° de remesa"
          ? i
          : -1,
    )
    .filter((i) => i >= 0);

/** Columnas que suman en las filas TOTAL del Detalle. */
const PREFIJOS_SUMA = ["Subtotal", "IGV", "Total del", "Diferencial", "Salida real"];
const sumables = (cab: string[]) =>
  cab.map((h, i) => (PREFIJOS_SUMA.some((p) => h.startsWith(p)) ? i : -1)).filter((i) => i >= 0);

// ─── Avance por partida con el ejecutado partido ────────────────────────────
type FilaAvance = Record<string, unknown>;

// Claves de enlace entre una fila de avance y los comprobantes del trimestre.
function claveAvance(f: FilaAvance): string | null {
  const nivel = String(f.nivel ?? "");
  const act = String(f.codigo ?? "");
  if (nivel === "Actividad") return `A|${act}`;
  if (nivel === "Socio") return `S|${act}|${String(f.socio ?? "")}|${String(f._tipoCod ?? "")}`;
  if (nivel === "Resultado" || nivel === "Producto" || nivel === "TOTAL") return null;
  // Recurso / Tipo de gasto (SECO).
  return `R|${act}|${String(f._tipoCod ?? "")}`;
}

/** Suma por clave de los comprobantes del trimestre de una partida (en USD). */
function sumasTrimestre(filas: Fila[], partida: PartidaDetalle): Map<string, number> {
  const m = new Map<string, number>();
  const add = (k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const f of filas) {
    const usd = num(f.gasto_neto_usd) ?? num(f.gasto_usd) ?? 0;
    const act = String(f._act ?? "");
    const tipo = String(f.tipo_gasto ?? "");
    add(`A|${act}`, usd);
    if (partida === "SECO") add(`R|${act}|${tipo}`, usd);
    else add(`S|${act}|${String(f._socio ?? "")}|${tipo}`, usd);
  }
  return m;
}

/** Estilo y nivel de agrupación de una fila por su columna Nivel. */
function nivelFila(nivel: string): Pick<FilaModelo, "estilo" | "nivel"> {
  switch (nivel) {
    case "Resultado":
      return { estilo: "res", nivel: 0 };
    case "Producto":
      return { estilo: "prod", nivel: 1 };
    case "Actividad":
      return { estilo: "act", nivel: 2 };
    case "TOTAL":
      return { estilo: "total", nivel: 0 };
    default:
      return { estilo: "plano", nivel: 3 };
  }
}

function hojaAvanceInforme(
  hoja: ExcelSheet,
  partida: PartidaDetalle,
  detalle: Fila[],
  trimestre: ReturnType<typeof datosTrimestre>,
  titulos: string[],
  posterior: Map<string, number>,
): { modelo: HojaModelo; total: FilaAvance | undefined; sinRestar: string[] } {
  const sumas = sumasTrimestre(detalle, partida);
  const filas: FilaAvance[] = hoja.rows.map((r) => ({ ...r }));
  // Lo registrado en periodos posteriores al trimestre no es del informe
  // (kickoff FE 25-nov-2026): se resta del ejecutado acumulado de las vistas.
  const sinRestar = quitarPosterior(filas, posterior);
  // Actividad, recurso y socio: lo registrado en el trimestre; el "anterior"
  // es acumulado menos trimestre.
  for (const f of filas) {
    const k = claveAvance(f);
    if (!k) continue;
    const trim = r2(sumas.get(k) ?? 0);
    f.ejec_trim = trim;
    f.ejec_ant = esNum(f.ejecutado) ? r2(f.ejecutado - trim) : "";
  }
  // Producto = suma de sus actividades; Resultado = suma de sus productos;
  // TOTAL = suma de resultados (mismo orden de filas que la hoja de Avance:
  // cada actividad cuelga del último Producto y del último Resultado vistos).
  const acum = new Map<FilaAvance, number>();
  let resActual: FilaAvance | undefined;
  let prodActual: FilaAvance | undefined;
  let totalTrim = 0;
  for (const f of filas) {
    const n = String(f.nivel);
    if (n === "Resultado") {
      resActual = f;
      prodActual = undefined;
      acum.set(f, 0);
    } else if (n === "Producto") {
      prodActual = f;
      acum.set(f, 0);
    } else if (n === "Actividad") {
      const t = Number(f.ejec_trim ?? 0);
      if (resActual) acum.set(resActual, (acum.get(resActual) ?? 0) + t);
      if (prodActual) acum.set(prodActual, (acum.get(prodActual) ?? 0) + t);
      totalTrim += t;
    }
  }
  for (const [f, t] of acum) {
    f.ejec_trim = r2(t);
    f.ejec_ant = esNum(f.ejecutado) ? r2(f.ejecutado - t) : "";
  }
  const total = filas.find((f) => f.nivel === "TOTAL");
  if (total) {
    total.ejec_trim = r2(totalTrim);
    total.ejec_ant = esNum(total.ejecutado) ? r2(total.ejecutado - totalTrim) : "";
  }

  const columnas: ExcelSheet["columns"] = [];
  for (const c of hoja.columns) {
    if (c.key === "ejecutado") {
      columnas.push(
        { header: `Ejecutado al ${trimestre.cierreAnterior} (USD)`, key: "ejec_ant", width: 18 },
        { header: `Ejecutado ${trimestre.corto} (USD)`, key: "ejec_trim", width: 18 },
        { header: "Ejecutado acumulado (USD)", key: "ejecutado", width: 18 },
      );
    } else columnas.push(c);
  }
  const MONTOS = new Set([
    "planificado",
    "vigente",
    "ejec_ant",
    "ejec_trim",
    "ejecutado",
    "comprometido",
    "avance",
    "saldo",
  ]);
  const PCTS = new Set(["pct_ejec", "pct_avance", "pct_fisico"]);
  const cabecera = columnas.map((c) => c.header);
  const iConcepto = columnas.findIndex((c) => c.key === "concepto");
  const iTipo = columnas.findIndex((c) => c.key === "tipo");
  const modelo: HojaModelo = {
    nombre: `Avance ${partida}`,
    pestana: PESTANA.avance,
    titulos,
    cabecera,
    altoCabecera: 45,
    filas: filas.map((f) => {
      const n = nivelFila(String(f.nivel ?? ""));
      return {
        v: columnas.map((c) => (f[c.key] as Celda) ?? ""),
        ...n,
        sangria: n.estilo === "total" ? 0 : n.nivel,
      };
    }),
    formatos: columnas.map((c) =>
      MONTOS.has(c.key) ? FMT.monto : PCTS.has(c.key) ? FMT.pct : undefined,
    ),
    anchos: cabecera.map(ancho),
    semaforos: cabecera.map((h, i) => (h.startsWith("Semáforo") ? i : -1)).filter((i) => i >= 0),
    colSangria: iConcepto >= 0 ? iConcepto : undefined,
    // Fijos: Nivel, Código, Concepto (y Socio en CM y CNM).
    congelar: { x: iTipo >= 0 ? iTipo : 3, y: 6 },
    niveles: 3,
  };
  return { modelo, total, sinRestar };
}

/**
 * Resta de cada fila el ejecutado de periodos posteriores al trimestre y
 * recalcula lo que depende de él: avance acumulado (= ejecutado +
 * comprometido; el comprometido queda como viene, a hoy), saldo (= vigente −
 * avance), % ejecutado, % avance acumulado y semáforo de ejecución.
 * `posterior`: monto por clave de línea (recurso SECO o socio CM/CNM). La
 * actividad resta lo de sus líneas; producto, resultado y TOTAL, lo de sus
 * actividades. Las filas sin nada posterior no se tocan. Devuelve las claves
 * que no encontraron su línea en la hoja (no se restaron).
 */
function quitarPosterior(filas: FilaAvance[], posterior: Map<string, number>): string[] {
  if (!posterior.size) return [];
  const usadas = new Set<string>();
  const porFila = new Map<FilaAvance, number>();
  const sumar = (f: FilaAvance | undefined, d: number) => {
    if (f) porFila.set(f, (porFila.get(f) ?? 0) + d);
  };
  let res: FilaAvance | undefined;
  let prod: FilaAvance | undefined;
  let act: FilaAvance | undefined;
  const total = filas.find((t) => t.nivel === "TOTAL");
  for (const f of filas) {
    const nivel = String(f.nivel ?? "");
    if (nivel === "Resultado") {
      res = f;
      prod = act = undefined;
    } else if (nivel === "Producto") {
      prod = f;
      act = undefined;
    } else if (nivel === "Actividad") act = f;
    else if (nivel !== "TOTAL" && nivel !== "Meta") {
      const k = claveAvance(f);
      if (!k || usadas.has(k) || !posterior.has(k)) continue;
      usadas.add(k);
      const d = posterior.get(k)!;
      for (const x of [f, act, prod, res, total]) sumar(x, d);
    }
  }
  const pct = (a: number, vig: number) => Math.round(Math.min(100, (a / vig) * 100) * 10) / 10;
  for (const [f, d] of porFila) {
    if (Math.round(d * 100) === 0) continue;
    if (esNum(f.ejecutado)) f.ejecutado = r2(f.ejecutado - d);
    if (esNum(f.avance)) f.avance = r2(f.avance - d);
    if (esNum(f.saldo)) f.saldo = r2(f.saldo + d);
    const vig = esNum(f.vigente) ? f.vigente : 0;
    if (vig > 0 && esNum(f.ejecutado)) {
      const p = pct(f.ejecutado, vig);
      f.pct_ejec = p;
      if (txt(f.sem_fin)) f.sem_fin = colorAvance((f.ejecutado / vig) * 100) ?? f.sem_fin;
      if (esNum(f.pct_avance) && esNum(f.avance)) f.pct_avance = pct(f.avance, vig);
    }
  }
  return Array.from(posterior.keys()).filter((k) => !usadas.has(k));
}

// ─── Orden del plan (hoja Avance de la misma partida) ───────────────────────
/** Posición de cada resultado, producto, actividad y tipo de gasto en el plan. */
export type OrdenPlan = Map<string, number>;

const clavePlan = (...partes: string[]) => partes.join("|");

/**
 * Orden del plan desde las filas de la hoja Avance (mismo orden del marco
 * lógico de la plataforma, empezando por R0): Resultado > Producto >
 * Actividad > Tipo de gasto / Recurso (en CM y CNM, el de las filas Socio).
 */
export function ordenDelPlan(filas: FilaAvance[]): OrdenPlan {
  const orden: OrdenPlan = new Map();
  let res = "";
  let prod = "";
  let act = "";
  const poner = (k: string) => {
    if (!orden.has(k)) orden.set(k, orden.size);
  };
  for (const f of filas) {
    const nivel = String(f.nivel ?? "");
    const cod = txt(f.codigo);
    if (nivel === "Resultado") {
      res = cod;
      prod = "";
      act = "";
      poner(clavePlan(res));
    } else if (nivel === "Producto") {
      prod = cod;
      act = "";
      poner(clavePlan(res, prod));
    } else if (nivel === "Actividad") {
      act = cod;
      poner(clavePlan(res, prod, act));
    } else if (nivel !== "TOTAL" && nivel !== "Meta") {
      poner(clavePlan(res, prod, act, txt(f._tipoCod)));
    }
  }
  return orden;
}

// ─── Detalle agrupado (Resultado > Producto > Actividad > Tipo de gasto) ────
/** Un registro del detalle: sus celdas y lo que decide su lugar en la hoja. */
export type RegistroDetalle = {
  celdas: Celda[];
  id: string;
  res: string;
  resDesc: string;
  prod: string;
  prodDesc: string;
  act: string;
  actDesc: string;
  tipoCod: string;
  tipo: string;
  /** Fecha ISO (aaaa-mm-dd) para ordenar dentro del tipo de gasto. */
  fecha: string;
};

const natural = (a: string, b: string) => {
  if (!a !== !b) return a ? -1 : 1; // sin código, al final
  return a.localeCompare(b, "es", { numeric: true });
};

/** Lo que está en el plan va en su orden; lo que no, al final por código. */
function compararNivel(orden: OrdenPlan, ka: string, kb: string, ca: string, cb: string): number {
  const a = orden.get(ka);
  const b = orden.get(kb);
  if (a != null && b != null) return a - b;
  if (a != null) return -1;
  if (b != null) return 1;
  return natural(ca, cb);
}

/** Ordena los registros como el plan y, dentro de cada tipo de gasto, por fecha. */
export function ordenarRegistros(regs: RegistroDetalle[], orden: OrdenPlan): RegistroDetalle[] {
  return [...regs].sort(
    (x, y) =>
      compararNivel(orden, clavePlan(x.res), clavePlan(y.res), x.res, y.res) ||
      compararNivel(orden, clavePlan(x.res, x.prod), clavePlan(y.res, y.prod), x.prod, y.prod) ||
      compararNivel(
        orden,
        clavePlan(x.res, x.prod, x.act),
        clavePlan(y.res, y.prod, y.act),
        x.act,
        y.act,
      ) ||
      compararNivel(
        orden,
        clavePlan(x.res, x.prod, x.act, x.tipoCod),
        clavePlan(y.res, y.prod, y.act, y.tipoCod),
        x.tipoCod,
        y.tipoCod,
      ) ||
      natural(x.fecha, y.fecha),
  );
}

/**
 * Filas del Detalle agrupado: una fila TOTAL arriba de cada bloque (con
 * SUBTOTAL sobre lo que tiene debajo) y, al final, el total del trimestre.
 * `regs` ya ordenados (ordenarRegistros) y con el ítem puesto.
 */
export function filasDetalleAgrupado(
  regs: RegistroDetalle[],
  opts: { combinarHasta: number; palabraTipo: string },
): FilaModelo[] {
  const filas: FilaModelo[] = [];
  // Fila TOTAL abierta por nivel: se cierra (se fija `hasta`) al cambiar de bloque.
  const abiertas: (FilaModelo | undefined)[] = [];
  const cerrarDesde = (n: number) => {
    for (let k = abiertas.length - 1; k >= n; k--) {
      const f = abiertas[k];
      if (f?.suma) f.suma.hasta = filas.length - 1;
      abiertas.length = k;
    }
  };
  const etiqueta = (prefijo: string, cod: string, desc: string) =>
    `${prefijo} (${cod || "sin código"})${desc ? ` · ${desc}` : ""}`;
  const ESTILOS = ["res", "prod", "act", "tipoTotal"] as const;
  let previa: string[] | null = null;
  for (const r of regs) {
    const claves = [r.res, r.prod, r.act, r.tipoCod];
    let cambia = previa ? claves.findIndex((_, n) => claves[n] !== previa![n]) : 0;
    if (previa && cambia < 0) cambia = 4;
    if (cambia < 4) {
      cerrarDesde(cambia);
      for (let n = cambia; n < 4; n++) {
        const texto =
          n === 0
            ? etiqueta("TOTAL RESULTADO", r.res, r.resDesc)
            : n === 1
              ? etiqueta("TOTAL PRODUCTO", r.prod, r.prodDesc)
              : n === 2
                ? etiqueta("TOTAL ACTIVIDAD", r.act, r.actDesc)
                : `TOTAL (${r.act || "sin código"}) · ${opts.palabraTipo}: ${r.tipo || "Sin clasificar"}`;
        const f: FilaModelo = {
          v: [texto],
          estilo: ESTILOS[n]!,
          nivel: n,
          sangria: n,
          combinarHasta: opts.combinarHasta,
          suma: { desde: filas.length + 1, hasta: filas.length + 1 },
        };
        filas.push(f);
        abiertas[n] = f;
      }
    }
    filas.push({ v: r.celdas, estilo: "plano", nivel: 4 });
    previa = claves;
  }
  cerrarDesde(0);
  if (filas.length) {
    filas.push({
      v: ["TOTAL EJECUCIÓN DEL TRIMESTRE"],
      estilo: "total",
      nivel: 0,
      combinarHasta: opts.combinarHasta,
      suma: { desde: 0, hasta: filas.length - 1 },
    });
  }
  return filas;
}

const NOTA_DETALLE = (palabraTipo: string) =>
  `Comprobantes agrupados por resultado, producto, actividad y ${palabraTipo}. Cada fila TOTAL suma lo que tiene debajo.`;

/** Palabra del nivel de gasto: Mec A "tipo de recurso", Mec B "tipo de gasto". */
const palabraTipo = (mecanismo: MecanismoDetalle) =>
  mecanismo === "A" ? "tipo de recurso" : "tipo de gasto";

/**
 * Registros del detalle en el orden agrupado y con el ítem renumerado
 * 1, 2, 3… (un comprobante pagado con dos remesas conserva un solo ítem).
 * Devuelve también las filas con el nuevo ítem, que usan las demás hojas.
 */
function detalleOrdenado(filas: Fila[], partida: PartidaDetalle, orden: OrdenPlan): Fila[] {
  const regs = filas.map((f, i) => ({
    i,
    res: txt(f._res),
    prod: txt(f._prod),
    act: txt(f._act),
    tipoCod: txt(f.tipo_gasto),
    fecha: txt(partida === "CNM" ? (f.fecha_fin ?? f.fecha_inicio) : f.fecha).slice(0, 10),
  }));
  const ordenados = ordenarRegistros(
    regs.map((r) => ({
      ...r,
      celdas: [],
      id: String(r.i),
      resDesc: "",
      prodDesc: "",
      actDesc: "",
      tipo: "",
    })),
    orden,
  );
  const items = new Map<string, number>();
  return ordenados.map((r) => {
    const f = filas[Number(r.id)]!;
    const id = String(f.comprobante_id ?? f.id ?? r.id);
    if (!items.has(id)) items.set(id, items.size + 1);
    return { ...f, _item: items.get(id)! };
  });
}

function hojaDetalleInforme(
  partida: PartidaDetalle,
  mecanismo: MecanismoDetalle,
  cols: Col[],
  filas: Fila[],
  titulos: string[],
): HojaModelo {
  const L = Object.fromEntries(cols.map((c, i) => [c.key, letra(i)]));
  const cabecera = [
    ...cols.map((c) => (typeof c.titulo === "function" ? c.titulo(L) : c.titulo)),
    "Observaciones",
  ];
  // `filas` ya vienen en el orden agrupado y con el ítem nuevo (detalleOrdenado).
  const regs: RegistroDetalle[] = filas.map((f) => ({
    celdas: [...cols.map((c) => (c.valor(f) as Celda) ?? ""), ""],
    id: String(f.comprobante_id ?? f.id ?? ""),
    res: txt(f._res),
    resDesc: txt(f._resDesc),
    prod: txt(f._prod),
    prodDesc: txt(f._prodDesc),
    act: txt(f._act),
    actDesc: txt(f._actDesc),
    tipoCod: txt(f.tipo_gasto),
    tipo: txt(f._tipo),
    fecha: "",
  }));
  return armarHojaDetalle({
    nombre: `Detalle ${partida}`,
    mecanismo,
    titulos,
    cabecera,
    formatos: [...cols.map((c, i) => formatoCol(c, cabecera[i]!)), undefined],
    regs,
  });
}

/** Hoja Detalle agrupada desde sus registros ya ordenados (sin leer la base). */
export function armarHojaDetalle(p: {
  nombre: string;
  mecanismo: MecanismoDetalle;
  titulos: string[];
  cabecera: string[];
  formatos: (string | undefined)[];
  regs: RegistroDetalle[];
}): HojaModelo {
  const { cabecera } = p;
  const base: HojaModelo = {
    nombre: p.nombre,
    pestana: PESTANA.detalle,
    titulos: p.titulos,
    cabecera,
    altoCabecera: 62,
    filas: [],
    formatos: p.formatos,
    anchos: cabecera.map(ancho),
    centradas: centradas(cabecera),
    congelar: { x: 1, y: 6 },
  };
  if (!p.regs.length) {
    return {
      ...base,
      centradas: [],
      filas: [{ v: ["Sin registros en el trimestre"], estilo: "plano" }],
    };
  }
  const suman = sumables(cabecera);
  const palabra = palabraTipo(p.mecanismo);
  return {
    ...base,
    // Como en el prototipo aprobado: con registros, los títulos no se combinan.
    combinarTitulos: false,
    nota: NOTA_DETALLE(palabra),
    filas: filasDetalleAgrupado(p.regs, {
      combinarHasta: suman.length ? suman[0]! : cabecera.length,
      palabraTipo: palabra.toUpperCase(),
    }),
    sumables: suman,
    niveles: 4,
  };
}

// ─── Consolidado SECO del trimestre (Resultado > Actividad) ─────────────────
function hojaConsolidadoSeco(
  filas: Fila[],
  mecanismo: MecanismoDetalle,
  titulos: string[],
): HojaModelo {
  const conDif = mecanismo === "B";
  const cabecera = [
    "Nivel",
    "Código",
    "Concepto",
    "N° de comprobantes",
    "Subtotal S/ (sin IGV)",
    "IGV S/",
    "Total S/",
    "Salida real USD",
    ...(conDif ? ["Diferencial cambiario USD"] : []),
    "IGV a recuperar USD",
  ];
  type Acum = {
    n: Set<string>;
    subS: number;
    igv: number;
    tot: number;
    usd: number;
    dif: number;
    igvUsd: number;
  };
  const nuevo = (): Acum => ({ n: new Set(), subS: 0, igv: 0, tot: 0, usd: 0, dif: 0, igvUsd: 0 });
  type Res = { desc: string; acum: Acum; acts: Map<string, { desc: string; acum: Acum }> };
  const res = new Map<string, Res>();
  const acumular = (a: Acum, f: Fila) => {
    const id = String(f.comprobante_id ?? f.id ?? "");
    const primera = f._primera !== false;
    a.n.add(id);
    a.subS += num(f._subS) ?? num(f.gasto_neto_soles) ?? 0;
    if (primera) {
      a.igv += num(f.igv_soles) ?? 0;
      a.tot += num(f.total_documento_soles) ?? 0;
      if (mecanismo === "B") a.igvUsd += num(f.igv_usd_informativo) ?? 0;
      else {
        const igv = num(f.igv_soles);
        const tc = num(f.tipo_cambio);
        if (igv != null && tc) a.igvUsd += igv / tc;
      }
    }
    a.usd += num(f.gasto_neto_usd) ?? num(f.gasto_usd) ?? 0;
    if (f._usd) a.dif += num(f.diferencial_cambiario_usd) ?? 0;
  };
  for (const f of filas) {
    const rc = String(f._res ?? "") || "(sin resultado)";
    let r = res.get(rc);
    if (!r) {
      r = { desc: String(f._resDesc ?? ""), acum: nuevo(), acts: new Map() };
      res.set(rc, r);
    }
    acumular(r.acum, f);
    const ac = String(f._act ?? "") || "(sin actividad)";
    let a = r.acts.get(ac);
    if (!a) {
      a = { desc: String(f._actDesc ?? ""), acum: nuevo() };
      r.acts.set(ac, a);
    }
    acumular(a.acum, f);
  }
  const total = nuevo();
  for (const f of filas) acumular(total, f);
  const fila = (nivel: string, cod: string, desc: string, a: Acum): Celda[] => [
    nivel,
    cod,
    desc,
    a.n.size,
    r2(a.subS),
    r2(a.igv),
    r2(a.tot),
    r2(a.usd),
    ...(conDif ? [r2(a.dif)] : []),
    r2(a.igvUsd),
  ];
  const cuerpo: FilaModelo[] = [];
  for (const [rc, r] of Array.from(res.entries()).sort((x, y) => x[0].localeCompare(y[0]))) {
    cuerpo.push({ v: fila("Resultado", rc, r.desc, r.acum), estilo: "res", nivel: 0 });
    for (const [ac, a] of Array.from(r.acts.entries()).sort((x, y) => x[0].localeCompare(y[0]))) {
      cuerpo.push({
        v: fila("Actividad", ac, a.desc, a.acum),
        estilo: "act",
        nivel: 2,
        sangria: 2,
      });
    }
  }
  if (!cuerpo.length)
    cuerpo.push({ v: ["Sin comprobantes SECO en el trimestre"], estilo: "plano" });
  else cuerpo.push({ v: fila("TOTAL", "", "Total general", total), estilo: "total", nivel: 0 });
  const formatos: (string | undefined)[] = [
    undefined,
    undefined,
    undefined,
    FMT.cantidad,
    FMT.monto,
    FMT.monto,
    FMT.monto,
    FMT.monto,
    ...(conDif ? [FMT.monto] : []),
    FMT.monto,
  ];
  return {
    nombre: "Consolidado SECO",
    pestana: PESTANA.avance,
    titulos,
    cabecera,
    altoCabecera: 45,
    filas: cuerpo,
    formatos,
    anchos: cabecera.map(ancho),
    colSangria: 2,
    congelar: { x: 3, y: 6 },
    niveles: 2,
  };
}

// ─── Comprobantes en USD con su diferencial (Mec B) ─────────────────────────
/**
 * `itemDetalle`: ítem renumerado de cada comprobante en el Detalle SECO (por
 * comprobante_id), para cruzar las dos hojas. El orden de las filas no cambia.
 */
function hojaComprobantesUsd(
  filas: Fila[],
  itemDetalle: Map<string, number>,
  titulos: string[],
): HojaModelo {
  const cabecera = [
    "Tipo de comprobante",
    "Ítem",
    "Fecha",
    "N° de comprobante",
    "Proveedor",
    "Concepto",
    "Actividad",
    "Subtotal USD",
    "Tipo de cambio del pago",
    "Subtotal S/ (sin IGV)",
    "N° de remesa",
    "Tipo de cambio de la remesa",
    "Subtotal a tipo de cambio de la remesa S/",
    "Diferencial cambiario S/",
    "Diferencial cambiario USD",
    "Salida real de la partida USD",
  ];
  const usd = filas.filter((f) => f._usd);
  const formatos: (string | undefined)[] = [
    undefined,
    FMT.cantidad,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    FMT.monto,
    FMT.tc,
    FMT.monto,
    undefined,
    FMT.tc,
    FMT.monto,
    FMT.monto,
    FMT.monto,
    FMT.monto,
  ];
  const base: HojaModelo = {
    nombre: "Comprobantes en USD",
    pestana: PESTANA.detalle,
    titulos,
    cabecera,
    altoCabecera: 62,
    filas: [],
    formatos,
    anchos: cabecera.map(ancho),
    centradas: centradas(cabecera),
    congelar: { x: 1, y: 6 },
  };
  if (!usd.length) {
    return {
      ...base,
      centradas: [],
      filas: [{ v: ["Sin comprobantes en USD en el trimestre"], estilo: "plano" }],
    };
  }
  const porClase = new Map<string, Fila[]>();
  for (const f of usd) {
    const k = String(f._clase ?? "") || "(sin tipo)";
    const l = porClase.get(k) ?? [];
    l.push(f);
    porClase.set(k, l);
  }
  const SUMAS = [7, 9, 12, 13, 14, 15];
  const cuerpo: FilaModelo[] = [];
  const total = new Array<number>(16).fill(0);
  for (const [clase, lista] of Array.from(porClase.entries()).sort((x, y) =>
    x[0].localeCompare(y[0]),
  )) {
    const sub = new Array<number>(16).fill(0);
    for (const f of lista) {
      const fila: Celda[] = [
        clase,
        itemDetalle.get(String(f.comprobante_id ?? "")) ?? "",
        String(f._fecha ?? ""),
        String(f._numDoc ?? ""),
        String(f._proveedor ?? ""),
        String(f._concepto ?? ""),
        String(f._act ?? ""),
        num(f.valor_cara_usd),
        num(f.tc_pago),
        num(f._subS),
        String(f.num_remesa ?? ""),
        num(f.tc_remesa),
        num(f._subTcr),
        num(f._difS),
        num(f.diferencial_cambiario_usd),
        num(f.gasto_neto_usd),
      ];
      for (const i of SUMAS) if (esNum(fila[i])) sub[i] += fila[i] as number;
      cuerpo.push({ v: fila, estilo: "plano" });
    }
    const filaSub: Celda[] = new Array(16).fill("");
    filaSub[0] = `Subtotal ${clase}`;
    for (const i of SUMAS) {
      filaSub[i] = r2(sub[i]!);
      total[i] += sub[i]!;
    }
    cuerpo.push({ v: filaSub, estilo: "tipoTotal" });
  }
  const filaTot: Celda[] = new Array(16).fill("");
  filaTot[0] = "Total comprobantes en USD";
  for (const i of SUMAS) filaTot[i] = r2(total[i]!);
  cuerpo.push({ v: filaTot, estilo: "total" });
  return { ...base, filas: cuerpo };
}

// ─── Resumen ────────────────────────────────────────────────────────────────
function hojaResumen(
  totales: Record<PartidaDetalle, FilaAvance | undefined>,
  meta: Record<PartidaDetalle, ReturnType<typeof sumarMeta>>,
  hayMeta: boolean,
  trimestre: ReturnType<typeof datosTrimestre>,
  titulos: string[],
): HojaModelo {
  const NOMBRE: Record<PartidaDetalle, string> = {
    SECO: "Cofinanciamiento SECO",
    CM: "Contrapartida monetaria",
    CNM: "Contrapartida no monetaria",
  };
  const claves = [
    "vigente",
    "ejec_ant",
    "ejec_trim",
    "ejecutado",
    "comprometido",
    "avance",
    "saldo",
  ] as const;
  const cabecera = [
    "Partida",
    "Presupuesto vigente (USD)",
    `Ejecutado al ${trimestre.cierreAnterior} (USD)`,
    `Ejecutado ${trimestre.corto} (USD)`,
    "Ejecutado acumulado (USD)",
    "Comprometido (USD)",
    "Avance acum. (USD)",
    "Saldo (USD)",
    "% avance",
  ];
  const cuerpo: FilaModelo[] = [];
  const suma: Record<(typeof claves)[number], number> = {
    vigente: 0,
    ejec_ant: 0,
    ejec_trim: 0,
    ejecutado: 0,
    comprometido: 0,
    avance: 0,
    saldo: 0,
  };
  for (const p of ["SECO", "CM", "CNM"] as const) {
    const t = totales[p];
    const vals = claves.map((k) => (t && esNum(t[k]) ? (t[k] as number) : 0));
    claves.forEach((k, i) => (suma[k] += vals[i]!));
    const vig = vals[0]!;
    const av = vals[5]!;
    cuerpo.push({
      v: [NOMBRE[p], ...vals.map(r2), vig > 0 ? r1(Math.min(100, (av / vig) * 100)) : ""],
      estilo: "plano",
    });
  }
  // Fila Total (pedido de Administración): suma de las tres partidas. SECO y
  // contrapartida se siguen reportando por separado en el resto del informe.
  cuerpo.push({
    v: [
      "Total (SECO + CM + CNM)",
      ...claves.map((k) => r2(suma[k])),
      suma.vigente > 0 ? r1(Math.min(100, (suma.avance / suma.vigente) * 100)) : "",
    ],
    estilo: "total",
  });
  cuerpo.push({ v: [], estilo: "plano" });
  cuerpo.push({ v: [`Meta financiera del trimestre ${trimestre.corto}`], estilo: "subtitulo" });
  if (!hayMeta) {
    cuerpo.push({ v: ["Sin meta cargada para este trimestre."], estilo: "plano" });
  } else {
    cuerpo.push({
      v: [
        "Partida",
        "Meta del trimestre (USD)",
        "Registrado en el trimestre (USD)",
        "% de cumplimiento (tope 100)",
        "Regularizado (USD, no suma)",
      ],
      estilo: "cabecera",
    });
    const fmtMeta = [undefined, FMT.monto, FMT.monto, FMT.pct, FMT.monto];
    for (const p of ["SECO", "CM", "CNM"] as const) {
      const m = meta[p];
      cuerpo.push({
        v: [
          NOMBRE[p],
          m.meta,
          m.ejecutado,
          m.pct == null ? (m.sinMeta ? "sin meta" : "") : r1(Math.min(100, m.pct)),
          m.regularizado,
        ],
        estilo: "plano",
        formatos: fmtMeta,
      });
    }
  }
  return {
    nombre: "Resumen",
    pestana: PESTANA.resumen,
    titulos,
    cabecera,
    altoCabecera: 45,
    filas: cuerpo,
    formatos: [undefined, ...claves.map(() => FMT.monto), FMT.pct],
    anchos: cabecera.map((_, i) => (i === 0 ? 32 : 17)),
  };
}

// ─── Guía de columnas ───────────────────────────────────────────────────────
function hojaGuia(cols: Col[], mecanismo: MecanismoDetalle, partida: PartidaDetalle): HojaModelo {
  const palabra = palabraTipo(mecanismo);
  const filas: FilaModelo[] = filasGuia(cols, mecanismo, partida).map(({ key, fila }) => ({
    v:
      key === "item"
        ? [
            fila[0],
            fila[1],
            "Número correlativo del registro en el orden de la hoja.",
            `Los registros se ordenan por resultado, producto, actividad y ${palabra} (como en el marco lógico de la plataforma, empezando por R0); dentro de cada ${palabra}, por fecha.`,
          ]
        : fila,
    estilo: "guia",
  }));
  filas.push({ v: [], estilo: "plano", sinBorde: true });
  filas.push({
    v: [
      "Filas TOTAL",
      "",
      `En la hoja Detalle, cada fila TOTAL (resultado, producto, actividad y ${palabra}) suma los registros que tiene debajo. La última fila es el total del trimestre.`,
      "Fórmula SUBTOTAL de Excel: los totales no se suman dos veces. Los niveles se pueden plegar con los botones de la izquierda.",
    ],
    estilo: "guia",
    sinBorde: true,
  });
  return {
    nombre: `Guía ${partida}`,
    pestana: PESTANA.guia,
    titulos: [],
    cabecera: ["Columna", "Nombre de la columna", "Qué es", "Cómo se obtiene"],
    altoCabecera: 45,
    filas,
    formatos: [],
    anchos: [10, 34, 60, 60],
    congelar: { x: 0, y: 1 },
  };
}

// ─── Lectura ────────────────────────────────────────────────────────────────
async function filasAvance(entidadId: string): Promise<AvanceRow[]> {
  const PAGINA = 1000;
  const out: AvanceRow[] = [];
  for (let p = 0; p < 50; p++) {
    const { data, error } = await supabase
      .from("v_avance_ejecucion" as never)
      .select("*")
      .eq("entidad_id", entidadId)
      .range(p * PAGINA, p * PAGINA + PAGINA - 1);
    if (error) throw new Error(error.message);
    const lote = (data ?? []) as AvanceRow[];
    out.push(...lote);
    if (lote.length < PAGINA) break;
  }
  return out;
}

// ─── API ────────────────────────────────────────────────────────────────────
/** Hojas del informe como modelos (sin escribir el archivo). */
export async function modeloInformeFinancieroTrimestral(p: ParamsInforme): Promise<{
  hojas: HojaModelo[];
  entidad: string;
  registros: Record<PartidaDetalle, number>;
  sinRestar: LineaPosterior[];
}> {
  const trimestre = datosTrimestre(p.periodo);
  const [{ data: ent }, rows, metaRows, ctx] = await Promise.all([
    supabase
      .from("entidades")
      // nombre_informe aún no está en los tipos generados: se pide con cast.
      .select("nombre, cadena_valor, region, nombre_informe" as "nombre, cadena_valor, region")
      .eq("id", p.entidadId)
      .maybeSingle(),
    filasAvance(p.entidadId),
    fetchMetaTrimestral(p.entidadId, p.periodo),
    p.ctx ? Promise.resolve(p.ctx) : cargarContextoDetalle(p.mecanismo),
  ]);
  // Ejecutado de periodos posteriores al trimestre, por línea y partida.
  const posteriores = await ejecutadoPosterior(p.entidadId, p.mecanismo, p.periodo);
  const posterior = {} as Record<PartidaDetalle, Map<string, number>>;
  for (const partida of ["SECO", "CM", "CNM"] as const) {
    posterior[partida] = new Map(
      posteriores.filter((l) => l.fuente === partida).map((l) => [claveLinea(l), l.usd]),
    );
  }
  const sinRestar: LineaPosterior[] = [];
  const entidad = p.entidadNombre || ent?.nombre || rows[0]?.entidad || "entidad";
  // Solo la cabecera usa el nombre para informes; `entidad` (nombre del archivo) no cambia.
  const nombreInforme = (ent as { nombre_informe?: string | null } | null)?.nombre_informe;
  const lineaEntidad = [
    `Entidad: ${nombreInforme || entidad}`,
    ent?.cadena_valor ? `Cadena de valor: ${ent.cadena_valor}` : "",
    ent?.region ? `Región: ${ent.region}` : "",
    `Mecanismo ${p.mecanismo}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const titulos = (titulo: string) => [
    titulo,
    `TRIMESTRE: ${trimestre.largo} (${p.periodo})`,
    lineaEntidad,
    `Generado por la plataforma de monitoreo el ${fechaHoyLima()}`,
  ];

  // Detalles por partida (mismas vistas y columnas del botón del trimestral).
  const detalle = {} as Record<
    PartidaDetalle,
    Awaited<ReturnType<typeof prepararDetalleFinanciero>>
  >;
  for (const partida of ["SECO", "CM", "CNM"] as const) {
    detalle[partida] = await prepararDetalleFinanciero({
      entidadId: p.entidadId,
      mecanismo: p.mecanismo,
      periodo: p.periodo,
      partida,
      ctx,
    });
  }

  // Avance: las tres hojas del Excel de Avance de ejecución.
  const hojasAvance = await armarHojasAvance(p.entidadId, rows);
  const avance = {} as Record<PartidaDetalle, ReturnType<typeof hojaAvanceInforme>>;
  const ordenados = {} as Record<PartidaDetalle, Fila[]>;
  const NOMBRE_AVANCE: Record<PartidaDetalle, string> = {
    SECO: "AVANCE DE EJECUCIÓN · COFINANCIAMIENTO SECO",
    CM: "AVANCE DE EJECUCIÓN · CONTRAPARTIDA MONETARIA",
    CNM: "AVANCE DE EJECUCIÓN · CONTRAPARTIDA NO MONETARIA",
  };
  for (const partida of ["SECO", "CM", "CNM"] as const) {
    const hoja = hojasAvance.find((h) => h.name === partida);
    if (!hoja) throw new Error(`No se armó la hoja de avance ${partida}.`);
    avance[partida] = hojaAvanceInforme(
      hoja,
      partida,
      detalle[partida].filas,
      trimestre,
      titulos(NOMBRE_AVANCE[partida]),
      posterior[partida],
    );
    const faltan = new Set(avance[partida].sinRestar);
    sinRestar.push(...posteriores.filter((l) => l.fuente === partida && faltan.has(claveLinea(l))));
    // Detalle en el orden del plan de la misma partida, con el ítem renumerado.
    ordenados[partida] = detalleOrdenado(detalle[partida].filas, partida, ordenDelPlan(hoja.rows));
  }

  if (sinRestar.length) {
    // No se descarta en silencio: queda en la consola y en el resultado.
    console.warn(
      `Informe ${entidad} ${p.periodo}: ejecutado posterior al trimestre sin línea en la hoja (no se restó)`,
      sinRestar,
    );
  }

  // Meta del trimestre por partida.
  const meta = {
    SECO: sumarMeta(metaRows.filter((r) => r.fuente === "SECO")),
    CM: sumarMeta(metaRows.filter((r) => r.fuente === "CM")),
    CNM: sumarMeta(metaRows.filter((r) => r.fuente === "CNM")),
  };
  const hayMeta = metaRows.some((r) => Number(r.meta_usd ?? 0) > 0);

  const hojas: HojaModelo[] = [
    hojaResumen(
      { SECO: avance.SECO.total, CM: avance.CM.total, CNM: avance.CNM.total },
      meta,
      hayMeta,
      trimestre,
      titulos("INFORME FINANCIERO TRIMESTRAL · RESUMEN"),
    ),
  ];
  for (const partida of ["SECO", "CM", "CNM"] as const) hojas.push(avance[partida].modelo);
  const NOMBRE_DETALLE: Record<PartidaDetalle, string> = {
    SECO: "COMPROBANTES DEL TRIMESTRE · COFINANCIAMIENTO SECO",
    CM: "COMPROBANTES DEL TRIMESTRE · CONTRAPARTIDA MONETARIA",
    CNM: "VALORIZACIONES DEL TRIMESTRE · CONTRAPARTIDA NO MONETARIA",
  };
  for (const partida of ["SECO", "CM", "CNM"] as const) {
    hojas.push(
      hojaDetalleInforme(
        partida,
        p.mecanismo,
        detalle[partida].cols,
        ordenados[partida],
        titulos(NOMBRE_DETALLE[partida]),
      ),
    );
  }
  hojas.push(
    hojaConsolidadoSeco(
      detalle.SECO.filas,
      p.mecanismo,
      titulos("CONSOLIDADO DEL TRIMESTRE · COMPROBANTES SECO POR RESULTADO Y ACTIVIDAD"),
    ),
  );
  if (p.mecanismo === "B") {
    hojas.push(
      // Mismo orden que la descarga actual; el ítem es el del Detalle SECO.
      hojaComprobantesUsd(
        detalle.SECO.filas,
        new Map(ordenados.SECO.map((f) => [String(f.comprobante_id ?? ""), f._item as number])),
        titulos("COMPROBANTES SECO EN DÓLARES · DIFERENCIAL CAMBIARIO POR TIPO DE COMPROBANTE"),
      ),
    );
  }
  for (const partida of ["SECO", "CM", "CNM"] as const) {
    hojas.push(hojaGuia(detalle[partida].cols, p.mecanismo, partida));
  }
  return {
    hojas,
    entidad,
    registros: {
      SECO: detalle.SECO.filas.length,
      CM: detalle.CM.filas.length,
      CNM: detalle.CNM.filas.length,
    },
    sinRestar,
  };
}

/** Arma el libro completo con formato (sin descargar). `registros` = comprobantes por partida. */
export async function armarInformeFinancieroTrimestral(p: ParamsInforme): Promise<{
  bytes: Uint8Array;
  entidad: string;
  registros: Record<PartidaDetalle, number>;
  sinRestar: LineaPosterior[];
}> {
  const { hojas, entidad, registros, sinRestar } = await modeloInformeFinancieroTrimestral(p);
  return { bytes: await escribirLibro(hojas), entidad, registros, sinRestar };
}

export function nombreArchivoInforme(entidad: string, periodo: string): string {
  const safe = entidad
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `Informe_financiero_${safe || "entidad"}_${periodo}.xlsx`;
}

/** Botón del trimestral: arma y descarga el informe. */
export async function descargarInformeFinancieroTrimestral(
  p: ParamsInforme,
): Promise<Record<PartidaDetalle, number>> {
  const { bytes, entidad, registros } = await armarInformeFinancieroTrimestral(p);
  bajarXlsx(bytes, nombreArchivoInforme(entidad, p.periodo));
  return registros;
}
