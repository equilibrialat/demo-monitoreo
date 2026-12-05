/**
 * IND-01 — Estructura estática del Marco Lógico del programa SeCompetitivo y
 * mapa de fichas técnicas descargables.
 *
 * Fuente: CATALOGO DE INDICADORES_SMEL_SECOMPETITIVO (04.07.25) y tablero
 * Power BI del equipo MEL. Es contenido metodológico del programa (no datos):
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
  "El aumento de la competitividad conduce a un aumento de las exportaciones y a la creación de empleos que contribuyen a la reducción de la pobreza y al desarrollo sostenible en el Perú";

export type MlResultado = {
  id: "R1" | "R2" | "R3";
  texto: string;
  productos: { id: string; texto: string }[];
};

export const ML_RESULTADOS: MlResultado[] = [
  {
    id: "R1",
    texto: "Marco regulatorio y clima empresarial propicios para el crecimiento de las MIPYME",
    productos: [
      {
        id: "R1.P1",
        texto:
          "Políticas públicas diseñadas y/o implementadas vinculadas al desarrollo productivo innovador y sostenible que facilite el acceso a mercados",
      },
      {
        id: "R1.P2",
        texto:
          "Políticas públicas diseñadas y/o implementadas vinculadas a la mejora del clima de negocios (favoreciendo la formalización) y la facilitación del comercio",
      },
      {
        id: "R1.P3",
        texto:
          "Medidas públicas y privadas que favorecen el acceso a financiamiento a MIPYME, organizaciones de productores y emprendedores",
      },
      {
        id: "R1.P4",
        texto:
          "Políticas públicas vinculadas al fortalecimiento de las competencias laborales orientadas a las necesidades del sector privado, diseñadas y/o implementadas",
      },
    ],
  },
  {
    id: "R2",
    texto:
      "Cadenas de valor fortalecidas, competitivas y sostenibles con bienes y servicios con valor agregado",
    productos: [
      { id: "R2.P1", texto: "Diseño y/o desarrollo de productos y servicios de mayor valor agregado" },
      { id: "R2.P2", texto: "Eficiencia y sostenibilidad de los procesos productivos" },
      {
        id: "R2.P3",
        texto:
          "Fortalecimiento de la gestión empresarial en las MIPYME y organizaciones de productores para el acceso a mercados",
      },
      { id: "R2.P4", texto: "Fortalecimiento de la institucionalidad sectorial del sector privado" },
      {
        id: "R2.P5",
        texto:
          "Servicios vinculados al desarrollo del capital humano orientado a las necesidades del sector privado, fortalecidos",
      },
    ],
  },
  {
    id: "R3",
    texto:
      "Fortalecimiento de la gobernanza nacional y sub nacional en temas de competitividad",
    productos: [
      {
        id: "R3.P1",
        texto:
          "Fortalecimiento de la institucionalidad del Consejo Nacional de Competitividad y Formalización a nivel nacional y subnacional",
      },
      {
        id: "R3.P2",
        texto:
          "Fortalecimiento de mecanismos de articulación de los gobiernos regionales, en coordinación con actores locales claves",
      },
      { id: "R3.P3", texto: "Creación o fortalecimiento de espacios de articulación público-privado" },
    ],
  },
];

/**
 * Indicadores por nivel del ML (respaldo estático; la BD es la fuente viva).
 * Incluye los códigos R3 y complementarios de impacto que hoy NO están en
 * `indicadores_programa_catalogo` (21 filas) pero sí en el catálogo maestro MEL.
 */
