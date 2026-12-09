// ─────────────────────────────────────────────────────────────────────────────
// S6·2 · i18n de la Vista SECO (ES/EN) — diccionario local, cero dependencias.
// Única dependencia: React (contexto + hooks). No hay librería de i18n ni la
// habrá: la decisión de la torre es diccionario en TS.
//
// Alcance de 2A (infraestructura + piloto): SOLO 3 claves. El resto del
// inventario del Paso 0 se migra en 2B y siguientes; este archivo queda listo
// para recibirlas sin cambiar su forma.
//
// Namespaces acordados, una rama por bloque de la vista:
//   cabecera.*        → ① encabezado y rótulo de corte
//   leyenda.fin.*     → leyenda del semáforo financiero
//   leyenda.fis.*     → leyenda del semáforo físico + nota de método
//   deck.*            → molde compartido de ② y ③ (fila, grupo, cifras, discos)
//   foco.*            → barra de foco y panel "Resumen del foco"
//   mecA.*            → ② Mecanismo A
//   mecB.*            → ③ Mecanismo B
//   consolidacion.*   → ④ Ejecución del financiamiento SECO
// ─────────────────────────────────────────────────────────────────────────────

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

// ── Diccionarios ────────────────────────────────────────────────────────────
// ES es la fuente de verdad: define el universo de claves. EN es parcial a
// propósito — una clave sin traducir sale en español, nunca vacía ni con el
// nombre de la clave a la vista.

