import { fetchCnmSolesTc } from "@/lib/cnm-tc";
import { esPrevioAlCambio, LEYENDA_PREVIO_CAMBIO } from "@/lib/cnm-tipos";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { etiquetaClaseDoc, type ClaseDocumento } from "@/lib/clase-documento";
import { etiquetaClasificacionMecA } from "@/components/comprobante-form-mec-a";
import { numerarPorPartida } from "@/lib/item-correlativo";
import { demoWb } from "@/lib/demo-renombrar";

// Detalle financiero del trimestral, UNA partida por archivo (pedido de
// Administración, 23-oct-2026; orden y nombres fijados por Luva el 25-oct-2026).
//
// Un solo orden por partida y mecanismo, compartido por:
//   - el botón "Descargar detalle financiero" del Trimestral → Financiero
//     (Mec A y Mec B),
//   - el ZIP por partida del administrador (dg-descargas → hojaPartidaTrimestre),
//   - la descarga del tablero de Dirección (dg-descargas).
//
// Orden de lectura: de dónde viene (fuente y marco lógico) → cuándo →
// qué comprobante → cómo se procesa el monto → salida real de la partida →
// IGV a recuperar → sustento. Los títulos de las sumas dicen entre paréntesis
// qué columnas suman (letras de Excel), calculadas sobre el orden final.
//
// Solo lee vistas y tablas existentes (sin objetos nuevos en BD):
//   SECO Mec B  v_descarga_comprobantes (una fila por imputación a remesa)
//   CM Mec B    v_descarga_comprobantes_cm
//   SECO/CM A   v_descarga_comprobantes_mec_a
//   CNM A y B   v_descarga_cnm
//   + comprobantes (exoneración, plataforma, fecha de creación), marco lógico
//     (resultados → productos → actividades), clase_documento y
//     tipo_gasto_catalogo, para nombres legibles.
//
// Montos "solo comprobantes en USD" (SECO Mec B): vacíos en comprobantes en
// soles (decisión de Luva). Las dos columnas en soles del diferencial se
// calculan aquí con columnas de la vista (misma fórmula que la vista):
//   subtotal a TC remesa S/ = subtotal USD × TC remesa
//   diferencial S/          = subtotal S/ − subtotal a TC remesa S/
// El IGV no entra a la salida real (se recupera aparte): va en su propio
// bloque "IGV a recuperar", en soles y en dólares.

export type PartidaDetalle = "SECO" | "CM" | "CNM";
export type MecanismoDetalle = "A" | "B";

export type Fila = Record<string, unknown>;

// ─── Lectura ────────────────────────────────────────────────────────────────
const PAGINA = 1000;
const MAX_PAGINAS = 50;
const LOTE_IDS = 150;

async function paginas<T>(
  armar: (
    desde: number,
    hasta: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let p = 0; p < MAX_PAGINAS; p++) {
    const { data, error } = await armar(p * PAGINA, p * PAGINA + PAGINA - 1);
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

const vista =
  (nombre: string, entidadId: string, periodo: string, orden: string) =>
  (desde: number, hasta: number) =>
    supabase
      .from(nombre as never)
      .select("*")
      .eq("entidad_id", entidadId)
      .eq("periodo", periodo)
      .order(orden as never, { ascending: true })
      .range(desde, hasta);

// Datos de la tabla comprobantes que las vistas de Mec A / CM no traen
// (exoneración, plataforma del sustento) y la fecha de creación, que decide
// el ítem cuando dos comprobantes tienen la misma fecha.
type ExtraComprobante = {
  id: string;
  exonerado_igv: boolean | null;
  motivo_exoneracion: string | null;
  plataforma_doc: string | null;
  created_at: string | null;
};

async function extrasComprobantes(ids: string[]): Promise<Map<string, ExtraComprobante>> {
  const unicos = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, ExtraComprobante>();
  for (let i = 0; i < unicos.length; i += LOTE_IDS) {
    const { data, error } = await supabase
      .from("comprobantes")
      .select("id, exonerado_igv, motivo_exoneracion, plataforma_doc, created_at")
      .in("id", unicos.slice(i, i + LOTE_IDS));
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as unknown as ExtraComprobante[]) out.set(r.id, r);
  }
  return out;
}

// ─── Contexto: catálogos y marco lógico ─────────────────────────────────────
export type ContextoDetalle = {
  clases: Map<string, ClaseDocumento>;
  // código de tipo de gasto / recurso → etiqueta, del catálogo del mecanismo.
  tipos: Map<string, string>;
};

// Etiquetas Mec B por si el catálogo no trae un código (mismas del formulario).
const TIPO_GASTO_B: Record<string, string> = {
  remuneracion_equipo: "Remuneración del equipo",
  servicios_consultoria: "Servicios de consultoría",
  servicios_terceros: "Servicios de terceros",
  gastos_gestion: "Gastos de gestión",
  bienes_consumo: "Bienes de consumo",
  equipos: "Equipos",
};

/** Catálogos comunes a todas las entidades de un mecanismo (se leen una vez en el ZIP). */
export async function cargarContextoDetalle(mecanismo: MecanismoDetalle): Promise<ContextoDetalle> {
  const [clasesR, tiposR] = await Promise.all([
    supabase.from("clase_documento" as never).select("codigo, etiqueta"),
    supabase.from("tipo_gasto_catalogo").select("codigo, etiqueta").eq("mecanismo", mecanismo),
  ]);
  const clases = new Map(
    ((clasesR.data ?? []) as unknown as ClaseDocumento[]).map((c) => [c.codigo, c]),
  );
  const tipos = new Map<string, string>(mecanismo === "B" ? Object.entries(TIPO_GASTO_B) : []);
  for (const t of (tiposR.data ?? []) as Array<{ codigo: string; etiqueta: string }>) {
    tipos.set(t.codigo, t.etiqueta);
  }
  return { clases, tipos };
}

type NodoMarco = {
  resultado: string;
  resultadoDesc: string;
  producto: string;
  productoDesc: string;
};

// Código de actividad → resultado y producto del marco lógico de la entidad.
// Las vistas de descarga traen el código de resultado y de actividad, pero no
// el producto ni la descripción del resultado. (La columna `producto` de las
// vistas Mec A / CM es el producto del CONTRATO, no el del marco lógico.)
async function marcoLogico(entidadId: string): Promise<Map<string, NodoMarco>> {
  const out = new Map<string, NodoMarco>();
  const { data: res, error: e1 } = await supabase
    .from("resultados")
    .select("id, codigo, descripcion")
    .eq("entidad_id", entidadId);
  if (e1) throw new Error(e1.message);
  const resById = new Map((res ?? []).map((r) => [r.id, r]));
  if (!resById.size) return out;
  const { data: prods, error: e2 } = await supabase
    .from("productos")
    .select("id, codigo, descripcion, resultado_id")
    .in("resultado_id", Array.from(resById.keys()));
  if (e2) throw new Error(e2.message);
  const prodById = new Map((prods ?? []).map((p) => [p.id, p]));
  if (!prodById.size) return out;
  const ids = Array.from(prodById.keys());
  for (let i = 0; i < ids.length; i += LOTE_IDS) {
    const { data: acts, error: e3 } = await supabase
      .from("actividades")
      .select("codigo, producto_id")
      .in("producto_id", ids.slice(i, i + LOTE_IDS));
    if (e3) throw new Error(e3.message);
    for (const a of acts ?? []) {
      const p = prodById.get(a.producto_id);
      const r = p ? resById.get(p.resultado_id) : undefined;
      out.set(a.codigo, {
        resultado: r?.codigo ?? "",
        resultadoDesc: r?.descripcion ?? "",
        producto: p?.codigo ?? "",
        productoDesc: p?.descripcion ?? "",
      });
    }
  }
  return out;
}

// ─── Formato ────────────────────────────────────────────────────────────────
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));

