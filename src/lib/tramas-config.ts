/**
 * BLINDAJE — claves de `campos_json` del Tablero de Control (IND).
 *
 * ⚠️ FUENTE DE DATOS: leer SIEMPRE de `v_contribucion_detalle_publico` (vista
 * anonimizada), NUNCA de la tabla base. La vista ya resta las claves PII
 * (NUM_DOCUMENTO, TIPO_DOCUMENTO, APELLIDOS/NOMBRES_PARTICIPANTE, *_PERS_EVAL,
 * DNI_REPRESENTANTE_LEGAL, AP_NOMBRES_REPRE_LEGAL). Esas claves NO deben vivir
 * en este módulo ni reintroducirse en el front bajo ninguna circunstancia.
 *
 * PROBLEMA QUE RESUELVE: hasta ahora los headers exactos de `campos_json`
 * (p. ej. "TOTAL VALOR FOB_ENE-DIC 2023_1+2") estaban hardcodeados y dispersos
 * en las specs/KPIs y en el propio tablero. Un cambio de header en el Excel de
 * origen rompía el tablero EN SILENCIO (gráfico vacío, sin error).
 *
 * SOLUCIÓN: acá vive el único registro código_indicador → claves lógicas →
 * header exacto de `campos_json`. El código de la UI referencia CLAVES LÓGICAS
 * (estables, tipadas); el header real (frágil) se define una sola vez. Un typo
 * en una clave lógica es error de compilación; un acceso dinámico a un código o
 * clave inexistente falla VISIBLE (throw) vía `getClave` — nunca en silencio.
 *
 * Incluye las variables de desagregación (género, región, departamento, cadena
 * de valor, etc.) que consumen los gráficos.
 */

/**
 * Claves comunes a varios indicadores (no dependen del código).
 * `AÑO` lo usa el tablero para la variación interanual de los KPIs de impacto.
 */
export const CAMPOS_COMUNES = {
  /** Año del dato dentro de la trama (variación interanual). */
  ANIO: "AÑO",
} as const;

/**
 * Columnas de la trama que guardan el año del dato. La mayoría usa `AÑO`;
 * R2.I4 lo guarda en `PERIODO_DE_MEDICION_AÑO`. Las tramas sin ninguna de las
 * dos no tienen año (sin filtro de año en el tablero).
 */
export const CAMPOS_ANIO: readonly string[] = [CAMPOS_COMUNES.ANIO, "PERIODO_DE_MEDICION_AÑO"];

/**
 * Registro único: código de indicador → { clave lógica: header exacto de
 * `campos_json` }. Los valores deben coincidir EXACTAMENTE con los headers de
 * la trama tal como llegan en `v_contribucion_detalle_publico.campos_json`.
 *
 * Si un header cambia en el Excel de origen, se corrige acá (un solo lugar) y
 * todo el tablero queda alineado.
 */