export const ES = {
  "cabecera.titulo": "Vista del Donante — Resumen del programa",
  "cabecera.seccionCifras": "Cifras marco del programa",
  // El período del reporte y la fecha de corte son DATO (v_seco_parametros):
  // entran por placeholder y nunca viajan literales dentro de la cadena.
  "cabecera.pillReporte": "Reporte {periodo}",
  "cabecera.subtitulo":
    "Programa (demo) · Modalidades Institucional y Productiva · cifras marco en dólares (USD) · ejecución en dólares (USD)",
  "cabecera.corteFinanciero": "Cifras financieras: acumulado del programa · al {fecha}",
  "cabecera.cargando": "Cargando cifras del programa…",
  "cabecera.vacio":
    "Cifras marco por definir (vigencias, duración y contribuciones del Donante / nacional / global).",
  // ── ① Cifras marco · valores que emite fmtCifra ───────────────────────────
  // El número entra CRUDO por {count}: `interpolar` hace String(valor), que es
  // idéntico al `${val}` de origin/main. Nada de fmtNum acá — con miles el
  // separador de locale rompería la equivalencia byte a byte con `main`.
  //
  // DESVIACIÓN DELIBERADA del precedente de `deck.iniciativas`: en ES la
  // variante `_one` lleva la MISMA forma plural que la base, no "{count} mes".
  // No es un olvido. El ES está congelado (D5) y `main` hoy emite `${val} meses`
  // para todo valor, incluido 1 → "1 meses". Corregirlo sería un delta de ES que
  // nadie pidió. La clave `_one` existe únicamente porque `ClaveI18n` sale de
  // `keyof typeof ES`: sin declararla acá, EN no podría declarar su propio
  // `_one` (chequeo de propiedad excedente sobre Partial<Record<ClaveI18n, …>>).
  // En EN sí distingue singular de plural, que es lo correcto ahí.
  "cabecera.cifra.meses": "{count} meses",
  "cabecera.cifra.meses_one": "{count} meses",
  "cabecera.cifra.si": "Sí",
  "cabecera.cifra.no": "No",
  "foco.tituloSeccion": "Focalización",
  "grupo.sinArea": "Sin área estratégica",
  "grupo.sinCadena": "(sin cadena)",
  "grupo.porDefinir": "por definir",

  // ── Leyenda del semáforo financiero (eje congelado) ──────────────────────
  // Los números NUNCA van literales acá: entran por placeholder y los
  // interpola la vista desde UMBRAL_FIN_VERDE / UMBRAL_FIN_AMARILLO.
  "leyenda.fin.titulo": "Leyenda del semáforo",
  "leyenda.fin.alDia.sig": "Al día",
  "leyenda.fin.alDia.rango": "Ejecución ≥ {alto}%",
  "leyenda.fin.observacion.sig": "En observación",
  "leyenda.fin.observacion.rango": "Ejecución {bajo}–{tope}%",
  "leyenda.fin.atencion.sig": "Requiere atención",
  "leyenda.fin.atencion.rango": "Ejecución < {bajo}%",
  "leyenda.fin.pendiente.sig": "Pendiente",
  "leyenda.fin.pendiente.rango": "Sin ejecución aún",

  // ── Leyenda del semáforo físico + nota de método ─────────────────────────
  "leyenda.fis.titulo": "Leyenda del semáforo físico",
  "leyenda.fis.alDia.sig": "Al día",
  "leyenda.fis.alDia.rango": "Físico ≥ {alto}%",
  "leyenda.fis.observacion.sig": "En observación",
  "leyenda.fis.observacion.rango": "Físico {bajo}–{tope}%",
  "leyenda.fis.atencion.sig": "Requiere atención",
  "leyenda.fis.atencion.rango": "Físico < {bajo}%",
  "leyenda.fis.sinMeta.sig": "Sin meta",
  "leyenda.fis.sinMeta.rango": "Sin meta física",
  "leyenda.fis.nota":
    "Avance físico: promedio simple del cumplimiento por actividad. Método provisional, sujeto a formalización del cliente.",

  // ── ②③ · Molde deck compartido (fila, grupo, cifras, discos) ─────────────
  // Las mismas claves las usan la fila del deck y el panel "Resumen del foco":
  // son literalmente los mismos componentes (CifraDeck / DiscoRotulado) con el
  // mismo texto, no dos cadenas que casualmente coinciden.
  "deck.narrativaPendiente": "Principales avances — pendiente de carga narrativa.",
  "deck.focalizacion": "Focalización",
  "deck.cifra.presupuesto": "Presupuesto del Donante",
  "deck.cifra.avanceAcumulado": "Avance acumulado",
  "deck.cifra.saldo": "Saldo",
  "deck.cifra.avanceEjecucion": "Avance de ejecución",
  "deck.disco.fisico": "Físico",
  "deck.disco.financiero": "Financiero",
  // Plural: la clave base lleva la forma de "muchos" y además hace de fallback
  // cuando `traducir` busca `_other` y no lo encuentra (paso 2 de su cadena de
  // resolución); por eso solo el singular necesita variante propia. El número
  // entra por {count}, nunca literal.
  "deck.iniciativas": "{count} iniciativas",
  "deck.iniciativas_one": "{count} iniciativa",

  // ── Barra de foco y panel "Resumen del foco" ─────────────────────────────
  // OJO llave↔display: en el <SelectorFoco> de mecanismo el `value` es "A"/"B"
  // — esa es la llave que viaja a `Foco.mecanismo` y a `filtrarPorFoco`— y
  // "Mecanismo A" / "Mecanismo B" son SOLO el texto visible. Por eso se
  // traducen sin tocar nada del filtro. Los agrupadores y las entidades sí son
  // nombres propios de dato y no entran a este diccionario.
  "foco.subtitulo":
    "Modalidad → {nivel} → entidad. Al enfocar, el deck se reduce al subconjunto elegido y las cifras del encabezado se recalculan sobre él.",
  "foco.nivel.area": "área estratégica",
  "foco.nivel.cadena": "cadena de valor",
  "foco.rotulo.mecanismo": "Modalidad",
  "foco.rotulo.area": "Área estratégica",
  "foco.rotulo.cadena": "Cadena de valor",
  "foco.rotulo.entidad": "Entidad",
  "foco.todo.mecanismo": "Todo",
  "foco.todo.areas": "Todas las áreas",
  "foco.todo.cadenas": "Todas las cadenas",
  "foco.todo.entidades": "Todas las entidades",
  "foco.opcion.mecA": "Modalidad Institucional",
  "foco.opcion.mecB": "Modalidad Productiva",
  "foco.todoPrograma": "Todo el programa",
  "foco.resumen.titulo": "Resumen del foco",
  "foco.resumen.meta":
    "{count} iniciativas · cifras en dólares (USD) · recalculado sobre el subconjunto enfocado",
  "foco.resumen.meta_one":
    "{count} iniciativa · cifras en dólares (USD) · recalculado sobre el subconjunto enfocado",

  // ── ② Mecanismo A ────────────────────────────────────────────────────────
  "mecA.titulo": "Modalidad Institucional · iniciativas por área estratégica",
  "mecA.subtitulo":
    "Cofinanciamiento del Donante · cifras en dólares (USD) · avance físico por indicadores (método provisional) · semáforo financiero calculado por la plataforma",
  "mecA.cargando": "Cargando iniciativas de la Modalidad Institucional…",
  "mecA.error": "No se pudieron cargar las iniciativas de la Modalidad Institucional.",
  "mecA.vacio": "Sin iniciativas de la Modalidad Institucional para mostrar.",

  // ── ③ Mecanismo B ────────────────────────────────────────────────────────
  // Subtítulo idéntico al de ②, pero con clave propia: son dos secciones y una
  // puede cambiar sin arrastrar a la otra.
  "mecB.titulo": "Modalidad Productiva · iniciativas por cadena de valor",
  "mecB.subtitulo":
    "Cofinanciamiento del Donante · cifras en dólares (USD) · avance físico por indicadores (método provisional) · semáforo financiero calculado por la plataforma",
  "mecB.cargando": "Cargando iniciativas de la Modalidad Productiva…",
  "mecB.error": "No se pudieron cargar las iniciativas de la Modalidad Productiva.",
  "mecB.vacio": "Sin iniciativas de la Modalidad Productiva para mostrar.",

  // ── ④ Ejecución del financiamiento SECO ──────────────────────────────────
  // Cuatro de estas cadenas coinciden textualmente con claves de `deck.*` /
  // `foco.opcion.*`, y aun así llevan clave propia: `deck.*` lo comparten ②③ y
  // el "Resumen del foco" porque son el MISMO componente (CifraDeck); ④ pinta
  // sus propias tarjetas dg-kpi. Mismo criterio que mecA/mecB.subtitulo: dos
  // secciones distintas, una puede cambiar sin arrastrar a la otra.
  "consolidacion.titulo": "Ejecución del financiamiento del Donante",
  "consolidacion.subtitulo":
    "Cofinanciamiento del Donante · cifras en dólares (USD) · avance acumulado = ejecutado + comprometido",
  "consolidacion.cargando": "Cargando consolidación financiera…",
  "consolidacion.error": "No se pudo cargar la consolidación financiera.",
  "consolidacion.vacio": "Sin datos de cofinanciamiento del Donante para mostrar.",
  // Títulos de las tres tarjetas. Display puro: la llave de la tarjeta sigue
  // siendo "A" / "B" / "total" y no se traduce.
  "consolidacion.tarjeta.mecA": "Modalidad Institucional",
  "consolidacion.tarjeta.mecB": "Modalidad Productiva",
  "consolidacion.tarjeta.totalPrograma": "Total programa",
  "consolidacion.cifra.presupuesto": "Presupuesto del Donante",
  "consolidacion.cifra.avanceEjecucion": "Avance de ejecución",
  "consolidacion.cifra.avanceAcumulado": "Avance acumulado",
  "consolidacion.cifra.saldo": "Saldo",
  "consolidacion.pendiente": "Ejecución pendiente de carga.",
  // S6·2b · layout (seco-layout.tsx)
  "layout.marca.vista": "Vista del Donante",
  "layout.marca.fase": "Versión de demostración",
  "layout.perfil.nombreFallback": "Donante",
  "layout.perfil.soloLectura": "Solo lectura",
  "layout.nav.seccion": "Reporte del programa",
  "layout.nav.resumen": "Resumen del programa",
  "layout.nav.mecA": "Modalidad Institucional",
  "layout.nav.mecB": "Modalidad Productiva",
  "layout.nav.consolidacion": "Consolidación financiera",
  "layout.nav.comoLeer": "Cómo leer esta vista",
  "layout.nav.contribucion": "A qué contribuye cada entidad",
  "layout.nav.metas": "Metas del programa",
  "layout.nav.aporte": "Tu aporte",
  "layout.nav.riesgos": "Riesgos y logro",
  "layout.nav.detalle": "Detalle por entidad",
  "layout.pie.moneda": "Moneda",
  "layout.pie.monedaValor": "Dólares (USD)",
  "layout.pie.monedaNota": "USD por definir",
  "layout.aria.abrirMenu": "Abrir menú",
  "layout.bc.actual": "Vista del Donante",
  "layout.btn.cerrarSesion": "Cerrar sesión",
} as const;