export const ML_INDICADORES: Record<"impacto" | "resultado" | "producto", MlIndicador[]> = {
  impacto: [
    {
      codigo: "I.I.1",
      denominacion:
        "Aumento del valor (FOB en %) y volumen de las exportaciones en las cadenas de valor priorizadas",
      vinculoSeco: "SI 16",
    },
    {
      codigo: "I.I.2",
      denominacion:
        "Nº de puestos de trabajo creados o retenidos o mejorados en las cadenas de valor priorizadas en las regiones prioritarias",
      vinculoSeco: "SI 13",
    },
    {
      codigo: "I.I.3",
      denominacion:
        "Avances en el índice de competitividad regional de las regiones priorizadas (índice oficial, INCORE o ICRP)",
    },
    {
      codigo: "I.I.4",
      denominacion:
        "Incremento porcentual de la productividad en campo por ha de cultivo en un año calendario en las cadenas priorizadas",
    },
    { codigo: "I.I.C1", denominacion: "Complementario: ventas en el mercado nacional" },
    { codigo: "I.I.C2", denominacion: "Complementario: productividad exportable" },
  ],
  resultado: [
    {
      codigo: "R1.I1",
      denominacion:
        "Valor del financiamiento público reembolsable y no reembolsable (en soles) y servicios públicos especializados, otorgados a las organizaciones y las MIPYME beneficiarias",
    },
    {
      codigo: "R1.I2",
      denominacion:
        "Nº de productores, organizaciones y MIPYME que han mejorado su acceso al financiamiento",
      vinculoSeco: "SI 12",
    },
    {
      codigo: "R2.I1",
      denominacion:
        "Nº de MIPYME y organizaciones productivas que acceden a nuevos mercados o cadenas de valor",
      vinculoSeco: "SI 15",
    },
    {
      codigo: "R2.I2",
      denominacion:
        "Nº de MIPYME y organizaciones productivas que diversifican su oferta con valor agregado, mejoran y/o innovan procesos",
    },
    {
      codigo: "R2.I3",
      denominacion: "Porcentaje de variación de emisiones de GEI o de la huella de carbono",
      vinculoSeco: "SI 10",
    },
    {
      codigo: "R2.I4",
      denominacion:
        "Porcentaje de variación de las ventas de las empresas de servicios turísticos sostenibles",
    },
    {
      codigo: "R2.I5",
      denominacion:
        "Nº de personas que adquieren o mejoran capacidades y certifican competencias para el trabajo con apoyo del programa",
      vinculoSeco: "SI 4",
    },
    {
      codigo: "R3.I1",
      denominacion:
        "Avances en la implementación del Plan Nacional de Competitividad y Productividad (en %)",
    },
    {
      codigo: "R3.I2",
      denominacion:
        "Avances en la implementación de los planes regionales de competitividad (en %)",
    },
  ],
  producto: [
    {
      codigo: "R1.P1.I1",
      denominacion:
        "Nº de medidas (nuevas normas y/o procedimientos aprobados) para mejorar el marco de políticas y regulatorio, vinculadas al desarrollo productivo innovador y sostenible o el acceso a mercados apoyados",
      vinculoSeco: "SI 1",
    },
    {
      codigo: "R1.P2.I1",
      denominacion:
        "Nº de trámites reducidos/mejorados/simplificados para la mejora del clima de negocios y/o la facilitación del comercio",
    },
    {
      codigo: "R1.P3.I1",
      denominacion:
        "Nº de instrumentos públicos y/o privados apoyados por el programa que favorecen el acceso a financiamiento a MIPYME, organizaciones de productores y start-ups",
    },
    {
      codigo: "R1.P4.I1",
      denominacion:
        "Nº de medidas aprobadas (nuevas normas y/o procedimientos) para el fortalecimiento de competencias de las personas orientadas a las necesidades del sector privado",
      vinculoSeco: "SI 4",
    },
    { codigo: "R2.P1.I1", denominacion: "Nº de nuevos productos con valor agregado desarrollados" },
    { codigo: "R2.P1.I2", denominacion: "Nº de innovaciones incorporadas a los procesos productivos" },
    { codigo: "R2.P2.I1", denominacion: "Nº de acciones de reducción de GEI o de economía circular" },
    {
      codigo: "R2.P3.I1",
      denominacion:
        "Nº de MIPYME y organizaciones capacitadas en herramientas desarrolladas por el programa",
    },
    {
      codigo: "R2.P4.I1",
      denominacion:
        "Nº de organizaciones de productores, gremios, plataformas sectoriales que han mejorado su gestión y gobernanza asociativa",
    },
    {
      codigo: "R2.P5.I1",
      denominacion:
        "Nº de normas de competencias diseñadas, validadas y/o aprobadas, según la necesidad del sector privado",
    },
    {
      codigo: "R2.P5.I2",
      denominacion: "Nº de personas cuyas competencias laborales son evaluadas y/o certificadas",
    },
    {
      codigo: "R3.P1.I1",
      denominacion: "Reportes sobre los progresos realizados en el CNCF, difundidos públicamente",
    },
    {
      codigo: "R3.P2.I1",
      denominacion:
        "Nº de gobiernos regionales que han aprobado y/o implementado un plan de competitividad regional, articulando con las instituciones involucradas en favor de la competitividad en sus territorios",
    },
    {
      codigo: "R3.P3.I1",
      denominacion:
        "Nº de espacios de articulación interinstitucional vinculados a la competitividad fortalecidos que funcionan regularmente con la participación del sector privado",
    },
  ],
};