export const CAMPOS_JSON = {
  "I.I.1": {
    CdV: "CdV",
    VALOR_FOB_TOTAL: "TOTAL VALOR FOB_ENE-DIC 2023_1+2",
    KG_EXPORTADOS: "KG EXPORTADOS_ENE-DIC 2023_A+B",
    VALOR_FOB_PRIMARIO: "VALOR FOB PRODUCTOS PRIMARIOS_1",
    VALOR_FOB_DERIVADO: "VALOR FOB PRODUCTOS DERIVADOS_2",
    REGION_ORIGEN: "REGION DE ORIGEN",
  },
  "I.I.2": {
    CdV: "CdV",
    EMPLEOS_TOTAL: "TOTAL DE N_EMPLEOS",
    EMPLEOS_CREADOS: "TOTAL DE N_EMPLEOS_CREADOS",
    EMPLEOS_RETENIDOS: "TOTAL DE N_EMPLEOS_RETENIDO",
    EMPLEOS_MEJORADOS: "TOTAL DE N_EMPLEOS_MEJORADOS",
    REGION_EMPLEO_CREADO: "REGION_EMPLEO_CREADO",
    EMPLEOS_CREADOS_FEMENINO: "TOTAL_GENERO_EMPLEO_CREADOS_FEMENINO",
    EMPLEOS_CREADOS_MASCULINO: "TOTAL_GENERO_EMPLEO_CREADOS_MASCULINO",
  },
  "I.I.4": {
    CADENA_DE_VALOR: "CADENA DE VALOR",
    REGION: "REGION",
    PRODUCCION_TN: "PRODUCCIÓN TOTAL EN CAMPO (TN) (2)",
    NUMERO_PRODUCTORES: "NÚMERO DE PRODUCTORES",
    GENERO_PRODUCTORES: "GENERO_PRODUCTORES",
    SUPERFICIE_HAS: "SUPERFICIE EN PRODUCCIÓN (HAS) (1)",
  },
  "R2.P3.I1": {
    TIPO_ACCION_FORMATIVA: "TIPO_ACCION_FORMATIVA",
    CdV: "CdV",
    DEPARTAMENTO_ACCION_FORMATIVA: "DEPARTAMENTO_ACCION FORMATIVA",
    MODALIDAD_ACCION_FORMATIVA: "MODALIDAD_ACCION FORMATIVA",
    APLICO_APRENDIZAJE: "APLICO_APRENDIZAJE",
    FEC_NAC_PARTICIPANTE: "FEC_NAC_PARTICIPANTE",
  },
  "R2.I5": {
    RECIBIO_ACCION_FORMATIVA: "RECIBIO_ACCION_FORMATIVA",
    APLICA_APRENDIZAJE_AF: "APLICA_APRENDIZAJE_AF",
    CERTIFICO_CCL: "CERTIFICO_CCL",
    FEC_NAC_PARTICIPANTE: "FEC_NAC_PARTICIPANTE",
  },
  "R2.P5.I2": {
    PERFIL_OCUPACIONAL_EVALUADO: "PERFIL_OCUPACIONAL_EVALUADO",
    CdV_PERFIL: "CdV_PERFIL",
    APROBO_CERTIFICADO: "APROBO_CERTIFICADO",
    DEPARTAMENTO_PROCEDENCIA: "DEPARTAMENTO_PROCEDENCIA",
  },
  "R2.P5.I1": {
    ETAPA_DE_ESTANDAR: "ETAPA_DE_ESTANDAR",
    CdV: "CdV",
    DEPARTAMENTO_ENTIDAD_CCL: "DEPARTAMENTO_ENTIDAD_CCL",
  },
  "R2.P1.I1": {
    CdV_PRODUCTO: "CdV_PRODUCTO",
    ETAPA_CdV: "ETAPA_CdV",
    TIPO_ORGANIZACION: "TIPO_ORGANIZACION",
  },
  "R2.P1.I2": {
    CdV_INNOVACION: "CdV_INNOVACION",
    TIPO_ORGANIZACION: "TIPO_ORGANIZACION",
  },
  "R2.P2.I1": {
    TIPO_ACCION: "TIPO_ACCION",
    ETAPA_IMPLEMENTACION: "ETAPA_IMPLEMENTACION",
    CdV: "CdV",
    TIPO_ORGANIZACION: "TIPO_ORGANIZACION",
  },
  "R2.P4.I1": {
    CdV: "CdV",
    TIPO_ORGANIZACION: "TIPO_ORGANIZACION",
    DEPARTAMENTO_ORG: "DEPARTAMENTO_ORG",
  },
  "R2.I1": {
    TIPO_MERCADO: "TIPO_MERCADO",
    ACCESO_MERCADO: "ACCESO_MERCADO",
    TIPO_ORG_FINANCIADA: "TIPO_ORG_FINANCIADA",
    PAIS_DESTINO: "PAIS_DESTINO",
  },
  "R1.P2.I1": {
    CATEGORIA_TRAMITE: "CATEGORIA_TRAMITE",
    TEMATICA_RELACIONADA: "TEMATICA_RELACIONADA",
  },
} as const;

/** Código de indicador con claves de trama configuradas. */
export type CodigoConTrama = keyof typeof CAMPOS_JSON;

/** Vista destipada del registro para acceso dinámico (Tabla C, etc.). */
const REGISTRO = CAMPOS_JSON as Record<string, Record<string, string>>;

/** ¿El código tiene claves de trama configuradas en este módulo? */
export function esCodigoConTrama(codigo: string): codigo is CodigoConTrama {
  return Object.prototype.hasOwnProperty.call(CAMPOS_JSON, codigo);
}

/**
 * Mapa completo de claves lógicas → header para un código.
 * FALLA VISIBLE (throw) si el código no está configurado.
 */
export function clavesDe(codigo: string): Record<string, string> {
  const mapa = REGISTRO[codigo];
  if (!mapa) {
    throw new Error(`[tramas-config] Código sin claves de trama configuradas: "${codigo}".`);
  }
  return mapa;
}

/**
 * Header exacto de `campos_json` para (código, clave lógica).
 *
 * Guarda para accesos DINÁMICOS (donde el código/clave no se conoce en tiempo
 * de compilación). FALLA VISIBLE (throw) si el código o la clave no existen:
 * preferimos romper fuerte y ruidoso a graficar vacío en silencio.
 *
 * Para specs estáticas usar el acceso tipado directo `CAMPOS_JSON[codigo].CLAVE`
 * (un typo ahí es error de compilación).
 */
export function getClave(codigo: string, clave: string): string {
  const mapa = REGISTRO[codigo];
  if (!mapa) {
    throw new Error(`[tramas-config] Código sin claves de trama configuradas: "${codigo}".`);
  }
  const header = mapa[clave];
  if (header == null) {
    throw new Error(
      `[tramas-config] Clave lógica "${clave}" no configurada para el indicador "${codigo}". ` +
        `Claves disponibles: ${Object.keys(mapa).join(", ")}.`,
    );
  }
  return header;
}