export type ClaveI18n = keyof typeof ES;

export const EN: Partial<Record<ClaveI18n, string>> = {
  "cabecera.titulo": "Donor View — Programme Overview",
  "cabecera.seccionCifras": "Programme Framework Figures",
  // Período y fecha de corte siguen entrando por placeholder, igual que en ES.
  "cabecera.pillReporte": "Report {periodo}",
  "cabecera.subtitulo":
    "Programme (demo) · Institutional and Productive tracks · framework figures in US dollars (USD) · execution in US dollars (USD)",
  "cabecera.corteFinanciero": "Financial figures: programme cumulative · as at {fecha}",
  "cabecera.cargando": "Loading programme figures…",
  "cabecera.vacio":
    "Framework figures to be defined (validity periods, duration and donor / national / global contributions).",
  // ① Cifras marco. Acá el plural sí funciona como plural: base = forma de
  // "muchos", `_one` propio para el singular. Con count ≠ 1 la resolución da dos
  // saltos — EN "…_other" no existe → ES "…_other" tampoco → base EN —, y el
  // resultado es el correcto.
  "cabecera.cifra.meses": "{count} months",
  "cabecera.cifra.meses_one": "{count} month",
  "cabecera.cifra.si": "Yes",
  "cabecera.cifra.no": "No",
  "foco.tituloSeccion": "Focus",
  "grupo.sinArea": "Unassigned area",
  "grupo.sinCadena": "Unassigned value chain",
  "grupo.porDefinir": "To be defined",

  // Leyenda financiera: los umbrales llegan por placeholder, igual que en ES.
  "leyenda.fin.titulo": "Traffic-light legend",
  "leyenda.fin.alDia.sig": "On track",
  "leyenda.fin.alDia.rango": "Execution ≥ {alto}%",
  "leyenda.fin.observacion.sig": "Under watch",
  "leyenda.fin.observacion.rango": "Execution {bajo}–{tope}%",
  "leyenda.fin.atencion.sig": "Needs attention",
  "leyenda.fin.atencion.rango": "Execution < {bajo}%",
  "leyenda.fin.pendiente.sig": "Pending",
  "leyenda.fin.pendiente.rango": "No execution yet",

  // Leyenda física + nota de método.
  "leyenda.fis.titulo": "Physical traffic-light legend",
  "leyenda.fis.alDia.sig": "On track",
  "leyenda.fis.alDia.rango": "Physical ≥ {alto}%",
  "leyenda.fis.observacion.sig": "Under watch",
  "leyenda.fis.observacion.rango": "Physical {bajo}–{tope}%",
  "leyenda.fis.atencion.sig": "Needs attention",
  "leyenda.fis.atencion.rango": "Physical < {bajo}%",
  "leyenda.fis.sinMeta.sig": "No target",
  "leyenda.fis.sinMeta.rango": "No physical target",
  "leyenda.fis.nota":
    "Physical progress: simple average of per-activity achievement. Provisional method, subject to formalisation by the client.",
  // Molde deck compartido por ②③ y por el panel "Resumen del foco".
  "deck.narrativaPendiente": "Key progress — narrative pending upload.",
  "deck.focalizacion": "Focus",
  "deck.cifra.presupuesto": "Donor budget",
  "deck.cifra.avanceAcumulado": "Cumulative progress",
  "deck.cifra.saldo": "Balance",
  "deck.cifra.avanceEjecucion": "Execution progress",
  "deck.disco.fisico": "Physical",
  "deck.disco.financiero": "Financial",
  // Mismo trato de plural que en ES: base = forma de "muchos", variante propia
  // solo para el singular.
  "deck.iniciativas": "{count} initiatives",
  "deck.iniciativas_one": "{count} initiative",

  // Barra de foco y panel "Resumen del foco". "Mechanism A/B" es display: la
  // llave del filtro sigue siendo "A"/"B" y no se traduce.
  "foco.subtitulo":
    "Track → {nivel} → entity. Focusing narrows the deck to the chosen subset and recalculates the header figures over it.",
  "foco.nivel.area": "strategic area",
  "foco.nivel.cadena": "value chain",
  "foco.rotulo.mecanismo": "Track",
  "foco.rotulo.area": "Strategic area",
  "foco.rotulo.cadena": "Value chain",
  "foco.rotulo.entidad": "Entity",
  "foco.todo.mecanismo": "All",
  "foco.todo.areas": "All areas",
  "foco.todo.cadenas": "All value chains",
  "foco.todo.entidades": "All entities",
  "foco.opcion.mecA": "Institutional track",
  "foco.opcion.mecB": "Productive track",
  "foco.todoPrograma": "Whole programme",
  "foco.resumen.titulo": "Focus summary",
  "foco.resumen.meta":
    "{count} initiatives · figures in US dollars (USD) · recalculated over the focused subset",
  "foco.resumen.meta_one":
    "{count} initiative · figures in US dollars (USD) · recalculated over the focused subset",

  // ② Mecanismo A.
  "mecA.titulo": "Institutional track · initiatives by strategic area",
  "mecA.subtitulo":
    "Donor co-financing · figures in US dollars (USD) · physical progress by indicators (provisional method) · financial traffic light calculated by the platform",
  "mecA.cargando": "Loading Institutional track initiatives…",
  "mecA.error": "Institutional track initiatives could not be loaded.",
  "mecA.vacio": "No Institutional track initiatives to display.",

  // ③ Mecanismo B.
  "mecB.titulo": "Productive track · initiatives by value chain",
  "mecB.subtitulo":
    "Donor co-financing · figures in US dollars (USD) · physical progress by indicators (provisional method) · financial traffic light calculated by the platform",
  "mecB.cargando": "Loading Productive track initiatives…",
  "mecB.error": "Productive track initiatives could not be loaded.",
  "mecB.vacio": "No Productive track initiatives to display.",

  // ④ Ejecución del financiamiento SECO. Claves propias aunque el texto ES
  // repita el de deck.* / foco.opcion.*: son otra sección y otro componente.
  "consolidacion.titulo": "Donor funding execution",
  "consolidacion.subtitulo":
    "Donor co-financing · figures in US dollars (USD) · cumulative progress = executed + committed",
  "consolidacion.cargando": "Loading financial consolidation…",
  "consolidacion.error": "The financial consolidation could not be loaded.",
  "consolidacion.vacio": "No Donor co-financing data to display.",
  "consolidacion.tarjeta.mecA": "Institutional track",
  "consolidacion.tarjeta.mecB": "Productive track",
  "consolidacion.tarjeta.totalPrograma": "Programme total",
  "consolidacion.cifra.presupuesto": "Donor budget",
  "consolidacion.cifra.avanceEjecucion": "Execution progress",
  "consolidacion.cifra.avanceAcumulado": "Cumulative progress",
  "consolidacion.cifra.saldo": "Balance",
  "consolidacion.pendiente": "Execution pending upload.",
  // S6·2b · layout (seco-layout.tsx)
  "layout.marca.vista": "Donor View",
  "layout.marca.fase": "Demo version",
  "layout.perfil.nombreFallback": "Donor user",
  "layout.perfil.soloLectura": "Read only",
  "layout.nav.seccion": "Programme Report",
  "layout.nav.resumen": "Programme Overview",
  "layout.nav.mecA": "Institutional track",
  "layout.nav.mecB": "Productive track",
  "layout.nav.consolidacion": "Financial Consolidation",
  "layout.nav.comoLeer": "How to read this view",
  "layout.nav.contribucion": "What each partner contributes to",
  "layout.nav.metas": "Programme targets",
  "layout.nav.aporte": "Your contribution",
  "layout.nav.riesgos": "Risks and highlight",
  "layout.nav.detalle": "Detail by partner",
  "layout.pie.moneda": "Currency",
  "layout.pie.monedaValor": "US dollars (USD)",
  "layout.pie.monedaNota": "USD to be defined",
  "layout.aria.abrirMenu": "Open menu",
  "layout.bc.actual": "Donor View",
  "layout.btn.cerrarSesion": "Sign out",
};

