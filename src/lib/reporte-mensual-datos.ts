import { fmtNumMeta, pctMeta, promedioPctMetas } from "@/lib/metas-actividad";

// Descargas del reporte mensual técnico (Word y Excel) con el formato del
// Programa (Fabiola Panduro, MEL, 17-nov-2026; acuerdos del 20-nov).
//
// Este módulo es PURO: recibe lo que ya se leyó (la pantalla para el Word, las
// consultas al hacer clic para el Excel) y devuelve el contenido en el orden del
// formato: cabecera, resumen ejecutivo, panorama del mes, tabla por resultado,
// producto y actividad, y próximos pasos. El Word y el Excel salen del mismo
// modelo, así los conteos y las filas no pueden diferir.

export const GUION_MENSUAL = "—";

/** Una línea por meta en las actividades con varias metas (la 1 incluida). */
export type LineaMetaEntrada = {
  n_meta: number;
  meta: number | null;
  unidad: string | null;
  ejecMes: number | null | undefined;
  acum: number;
};

/** Actividad reportada en el mes, con lo que la entidad registró. */
export type ActividadEntrada = {
  id: string;
  codigo: string | null;
  descripcion: string | null;
  producto_id: string;
  metaTotal: number | null;
  unidad: string | null;
  ejecMes: number | null | undefined;
  acum: number;
  /** Solo en actividades con varias metas; null si tiene una sola. */
  lineas: LineaMetaEntrada[] | null;
  descripcionAvance: string | null | undefined;
  dificultades: string | null | undefined;
  oportunidades: string | null | undefined;
  medidas: string | null | undefined;
  /** Productos de conocimiento registrados en la actividad en el mes. */
  pcs: Array<{ nombre: string | null; estado: string | null }>;
};

export type EntradaReporteMensual = {
  entidad: { nombre: string; region: string | null; mecanismo: string | null; cadena_valor: string | null };
  /** AAAA-MM */
  periodo: string;
  autorNombre: string | null | undefined;
  autorCargo: string | null | undefined;
  resumenEjecutivo: string | null | undefined;
  proximosPasos: string | null | undefined;
  resultados: Array<{ id: string; codigo: string | null; descripcion: string | null }>;
  productos: Array<{ id: string; resultado_id: string; codigo: string | null; descripcion: string | null }>;
  /** Solo las actividades marcadas como reportadas en el mes (programadas o no). */
  reportadas: ActividadEntrada[];
  /** Programadas en el mes (por fechas de la actividad) y no reportadas. */
  programadasNoReportadas: number;
};

export type FilaActividadMensual = {
  codigo: string;
  actividad: string;
  /** Número si la actividad tiene una sola meta; texto con una línea por meta si tiene varias. */
  meta: number | string;
  unidad: string;
  ejecMes: number | string;
  acum: number | string;
  /** % de avance, de 0 a 100 (ya con tope); null = sin meta. */
  pct: number | null;
  descripcion: string;
  dificultades: string;
  oportunidades: string;
  medidas: string;
  conocimiento: string;
};

export type ReporteMensualDatos = {
  titulo: string;
  entidadNombre: string;
  periodo: string;
  /** Cabecera en una fila: etiqueta y valor. */
  cabecera: Array<[string, string]>;
  resumenEjecutivo: string;
  /** Panorama del mes: etiqueta y conteo, en el orden del formato. */
  panorama: Array<[string, number]>;
  leyendaPanorama: string;
  grupos: Array<{
    resultado: string;
    productos: Array<{ producto: string; actividades: FilaActividadMensual[] }>;
  }>;
  proximosPasos: string;
};

export const COLUMNAS_MENSUAL = [
  "Cód.",
  "Actividad",
  "Meta total",
  "Unidad",
  "Ejec. mes",
  "Acum.",
  "% avance",
  "Descripción de lo realizado en el mes",
  "Dificultades",
  "Oportunidades identificadas",
  "Medidas correctivas",
  "Productos de conocimiento",
] as const;

export const TITULO_TABLA_MENSUAL = "Actividades reportadas por resultado y producto";
export const SIN_ACTIVIDADES_MENSUAL = "No hay actividades marcadas como reportadas en este periodo.";

