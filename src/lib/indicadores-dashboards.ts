/**
 * IND-04 — Especificación de gráficos por indicador para el Tablero de Control.
 *
 * Cada dashboard se arma genéricamente desde `v_contribucion_detalle_publico`
 * (detalle anonimizado de contribuciones aprobadas). Un spec define qué campo
 * del `campos_json` (o columna genero/region/entidad) se grafica y cómo.
 * Los indicadores sin spec usan DEFAULT_SPECS (proyecto / género / región).
 */

import { CAMPOS_JSON as CJ, CAMPOS_COMUNES, CAMPOS_ANIO } from "./tramas-config";
import { montoPEN } from "./moneda";

const fmtNumero = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });

/**
 * Valor o meta de un indicador de programa para mostrar en pantalla. Si la
 * unidad de medida del catálogo está en soles (contiene "S/" o "SOLES"), el
 * monto va con "S/" delante; si no, el número tal cual.
 */
export function fmtValorIndicador(n: number, unidadMedida: string | null | undefined): string {
  return /S\/|SOLES/i.test(unidadMedida ?? "") ? montoPEN(n, 0) : fmtNumero.format(n);
}

export type CampoEspecial = "__entidad" | "__genero" | "__region" | "__edad";
export type ChartSpec = {
  titulo: string;
  /** Nombre exacto del campo en campos_json, o un campo especial. */
  campo: string | CampoEspecial;
  tipo: "donut" | "barras" | "barrasH" | "mapa" | "multi";
  /** Para __edad: campo fecha de nacimiento en campos_json. */
  campoFecha?: string;
  /** Limitar a las N categorías más frecuentes (resto se agrupa en "Otros"). */
  top?: number;
  /** Si está, suma este campo numérico del campos_json por categoría (en vez de contar filas). */
  sumar?: string;
  /** Para tipo "multi": suma cada campo numérico y grafica una barra por etiqueta. */
  series?: { campo: string; label: string }[];
};

/**
 * Año del dato dentro de una fila de trama (AÑO o PERIODO_DE_MEDICION_AÑO).
 * El valor llega como número o como texto ("2024", 2024): se toma el primer
 * año de cuatro cifras. null si la fila no trae año.
 */
export function anioDeTrama(campos: Record<string, unknown> | null | undefined): number | null {
  if (!campos) return null;
  for (const campo of CAMPOS_ANIO) {
    const v = campos[campo];
    if (v == null) continue;
    const m = String(v).match(/(?:19|20)\d{2}/);
    if (m) return Number(m[0]);
  }
  return null;
}

/** Año más reciente presente en un conjunto de filas de trama; null si ninguna trae año. */
export function anioMasReciente(filas: (Record<string, unknown> | null | undefined)[]): number | null {
  let max: number | null = null;
  for (const f of filas) {
    const a = anioDeTrama(f);
    if (a != null && (max == null || a > max)) max = a;
  }
  return max;
}