// ── Idioma y locale ─────────────────────────────────────────────────────────

export type Idioma = "es" | "en";

/** Locale para `Intl.*` dependiente de idioma (fmtNum, fmtFechaCorte). */
export function localeDe(idioma: Idioma): string {
  return idioma === "en" ? "en-US" : "es-PE";
}

// ── Resolución ──────────────────────────────────────────────────────────────

/** Valores interpolables. `count` además dispara la selección de plural. */
export type ParamsI18n = Record<string, string | number>;

/** Firma de la función `t` que entrega `useT()`. */
export type FnT = (clave: ClaveI18n, params?: ParamsI18n) => string;

/**
 * Lectura cruda con fallback duro EN → ES. Trabaja sobre `string` (no sobre
 * `ClaveI18n`) porque las variantes de plural — `clave_one` / `clave_other` —
 * son claves derivadas que no existen en el tipo.
 * Devuelve `undefined` si la cadena no está en ninguno de los dos diccionarios.
 */
function crudo(idioma: Idioma, clave: string): string | undefined {
  if (idioma === "en") {
    const en = (EN as Record<string, string | undefined>)[clave];
    if (en !== undefined) return en;
  }
  return (ES as Record<string, string | undefined>)[clave];
}

/**
 * Reemplaza placeholders nombrados: `{n}`, `{a}`, `{b}`, `{loQueSea}`.
 * Un placeholder sin valor en `params` se deja intacto — es más fácil de
 * detectar en pantalla que un hueco vacío.
 */