const texto = (s: string | null | undefined) => ((s ?? "").trim() ? (s as string).trim() : GUION_MENSUAL);
const cmpCod = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").localeCompare(b ?? "", "es", { numeric: true });
const numero = (n: number | null | undefined): number | null => {
  if (n === null || n === undefined || String(n).trim() === "") return null;
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
};
const etiquetaNivel = (codigo: string | null | undefined, desc: string | null | undefined, vacio: string) =>
  [codigo, desc].map((s) => (s ?? "").trim()).filter(Boolean).join(" — ") || vacio;

/** % de avance de la actividad: acumulado ÷ meta total, con tope de 100; varias metas = promedio. */
export function pctActividadMensual(a: ActividadEntrada): number | null {
  return a.lineas ? promedioPctMetas(a.lineas.map((l) => pctMeta(l.acum, l.meta))) : pctMeta(a.acum, a.metaTotal);
}

function filaDe(a: ActividadEntrada): FilaActividadMensual {
  const porMeta = (f: (l: LineaMetaEntrada) => string) =>
    (a.lineas ?? []).map((l) => `Meta ${l.n_meta}: ${f(l)}`).join("\n");
  const numONada = (n: number | null | undefined) => numero(n) ?? GUION_MENSUAL;
  return {
    codigo: texto(a.codigo),
    actividad: texto(a.descripcion),
    meta: a.lineas ? porMeta((l) => (numero(l.meta) === null ? GUION_MENSUAL : fmtNumMeta(l.meta))) : numONada(a.metaTotal),
    unidad: a.lineas ? porMeta((l) => texto(l.unidad)) : texto(a.unidad),
    ejecMes: a.lineas
      ? porMeta((l) => (numero(l.ejecMes) === null ? GUION_MENSUAL : fmtNumMeta(l.ejecMes)))
      : numONada(a.ejecMes),
    acum: a.lineas ? porMeta((l) => fmtNumMeta(l.acum)) : (numero(a.acum) ?? 0),
    pct: pctActividadMensual(a),
    descripcion: texto(a.descripcionAvance),
    dificultades: texto(a.dificultades),
    oportunidades: texto(a.oportunidades),
    medidas: texto(a.medidas),
    conocimiento: a.pcs.length
      ? a.pcs.map((p) => `${texto(p.nombre)} (${texto(p.estado)})`).join("\n")
      : GUION_MENSUAL,
  };
}

