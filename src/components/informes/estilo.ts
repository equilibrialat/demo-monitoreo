import type { CSSProperties } from "react";

// ID-03: antes eran los valores de la maqueta 1B (arena, Inter, negro). Ahora
// siguen la identidad unificada del demo (src/lib/paleta.ts): fondo blanco,
// fuente del sistema, petróleo para acciones y azul tinta para información.

export const C = {
  fondo: "#FFFFFF",
  tarjeta: "#FFFFFF",
  bordeTarjeta: "#E2E8F0",
  divisor: "#F1F5F9",
  bordeControl: "#CBD5E1",
  texto: "#0F172A",
  textoSecundario: "#334155",
  textoApoyo: "#475569",
  textoApagado: "#64748B",
  rojo: "#B42318",
  azul: "#005F5A",
  azulHover: "#022F2E",
  aprobado: "#1E7A46",
  enviado: "#1F4E79",
  observado: "#B54708",
  enElaboracion: "#CBD5E1",
  // ML-01 · "Ver como entidad": aviso "Solo lectura" de la plataforma y
  // etiqueta gris de mecanismo (mismos valores de la maqueta 1B).
  lecturaFondo: "#EAF1F8",
  lecturaBorde: "#A9C1DA",
  lecturaTexto: "#1F4E79",
  grisSuave: "#F1F5F9",
} as const;

export const FUENTE = "inherit";

/** Ya no se carga Inter: la app usa una sola fuente. Se deja vacío para no
 *  tocar las rutas que lo importan. */
export const INTER_LINKS: { rel: string; href: string }[] = [];

export const tarjeta: CSSProperties = {
  background: C.tarjeta,
  border: `1px solid ${C.bordeTarjeta}`,
  borderRadius: 12,
};

export const etiquetaSelector: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontSize: 13,
  fontWeight: 600,
  color: C.textoApoyo,
};

export const selector: CSSProperties = {
  minHeight: 40,
  border: `1px solid ${C.bordeControl}`,
  borderRadius: 8,
  padding: "0 8px",
  fontSize: 14,
  color: C.texto,
  background: "#fff",
  fontFamily: "inherit",
};

export function ficha(activa: boolean): CSSProperties {
  return {
    minHeight: 40,
    padding: "0 14px",
    borderRadius: 999,
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
    ...(activa
      ? { background: C.azul, color: "#fff", border: `1px solid ${C.azul}` }
      : { background: "#fff", color: C.texto, border: `1px solid ${C.bordeControl}` }),
  };
}