function interpolar(plantilla: string, params: ParamsI18n): string {
  return plantilla.replace(/\{(\w+)\}/g, (literal, nombre: string) => {
    const valor = params[nombre];
    return valor === undefined ? literal : String(valor);
  });
}

/**
 * Núcleo puro de traducción (sin React). Orden de resolución:
 *   1. si hay `count`, intenta `clave_one` / `clave_other` (EN y luego ES);
 *   2. si no hubo variante de plural, `clave` (EN y luego ES);
 *   3. si nada existe, devuelve la clave — señal visible, nunca cadena vacía.
 * Sin `params` la cadena sale tal cual, sin pasar por el reemplazo.
 *
 * El plural queda montado pero SIN USO en 2A: ninguna de las 3 claves del
 * piloto lo necesita. Está listo para 2B (`deck.iniciativas`, `foco.conteo`).
 */
export function traducir(idioma: Idioma, clave: ClaveI18n, params?: ParamsI18n): string {
  let plantilla: string | undefined;

  const count = params?.count;
  if (typeof count === "number") {
    plantilla = crudo(idioma, `${clave}${count === 1 ? "_one" : "_other"}`);
  }
  if (plantilla === undefined) plantilla = crudo(idioma, clave);
  if (plantilla === undefined) return clave;

  return params ? interpolar(plantilla, params) : plantilla;
}