/** Arma el contenido del reporte mensual en el orden del formato del Programa. */
export function armarReporteMensual(e: EntradaReporteMensual): ReporteMensualDatos {
  const autor = [e.autorNombre, e.autorCargo].map((s) => (s ?? "").trim()).filter(Boolean).join(" — ");

  // Panorama del mes: sobre las actividades reportadas.
  let cumplida = 0;
  let media = 0;
  let baja = 0;
  let sinMeta = 0;
  for (const a of e.reportadas) {
    const p = pctActividadMensual(a);
    if (p === null) sinMeta++;
    else if (p >= 100) cumplida++;
    else if (p >= 70) media++;
    else baja++;
  }
  const hayVariasMetas = e.reportadas.some((a) => a.lineas);

  // Tabla: resultado → producto → actividad, por código.
  const prodById = new Map(e.productos.map((p) => [p.id, p]));
  const resById = new Map(e.resultados.map((r) => [r.id, r]));
  type GrupoProd = { prod?: (typeof e.productos)[number]; acts: ActividadEntrada[] };
  type GrupoRes = { res?: (typeof e.resultados)[number]; prods: Map<string, GrupoProd> };
  const porRes = new Map<string, GrupoRes>();
  for (const a of e.reportadas) {
    const prod = prodById.get(a.producto_id);
    const resKey = prod?.resultado_id ?? "_";
    const gr = porRes.get(resKey) ?? { res: prod ? resById.get(prod.resultado_id) : undefined, prods: new Map() };
    porRes.set(resKey, gr);
    const gp = gr.prods.get(a.producto_id) ?? { prod, acts: [] };
    gr.prods.set(a.producto_id, gp);
    gp.acts.push(a);
  }
  const grupos = Array.from(porRes.values())
    .sort((a, b) => cmpCod(a.res?.codigo, b.res?.codigo))
    .map((gr) => ({
      resultado: etiquetaNivel(gr.res?.codigo, gr.res?.descripcion, "Resultado"),
      productos: Array.from(gr.prods.values())
        .sort((a, b) => cmpCod(a.prod?.codigo, b.prod?.codigo))
        .map((gp) => ({
          producto: etiquetaNivel(gp.prod?.codigo, gp.prod?.descripcion, "Producto"),
          actividades: gp.acts.sort((a, b) => cmpCod(a.codigo, b.codigo)).map(filaDe),
        })),
    }));

  return {
    titulo: `Reporte mensual técnico — ${e.entidad.nombre}`,
    entidadNombre: e.entidad.nombre,
    periodo: e.periodo,
    cabecera: [
      ["Región", texto(e.entidad.region)],
      ["Mecanismo", texto(e.entidad.mecanismo)],
      ["Cadena", texto(e.entidad.cadena_valor)],
      ["Periodo", e.periodo],
      ["Autor", autor || GUION_MENSUAL],
    ],
    resumenEjecutivo: texto(e.resumenEjecutivo),
    panorama: [
      ["Con meta cumplida (100 %)", cumplida],
      ["Entre 70 % y 99 %", media],
      ["Por debajo de 70 %", baja],
      ["Sin meta", sinMeta],
      ["Programadas en el mes y no reportadas", e.programadasNoReportadas],
    ],
    leyendaPanorama:
      "Conteos sobre las actividades reportadas en el mes. El % es el acumulado entre la meta total, con tope de 100 %. "
      + "Las actividades sin meta no entran en los porcentajes."
      + (hayVariasMetas ? " En las actividades con varias metas, el % es el promedio de sus metas." : ""),
    grupos,
    proximosPasos: texto(e.proximosPasos),
  };
}

// ─── Programadas en el mes ──────────────────────────────────────────────────
// Misma regla que la pantalla del mensual: el intervalo efectivo de la actividad
// [inicio, fin] cubre el mes. `cronograma` solo aporta el respaldo de fechas
// cuando la actividad no trae fecha_inicio / fecha_fin propias.
const PERIODO_RE = /^(\d{4})-(\d{2})$/;

export function idsProgramadasEnMes(
  actividades: Array<{ id: string; fecha_inicio: string | null; fecha_fin: string | null }>,
  cronograma: Array<{ actividad_id: string; periodo: string | null }>,
  periodo: string,
): string[] {
  const crono = new Map<string, { min: string; max: string }>();
  for (const c of cronograma) {
    const per = (c.periodo ?? "").trim();
    const m = PERIODO_RE.exec(per);
    if (!c.actividad_id || !m || Number(m[2]) < 1 || Number(m[2]) > 12) continue;
    const cur = crono.get(c.actividad_id);
    if (!cur) crono.set(c.actividad_id, { min: per, max: per });
    else {
      if (per < cur.min) cur.min = per;
      if (per > cur.max) cur.max = per;
    }
  }
  const ultimoDia = (per: string) => {
    const [y, mo] = per.split("-").map(Number);
    return `${per}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
  };
  const primero = `${periodo}-01`;
  const ultimo = ultimoDia(periodo);
  return actividades
    .filter((a) => {
      const c = crono.get(a.id);
      const inicio = a.fecha_inicio ?? (c ? `${c.min}-01` : null);
      const fin = a.fecha_fin ?? (c ? ultimoDia(c.max) : null);
      return !!inicio && !!fin && inicio <= ultimo && fin >= primero;
    })
    .map((a) => a.id);
}

/** Nombre de archivo de las descargas: Reporte_mensual_<entidad>_<AAAA-MM>.<ext>. */
export function nombreArchivoReporteMensual(entidad: string, periodo: string, ext: "docx" | "xlsx"): string {
  const limpio = entidad
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `Reporte_mensual_${limpio || "entidad"}_${periodo}.${ext}`;
}
