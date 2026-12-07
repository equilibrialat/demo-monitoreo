/**
 * IND-01 — Estructura estática del Marco Lógico del programa (demo, ficticio) y
 * mapa de fichas técnicas descargables.
 *
 * Fuente: catálogo de indicadores ficticio de la demo. Es contenido metodológico del programa (no datos):
 * cambia solo si el ML del programa cambia, por eso vive en código y no en BD.
 *
 * La denominación/unidad/meta "vivas" de cada indicador se leen de
 * `indicadores_programa_catalogo` (Supabase); este módulo aporta lo que la BD
 * no tiene hoy: el árbol del ML (impacto → resultados → productos), el texto
 * de cada nodo y qué ficha técnica corresponde a cada código.
 */

/** Códigos con ficha técnica en `public/fichas-indicadores/<codigo>.xlsx`. */
export const FICHAS_DISPONIBLES = [
  "I.I.1",
  "I.I.2",
  "I.I.3",
  "I.I.4",
  "I.I.C1",
  "I.I.C2",
  "R1.I1",
  "R1.I2",
  "R1.P1.I1",
  "R1.P2.I1",
  "R1.P3.I1",
  "R1.P4.I1",
  "R2.I1",
  "R2.I2",
  "R2.I4",
  "R2.I5",
  "R2.P1.I1",
  "R2.P1.I2",
  "R2.P2.I1",
  "R2.P3.I1",
  "R2.P4.I1",
  "R2.P5.I1",
  "R2.P5.I2",
] as const;

export function fichaUrl(codigo: string): string | null {
  return (FICHAS_DISPONIBLES as readonly string[]).includes(codigo)
    ? `/fichas-indicadores/${codigo}.xlsx`
    : null;
}

// ── Árbol del Marco Lógico ──────────────────────────────────────────────────

export type MlIndicador = {
  codigo: string;
  /** Denominación de respaldo si el código no está en el catálogo de BD. */
  denominacion: string;
  vinculoSeco?: string;
};

export const ML_IMPACTO_TEXTO =
  "Las organizaciones productivas y las instituciones aliadas mejoran sus ingresos y el empleo local de manera sostenible en los territorios atendidos";

export type MlResultado = {
  id: "R1" | "R2" | "R3";
  texto: string;
  productos: { id: string; texto: string }[];
};

// DEMO: marco lógico ficticio (no corresponde a ningún programa real).
export const ML_RESULTADOS: MlResultado[] = [
  {
    id: "R1",
    texto: "Entorno institucional y de servicios más favorable para los emprendimientos y las organizaciones productivas",
    productos: [
      { id: "R1.P1", texto: "Normas y procedimientos locales que facilitan la actividad productiva, propuestos o adoptados" },
      { id: "R1.P2", texto: "Procesos de atención a usuarios simplificados en las instituciones aliadas" },
      { id: "R1.P3", texto: "Instrumentos de financiamiento y garantía al alcance de pequeños productores y emprendimientos" },
      { id: "R1.P4", texto: "Programas de formación técnica alineados a la demanda de las empresas" },
    ],
  },
  {
    id: "R2",
    texto: "Organizaciones productivas con más ventas, mejor calidad y procesos más eficientes",
    productos: [
      { id: "R2.P1", texto: "Productos y servicios nuevos o mejorados lanzados al mercado" },
      { id: "R2.P2", texto: "Prácticas productivas más limpias y eficientes en el uso de recursos" },
      { id: "R2.P3", texto: "Capacidades de gestión comercial y administrativa fortalecidas en las organizaciones" },
      { id: "R2.P4", texto: "Organizaciones y redes de productores con mejor gobernanza interna" },
      { id: "R2.P5", texto: "Servicios de formación y certificación técnica para trabajadores del sector" },
    ],
  },
  {
    id: "R3",
    texto: "Coordinación territorial entre actores públicos y privados fortalecida",
    productos: [
      { id: "R3.P1", texto: "Instancias de seguimiento del desarrollo territorial que publican información" },
      { id: "R3.P2", texto: "Gobiernos locales con agendas de desarrollo económico articuladas" },
      { id: "R3.P3", texto: "Espacios de diálogo público-privado creados o fortalecidos" },
    ],
  },
];