// ── Contexto React ──────────────────────────────────────────────────────────
// Un solo provider para toda la vista; `useIdioma()` y `useT()` evitan
// prop-drilling. El archivo es `.ts` (no `.tsx`), así que el provider se monta
// con `createElement` en vez de JSX.

/** Clave de `localStorage`. Se lee y escribe SOLO dentro de `useEffect`. */
export const CLAVE_STORAGE = "seco.idioma";

/** Idioma del primer render, en servidor y en cliente. Constante a propósito. */
export const IDIOMA_INICIAL: Idioma = "es";

export type CtxIdioma = { idioma: Idioma; setIdioma: (idioma: Idioma) => void };

const IdiomaCtx = createContext<CtxIdioma | null>(null);

function esIdioma(v: unknown): v is Idioma {
  return v === "es" || v === "en";
}

export function IdiomaProvider({ children }: { children: ReactNode }) {
  // SSR (Vite 7): el primer render tiene que ser IDÉNTICO en servidor y en
  // cliente, así que el estado inicial es constante. Leer `localStorage` en el
  // inicializador de `useState` daría "es" en el servidor y quizá "en" en la
  // hidratación → hydration mismatch y la vista se cae.
  const [idioma, setIdioma] = useState<Idioma>(IDIOMA_INICIAL);
  const [hidratado, setHidratado] = useState(false);

  // Lectura: solo en cliente, después del primer render.
  useEffect(() => {
    try {
      const guardado = window.localStorage.getItem(CLAVE_STORAGE);
      if (esIdioma(guardado)) setIdioma(guardado);
    } catch {
      /* storage bloqueado o no disponible: se queda en IDIOMA_INICIAL */
    }
    setHidratado(true);
  }, []);

  // Escritura: recién después de haber leído, para que el "es" del primer
  // render no pise la preferencia guardada antes de que el efecto de arriba
  // alcance a aplicarla.
  useEffect(() => {
    if (!hidratado) return;
    try {
      window.localStorage.setItem(CLAVE_STORAGE, idioma);
    } catch {
      /* storage bloqueado: la preferencia no persiste, la vista sigue igual */
    }
  }, [hidratado, idioma]);

  const valor = useMemo<CtxIdioma>(() => ({ idioma, setIdioma }), [idioma]);
  return createElement(IdiomaCtx.Provider, { value: valor }, children);
}

/** Idioma vigente + su setter. Requiere estar dentro de `<IdiomaProvider>`. */
export function useIdioma(): CtxIdioma {
  const ctx = useContext(IdiomaCtx);
  if (!ctx) throw new Error("useIdioma() usado fuera de <IdiomaProvider>");
  return ctx;
}

/** Función `t` ligada al idioma vigente. */
export function useT(): FnT {
  const { idioma } = useIdioma();
  // Parámetros anotados a mano: con `useCallback<FnT>` la inferencia depende de
  // cómo resuelva la firma de React y puede caer en `any` implícito.
  return useCallback<FnT>(
    (clave: ClaveI18n, params?: ParamsI18n) => traducir(idioma, clave, params),
    [idioma],
  );
}
