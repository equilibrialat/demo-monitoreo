/**
 * ID-01 — Paleta única del demo. Toda vista (Entidad, Monitoreo,
 * Administración y Donante) usa estos valores para gráficos, fuentes de
 * financiamiento y semáforo. Son los mismos de las variables CSS de
 * src/styles.css (--dato-*, --semaforo-*, --acompana*), para los lugares
 * donde hace falta el valor literal (SVG, recharts, estilos en línea).
 */
export const MARCA = {
  petroleo: "#005f5a",
  petroleoOscuro: "#022f2e",
  petroleoClaro: "#e6f2f1",
  acompana: "#1f4e79",
  acompanaClaro: "#eaf1f8",
} as const;

export const SUPERFICIE = {
  fondo: "#ffffff",
  suave: "#f1f5f9",
  borde: "#e2e8f0",
  bordeControl: "#cbd5e1",
  texto: "#0f172a",
  textoSecundario: "#475569",
} as const;

/** Fuentes de financiamiento. La clave SECO se muestra como "Donante". */
export const COLOR_FUENTE: Record<string, string> = {
  SECO: "#1f4e79",
  CM: "#2a9d8f",
  CNM: "#e0a93b",
};

export const DATO = {
  fisico: "#0f766e",
  financiero: "#1f4e79",
  programado: "#94a3b8",
  ejecutado: "#1f4e79",
  comprometido: "#94a3b8",
  total: "#0f172a",
  vacio: "#e2e8f0",
} as const;

/** Series sin significado propio (resultados, entidades): en este orden. */
export const SERIES = ["#1f4e79", "#2a9d8f", "#e0a93b", "#0f766e", "#7c8db5", "#b5651d"] as const;

/** Modalidades: Institucional (Mec A) y Productiva (Mec B). */
export const COLOR_MODALIDAD: Record<string, string> = { A: "#0f766e", B: "#1f4e79" };

export const SEMAFORO = {
  rojo: "#b42318",
  ambar: "#d79b00",
  verde: "#1e7a46",
  gris: "#94a3b8",
} as const;