/**
 * Indicadores por nivel del ML (respaldo estático; la BD es la fuente viva).
 * DEMO: textos ficticios, en línea con `indicadores_programa_catalogo`.
 */
export const ML_INDICADORES: Record<"impacto" | "resultado" | "producto", MlIndicador[]> = {
  impacto: [
    { codigo: "I.I.1", denominacion: "Variación (%) de las ventas totales de las organizaciones participantes" },
    { codigo: "I.I.2", denominacion: "Nº de empleos generados o mejorados en las organizaciones participantes" },
    { codigo: "I.I.3", denominacion: "Variación (%) del índice de desarrollo económico de los territorios atendidos" },
    { codigo: "I.I.4", denominacion: "Variación (%) del rendimiento por hectárea en las organizaciones agrícolas participantes" },
    { codigo: "I.I.C1", denominacion: "Complementario: ventas en mercados locales" },
    { codigo: "I.I.C2", denominacion: "Complementario: rendimiento por trabajador" },
  ],
  resultado: [
    { codigo: "R1.I1", denominacion: "Monto de financiamiento y servicios especializados movilizados para las organizaciones participantes (en soles)" },
    { codigo: "R1.I2", denominacion: "Nº de productores y organizaciones que acceden por primera vez a financiamiento formal" },
    { codigo: "R2.I1", denominacion: "Nº de organizaciones que concretan ventas con nuevos compradores" },
    { codigo: "R2.I2", denominacion: "Nº de organizaciones que mejoran sus procesos o amplían su oferta" },
    { codigo: "R2.I3", denominacion: "Variación (%) del consumo de energía y agua por unidad producida" },
    { codigo: "R2.I4", denominacion: "Variación (%) de los ingresos de los emprendimientos de servicios del territorio" },
    { codigo: "R2.I5", denominacion: "Nº de personas que completan formación técnica con apoyo del programa" },
    { codigo: "R3.I1", denominacion: "Avance (%) de la agenda territorial de desarrollo económico" },
    { codigo: "R3.I2", denominacion: "Avance (%) de los planes locales de desarrollo productivo" },
  ],
  producto: [
    { codigo: "R1.P1.I1", denominacion: "Nº de normas o procedimientos locales propuestos o adoptados para facilitar la actividad productiva" },
    { codigo: "R1.P2.I1", denominacion: "Nº de procesos de atención simplificados en las instituciones aliadas" },
    { codigo: "R1.P3.I1", denominacion: "Nº de instrumentos de financiamiento o garantía apoyados" },
    { codigo: "R1.P4.I1", denominacion: "Nº de programas de formación técnica actualizados con las empresas" },
    { codigo: "R2.P1.I1", denominacion: "Nº de productos o servicios nuevos o mejorados" },
    { codigo: "R2.P1.I2", denominacion: "Nº de mejoras incorporadas a los procesos productivos" },
    { codigo: "R2.P2.I1", denominacion: "Nº de prácticas de producción más limpia adoptadas" },
    { codigo: "R2.P3.I1", denominacion: "Nº de organizaciones que completan el acompañamiento en gestión" },
    { codigo: "R2.P4.I1", denominacion: "Nº de organizaciones con plan de gobernanza interna aprobado" },
    { codigo: "R2.P5.I1", denominacion: "Nº de perfiles técnicos de formación diseñados o actualizados" },
    { codigo: "R2.P5.I2", denominacion: "Nº de personas evaluadas o certificadas en un oficio técnico" },
    { codigo: "R3.P1.I1", denominacion: "Nº de reportes públicos de seguimiento territorial difundidos" },
    { codigo: "R3.P2.I1", denominacion: "Nº de gobiernos locales con agenda de desarrollo económico aprobada" },
    { codigo: "R3.P3.I1", denominacion: "Nº de espacios de diálogo público-privado que se reúnen con regularidad" },
  ],
};