// Fechas día/mes/año, como en toda la plataforma.
function fecha(v: unknown): string {
  const s = typeof v === "string" ? v.slice(0, 10) : "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

export type Formato = "monto" | "tc" | "cantidad";
export type Col = {
  key: string;
  // Texto fijo o función de las letras de columna (para nombrar las sumas).
  titulo: string | ((L: Record<string, string>) => string);
  valor: (f: Fila) => unknown;
  formato?: Formato;
  ancho?: number;
};

export function letra(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export const FORMATO_Z: Record<Formato, string> = {
  monto: "#,##0.00",
  tc: "0.000",
  cantidad: "#,##0.##",
};

function armarHoja(cols: Col[], filas: Fila[]): XLSX.WorkSheet {
  const L = Object.fromEntries(cols.map((c, i) => [c.key, letra(i)]));
  const head = cols.map((c) => (typeof c.titulo === "function" ? c.titulo(L) : c.titulo));
  const body = filas.map((f) => cols.map((c) => c.valor(f) ?? ""));
  const ws = XLSX.utils.aoa_to_sheet([head, ...body]);
  cols.forEach((c, ci) => {
    if (!c.formato) return;
    for (let ri = 1; ri <= body.length; ri++) {
      const cell = ws[XLSX.utils.encode_cell({ r: ri, c: ci })];
      if (cell && cell.t === "n") cell.z = FORMATO_Z[c.formato];
    }
  });
  ws["!cols"] = cols.map((c) => ({ wch: c.ancho ?? 16 }));
  return ws;
}

// ─── Columnas comunes ───────────────────────────────────────────────────────
// Campos que cada fila trae ya normalizados (prefijo _):
//   _item, _fuente, _socio, _res, _resDesc, _prod, _prodDesc, _act, _actDesc,
//   _tipo, _fecha, _periodo, _clase, _clasif, _numDoc, _ruc, _proveedor, _concepto
const colsOrigen = (opts: { socio: boolean; etiquetaTipo: string }): Col[] => [
  { key: "item", titulo: "Ítem", valor: (f) => f._item, ancho: 6 },
  { key: "fuente", titulo: "Fuente", valor: (f) => f._fuente, ancho: 8 },
  ...(opts.socio
    ? [{ key: "socio", titulo: "Socio", valor: (f: Fila) => f._socio, ancho: 22 }]
    : []),
  { key: "res", titulo: "Resultado", valor: (f) => f._res, ancho: 10 },
  { key: "resDesc", titulo: "Descripción del resultado", valor: (f) => f._resDesc, ancho: 40 },
  { key: "prod", titulo: "Producto", valor: (f) => f._prod, ancho: 10 },
  { key: "prodDesc", titulo: "Descripción del producto", valor: (f) => f._prodDesc, ancho: 40 },
  { key: "act", titulo: "Actividad", valor: (f) => f._act, ancho: 10 },
  { key: "actDesc", titulo: "Descripción de la actividad", valor: (f) => f._actDesc, ancho: 40 },
  { key: "tipo", titulo: opts.etiquetaTipo, valor: (f) => f._tipo, ancho: 24 },
];

const colsComprobante = (opts: { clasificacion: boolean }): Col[] => [
  { key: "fecha", titulo: "Fecha del comprobante", valor: (f) => f._fecha, ancho: 12 },
  { key: "periodo", titulo: "Período", valor: (f) => f._periodo, ancho: 10 },
  { key: "clase", titulo: "Tipo de comprobante", valor: (f) => f._clase, ancho: 20 },
  ...(opts.clasificacion
    ? [{ key: "clasif", titulo: "Clasificación", valor: (f: Fila) => f._clasif, ancho: 20 }]
    : []),
  { key: "numDoc", titulo: "N° de comprobante", valor: (f) => f._numDoc, ancho: 18 },
  { key: "ruc", titulo: "RUC", valor: (f) => f._ruc, ancho: 13 },
  { key: "prov", titulo: "Proveedor", valor: (f) => f._proveedor, ancho: 30 },
  { key: "concepto", titulo: "Concepto", valor: (f) => f._concepto, ancho: 40 },
];

const colsSustento: Col[] = [
  { key: "url", titulo: "URL del sustento", valor: (f) => f.url_documento, ancho: 40 },
  { key: "plataforma", titulo: "Plataforma del sustento", valor: (f) => f._plataforma, ancho: 30 },
];

const SOLO_USD = "solo comprobantes en USD";

// ─── SECO · Mec B ───────────────────────────────────────────────────────────
// Campos calculados por fila (prefijo _):
//   _usd (comprobante en dólares), _primera (primera parte del comprobante;
//   en un pago partido entre remesas el IGV y el total van solo en la primera
//   parte para no sumarlos dos veces).
const COLS_SECO_B: Col[] = [
  ...colsOrigen({ socio: false, etiquetaTipo: "Tipo de gasto" }),
  ...colsComprobante({ clasificacion: false }),
  { key: "moneda", titulo: "Moneda del comprobante", valor: (f) => f.moneda, ancho: 10 },
  {
    key: "subUsd",
    titulo: `Subtotal del comprobante USD (${SOLO_USD})`,
    valor: (f) => (f._usd ? num(f.valor_cara_usd) : null),
    formato: "monto",
  },
  {
    key: "tcPago",
    titulo: `Tipo de cambio del pago (${SOLO_USD})`,
    valor: (f) => (f._usd ? num(f.tc_pago) : null),
    formato: "tc",
  },
  {
    key: "subS",
    titulo: "Subtotal del comprobante S/ (sin IGV)",
    valor: (f) => f._subS,
    formato: "monto",
  },
  {
    key: "igv",
    titulo: "IGV del comprobante S/",
    valor: (f) => (f._primera ? num(f.igv_soles) : null),
    formato: "monto",
  },
  { key: "exo", titulo: "Exonerado de IGV", valor: (f) => f._exonerado, ancho: 10 },
  { key: "motivo", titulo: "Motivo de exoneración", valor: (f) => f._motivo, ancho: 30 },
  {
    key: "total",
    titulo: (L) => `Total del comprobante S/ (${L.subS} + ${L.igv})`,
    valor: (f) => (f._primera ? num(f.total_documento_soles) : null),
    formato: "monto",
  },
  { key: "remesa", titulo: "N° de remesa", valor: (f) => f.num_remesa, ancho: 12 },
  {
    key: "tcr",
    titulo: "Tipo de cambio de la remesa",
    valor: (f) => num(f.tc_remesa),
    formato: "tc",
  },
  {
    key: "subTcr",
    titulo: (L) =>
      `Subtotal a tipo de cambio de la remesa S/ (${L.subUsd} × ${L.tcr}; ${SOLO_USD})`,
    valor: (f) => f._subTcr,
    formato: "monto",
  },
  {
    key: "difS",
    titulo: (L) => `Diferencial cambiario S/ (${L.subS} - ${L.subTcr}; ${SOLO_USD})`,
    valor: (f) => f._difS,
    formato: "monto",
  },
  {
    key: "difUsd",
    titulo: (L) => `Diferencial cambiario USD (${L.difS} ÷ ${L.tcr}; ${SOLO_USD})`,
    valor: (f) => (f._usd ? num(f.diferencial_cambiario_usd) : null),
    formato: "monto",
  },
  {
    key: "salidaS",
    titulo: (L) => `Salida real de la partida S/ (${L.subTcr} + ${L.difS}; en soles = ${L.subS})`,
    valor: (f) => f._subS,
    formato: "monto",
  },
  {
    key: "salidaUsd",
    titulo: (L) =>
      `Salida real de la partida USD (${L.subUsd} + ${L.difUsd}; en soles = ${L.subS} ÷ ${L.tcr})`,
    valor: (f) => num(f.gasto_neto_usd),
    formato: "monto",
  },
  {
    key: "igvRecS",
    titulo: (L) => `IGV a recuperar S/ (= ${L.igv})`,
    valor: (f) => (f._primera ? num(f.igv_soles) : null),
    formato: "monto",
  },
  {
    key: "igvRecUsd",
    titulo: (L) => `IGV a recuperar USD (${L.igvRecS} ÷ ${L.tcr})`,
    valor: (f) => (f._primera ? num(f.igv_usd_informativo) : null),
    formato: "monto",
  },
  ...colsSustento,
];

// ─── SECO y CM sin remesa (CM Mec B, SECO y CM Mec A) ───────────────────────
function colsSinRemesa(opts: { mecanismo: MecanismoDetalle; partida: "SECO" | "CM" }): Col[] {
  const tituloTc =
    opts.mecanismo === "B" ? "Tipo de cambio usado en el trimestre" : "Tipo de cambio";
  return [
    ...colsOrigen({
      socio: opts.partida === "CM",
      etiquetaTipo: opts.mecanismo === "A" ? "Recurso" : "Tipo de gasto",
    }),
    ...colsComprobante({ clasificacion: opts.mecanismo === "A" }),
    { key: "moneda", titulo: "Moneda del comprobante", valor: (f) => f.moneda, ancho: 10 },
    {
      key: "subS",
      titulo: "Subtotal del comprobante S/ (sin IGV)",
      valor: (f) => num(f.gasto_neto_soles),
      formato: "monto",
    },
    {
      key: "igv",
      titulo: "IGV del comprobante S/",
      valor: (f) => num(f.igv_soles),
      formato: "monto",
    },
    { key: "exo", titulo: "Exonerado de IGV", valor: (f) => f._exonerado, ancho: 10 },
    { key: "motivo", titulo: "Motivo de exoneración", valor: (f) => f._motivo, ancho: 30 },
    {
      key: "total",
      titulo: (L) => `Total del comprobante S/ (${L.subS} + ${L.igv})`,
      valor: (f) => num(f.total_documento_soles),
      formato: "monto",
    },
    { key: "tc", titulo: tituloTc, valor: (f) => num(f.tipo_cambio), formato: "tc" },
    {
      key: "salidaS",
      titulo: (L) => `Salida real de la partida S/ (= ${L.subS})`,
      valor: (f) => num(f.gasto_neto_soles),
      formato: "monto",
    },
    {
      key: "salidaUsd",
      titulo: "Salida real de la partida USD (monto registrado en USD)",
      valor: (f) => num(f.gasto_usd),
      formato: "monto",
    },
    {
      key: "igvRecS",
      titulo: (L) => `IGV a recuperar S/ (= ${L.igv})`,
      valor: (f) => num(f.igv_soles),
      formato: "monto",
    },
    {
      key: "igvRecUsd",
      titulo: (L) => `IGV a recuperar USD (${L.igvRecS} ÷ ${L.tc})`,
      valor: (f) => {
        const igv = num(f.igv_soles);
        const tc = num(f.tipo_cambio);
        return igv != null && tc ? round2(igv / tc) : null;
      },
      formato: "monto",
    },
    ...colsSustento,
    // FE-B8: CM sin TC = registro anterior al cambio del 8-nov-2026.
    ...(opts.partida === "CM"
      ? [
          {
            key: "previo",
            titulo: "Registro",
            valor: (f: Fila) => (num(f.tipo_cambio) ? "" : LEYENDA_PREVIO_CAMBIO),
            ancho: 34,
          } as Col,
        ]
      : []),
  ];
}

// ─── CNM (A y B, en USD) ────────────────────────────────────────────────────
function colsCnm(mecanismo: MecanismoDetalle): Col[] {
  return [
    ...colsOrigen({ socio: true, etiquetaTipo: mecanismo === "A" ? "Recurso" : "Tipo de gasto" }),
    { key: "fIni", titulo: "Fecha de inicio", valor: (f) => fecha(f.fecha_inicio), ancho: 12 },
    { key: "fFin", titulo: "Fecha de fin", valor: (f) => fecha(f.fecha_fin), ancho: 12 },
    { key: "periodo", titulo: "Período", valor: (f) => f.periodo, ancho: 10 },
    { key: "cargo", titulo: "Cargo", valor: (f) => f.cargo, ancho: 24 },
    { key: "persona", titulo: "Nombre de la persona", valor: (f) => f.nombre_persona, ancho: 28 },
    { key: "desc", titulo: "Descripción", valor: (f) => f.descripcion, ancho: 40 },
    { key: "unidad", titulo: "Unidad de medida", valor: (f) => f.unidad_medida, ancho: 14 },
    {
      key: "cant",
      titulo: "Cantidad",
      valor: (f) => num(f.cantidad),
      formato: "cantidad",
      ancho: 10,
    },
    // FE-B8 (P78): soles y TC digitado; el USD lo deriva la base.
    {
      key: "cuS",
      titulo: "Costo unitario S/",
      valor: (f) => num(f.costo_unitario_soles),
      formato: "monto",
    },
    {
      key: "tcDig",
      titulo: "Tipo de cambio",
      valor: (f) => num(f._tc),
      formato: "tc",
    },
    {
      key: "cu",
      titulo: "Costo unitario USD",
      valor: (f) => num(f.costo_unitario_usd),
      formato: "monto",
    },
    {
      key: "salidaUsd",
      titulo: (L) => `Salida real de la partida USD (${L.cant} × ${L.cu})`,
      valor: (f) => num(f.gasto_usd),
      formato: "monto",
    },
    {
      key: "previo",
      titulo: "Registro",
      valor: (f) => (esPrevioAlCambio(f.costo_unitario_soles, f._tc) ? LEYENDA_PREVIO_CAMBIO : ""),
      ancho: 34,
    },
  ];
}

// ─── Guía de columnas (hoja aparte en cada descarga) ────────────────────────
// Una fila por columna de la hoja de datos: letra, nombre, qué es y cómo se
// obtiene, con las letras reales de las columnas que intervienen (pedido de
// Luva, 25-oct-2026: que alguien que nunca vio el formato lo pueda leer).
type CtxGuia = {
  L: Record<string, string>;
  mecanismo: MecanismoDetalle;
  partida: PartidaDetalle;
};
type EntradaGuia = (g: CtxGuia) => [que: string, calculo: string];

const REGISTRADO = "Dato registrado por la entidad.";
const DEL_MARCO =
  "Sale de la actividad elegida al registrar el gasto (marco lógico de la iniciativa).";

const GUIA: Record<string, EntradaGuia> = {
  item: ({ partida }) => [
    "Número correlativo del registro dentro de la partida y el trimestre; es el mismo que se ve en la pantalla.",
    `Orden por ${partida === "CNM" ? "fecha de fin" : "fecha del comprobante"}; si dos registros tienen la misma fecha, por orden de registro.${
      partida === "SECO"
        ? " Un comprobante pagado con dos remesas ocupa dos filas con el mismo ítem."
        : ""
    }`,
  ],
  fuente: () => [
    "Partida a la que se imputa el gasto: SECO (cofinanciamiento), CM (contrapartida monetaria) o CNM (contrapartida no monetaria).",
    REGISTRADO,
  ],
  socio: () => ["Socio que aporta la contrapartida.", REGISTRADO],
  res: () => ["Código del resultado del marco lógico al que se imputa el gasto.", DEL_MARCO],
  resDesc: () => ["Descripción del resultado.", DEL_MARCO],
  prod: () => ["Código del producto del marco lógico.", DEL_MARCO],
  prodDesc: () => ["Descripción del producto.", DEL_MARCO],
  act: () => ["Código de la actividad a la que se imputa el gasto.", REGISTRADO],
  actDesc: () => ["Descripción de la actividad.", DEL_MARCO],
  tipo: ({ mecanismo, partida }) => [
    mecanismo === "A"
      ? "Recurso de la línea presupuestal a la que se imputa el gasto."
      : "Tipo de gasto de la línea presupuestal a la que se imputa el gasto.",
    partida === "CNM"
      ? REGISTRADO
      : `${REGISTRADO} Si el comprobante sale de un contrato, viene del producto del contrato.`,
  ],
  fecha: () => [
    "Fecha de emisión del comprobante (día/mes/año).",
    `${REGISTRADO} Decide el trimestre del registro.`,
  ],
  periodo: ({ partida }) => [
    "Trimestre en que se reporta el registro (por ejemplo, 2026-Q3 = julio a setiembre de 2026).",
    `Sale de la ${partida === "CNM" ? "fecha de fin" : "fecha del comprobante"}. Un gasto de un trimestre ya cerrado se reporta en el trimestre abierto, con nota de regularización.`,
  ],
  clase: () => [
    "Tipo de documento de sustento: factura, boleta, recibo por honorarios, rendición de gastos, declaración jurada, etc.",
    REGISTRADO,
  ],
  clasif: () => ["Vínculo del gasto: contrato, acuerdo de servicios o gasto directo.", REGISTRADO],
  numDoc: () => ["Número (serie y correlativo) del comprobante.", REGISTRADO],
  ruc: () => ["RUC del proveedor.", REGISTRADO],
  prov: () => ["Nombre o razón social del proveedor.", REGISTRADO],
  concepto: () => ["Descripción del gasto según el comprobante.", REGISTRADO],
  moneda: () => [
    "Moneda en que se emitió el comprobante: PEN (soles) o USD (dólares).",
    REGISTRADO,
  ],
  subUsd: ({ L }) => [
    "Monto del comprobante en dólares, sin IGV.",
    `Solo comprobantes en USD. Equivale a ${L.subS} ÷ ${L.tcPago}.`,
  ],
  tcPago: () => [
    "Tipo de cambio con que se pagó al proveedor (soles por dólar).",
    `Solo comprobantes en USD. ${REGISTRADO} Tres decimales.`,
  ],
  subS: ({ L, mecanismo, partida }) =>
    mecanismo === "B" && partida === "SECO"
      ? [
          "Monto del comprobante en soles, sin IGV. Es la base que se imputa a la partida.",
          `Comprobantes en soles: ${REGISTRADO.toLowerCase()} Comprobantes en USD: ${L.subUsd} × ${L.tcPago} (lo pagado en soles). Si el pago se partió entre dos remesas, cada fila trae la parte aplicada a su remesa.`,
        ]
      : ["Monto del comprobante en soles, sin IGV.", REGISTRADO],
  igv: ({ mecanismo, partida }) => [
    "IGV del comprobante en soles. No forma parte de la salida real de la partida: se recupera por un proceso aparte.",
    `${REGISTRADO}${
      mecanismo === "B" && partida === "SECO"
        ? " En un pago partido entre remesas va solo en la primera fila, para no sumarlo dos veces."
        : ""
    }`,
  ],
  exo: () => ["Indica si el comprobante está exonerado de IGV (Sí / No).", REGISTRADO],
  motivo: () => ["Motivo de la exoneración de IGV, si la hay.", REGISTRADO],
  total: ({ L }) => ["Monto total del comprobante en soles, con IGV.", `${L.subS} + ${L.igv}.`],
  remesa: () => [
    "Remesa del programa que financia el comprobante.",
    "Elegida al registrar el comprobante.",
  ],
  tcr: () => [
    "Tipo de cambio de la remesa (soles por dólar). Es el que usa el programa para llevar el gasto a dólares.",
    "Dato de la remesa. Tres decimales.",
  ],
  subTcr: ({ L }) => [
    "Subtotal del comprobante en soles, calculado con el tipo de cambio de la remesa en vez del tipo de cambio del pago.",
    `Solo comprobantes en USD. ${L.subUsd} × ${L.tcr}.`,
  ],
  difS: ({ L }) => [
    "Diferencia en soles por haber pagado a un tipo de cambio distinto al de la remesa. Positiva si se pagaron más soles de los que daría el tipo de cambio de la remesa.",
    `Solo comprobantes en USD. ${L.subS} - ${L.subTcr}.`,
  ],
  difUsd: ({ L }) => [
    "La misma diferencia, expresada en dólares al tipo de cambio de la remesa.",
    `Solo comprobantes en USD. ${L.difS} ÷ ${L.tcr}.`,
  ],
  salidaS: ({ L, mecanismo, partida }) =>
    mecanismo === "B" && partida === "SECO"
      ? [
          "Lo que sale de la partida en soles, sin IGV: el subtotal a tipo de cambio de la remesa más el diferencial cambiario.",
          `Comprobantes en USD: ${L.subTcr} + ${L.difS} (da lo mismo que ${L.subS}). Comprobantes en soles: ${L.subS}.`,
        ]
      : ["Lo que sale de la partida en soles, sin IGV.", `Igual a ${L.subS}.`],
  salidaUsd: ({ L, mecanismo, partida }) => {
    if (partida === "CNM")
      return ["Valor de la contrapartida no monetaria en dólares.", `${L.cant} × ${L.cu}.`];
    if (mecanismo === "B" && partida === "SECO")
      return [
        "Lo que sale de la partida en dólares, sin IGV. Es lo que se descuenta del saldo de la remesa.",
        `Comprobantes en USD: ${L.subUsd} + ${L.difUsd}. Comprobantes en soles: ${L.subS} ÷ ${L.tcr}. En ambos casos equivale a ${L.salidaS} ÷ ${L.tcr}.`,
      ];
    return [
      "Lo que sale de la partida en dólares, sin IGV.",
      mecanismo === "A"
        ? "Monto en dólares registrado por la entidad con el comprobante."
        : `Monto en dólares registrado con el comprobante, al tipo de cambio de referencia (${L.tc}).`,
    ];
  },
  igvRecS: ({ L }) => [
    "IGV en soles que se recupera por un proceso aparte. No forma parte de la salida real.",
    `Igual a ${L.igv}.`,
  ],
  igvRecUsd: ({ L, mecanismo, partida }) => [
    "El IGV a recuperar, expresado en dólares.",
    mecanismo === "B" && partida === "SECO"
      ? `${L.igvRecS} ÷ ${L.tcr} (tipo de cambio de la remesa).`
      : `${L.igvRecS} ÷ ${L.tc}.`,
  ],
  tc: ({ mecanismo }) => [
    mecanismo === "B"
      ? "Tipo de cambio usado en el financiamiento SECO durante el trimestre (el de la remesa), digitado por la entidad (soles por dólar)."
      : "Tipo de cambio registrado con el comprobante (soles por dólar).",
    `${REGISTRADO} Tres decimales.`,
  ],
  url: () => ["Enlace al documento o carpeta de sustento.", REGISTRADO],
  plataforma: () => ["Dónde está guardado el sustento (Drive, OneDrive, etc.).", REGISTRADO],
  fIni: () => ["Fecha de inicio del aporte valorizado.", REGISTRADO],
  fFin: () => [
    "Fecha de fin del aporte valorizado.",
    `${REGISTRADO} Decide el trimestre del registro.`,
  ],
  cargo: () => ["Cargo de la persona cuyo aporte se valoriza.", REGISTRADO],
  persona: () => ["Nombre de la persona cuyo aporte se valoriza.", REGISTRADO],
  desc: () => ["Descripción del aporte.", REGISTRADO],
  unidad: () => ["Unidad en que se mide el aporte (hora, día, mes, etc.).", REGISTRADO],
  cant: () => ["Cantidad de unidades aportadas.", REGISTRADO],
  cu: () => [
    "Valor de una unidad en dólares.",
    "Lo calcula la base: costo unitario S/ ÷ tipo de cambio. En registros anteriores al 8-nov-2026, dato registrado por la entidad en USD.",
  ],
  cuS: () => ["Valor de una unidad en soles.", REGISTRADO],
  tcDig: ({ mecanismo }) => [
    mecanismo === "A"
      ? "Promedio de los tipos de cambio usados en el cofinanciamiento SECO (soles por dólar)."
      : "Tipo de cambio del cofinanciamiento SECO usado en el trimestre, el de la remesa (soles por dólar).",
    REGISTRADO,
  ],
  previo: () => [
    `"${LEYENDA_PREVIO_CAMBIO}" si al registro le faltan soles o tipo de cambio.`,
    "La entidad lo puede completar editando el mismo registro; la base recalcula el USD.",
  ],
};

export const NOMBRE_HOJA_GUIA = "Guía de columnas";

/** Filas de la guía (letra, nombre, qué es, cómo se obtiene), sin armar la hoja. */
export function filasGuia(
  cols: Col[],
  mecanismo: MecanismoDetalle,
  partida: PartidaDetalle,
): { key: string; fila: [string, string, string, string] }[] {
  const L = Object.fromEntries(cols.map((c, i) => [c.key, letra(i)]));
  return cols.map((c, i) => {
    const [que, calculo] = GUIA[c.key]?.({ L, mecanismo, partida }) ?? ["", ""];
    return {
      key: c.key,
      fila: [letra(i), typeof c.titulo === "function" ? c.titulo(L) : c.titulo, que, calculo],
    };
  });
}

export function armarGuia(
  cols: Col[],
  mecanismo: MecanismoDetalle,
  partida: PartidaDetalle,
): XLSX.WorkSheet {
  const filas = filasGuia(cols, mecanismo, partida).map((g) => g.fila);
  const ws = XLSX.utils.aoa_to_sheet([
    ["Columna", "Nombre de la columna", "Qué es", "Cómo se obtiene"],
    ...filas,
  ]);
  ws["!cols"] = [{ wch: 9 }, { wch: 45 }, { wch: 70 }, { wch: 70 }];
  return ws;
}

// ─── Normalización de filas ─────────────────────────────────────────────────
function origen(
  r: Fila,
  marco: Map<string, NodoMarco>,
  ctx: ContextoDetalle,
  fuente: string,
): Fila {
  const act = (r.actividad as string | null) ?? "";
  const m = act ? marco.get(act) : undefined;
  const tipo = (r.tipo_gasto as string | null) ?? "";
  return {
    _fuente: fuente,
    _socio: r.socio ?? "",
    _res: m?.resultado || (r.resultado as string | null) || "",
    _resDesc: m?.resultadoDesc ?? "",
    _prod: m?.producto ?? "",
    _prodDesc: m?.productoDesc ?? "",
    _act: act,
    _actDesc: r.actividad_desc ?? "",
    _tipo: tipo ? (ctx.tipos.get(tipo) ?? tipo) : "",
  };
}

function datosComprobante(r: Fila, ctx: ContextoDetalle, concepto: unknown): Fila {
  const clase = r.clase_doc as string | null;
  return {
    _fecha: fecha(r.fecha),
    _periodo: r.periodo ?? "",
    _clase: clase ? etiquetaClaseDoc(clase, ctx.clases) : "",
    _clasif: etiquetaClasificacionMecA(r.clasificacion as string | null),
    _numDoc: r.num_doc ?? "",
    _ruc: r.ruc ?? "",
    _proveedor: r.proveedor ?? "",
    _concepto: concepto ?? "",
  };
}

const siNo = (v: unknown) => (v == null ? "" : v ? "Sí" : "No");

// Ítem: el de la pantalla si viene (`itemPorId`), si no, el mismo correlativo
// de la pantalla (lib/item-correlativo: fecha, creación, id).
function asignarItems<T>(
  filas: T[],
  id: (f: T) => string,
  clave: (f: T) => { fecha: string | null; createdAt: string | null },
  itemPorId?: Map<string, number | null>,
): Map<string, number | null> {
  if (itemPorId) return itemPorId;
  const unicas = new Map<string, T>();
  for (const f of filas) if (!unicas.has(id(f))) unicas.set(id(f), f);
  const numeradas = numerarPorPartida(
    Array.from(unicas.values()),
    () => "P",
    (f) => ({ id: id(f), ...clave(f) }),
  );
  return new Map(numeradas.map((f) => [id(f), f.item]));
}

const porItem = (a: Fila, b: Fila) => {
  const x = (a._item as number | null) ?? Infinity;
  const y = (b._item as number | null) ?? Infinity;
  return x === y ? 0 : x - y;
};

// ─── API ────────────────────────────────────────────────────────────────────
export type ParamsDetalle = {
  entidadId: string;
  mecanismo: MecanismoDetalle;
  periodo: string;
  partida: PartidaDetalle;
  // Ítem de la pantalla por id (comprobante o valorización CNM), para que el
  // Excel del botón traiga exactamente los números que se ven.
  itemPorId?: Map<string, number | null>;
  ctx?: ContextoDetalle;
};

/** Columnas y filas ya normalizadas de una partida, sin armar la hoja (las usa el Informe financiero trimestral). */
export type DetallePreparado = { cols: Col[]; filas: Fila[]; entidad: string };

/** Arma la hoja de una partida (sin descargar). `registros` = filas de datos. */
export async function hojaDetalleFinanciero(
  p: ParamsDetalle,
): Promise<{ hoja: XLSX.WorkSheet; guia: XLSX.WorkSheet; registros: number; entidad: string }> {
  const { cols, filas, entidad } = await prepararDetalleFinanciero(p);
  return {
    hoja: vacia(filas, () => armarHoja(cols, filas)),
    guia: armarGuia(cols, p.mecanismo, p.partida),
    registros: filas.length,
    entidad,
  };
}

export async function prepararDetalleFinanciero(p: ParamsDetalle): Promise<DetallePreparado> {
  const [ctx, marco] = await Promise.all([
    p.ctx ? Promise.resolve(p.ctx) : cargarContextoDetalle(p.mecanismo),
    marcoLogico(p.entidadId),
  ]);

  if (p.partida === "CNM") {
    const cnm = await paginas<Fila>(vista("v_descarga_cnm", p.entidadId, p.periodo, "fecha_fin"));
    const items = asignarItems(
      cnm,
      (r) => String(r.id),
      (r) => ({
        fecha: (r.fecha_fin as string | null) ?? (r.fecha_inicio as string | null),
        createdAt: (r.created_at as string | null) ?? null,
      }),
      p.itemPorId,
    );
    const filas = cnm
      .map((r) => ({
        ...r,
        ...origen(r, marco, ctx, "CNM"),
        _item: items.get(String(r.id)) ?? null,
      }))
      .sort(porItem);
    // FE-B8: TC digitado (valorizaciones_cnm.tipo_cambio), por id. Si la
    // lectura falla, la columna queda vacía y la descarga sigue.
    let tcs = new Map<string, { soles: number | null; tc: number | null }>();
    try {
      tcs = await fetchCnmSolesTc((filas as Fila[]).map((r) => String(r.id)));
    } catch {
      /* sin TC digitado */
    }
    for (const f of filas as Fila[]) f._tc = tcs.get(String(f.id))?.tc ?? null;
    return { cols: colsCnm(p.mecanismo), filas, entidad: nombreEntidad(cnm) };
  }

  if (p.mecanismo === "B" && p.partida === "SECO") {
    const seco = await paginas<Fila>(
      vista("v_descarga_comprobantes", p.entidadId, p.periodo, "fecha"),
    );
    const extras = p.itemPorId
      ? new Map<string, ExtraComprobante>()
      : await extrasComprobantes(seco.map((r) => String(r.comprobante_id)));
    const items = asignarItems(
      seco,
      (r) => String(r.comprobante_id),
      (r) => ({
        fecha: (r.fecha as string | null) ?? null,
        createdAt: extras.get(String(r.comprobante_id))?.created_at ?? null,
      }),
      p.itemPorId,
    );
    const filas = seco
      .map((r) => {
        const usd = r.moneda === "USD";
        const subS = num(r.importe_soles_aplicado) ?? num(r.gasto_neto_soles);
        const subTcr =
          usd && r.valor_cara_usd != null && r.tc_remesa != null
            ? round2(Number(r.valor_cara_usd) * Number(r.tc_remesa))
            : null;
        return {
          ...r,
          ...origen(r, marco, ctx, "SECO"),
          ...datosComprobante(r, ctx, r.concepto),
          _item: items.get(String(r.comprobante_id)) ?? null,
          _usd: usd,
          _subS: subS,
          _subTcr: subTcr,
          _difS: usd && subS != null && subTcr != null ? round2(subS - subTcr) : null,
          _exonerado: siNo(r.exonerado_igv),
          _motivo: r.motivo_exoneracion ?? "",
          _plataforma: r.plataforma_doc ?? "",
        } as Fila;
      })
      // Mismo ítem (pago partido): ordena sus partes por remesa.
      .sort(
        (a, b) =>
          porItem(a, b) || String(a.num_remesa ?? "").localeCompare(String(b.num_remesa ?? "")),
      );
    const vistos = new Set<string>();
    for (const f of filas) {
      const id = String(f.comprobante_id);
      f._primera = !vistos.has(id);
      vistos.add(id);
    }
    return { cols: COLS_SECO_B, filas, entidad: nombreEntidad(seco) };
  }

  // Sin remesa: CM Mec B (v_descarga_comprobantes_cm) o SECO/CM Mec A.
  const base =
    p.mecanismo === "B"
      ? await paginas<Fila>(vista("v_descarga_comprobantes_cm", p.entidadId, p.periodo, "fecha"))
      : (
          await paginas<Fila>(
            vista("v_descarga_comprobantes_mec_a", p.entidadId, p.periodo, "fecha"),
          )
        ).filter((r) => ((r.fuente as string | null) ?? "SECO") === p.partida);
  const extras = await extrasComprobantes(base.map((r) => String(r.comprobante_id)));
  const items = asignarItems(
    base,
    (r) => String(r.comprobante_id),
    (r) => ({
      fecha: (r.fecha as string | null) ?? null,
      createdAt: (r.created_at as string | null) ?? null,
    }),
    p.itemPorId,
  );
  const filas = base
    .map((r) => {
      const ex = extras.get(String(r.comprobante_id));
      return {
        ...r,
        ...origen(r, marco, ctx, p.partida),
        ...datosComprobante(r, ctx, r.glosa),
        _item: items.get(String(r.comprobante_id)) ?? null,
        _exonerado: siNo(ex?.exonerado_igv),
        _motivo: ex?.motivo_exoneracion ?? "",
        _plataforma: ex?.plataforma_doc ?? "",
      } as Fila;
    })
    .sort(porItem);
  const cols = colsSinRemesa({ mecanismo: p.mecanismo, partida: p.partida as "SECO" | "CM" });
  return { cols, filas, entidad: nombreEntidad(base) };
}

// Nombre de la entidad desde la vista (v_descarga_comprobantes no lo trae).
const nombreEntidad = (filas: Fila[]) => String(filas[0]?.entidad ?? "");

const vacia = (filas: unknown[], hoja: () => XLSX.WorkSheet) =>
  filas.length ? hoja() : XLSX.utils.aoa_to_sheet([["Sin registros en el trimestre"]]);

export const NOMBRE_HOJA_DETALLE: Record<PartidaDetalle, string> = {
  SECO: "SECO",
  CM: "Contrapartida monetaria",
  CNM: "Contrapartida no monetaria",
};

/** Botón del trimestral: arma y descarga el Excel de UNA partida. Devuelve cuántas filas trae. */
export async function descargarDetalleFinanciero(
  p: ParamsDetalle & { entidadNombre: string },
): Promise<number> {
  const { hoja, guia, registros, entidad } = await hojaDetalleFinanciero(p);
  if (registros === 0) return 0;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hoja, NOMBRE_HOJA_DETALLE[p.partida]);
  XLSX.utils.book_append_sheet(wb, guia, NOMBRE_HOJA_GUIA);
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60);
  XLSX.writeFile(demoWb(wb),
    `detalle_financiero_${p.partida}_${safe(p.entidadNombre || entidad || "entidad")}_${p.periodo}.xlsx`,
  );
  return registros;
}
