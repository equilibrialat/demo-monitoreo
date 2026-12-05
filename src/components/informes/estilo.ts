import type { CSSProperties } from "react";

// Valores exactos de la maqueta 1B (ESTILO_vista_informes_1B, secciones 2 a 4).
// Se usan tal cual: no se reemplazan por los colores ni tamaños de la librería
// de componentes del repo.

export const C = {
  fondo: "#F6F5F2",
  tarjeta: "#FFFFFF",
  bordeTarjeta: "#E3E1DC",
  divisor: "#EFEDE8",
  bordeControl: "#C9C6BF",
  texto: "#1C1F23",
  textoSecundario: "#3A3F45",
  textoApoyo: "#5C636B",
  textoApagado: "#8A9098",
  rojo: "#B42318",
  azul: "#1F5FAD",
  azulHover: "#163F73",
  aprobado: "#1E7A46",
  enviado: "#1F5FAD",
  observado: "#B54708",
  enElaboracion: "#C9C6BF",
  // ML-01 · "Ver como entidad": aviso "Solo lectura" de la plataforma y
  // etiqueta gris de mecanismo (mismos valores de la maqueta 1B).
  lecturaFondo: "#E6EEF9",
  lecturaBorde: "#9DB8DE",
  lecturaTexto: "#163F73",
  grisSuave: "#EEEDEA",
} as const;

export const FUENTE = "Inter,system-ui,sans-serif";

/** Enlace de la fuente de la maqueta; se carga solo en las rutas de Informes. */
export const INTER_LINKS = [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
  },
];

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
      ? { background: C.texto, color: "#fff", border: `1px solid ${C.texto}` }
      : { background: "#fff", color: C.texto, border: `1px solid ${C.bordeControl}` }),
  };
}