export const DEFAULT_SPECS: ChartSpec[] = [
  { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  { titulo: "Por género", campo: "__genero", tipo: "donut" },
  { titulo: "Por región", campo: "__region", tipo: "mapa" },
];

export const DASHBOARD_SPECS: Record<string, ChartSpec[]> = {
  "I.I.1": [
    { titulo: "Valor FOB por cadena de valor (USD)", campo: CJ["I.I.1"].CdV, tipo: "barras", sumar: CJ["I.I.1"].VALOR_FOB_TOTAL },
    { titulo: "Volumen exportado por cadena (kg)", campo: CJ["I.I.1"].CdV, tipo: "barras", sumar: CJ["I.I.1"].KG_EXPORTADOS },
    { titulo: "Valor FOB por año (USD)", campo: CAMPOS_COMUNES.ANIO, tipo: "barras", sumar: CJ["I.I.1"].VALOR_FOB_TOTAL },
    { titulo: "Valor FOB: primario vs. derivado (USD)", campo: "__multi", tipo: "multi", series: [
      { campo: CJ["I.I.1"].VALOR_FOB_PRIMARIO, label: "Primario" },
      { campo: CJ["I.I.1"].VALOR_FOB_DERIVADO, label: "Derivado" },
    ] },
    { titulo: "Valor FOB por región de origen (USD)", campo: CJ["I.I.1"].REGION_ORIGEN, tipo: "mapa", sumar: CJ["I.I.1"].VALOR_FOB_TOTAL },
  ],
  "I.I.2": [
    { titulo: "Empleos totales por cadena de valor", campo: CJ["I.I.2"].CdV, tipo: "barras", sumar: CJ["I.I.2"].EMPLEOS_TOTAL },
    { titulo: "Empleos por tipo", campo: "__multi", tipo: "multi", series: [
      { campo: CJ["I.I.2"].EMPLEOS_CREADOS, label: "Creados" },
      { campo: CJ["I.I.2"].EMPLEOS_RETENIDOS, label: "Retenidos" },
      { campo: CJ["I.I.2"].EMPLEOS_MEJORADOS, label: "Mejorados" },
    ] },
    { titulo: "Empleos creados por región", campo: CJ["I.I.2"].REGION_EMPLEO_CREADO, tipo: "mapa", sumar: CJ["I.I.2"].EMPLEOS_CREADOS },
    { titulo: "Empleos creados por género", campo: "__multi", tipo: "multi", series: [
      { campo: CJ["I.I.2"].EMPLEOS_CREADOS_FEMENINO, label: "Femenino" },
      { campo: CJ["I.I.2"].EMPLEOS_CREADOS_MASCULINO, label: "Masculino" },
    ] },
  ],
  "I.I.4": [
    { titulo: "Producción total por cadena (TN)", campo: CJ["I.I.4"].CADENA_DE_VALOR, tipo: "barras", sumar: CJ["I.I.4"].PRODUCCION_TN },
    { titulo: "Producción total por región (TN)", campo: CJ["I.I.4"].REGION, tipo: "mapa", sumar: CJ["I.I.4"].PRODUCCION_TN },
    { titulo: "Productores por cadena de valor", campo: CJ["I.I.4"].CADENA_DE_VALOR, tipo: "barras", sumar: CJ["I.I.4"].NUMERO_PRODUCTORES },
    { titulo: "Productores por género", campo: CJ["I.I.4"].GENERO_PRODUCTORES, tipo: "donut", sumar: CJ["I.I.4"].NUMERO_PRODUCTORES },
  ],
  "R2.P3.I1": [
    { titulo: "Personas por tipo de acción formativa", campo: CJ["R2.P3.I1"].TIPO_ACCION_FORMATIVA, tipo: "donut" },
    { titulo: "Por género", campo: "__genero", tipo: "donut" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
    { titulo: "Por cadena de valor", campo: CJ["R2.P3.I1"].CdV, tipo: "barras" },
    { titulo: "Por departamento de la acción formativa", campo: CJ["R2.P3.I1"].DEPARTAMENTO_ACCION_FORMATIVA, tipo: "mapa" },
    { titulo: "Por modalidad", campo: CJ["R2.P3.I1"].MODALIDAD_ACCION_FORMATIVA, tipo: "donut" },
    { titulo: "Aplicó el aprendizaje", campo: CJ["R2.P3.I1"].APLICO_APRENDIZAJE, tipo: "donut" },
    { titulo: "Por rango etario", campo: "__edad", tipo: "barras", campoFecha: CJ["R2.P3.I1"].FEC_NAC_PARTICIPANTE },
  ],
  "R2.I5": [
    { titulo: "Recibió acción formativa", campo: CJ["R2.I5"].RECIBIO_ACCION_FORMATIVA, tipo: "donut" },
    { titulo: "Aplica aprendizaje", campo: CJ["R2.I5"].APLICA_APRENDIZAJE_AF, tipo: "donut" },
    { titulo: "Certificó competencias (CCL)", campo: CJ["R2.I5"].CERTIFICO_CCL, tipo: "donut" },
    { titulo: "Por género", campo: "__genero", tipo: "donut" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
    { titulo: "Por rango etario", campo: "__edad", tipo: "barras", campoFecha: CJ["R2.I5"].FEC_NAC_PARTICIPANTE },
  ],
  "R2.P5.I2": [
    { titulo: "Por perfil ocupacional evaluado", campo: CJ["R2.P5.I2"].PERFIL_OCUPACIONAL_EVALUADO, tipo: "barrasH", top: 8 },
    { titulo: "Por cadena de valor", campo: CJ["R2.P5.I2"].CdV_PERFIL, tipo: "barras" },
    { titulo: "Aprobó certificación", campo: CJ["R2.P5.I2"].APROBO_CERTIFICADO, tipo: "donut" },
    { titulo: "Por género", campo: "__genero", tipo: "donut" },
    { titulo: "Por departamento de procedencia", campo: CJ["R2.P5.I2"].DEPARTAMENTO_PROCEDENCIA, tipo: "mapa" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  ],
  "R2.P5.I1": [
    { titulo: "Normas por etapa", campo: CJ["R2.P5.I1"].ETAPA_DE_ESTANDAR, tipo: "barras" },
    { titulo: "Por cadena de valor", campo: CJ["R2.P5.I1"].CdV, tipo: "barras" },
    { titulo: "Por departamento de la entidad CCL", campo: CJ["R2.P5.I1"].DEPARTAMENTO_ENTIDAD_CCL, tipo: "mapa" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  ],
  "R2.P1.I1": [
    { titulo: "Por cadena de valor", campo: CJ["R2.P1.I1"].CdV_PRODUCTO, tipo: "barras" },
    { titulo: "Por etapa de la cadena de producción", campo: CJ["R2.P1.I1"].ETAPA_CdV, tipo: "donut" },
    { titulo: "Por tipo de organización", campo: CJ["R2.P1.I1"].TIPO_ORGANIZACION, tipo: "donut" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  ],
  "R2.P1.I2": [
    { titulo: "Por cadena de valor", campo: CJ["R2.P1.I2"].CdV_INNOVACION, tipo: "barras" },
    { titulo: "Por tipo de organización", campo: CJ["R2.P1.I2"].TIPO_ORGANIZACION, tipo: "donut" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  ],
  "R2.P2.I1": [
    { titulo: "Por tipo de acción", campo: CJ["R2.P2.I1"].TIPO_ACCION, tipo: "donut" },
    { titulo: "Por etapa de implementación", campo: CJ["R2.P2.I1"].ETAPA_IMPLEMENTACION, tipo: "barrasH" },
    { titulo: "Por cadena de valor", campo: CJ["R2.P2.I1"].CdV, tipo: "barras" },
    { titulo: "Por tipo de organización", campo: CJ["R2.P2.I1"].TIPO_ORGANIZACION, tipo: "donut" },
  ],
  "R2.P4.I1": [
    { titulo: "Por cadena de valor", campo: CJ["R2.P4.I1"].CdV, tipo: "barras" },
    { titulo: "Por tipo de organización", campo: CJ["R2.P4.I1"].TIPO_ORGANIZACION, tipo: "donut" },
    { titulo: "Por departamento", campo: CJ["R2.P4.I1"].DEPARTAMENTO_ORG, tipo: "mapa" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  ],
  "R2.I1": [
    { titulo: "Por tipo de mercado", campo: CJ["R2.I1"].TIPO_MERCADO, tipo: "donut" },
    { titulo: "Por acceso a mercado", campo: CJ["R2.I1"].ACCESO_MERCADO, tipo: "donut" },
    { titulo: "Por tipo de organización", campo: CJ["R2.I1"].TIPO_ORG_FINANCIADA, tipo: "donut" },
    { titulo: "Por país de destino", campo: CJ["R2.I1"].PAIS_DESTINO, tipo: "barras", top: 8 },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  ],
  "R1.P2.I1": [
    { titulo: "Por categoría de trámite", campo: CJ["R1.P2.I1"].CATEGORIA_TRAMITE, tipo: "donut" },
    { titulo: "Por temática", campo: CJ["R1.P2.I1"].TEMATICA_RELACIONADA, tipo: "barrasH" },
    { titulo: "Por proyecto / iniciativa", campo: "__entidad", tipo: "barrasH" },
  ],
};

export function specsPara(codigo: string): ChartSpec[] {
  return DASHBOARD_SPECS[codigo] ?? DEFAULT_SPECS;
}

export type ContribPublicaRow = {
  indicador_codigo: string;
  entidad_id: string;
  anio: number;
  numero_periodo: number | null;
  valor_numerico: number | null;
};

/**
 * Agrega el último período con dato por entidad+indicador y suma por
 * indicador. Es la regla de "valor vigente" del Tablero de Control.
 */
export function avanceAgregado(rows: ContribPublicaRow[]): Map<string, number> {
  const ultimo = new Map<string, ContribPublicaRow>();
  for (const r of rows) {
    const k = `${r.indicador_codigo}::${r.entidad_id}`;
    const prev = ultimo.get(k);
    if (
      !prev ||
      r.anio > prev.anio ||
      (r.anio === prev.anio && (r.numero_periodo ?? 0) > (prev.numero_periodo ?? 0))
    ) {
      ultimo.set(k, r);
    }
  }
  const suma = new Map<string, number>();
  for (const r of ultimo.values()) {
    if (r.valor_numerico == null) continue;
    suma.set(r.indicador_codigo, (suma.get(r.indicador_codigo) ?? 0) + r.valor_numerico);
  }
  return suma;
}

export function rangoEtario(fechaNac: unknown): string | null {
  if (fechaNac == null) return null;
  const d = new Date(String(fechaNac));
  if (Number.isNaN(d.getTime())) return null;
  const edad = Math.floor((Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000));
  if (edad < 18 || edad > 110) return null;
  if (edad <= 35) return "18 a 35";
  if (edad <= 45) return "36 a 45";
  if (edad <= 55) return "46 a 55";
  if (edad <= 65) return "56 a 65";
  return "Más de 65";
}
export const ORDEN_ETARIO = ["18 a 35", "36 a 45", "46 a 55", "56 a 65", "Más de 65"];

// ── Impacto: KPIs numéricos (sumas / ratio) con variación interanual ─────────
export type KpiNum = {
  label: string;
  /** Campo a sumar (omítelo si usás ratio). */
  campo?: string;
  /** KPI derivado: suma(num) / suma(den). */
  ratio?: { num: string; den: string };
  unidad?: string;
  /** Mostrar variación interanual (agrupando por el campo "AÑO"). */
  variacion?: boolean;
};

export const KPIS_NUMERICOS: Record<string, KpiNum[]> = {
  "I.I.1": [
    { label: "Valor FOB", campo: CJ["I.I.1"].VALOR_FOB_TOTAL, unidad: "USD", variacion: true },
    { label: "Volumen exportado", campo: CJ["I.I.1"].KG_EXPORTADOS, unidad: "kg", variacion: true },
  ],
  "I.I.2": [
    { label: "Empleos totales", campo: CJ["I.I.2"].EMPLEOS_TOTAL },
    { label: "Empleos creados", campo: CJ["I.I.2"].EMPLEOS_CREADOS, variacion: true },
    { label: "Empleos retenidos", campo: CJ["I.I.2"].EMPLEOS_RETENIDOS },
    { label: "Empleos mejorados", campo: CJ["I.I.2"].EMPLEOS_MEJORADOS },
  ],
  "I.I.4": [
    { label: "Productores", campo: CJ["I.I.4"].NUMERO_PRODUCTORES },
    { label: "Producción", campo: CJ["I.I.4"].PRODUCCION_TN, unidad: "TN" },
    { label: "Superficie", campo: CJ["I.I.4"].SUPERFICIE_HAS, unidad: "ha" },
    { label: "Productividad", ratio: { num: CJ["I.I.4"].PRODUCCION_TN, den: CJ["I.I.4"].SUPERFICIE_HAS }, unidad: "TN/ha" },
  ],
};

/** Convierte un valor de campos_json a número (tolera strings con separadores). */
export function numDe(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(String(v).replace(/[^0-9.,-]/g, "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}
