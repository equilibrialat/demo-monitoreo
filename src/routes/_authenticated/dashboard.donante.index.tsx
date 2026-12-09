import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { formatFechaNumerica } from "@/lib/fecha";
import { VistaDonante } from "@/components/donante/vista-donante";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  localeDe,
  useIdioma,
  useT,
  type ClaveI18n,
  type FnT,
} from "@/i18n/seco";

export const Route = createFileRoute("/_authenticated/dashboard/donante/")({
  component: VistaSecoRuta,
  head: () => ({ meta: [{ title: "Vista SECO — Monitoreo demo" }] }),
});

// S6·2b · El <IdiomaProvider> ya NO vive acá: subió a
// src/routes/_authenticated/route.tsx, envolviendo a <SecoLayout />, para que el
// layout (sidebar, breadcrumb, pie) también pueda usar useT(). Esta ruta cuelga
// del layout vía su <Outlet />, así que VistaSeco sigue dentro del provider y
// useT()/useIdioma() funcionan igual. El <title> del head sigue en ES (fuera de v1).
function VistaSecoRuta() {
  return <VistaSeco />;
}

// ─────────────────────────────────────────────────────────────────────────────
// FE-1 · Vista SECO (solo lectura). ① Resumen + ② Mecanismo A + ④ Consolidación.
// La vista consume EXCLUSIVAMENTE las vistas definer v_seco_*; nunca toca
// entidades/comprobantes ni ninguna tabla operativa (gate bloque 10). Todo lo
// monetario de ejecución va en USD; las cifras marco del programa van en CHF.
// ─────────────────────────────────────────────────────────────────────────────

type Sem = "verde" | "amarillo" | "rojo" | "sin_ppto";

type SecoFinRow = {
  fuente: string | null;
  nivel: string | null;
  mecanismo?: string | null;
  ppto_actualizado_usd: number | null;
  avance_acum_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  semaforo: Sem | string | null;
};

function fmtUSD(n: number | null | undefined) {
  // Fila 52: "USD" delante de la cifra (antes "$1,250.00 USD").
  return montoUSD(n, 2);
}
function fmtCHF(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD", // DEMO: las cifras marco van en USD
    maximumFractionDigits: 0,
  }).format(n);
}
// S6·2 · locale por parámetro: en "es" resuelve a "es-PE" y el render queda
// idéntico a como estaba. fmtUSD/fmtCHF NO se tocan: USD y CHF son códigos ISO
// y se formatean en "en-US" en ambos idiomas por decisión de la torre.
function fmtNum(n: number, locale: string) {
  return new Intl.NumberFormat(locale).format(n);
}

// ── Corte de reporte (① header) ──────────────────────────────────────────────
// Formatea "YYYY-MM-DD" a "dd mmm yyyy" con Intl nativo (sin deps), en el locale
// del idioma vigente (S6·2). En inglés va en-GB ("25 Aug 2026"), no en-US: en
// la plataforma el día va primero en todos los idiomas. Solo esta fecha: los
// números siguen con el locale de localeDe(). Devuelve null (no placeholder,
// no "hoy") si el insumo no es una fecha válida.
function fmtFechaCorte(iso: string | null | undefined, locale: string): string | null {
  if (!iso || typeof iso !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return null;
  const [, y, mo, d] = m;
  const dt = new Date(Number(y), Number(mo) - 1, Number(d));
  if (Number.isNaN(dt.getTime())) return null;
  return new Intl.DateTimeFormat(locale.startsWith("en") ? "en-GB" : locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(dt);
}

// ── ① Resumen: extracción defensiva de cifras_marco ─────────────────────────
// No conocemos el nombre exacto de la columna de valor JSON en v_seco_parametros
// ni las claves internas de cifras_marco; leemos genéricamente y mostramos
// "por definir" cuando una cifra falta (comportamiento acordado con el programa).

const META_COLS = new Set(["clave", "key", "id", "created_at", "updated_at", "is_demo"]);

// S6·2 · Desacople lógica↔texto: el mismo literal se emite en fmtCifra Y se
// compara en el render de ① para atenuar la cifra. Con una sola constante,
// traducirlo en 2B no romperá el estilo condicional. Sin traducir todavía.
const POR_DEFINIR = "por definir";

/** Devuelve el objeto JSON de una fila de parámetros (columna de valor variable). */
function extraerValor(row: Record<string, unknown>): Record<string, unknown> | null {
  for (const [k, v] of Object.entries(row)) {
    if (META_COLS.has(k)) continue;
    const parsed = coaccionarObjeto(v);
    if (parsed) return parsed;
  }
  return null;
}

function coaccionarObjeto(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === "string") {
    const s = v.trim();
    if (s.startsWith("{")) {
      try {
        const o = JSON.parse(s);
        if (o && typeof o === "object" && !Array.isArray(o)) return o as Record<string, unknown>;
      } catch {
        /* no era JSON */
      }
    }
  }
  return null;
}

function humanizar(key: string): string {
  const especiales: Record<string, string> = {
    seco: "Donante",
    donante: "Donante",
    chf: "USD",
    usd: "USD",
    nacional: "nacional",
    global: "global",
  };
  return key
    .replace(/[_-]+/g, " ")
    .trim()
    .split(" ")
    .map((w, i) => {
      const low = w.toLowerCase();
      if (especiales[low]) return especiales[low];
      return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    })
    .join(" ");
}

function pareceFecha(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(s);
}

/**
 * Formatea un valor primitivo de cifras_marco según la pista de su clave.
 * S6·2 · 2B lote 6: recibe `t` por parámetro (función, NO hook) para poder
 * usarse dentro del `useMemo` de ①, igual que displayGrupo en el lote 2. El
 * ensanche va por el FINAL de la firma para no mover ningún argumento previo.
 * POR_DEFINIR queda intacto: es centinela de identidad (se compara en el render
 * de ① para atenuar la cifra) y ya se traduce en la capa de display.
 */
function fmtCifra(key: string, val: unknown, locale: string, t: FnT): string {
  if (val === null || val === undefined || val === "") return POR_DEFINIR;
  const k = key.toLowerCase();
  if (typeof val === "number") {
    if (/chf/.test(k)) return fmtCHF(val);
    if (/usd/.test(k)) return fmtUSD(val);
    // El número va por {count}, nunca literal, y CRUDO: `interpolar` hace
    // String(valor) — mismo resultado que el `${val}` que había acá.
    if (/(duracion|meses)/.test(k)) return t("cabecera.cifra.meses", { count: val });
    if (/(anio|año|year)/.test(k) && val >= 1900 && val <= 2100) return String(val);
    return fmtNum(val, locale);
  }
  if (typeof val === "boolean") return val ? t("cabecera.cifra.si") : t("cabecera.cifra.no");
  const s = String(val);
  if (pareceFecha(s)) return formatFechaNumerica(s.slice(0, 10), s);
  return s;
}

type Cifra = { key: string; label: string; value: string };
type GrupoCifras = { titulo: string | null; cifras: Cifra[] };

/**
 * Aplana cifras_marco a grupos (un nivel de anidamiento) para renderizar.
 * Ensanchado con `t` por el final junto con fmtCifra, su único consumidor: la
 * propagación es de un solo salto (memo → agruparCifras → fmtCifra).
 */
function agruparCifras(
  obj: Record<string, unknown> | null,
  locale: string,
  t: FnT,
): GrupoCifras[] {
  if (!obj) return [];
  const raiz: Cifra[] = [];
  const grupos: GrupoCifras[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const anidado =
      v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    if (anidado) {
      const cifras = Object.entries(anidado).map(([sk, sv]) => ({
        key: sk,
        label: humanizar(sk),
        value: fmtCifra(sk, sv, locale, t),
      }));
      if (cifras.length) grupos.push({ titulo: humanizar(k), cifras });
    } else {
      raiz.push({ key: k, label: humanizar(k), value: fmtCifra(k, v, locale, t) });
    }
  }
  return [...(raiz.length ? [{ titulo: null, cifras: raiz }] : []), ...grupos];
}

// ── ④ Consolidación: semáforo → color ───────────────────────────────────────
// Mapa de estado extendido (Paso 1): además del pill/barra/fill ya existentes,
// cada estado lleva ahora `disco` (color sólido del semáforo, reusado de los
// tokens dg-fill-*/dg-kpi-bar) y `palabra` (rótulo del disco de estado, FE-1).
// Solo se EXTIENDE el mapa: la lógica que decide el estado no cambia.
type SemMeta = {
  pill: string;
  bar: string;
  fill: string;
  label: string;
  disco: string;
  palabra: string;
};
const SEM_META: Record<Sem, SemMeta> = {
  verde: {
    pill: "pill-green",
    bar: "",
    fill: "dg-fill-green",
    label: "En meta",
    disco: "#1e7a46",
    palabra: "Al día",
  },
  amarillo: {
    pill: "pill-amber",
    bar: "amber",
    fill: "dg-fill-amber",
    label: "Atención",
    disco: "#d79b00",
    palabra: "En observación",
  },
  rojo: {
    pill: "pill-red",
    bar: "red",
    fill: "dg-fill-red",
    label: "Riesgo",
    disco: "#b42318",
    palabra: "Requiere atención",
  },
  sin_ppto: {
    pill: "pill-gray",
    bar: "gray",
    fill: "dg-fill-gray",
    label: "Sin ppto",
    disco: "#94a3b8",
    palabra: "Pendiente",
  },
};
const SEM_PENDIENTE: SemMeta = {
  pill: "pill-gray",
  bar: "gray",
  fill: "dg-fill-gray",
  label: "Ejecución pendiente",
  disco: "#94a3b8",
  palabra: "Pendiente",
};

function normalizarSem(s: string | null | undefined): Sem {
  return s === "verde" || s === "amarillo" || s === "rojo" || s === "sin_ppto" ? s : "sin_ppto";
}

// ── Eje FÍSICO: mapeo propio (S5·2) ─────────────────────────────────────────
// v_seco_fisico trae su propio cuarto valor ('sin_dato', no 'sin_ppto') y sus
// propios umbrales (65/45, contra el 90/60 del financiero). Por eso el eje
// físico NO reusa normalizarSem ni SEM_META como Record: solo LEE sus colores,
// para que ambos discos hablen la misma paleta del deck.
type SemFisico = "verde" | "amarillo" | "rojo" | "sin_dato";

function normalizarSemFisico(s: string | null | undefined): SemFisico {
  return s === "verde" || s === "amarillo" || s === "rojo" ? s : "sin_dato";
}

const SEM_FISICO: Record<SemFisico, SemMeta> = {
  verde: SEM_META.verde,
  amarillo: SEM_META.amarillo,
  rojo: SEM_META.rojo,
  sin_dato: { ...SEM_META.sin_ppto, label: "Sin meta física", palabra: "Sin meta" },
};

// ── S6·1 · Umbrales del semáforo, extraídos a constantes ────────────────────
// Los umbrales YA vivían en esta vista, pero solo como TEXTO dentro de las dos
// leyendas: normalizarSem / normalizarSemFisico no deciden nada, únicamente
// normalizan el estado que ya calcularon v_seco_financiero y v_seco_fisico.
// La focalización (S6·1) necesita decidir el estado de un agregado en cliente,
// así que los umbrales pasan a constantes y las leyendas las leen: el texto
// renderizado es idéntico y queda una sola fuente de verdad por eje. Ni la
// fuente ni el cálculo de los ejes congelados cambian.
const UMBRAL_FIN_VERDE = 90;
const UMBRAL_FIN_AMARILLO = 60;
const UMBRAL_FIS_VERDE = 65;
const UMBRAL_FIS_AMARILLO = 45;

/** Estado financiero de un agregado recomputado en cliente (mismos umbrales). */
function semFinDePct(pct: number | null): Sem {
  if (pct == null) return "sin_ppto";
  if (pct >= UMBRAL_FIN_VERDE) return "verde";
  if (pct >= UMBRAL_FIN_AMARILLO) return "amarillo";
  return "rojo";
}

/** Estado físico de un promedio recomputado en cliente (mismos umbrales). */
function semFisDePct(pct: number | null): SemFisico {
  if (pct == null) return "sin_dato";
  if (pct >= UMBRAL_FIS_VERDE) return "verde";
  if (pct >= UMBRAL_FIS_AMARILLO) return "amarillo";
  return "rojo";
}

// ── Disco de estado + leyenda (FE-1) ─────────────────────────────────────────
// SOLO VISUAL: reemplaza los pills por un disco relleno con el % adentro. No
// decide el estado (llega ya resuelto en `meta`/`pendiente`), solo lo pinta.
function SemaforoDisco({
  meta,
  pct,
  pendiente,
  size,
}: {
  meta: SemMeta;
  pct: number | null;
  pendiente: boolean;
  size: "lg" | "sm";
}) {
  // S6·2 · 2B lote 5 · Este es el ÚNICO punto de render de `palabra`, y por él
  // pasan los tres lugares donde la palabra se ve: ④ (disco lg de las tarjetas)
  // y los discos sm del deck ②③ y del "Resumen del foco" (ambos vía
  // DiscoRotulado). El hook va antes de cualquier retorno; el componente no
  // tiene early returns.
  const t = useT();
  const dim = size === "lg" ? 120 : 84;
  const pctFont = size === "lg" ? 30 : 21;
  const wordFont = size === "lg" ? 11 : 9.5;
  const pctText = pendiente || pct == null ? "—" : `${Math.round(pct)}%`;
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div
        style={{
          width: dim,
          height: dim,
          borderRadius: "50%",
          background: meta.disco,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span
          className="mono"
          style={{ color: "#fff", fontWeight: 700, fontSize: pctFont, lineHeight: 1 }}
        >
          {pctText}
        </span>
      </div>
      <div
        style={{
          fontSize: wordFont,
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: meta.disco,
          lineHeight: 1.2,
        }}
      >
        {displayPalabra(meta.palabra, t)}
      </div>
    </div>
  );
}

// Leyenda vertical: verde arriba → rojo abajo, con "Pendiente" separado.
function LeyendaSemaforo() {
  const t = useT();
  // Los umbrales siguen saliendo de las constantes; la cadena solo aporta la
  // forma ("Ejecución ≥ {alto}%") y el idioma. Ningún número vive en el texto.
  const filas = [
    {
      color: "#1e7a46",
      sig: t("leyenda.fin.alDia.sig"),
      rango: t("leyenda.fin.alDia.rango", { alto: UMBRAL_FIN_VERDE }),
    },
    {
      color: "#d79b00",
      sig: t("leyenda.fin.observacion.sig"),
      rango: t("leyenda.fin.observacion.rango", {
        bajo: UMBRAL_FIN_AMARILLO,
        tope: UMBRAL_FIN_VERDE - 1,
      }),
    },
    {
      color: "#b42318",
      sig: t("leyenda.fin.atencion.sig"),
      rango: t("leyenda.fin.atencion.rango", { bajo: UMBRAL_FIN_AMARILLO }),
    },
  ];
  const Fila = ({ color, sig, rango }: { color: string; sig: string; rango: string }) => (
    <div className="flex items-center gap-3">
      <span
        style={{ width: 26, height: 26, borderRadius: "50%", background: color, flexShrink: 0 }}
      />
      <div className="leading-tight">
        <span className="text-[12px] font-semibold text-[#0f172a]">{sig}</span>
        <span className="text-[12px] text-[#64748b]"> — {rango}</span>
      </div>
    </div>
  );
  return (
    <div className="dg-panel" style={{ maxWidth: 360 }}>
      <div className="dg-panel-body">
        <div className="dg-kpi-label" style={{ marginBottom: 10 }}>
          {t("leyenda.fin.titulo")}
        </div>
        <div className="flex flex-col gap-2.5">
          {filas.map((f) => (
            <Fila key={f.sig} {...f} />
          ))}
          <div style={{ borderTop: "1px solid #e2e8f0", margin: "2px 0" }} />
          <Fila
            color="#94a3b8"
            sig={t("leyenda.fin.pendiente.sig")}
            rango={t("leyenda.fin.pendiente.rango")}
          />
        </div>
      </div>
    </div>
  );
}

// Leyenda hermana para el eje físico: mismos 4 colores del deck, umbrales
// propios (65/45) y la nota de método, una sola vez, dentro del panel.
function LeyendaFisica() {
  const t = useT();
  // Mismo trato que la leyenda financiera, con los umbrales del eje físico.
  const filas = [
    {
      color: "#1e7a46",
      sig: t("leyenda.fis.alDia.sig"),
      rango: t("leyenda.fis.alDia.rango", { alto: UMBRAL_FIS_VERDE }),
    },
    {
      color: "#d79b00",
      sig: t("leyenda.fis.observacion.sig"),
      rango: t("leyenda.fis.observacion.rango", {
        bajo: UMBRAL_FIS_AMARILLO,
        tope: UMBRAL_FIS_VERDE - 1,
      }),
    },
    {
      color: "#b42318",
      sig: t("leyenda.fis.atencion.sig"),
      rango: t("leyenda.fis.atencion.rango", { bajo: UMBRAL_FIS_AMARILLO }),
    },
  ];
  const Fila = ({ color, sig, rango }: { color: string; sig: string; rango: string }) => (
    <div className="flex items-center gap-3">
      <span
        style={{ width: 26, height: 26, borderRadius: "50%", background: color, flexShrink: 0 }}
      />
      <div className="leading-tight">
        <span className="text-[12px] font-semibold text-[#0f172a]">{sig}</span>
        <span className="text-[12px] text-[#64748b]"> — {rango}</span>
      </div>
    </div>
  );
  return (
    <div className="dg-panel" style={{ maxWidth: 360 }}>
      <div className="dg-panel-body">
        <div className="dg-kpi-label" style={{ marginBottom: 10 }}>
          {t("leyenda.fis.titulo")}
        </div>
        <div className="flex flex-col gap-2.5">
          {filas.map((f) => (
            <Fila key={f.sig} {...f} />
          ))}
          <div style={{ borderTop: "1px solid #e2e8f0", margin: "2px 0" }} />
          <Fila
            color="#94a3b8"
            sig={t("leyenda.fis.sinMeta.sig")}
            rango={t("leyenda.fis.sinMeta.rango")}
          />
        </div>
        <div className="text-[11px] text-[#64748b] mt-3 leading-snug">
          {t("leyenda.fis.nota")}
        </div>
      </div>
    </div>
  );
}

type Tarjeta = {
  key: string;
  titulo: string;
  ppto: number;
  avance: number;
  saldo: number;
  pct: number | null;
  sem: Sem;
  sinEjecucion: boolean;
};

// ── Contenido editorial (v_seco_contenido) ──────────────────────────────────
// Vista definer con una fila por pieza de contenido publicado. Para los
// descriptores de grupo: periodo = 'ESTRUCTURAL', seccion = 'descriptor_grupo:'
// || clave, clave = label verbatim del grupo (área estratégica / cadena de
// valor), contenido = el texto a pintar.
type SecoContenidoRow = {
  periodo: string | null;
  seccion: string | null;
  clave: string | null;
  contenido: string | null;
  publicado_at: string | null;
};

// ── ② Mecanismo A por área estratégica ──────────────────────────────────────
// Lee v_seco_entidad (mecanismo=A). Contrato confirmado por audit read-only en
// SQL Editor: entidad (nombre), area_estrategica (nombre del área en texto),
// ppto_seco_usd, avance_acum_usd, saldo_usd, pct_ejecucion, semaforo (calculado
// por la plataforma; se pinta tal cual). El presupuesto acá es ppto_seco_usd —
// NO ppto_actualizado_usd, que solo existe en v_seco_financiero (④).
// region / cadena_valor / fechas quedan para el drill-down futuro (no se pintan).
type SecoEntidadRow = {
  mecanismo: string | null;
  entidad_id: string | null;
  entidad: string | null;
  area_estrategica: string | null;
  cadena_valor: string | null;
  region: string | null;
  fecha_inicio_convenio: string | null;
  fecha_fin_convenio: string | null;
  ppto_seco_usd: number | null;
  avance_acum_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  semaforo: string | null;
};

type TarjetaEntidad = {
  key: string;
  nombre: string;
  region: string;
  ppto: number;
  avance: number;
  saldo: number;
  pct: number | null;
  sem: Sem;
};
type AreaGrupo = { label: string; entidades: TarjetaEntidad[] };

// ── ③ Mecanismo B por cadena de valor ───────────────────────────────────────
// Gemelo de ②: misma v_seco_entidad y mismo layout de tarjeta/disco, con dos
// swaps — filtro mecanismo A→B y llave de agrupación area_estrategica→cadena_valor
// — más la línea de focalización (region). Reusa el tratamiento de estado cero
// "ejecución pendiente de carga" de ④ (disco gris + "Pendiente"): con avance=0 /
// semaforo pendiente, los grises son esperados, no un error. Nombres del contrato
// tal cual (ppto_seco_usd, avance_acum_usd, saldo_usd, pct_ejecucion, semaforo,
// entidad, cadena_valor, region); sin lectura tolerante ni fallbacks.
type TarjetaCadena = {
  key: string;
  nombre: string;
  region: string;
  ppto: number;
  avance: number;
  saldo: number;
  pct: number | null;
  sem: Sem;
  sinEjecucion: boolean;
};
type CadenaGrupo = { label: string; entidades: TarjetaCadena[] };

// ── S5·2 · Avance físico por entidad (v_seco_fisico) ────────────────────────
// Rollup definer: promedio simple del pct_fisico de las actividades CON meta,
// clampeado a [0,100], con su propio semáforo (umbrales 65/45 del deck) y su
// propio cuarto valor 'sin_dato' cuando la entidad no tiene ninguna actividad
// con meta física. Se lee solo lo que se pinta; entidad_id no se usa porque el
// join va por nombre, igual que la narrativa.
type SecoFisicoRow = {
  entidad: string | null;
  pct_fisico_entidad: number | null;
  semaforo_fisico: string | null;
};

// ── S1 · Molde "estilo deck" para ② y ③ ─────────────────────────────────────
// ② (Mec A por área estratégica) y ③ (Mec B por cadena de valor) comparten un
// solo molde: encabezado de grupo (nombre + conteo + descriptor) y, debajo,
// UNA FILA POR ENTIDAD con densidad de lista — narrativa, par de discos
// (físico | financiero), focalización y cifras.
//
// El contenedor queda construido COMPLETO aunque hoy varios casilleros
// rendericen vacío: las sesiones siguientes solo inyectan dato, no rediseñan.
//   · Descriptor de grupo → S3 cambió la FUENTE a v_seco_contenido (query
//     `contenidoQ`), sin tocar este layout: el texto entra por prop.
//   · Narrativa por entidad → S4 cambió la FUENTE a v_seco_contenido (query
//     `narrativaQ`), sin tocar este layout: las viñetas entran por prop.
//   · Disco físico → dato real de v_seco_fisico (S5·2), método provisional
//     (absorbió la vieja sección ⑤: el avance físico ya no es sección aparte,
//     vive por entidad).
// El disco financiero se pinta con el estado que ②/③ YA calculan desde
// v_seco_entidad; este molde no decide estado, solo lo recibe resuelto.

/** Fila del deck con el estado financiero YA resuelto por ② o ③. */
type FilaDeck = {
  key: string;
  nombre: string;
  region: string;
  ppto: number;
  avance: number;
  saldo: number;
  pct: number | null;
  metaFin: SemMeta;
  finPendiente: boolean;
  metaFis: SemMeta;
  pctFis: number | null;
  fisPendiente: boolean;
};

/** Descriptor del grupo: una línea. Vacío hoy → no pinta (vacío elegante). */
function SlotDescriptor({ texto }: { texto: string }) {
  if (!texto) return null;
  return <div className="mb-2 max-w-[720px] text-[12px] leading-snug text-[#475569]">{texto}</div>;
}

/** Narrativa de la entidad en viñetas. Vacía hoy → línea discreta de espera. */
function SlotNarrativa({ vinetas }: { vinetas: string[] }) {
  // El hook va ANTES del early return: llamarlo dentro de la rama vacía sería
  // una llamada condicional y React se rompe en cuanto la entidad pasa de tener
  // narrativa a no tenerla.
  const t = useT();
  if (!vinetas.length) {
    return (
      <div className="mt-1.5 text-[11px] italic text-[#64748b]">
        {t("deck.narrativaPendiente")}
      </div>
    );
  }
  return (
    <ul className="mt-1.5 max-w-[640px] list-disc space-y-1 pl-4 text-[12px] leading-snug text-[#475569]">
      {vinetas.map((v, i) => (
        <li key={i}>{v}</li>
      ))}
    </ul>
  );
}

/**
 * Disco con rótulo de eje encima. Los estados Pendiente van atenuados para que
 * una lista con muchos grises no domine visualmente la página.
 */
function DiscoRotulado({
  rotulo,
  meta,
  pct,
  pendiente,
}: {
  rotulo: string;
  meta: SemMeta;
  pct: number | null;
  pendiente: boolean;
}) {
  return (
    <div
      className="flex flex-col items-center gap-1.5"
      style={{ opacity: pendiente ? 0.5 : 1 }}
    >
      <div className="text-[10px] font-medium uppercase tracking-[0.07em] text-[#64748b]">
        {rotulo}
      </div>
      <SemaforoDisco size="sm" meta={meta} pct={pct} pendiente={pendiente} />
    </div>
  );
}

function CifraDeck({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.05em] text-[#64748b]">{label}</div>
      <div className="mono mt-0.5 text-[12px] tabular-nums">{valor}</div>
    </div>
  );
}

/** Una entidad = una fila de lista (no tarjeta suelta). */
function FilaDeckEntidad({
  fila,
  narrativaMap,
}: {
  fila: FilaDeck;
  narrativaMap: Record<string, string[]>;
}) {
  const t = useT();
  const pctTexto =
    fila.finPendiente || fila.pct == null ? "—" : `${fila.pct.toFixed(1)}%`;
  return (
    <div className="grid gap-4 border-t border-[#e2e8f0] px-4 py-3.5 first:border-t-0 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <div className="text-[13px] font-semibold leading-snug text-[#0f172a]">{fila.nombre}</div>
        {fila.region && (
          <div className="mt-0.5 text-[11px] text-[#475569]">
            {t("deck.focalizacion")}: {fila.region}
          </div>
        )}
        <SlotNarrativa vinetas={narrativaMap[fila.nombre] ?? []} />
        <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
          <CifraDeck label={t("deck.cifra.presupuesto")} valor={`${fmtUSD(fila.ppto)}`} />
          <CifraDeck label={t("deck.cifra.avanceAcumulado")} valor={`${fmtUSD(fila.avance)}`} />
          <CifraDeck label={t("deck.cifra.saldo")} valor={`${fmtUSD(fila.saldo)}`} />
          <CifraDeck label={t("deck.cifra.avanceEjecucion")} valor={pctTexto} />
        </div>
      </div>

      <div className="flex items-start gap-5 md:justify-end md:pl-4">
        {/* Físico: dato real de v_seco_fisico (S5·2). Método provisional (ver nota). */}
        <DiscoRotulado
          rotulo={t("deck.disco.fisico")}
          meta={fila.metaFis}
          pct={fila.pctFis}
          pendiente={fila.fisPendiente}
        />
        {/* Financiero: estado en vivo, tal cual lo resolvió ② o ③. */}
        <DiscoRotulado
          rotulo={t("deck.disco.financiero")}
          meta={fila.metaFin}
          pct={fila.pct}
          pendiente={fila.finPendiente}
        />
      </div>
    </div>
  );
}

/** Encabezado de grupo + lista de entidades del grupo. */
function GrupoDeck({
  label,
  descriptor,
  filas,
  narrativaMap,
}: {
  label: string;
  descriptor: string;
  filas: FilaDeck[];
  narrativaMap: Record<string, string[]>;
}) {
  const t = useT();
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
        <span className="text-[13px] font-semibold text-[#022f2e]">{displayGrupo(label, t)}</span>
        <span className="text-[11px] text-[#64748b]">
          {t("deck.iniciativas", { count: filas.length })}
        </span>
      </div>
      <SlotDescriptor texto={descriptor} />
      <div className="dg-panel">
        {filas.map((f) => (
          <FilaDeckEntidad key={f.key} fila={f} narrativaMap={narrativaMap} />
        ))}
      </div>
    </div>
  );
}

// ── S6·1 · Focalización (foco jerárquico) ───────────────────────────────────
// Mecanismo → agrupador (área estratégica en A, cadena de valor en B) → entidad.
// Todo el aparato trabaja sobre las MISMAS filas de v_seco_entidad que ya
// alimentan ② y ③ (entidadesAQ / entidadesBQ): cero queries nuevas, cero BD.
// Con el foco en "Todo el programa" el deck y ④ renderizan exactamente igual
// que antes de S6·1.

/** Bucket de ② cuando la entidad no trae área: normalización original del memo. */
const SIN_AREA = "Sin área estratégica";
/** Bucket de ③ cuando la entidad no trae cadena: normalización original del memo. */
const SIN_CADENA = "(sin cadena)";
/** Centinela de "sin filtro" para los Select de Radix (no admiten value=""). */
const FOCO_TODO_VALUE = "__todo__";

/**
 * S6·2 · Desacople llave↔display. SIN_AREA y SIN_CADENA son, a la vez, llave de
 * agrupación de los memos, llave de `descriptorMap[g.label]` contra
 * v_seco_contenido, y `value` del <SelectItem>. Traducir el literal en el lugar
 * donde se define rompería las tres cosas; este helper separa el texto visible
 * de la llave y se aplica SOLO en los puntos de render.
 * S6·2 · 2B lote 2: recibe `t` por parámetro (función, NO hook) para poder
 * usarse tanto dentro de un componente como en un `useMemo`. Solo el texto
 * visible cambia; SIN_AREA / SIN_CADENA / POR_DEFINIR siguen intactos como
 * llave de agrupación, de `descriptorMap`, de `value` de <SelectItem> y de la
 * comparación que atenúa la cifra en ①.
 */
function displayGrupo(label: string, t: FnT): string {
  if (label === SIN_AREA) return t("grupo.sinArea");
  if (label === SIN_CADENA) return t("grupo.sinCadena");
  if (label === POR_DEFINIR) return t("grupo.porDefinir");
  return label;
}

/**
 * S6·2 · 2B lote 5 · Mismo desacople llave↔display para el rótulo del disco de
 * estado. `SemMeta.palabra` es a la vez texto y llave, así que SEM_META,
 * SEM_PENDIENTE y SEM_FISICO quedan intactos y la traducción ocurre solo en el
 * punto de render (SemaforoDisco), igual que displayGrupo con SIN_AREA.
 * Las 5 palabras coinciden BYTE A BYTE con los `.sig` que el lote 3 ya declaró
 * para las dos leyendas, así que se reusan esas claves y no se abre namespace
 * nuevo: el disco y su leyenda dicen literalmente lo mismo, en los dos idiomas.
 * verde/amarillo/rojo salen de `leyenda.fin.*` porque SEM_FISICO REUSA los
 * objetos de SEM_META para esos tres estados (ver SEM_FISICO); el único estado
 * propio del eje físico es 'sin_dato', y ese sí va a `leyenda.fis.sinMeta.sig`.
 * Una palabra sin entrada sale tal cual: nunca vacía ni con la clave a la vista.
 */
const CLAVE_PALABRA: Record<string, ClaveI18n> = {
  "Al día": "leyenda.fin.alDia.sig",
  "En observación": "leyenda.fin.observacion.sig",
  "Requiere atención": "leyenda.fin.atencion.sig",
  Pendiente: "leyenda.fin.pendiente.sig",
  "Sin meta": "leyenda.fis.sinMeta.sig",
};

function displayPalabra(palabra: string, t: FnT): string {
  const clave = CLAVE_PALABRA[palabra];
  return clave ? t(clave) : palabra;
}

/** Llave de agrupación de ② — misma normalización que ya usaba el memo `areasA`. */
function labelArea(r: SecoEntidadRow): string {
  return (r.area_estrategica ?? "").trim() || SIN_AREA;
}
/** Llave de agrupación de ③ — misma normalización que ya usaba el memo `cadenasB`. */
function labelCadena(r: SecoEntidadRow): string {
  return (r.cadena_valor ?? "").trim() || SIN_CADENA;
}
/** Llave de agrupación del mecanismo indicado. */
function labelGrupo(r: SecoEntidadRow, mec: "A" | "B"): string {
  return mec === "A" ? labelArea(r) : labelCadena(r);
}

type Foco = {
  mecanismo: "A" | "B" | null;
  agrupador: string | null;
  entidad_id: string | null;
};

const FOCO_TODO: Foco = { mecanismo: null, agrupador: null, entidad_id: null };

function hayFocoActivo(f: Foco): boolean {
  return f.mecanismo !== null || f.agrupador !== null || f.entidad_id !== null;
}

/**
 * Filtra las filas YA en memoria de un mecanismo según el foco vigente.
 * Foco de otro mecanismo → [] (la sección entera se oculta en el render).
 */
function filtrarPorFoco(rows: SecoEntidadRow[], f: Foco, mec: "A" | "B"): SecoEntidadRow[] {
  if (f.mecanismo && f.mecanismo !== mec) return [];
  let out = rows;
  if (f.agrupador) out = out.filter((r) => labelGrupo(r, mec) === f.agrupador);
  if (f.entidad_id) out = out.filter((r) => r.entidad_id === f.entidad_id);
  return out;
}

function ordenarUnicos(vals: string[]): string[] {
  return Array.from(new Set(vals)).sort((a, b) => a.localeCompare(b));
}

type OpcionEntidad = { id: string; nombre: string };

/** Un selector de la barra de foco. */
function SelectorFoco({
  rotulo,
  valor,
  opciones,
  etiquetaTodo,
  deshabilitado,
  onChange,
}: {
  rotulo: string;
  valor: string | null;
  opciones: { value: string; label: string }[];
  etiquetaTodo: string;
  deshabilitado: boolean;
  onChange: (v: string | null) => void;
}) {
  const t = useT();
  return (
    <div className="min-w-[200px]">
      <div className="mb-1 text-[10px] uppercase tracking-[0.05em] text-[#64748b]">{rotulo}</div>
      <Select
        value={valor ?? FOCO_TODO_VALUE}
        disabled={deshabilitado}
        onValueChange={(v) => onChange(v === FOCO_TODO_VALUE ? null : v)}
      >
        <SelectTrigger className="h-8 text-[12px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={FOCO_TODO_VALUE}>{etiquetaTodo}</SelectItem>
          {opciones.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {displayGrupo(o.label, t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Barra de foco en cascada. Elegir un nivel superior LIMPIA los inferiores.
 * Las opciones salen de las filas de v_seco_entidad ya en memoria.
 */
function BarraFoco({
  foco,
  setFoco,
  agrupadores,
  entidades,
}: {
  foco: Foco;
  setFoco: (f: Foco) => void;
  agrupadores: string[];
  entidades: OpcionEntidad[];
}) {
  const t = useT();
  const rotuloAgrupador = foco.mecanismo === "B" ? t("foco.rotulo.cadena") : t("foco.rotulo.area");
  return (
    <div className="dg-panel">
      <div className="dg-panel-body">
        <div className="flex flex-wrap items-end gap-3">
          <SelectorFoco
            rotulo={t("foco.rotulo.mecanismo")}
            valor={foco.mecanismo}
            etiquetaTodo={t("foco.todo.mecanismo")}
            deshabilitado={false}
            // `value` es la llave del filtro ("A"/"B", la que viaja a
            // `Foco.mecanismo` y a `filtrarPorFoco`); `label` es solo display,
            // y por eso se traduce sin mover nada de la focalización.
            opciones={[
              { value: "A", label: t("foco.opcion.mecA") },
              { value: "B", label: t("foco.opcion.mecB") },
            ]}
            onChange={(v) =>
              setFoco({
                mecanismo: v === "A" || v === "B" ? v : null,
                agrupador: null,
                entidad_id: null,
              })
            }
          />
          <SelectorFoco
            rotulo={rotuloAgrupador}
            valor={foco.agrupador}
            etiquetaTodo={foco.mecanismo === "B" ? t("foco.todo.cadenas") : t("foco.todo.areas")}
            deshabilitado={!foco.mecanismo}
            opciones={agrupadores.map((a) => ({ value: a, label: a }))}
            onChange={(v) => setFoco({ ...foco, agrupador: v, entidad_id: null })}
          />
          <SelectorFoco
            rotulo={t("foco.rotulo.entidad")}
            valor={foco.entidad_id}
            etiquetaTodo={t("foco.todo.entidades")}
            deshabilitado={!foco.mecanismo}
            opciones={entidades.map((e) => ({ value: e.id, label: e.nombre }))}
            onChange={(v) => setFoco({ ...foco, entidad_id: v })}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hayFocoActivo(foco)}
            onClick={() => setFoco(FOCO_TODO)}
          >
            {t("foco.todoPrograma")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Cifras del encabezado recomputadas sobre el subconjunto enfocado. */
type ResumenFocoDatos = {
  conteo: number;
  ppto: number;
  avance: number;
  saldo: number;
  pct: number | null;
  metaFin: SemMeta;
  finPendiente: boolean;
  metaFis: SemMeta;
  pctFis: number | null;
  fisPendiente: boolean;
};

/**
 * Encabezado bajo foco: SOLO se pinta con un foco activo. Con "Todo el
 * programa" no se monta, así que el resumen del programa (① cifras marco) y la
 * consolidación ④ quedan idénticos a hoy, con su fuente original intacta.
 */
function ResumenFoco({ etiqueta, d }: { etiqueta: string; d: ResumenFocoDatos }) {
  const t = useT();
  const pctTexto = d.finPendiente || d.pct == null ? "—" : `${d.pct.toFixed(1)}%`;
  return (
    <div className="dg-panel mt-3">
      <div className="dg-panel-body">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <div className="dg-kpi-label" style={{ marginBottom: 2 }}>
              {t("foco.resumen.titulo")}
            </div>
            <div className="text-[13px] font-semibold leading-snug text-[#022f2e]">{etiqueta}</div>
            <div className="mt-0.5 text-[11px] text-[#64748b]">
              {t("foco.resumen.meta", { count: d.conteo })}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
              <CifraDeck label={t("deck.cifra.presupuesto")} valor={`${fmtUSD(d.ppto)}`} />
              <CifraDeck
                label={t("deck.cifra.avanceAcumulado")}
                valor={`${fmtUSD(d.avance)}`}
              />
              <CifraDeck label={t("deck.cifra.saldo")} valor={`${fmtUSD(d.saldo)}`} />
              <CifraDeck label={t("deck.cifra.avanceEjecucion")} valor={pctTexto} />
            </div>
          </div>
          <div className="flex items-start gap-5 md:justify-end md:pl-4">
            <DiscoRotulado
              rotulo={t("deck.disco.fisico")}
              meta={d.metaFis}
              pct={d.pctFis}
              pendiente={d.fisPendiente}
            />
            <DiscoRotulado
              rotulo={t("deck.disco.financiero")}
              meta={d.metaFin}
              pct={d.pct}
              pendiente={d.finPendiente}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function VistaSeco() {
  // S6·2 · i18n. `t` resuelve las claves del piloto; `locale` alimenta SOLO
  // fmtNum y fmtFechaCorte (fmtUSD/fmtCHF siguen en "en-US" en ambos idiomas).
  const t = useT();
  const { idioma, setIdioma } = useIdioma();
  const locale = localeDe(idioma);

  // S6·1 · Foco jerárquico. Todo en null = "Todo el programa" (estado default,
  // en el que la vista renderiza exactamente igual que antes de este carril).
  const [foco, setFoco] = useState<Foco>(FOCO_TODO);
  const focoActivo = hayFocoActivo(foco);

  // Un solo fetch de v_seco_parametros alimenta dos lecturas por `clave`:
  // 'cifras_marco' (① tarjetas) y 'corte_reporte' (dos relojes distintos:
  // fecha_corte = corte financiero, periodo = identidad del reporte narrativo).
  const paramsQ = useQuery<{
    cifrasMarco: Record<string, unknown> | null;
    corte: { fecha_corte: string | null; periodo: string | null } | null;
  }>({
    queryKey: ["seco-parametros"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_parametros" as never).select("*");
      if (error) throw error;
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      const buscar = (clave: string) =>
        rows.find((r) => String(r.clave ?? r.key ?? "") === clave);
      const filaCorte = buscar("corte_reporte");
      const corteVal = filaCorte ? extraerValor(filaCorte) : null;
      const filaCifras = buscar("cifras_marco");
      return {
        cifrasMarco: filaCifras ? extraerValor(filaCifras) : null,
        corte: corteVal
          ? {
              fecha_corte:
                typeof corteVal.fecha_corte === "string" ? corteVal.fecha_corte : null,
              periodo: typeof corteVal.periodo === "string" ? corteVal.periodo : null,
            }
          : null,
      };
    },
  });

  const finQ = useQuery<SecoFinRow[]>({
    queryKey: ["seco-financiero"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_financiero" as never).select("*");
      if (error) throw error;
      return ((data ?? []) as unknown as SecoFinRow[]).filter(
        (r) => (r.fuente ?? "").toUpperCase() === "SECO",
      );
    },
  });

  // Descriptores de grupo desde v_seco_contenido. Doble filtro (periodo
  // ESTRUCTURAL + seccion 'descriptor_grupo:…') para que otras piezas
  // editoriales de la misma vista no se cuelen en el diccionario.
  const contenidoQ = useQuery<Record<string, string>>({
    queryKey: ["seco-contenido"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_contenido" as never).select("*");
      if (error) throw error;
      const rows = (data ?? []) as unknown as SecoContenidoRow[];
      const map: Record<string, string> = {};
      for (const r of rows) {
        if (r.periodo !== "ESTRUCTURAL") continue;
        if (!r.seccion?.startsWith("descriptor_grupo:")) continue;
        if (!r.clave || !r.contenido) continue;
        map[r.clave] = r.contenido;
      }
      return map;
    },
  });

  // Narrativa por entidad desde la MISMA vista, con el filtro espejo del de
  // arriba: seccion 'narrativa_entidad:…' y periodo distinto de ESTRUCTURAL (la
  // narrativa es contenido de reporte, no estructura del programa). La clave es
  // el nombre de la entidad verbatim, tal como lo trae v_seco_entidad.entidad.
  // Hasta S6 no hay selector de período en la vista: por cada clave gana la
  // fila con publicado_at más reciente (empate → la primera que llega).
  const narrativaQ = useQuery<Record<string, string[]>>({
    queryKey: ["seco-narrativa"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_contenido" as never).select("*");
      if (error) throw error;
      const rows = (data ?? []) as unknown as SecoContenidoRow[];
      const elegida = new Map<string, SecoContenidoRow>();
      for (const r of rows) {
        if (r.periodo === "ESTRUCTURAL") continue;
        if (!r.seccion?.startsWith("narrativa_entidad:")) continue;
        if (!r.clave || !r.contenido) continue;
        const previa = elegida.get(r.clave);
        if (!previa || (r.publicado_at ?? "") > (previa.publicado_at ?? "")) {
          elegida.set(r.clave, r);
        }
      }
      // Un texto multilínea = una viñeta por línea no vacía (T1). Líneas en
      // blanco y espacios de borde se descartan; el resto se pinta literal.
      const map: Record<string, string[]> = {};
      for (const [clave, r] of Array.from(elegida.entries())) {
        map[clave] = (r.contenido ?? "")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      return map;
    },
  });

  // DECORATIVO: si la query está cargando o falla, el diccionario queda vacío,
  // todos los slots caen a "" y la vista renderiza las entidades igual. No
  // lleva panel de carga ni de error (a diferencia de entidadesAQ/BQ, que son
  // el contenido principal de sus secciones).
  const descriptorMap = contenidoQ.data ?? {};
  // Misma degradación no bloqueante: sin dato, cada SlotNarrativa recibe []
  // y cae solo a su línea de "pendiente de carga narrativa".
  const narrativaMap = narrativaQ.data ?? {};

  // `t` entra a las deps junto con `locale`: useT() devuelve un useCallback
  // memoizado sobre [idioma], así que la referencia solo cambia al cambiar de
  // idioma — que es exactamente cuando este memo debe recomputarse.
  const cifras = useMemo(
    () => agruparCifras(paramsQ.data?.cifrasMarco ?? null, locale, t),
    [paramsQ.data, locale, t],
  );
  // Dos relojes independientes; cada uno se pinta solo si su insumo existe.
  const corte = paramsQ.data?.corte ?? null;
  const fechaCorteLarga = fmtFechaCorte(corte?.fecha_corte, locale);

  const tarjetas = useMemo<Tarjeta[]>(() => {
    const rows = finQ.data ?? [];
    const mkTarjeta = (key: string, titulo: string, r: SecoFinRow | undefined): Tarjeta | null => {
      if (!r) return null;
      const ppto = Number(r.ppto_actualizado_usd ?? 0);
      const avance = Number(r.avance_acum_usd ?? 0);
      const saldo = Number(r.saldo_usd ?? ppto - avance);
      const pct =
        r.pct_ejecucion == null
          ? ppto > 0
            ? (avance / ppto) * 100
            : null
          : Number(r.pct_ejecucion);
      const sinEjecucion = avance <= 0;
      return {
        key,
        titulo,
        ppto,
        avance,
        saldo,
        pct,
        sem: normalizarSem(r.semaforo as string),
        sinEjecucion,
      };
    };
    const porMec = (m: "A" | "B") =>
      rows.find((r) => r.nivel === "mecanismo" && (r.mecanismo ?? "").toUpperCase() === m);
    const total = rows.find((r) => r.nivel === "total_programa");
    // Display, no llave: la llave de cada tarjeta sigue siendo "A"/"B"/"total".
    return [
      mkTarjeta("A", t("consolidacion.tarjeta.mecA"), porMec("A")),
      mkTarjeta("B", t("consolidacion.tarjeta.mecB"), porMec("B")),
      mkTarjeta("total", t("consolidacion.tarjeta.totalPrograma"), total),
    ].filter((tarjeta): tarjeta is Tarjeta => tarjeta !== null);
  }, [finQ.data, t]);

  // ② Mecanismo A: entidades agrupadas por área estratégica.
  const entidadesAQ = useQuery<SecoEntidadRow[]>({
    queryKey: ["seco-entidad-mec-a"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_entidad" as never).select("*");
      if (error) throw error;
      return ((data ?? []) as unknown as SecoEntidadRow[]).filter(
        (r) => (r.mecanismo ?? "").toUpperCase() === "A",
      );
    },
  });

  // S6·1 · Subconjunto enfocado de ②. Reusa las filas ya traídas por
  // entidadesAQ; el agrupamiento de abajo no cambió una línea de su lógica.
  const filasFocoA = useMemo(
    () => filtrarPorFoco(entidadesAQ.data ?? [], foco, "A"),
    [entidadesAQ.data, foco],
  );

  const areasA = useMemo<AreaGrupo[]>(() => {
    const rows = filasFocoA;
    const map = new Map<string, AreaGrupo>();
    for (const r of rows) {
      const nombre = r.entidad ?? "—";
      const region = (r.region ?? "").trim();
      const ppto = Number(r.ppto_seco_usd ?? 0);
      const avance = Number(r.avance_acum_usd ?? 0);
      const saldo = Number(r.saldo_usd ?? ppto - avance);
      const pct =
        r.pct_ejecucion == null
          ? ppto > 0
            ? (avance / ppto) * 100
            : null
          : Number(r.pct_ejecucion);
      // El semáforo lo trae calculado la vista; se pinta tal cual (rojo por avance
      // bajo/0 es correcto en estados tempranos, no se neutraliza).
      const sem = normalizarSem(r.semaforo);
      const area = labelArea(r);
      const grupo = map.get(area) ?? { label: area, entidades: [] };
      grupo.entidades.push({
        key: `${area}::${nombre}`,
        nombre,
        region,
        ppto,
        avance,
        saldo,
        pct,
        sem,
      });
      map.set(area, grupo);
    }
    const grupos = Array.from(map.values());
    grupos.forEach((g) => g.entidades.sort((x, y) => x.nombre.localeCompare(y.nombre)));
    return grupos.sort((a, b) => a.label.localeCompare(b.label));
  }, [filasFocoA]);

  // ③ Mecanismo B: entidades agrupadas por cadena de valor.
  const entidadesBQ = useQuery<SecoEntidadRow[]>({
    queryKey: ["seco-entidad-mec-b"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_entidad" as never).select("*");
      if (error) throw error;
      return ((data ?? []) as unknown as SecoEntidadRow[]).filter(
        (r) => (r.mecanismo ?? "").toUpperCase() === "B",
      );
    },
  });

  // S6·1 · Subconjunto enfocado de ③, gemelo del de ②.
  const filasFocoB = useMemo(
    () => filtrarPorFoco(entidadesBQ.data ?? [], foco, "B"),
    [entidadesBQ.data, foco],
  );

  const cadenasB = useMemo<CadenaGrupo[]>(() => {
    const rows = filasFocoB;
    const map = new Map<string, CadenaGrupo>();
    for (const r of rows) {
      const nombre = r.entidad ?? "—";
      const region = (r.region ?? "").trim();
      const ppto = Number(r.ppto_seco_usd ?? 0);
      const avance = Number(r.avance_acum_usd ?? 0);
      const saldo = Number(r.saldo_usd ?? ppto - avance);
      const pct =
        r.pct_ejecucion == null
          ? ppto > 0
            ? (avance / ppto) * 100
            : null
          : Number(r.pct_ejecucion);
      // Semáforo tal cual lo trae la vista; con avance=0 / semaforo pendiente el
      // disco queda gris "Pendiente" (estado cero de ④, no un error).
      const sem = normalizarSem(r.semaforo);
      const sinEjecucion = avance <= 0;
      // Bucket sin cadena: la entidad no desaparece, cae en "(sin cadena)".
      const cadena = labelCadena(r);
      const grupo = map.get(cadena) ?? { label: cadena, entidades: [] };
      grupo.entidades.push({
        key: `${cadena}::${nombre}`,
        nombre,
        region,
        ppto,
        avance,
        saldo,
        pct,
        sem,
        sinEjecucion,
      });
      map.set(cadena, grupo);
    }
    const grupos = Array.from(map.values());
    grupos.forEach((g) => g.entidades.sort((x, y) => x.nombre.localeCompare(y.nombre)));
    return grupos.sort((a, b) => a.label.localeCompare(b.label));
  }, [filasFocoB]);

  // ②③ · Avance físico por entidad. Query propia, paralela a las de ②/③: no
  // toca ni reordena ninguna de las existentes. Degrada como las decorativas
  // (contenido/narrativa): si carga o falla, el mapa queda vacío y cada fila
  // cae a "Sin meta" — la lista se pinta igual, sin panel de error propio.
  const fisicoQ = useQuery<SecoFisicoRow[]>({
    queryKey: ["seco-fisico"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_seco_fisico" as never)
        .select("entidad, pct_fisico_entidad, semaforo_fisico");
      if (error) throw error;
      return (data ?? []) as unknown as SecoFisicoRow[];
    },
  });

  // Diccionario nombre → avance físico. La llave es el nombre verbatim de la
  // entidad (misma columna que alimenta v_seco_entidad.entidad, así que casa
  // por construcción). Filas sin nombre utilizable no se indexan: el "—" es el
  // placeholder de display de ②/③ y colapsaría entidades distintas en una.
  const fisicoMap = useMemo<Map<string, { pct: number | null; sem: string }>>(() => {
    const map = new Map<string, { pct: number | null; sem: string }>();
    for (const r of fisicoQ.data ?? []) {
      const nombre = r.entidad;
      if (!nombre || nombre.trim() === "" || nombre === "—") continue;
      map.set(nombre, {
        pct: r.pct_fisico_entidad == null ? null : Number(r.pct_fisico_entidad),
        sem: r.semaforo_fisico ?? "",
      });
    }
    return map;
  }, [fisicoQ.data]);

  // ── S6·1 · Opciones de la barra de foco ────────────────────────────────────
  // Se pueblan con las filas COMPLETAS (sin filtrar), para que el usuario pueda
  // moverse entre grupos y entidades sin quedar encerrado en el foco vigente.
  const agrupadoresFoco = useMemo<string[]>(() => {
    if (foco.mecanismo === "A") return ordenarUnicos((entidadesAQ.data ?? []).map(labelArea));
    if (foco.mecanismo === "B") return ordenarUnicos((entidadesBQ.data ?? []).map(labelCadena));
    return [];
  }, [foco.mecanismo, entidadesAQ.data, entidadesBQ.data]);

  const entidadesFoco = useMemo<OpcionEntidad[]>(() => {
    if (!foco.mecanismo) return [];
    const mec = foco.mecanismo;
    const base = mec === "A" ? (entidadesAQ.data ?? []) : (entidadesBQ.data ?? []);
    const conGrupo = foco.agrupador
      ? base.filter((r) => labelGrupo(r, mec) === foco.agrupador)
      : base;
    const map = new Map<string, string>();
    for (const r of conGrupo) {
      if (!r.entidad_id) continue;
      map.set(r.entidad_id, r.entidad ?? "—");
    }
    return Array.from(map.entries())
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [foco.mecanismo, foco.agrupador, entidadesAQ.data, entidadesBQ.data]);

  const etiquetaFoco = useMemo(() => {
    const partes: string[] = [];
    // Display, no llave: `foco.mecanismo` sigue siendo "A"/"B".
    if (foco.mecanismo) {
      partes.push(foco.mecanismo === "B" ? t("foco.opcion.mecB") : t("foco.opcion.mecA"));
    }
    if (foco.agrupador) partes.push(displayGrupo(foco.agrupador, t));
    if (foco.entidad_id) {
      const nom = entidadesFoco.find((e) => e.id === foco.entidad_id)?.nombre;
      if (nom) partes.push(nom);
    }
    return partes.join(" · ") || t("foco.todoPrograma");
  }, [foco, entidadesFoco, t]);

  // ── S6·1 · Encabezado recomputado en cliente ───────────────────────────────
  // Suma directa de las filas enfocadas de v_seco_entidad (mismos campos que
  // ②③ ya leen). El eje financiero de ④ (v_seco_financiero) NO se toca: con
  // foco activo esa sección se oculta y este resumen ocupa su lugar.
  // El eje físico se re-promedia con el método de v_seco_fisico (promedio
  // SIMPLE), acá sobre el pct_fisico_entidad de las entidades enfocadas que
  // tienen meta física; las que no la tienen no entran al promedio.
  const resumenFoco = useMemo<ResumenFocoDatos>(() => {
    const rows = [...filasFocoA, ...filasFocoB];
    let ppto = 0;
    let avance = 0;
    let saldo = 0;
    for (const r of rows) {
      const p = Number(r.ppto_seco_usd ?? 0);
      const a = Number(r.avance_acum_usd ?? 0);
      ppto += p;
      avance += a;
      saldo += Number(r.saldo_usd ?? p - a);
    }
    const pct = ppto > 0 ? (avance / ppto) * 100 : null;
    const finPendiente = avance <= 0;

    const pcts: number[] = [];
    for (const r of rows) {
      const nombre = r.entidad;
      if (!nombre) continue;
      const fis = fisicoMap.get(nombre);
      if (!fis || fis.pct == null) continue;
      if (normalizarSemFisico(fis.sem) === "sin_dato") continue;
      pcts.push(fis.pct);
    }
    const promFis = pcts.length ? pcts.reduce((s, v) => s + v, 0) / pcts.length : null;
    const semFis = semFisDePct(promFis);

    return {
      conteo: rows.length,
      ppto,
      avance,
      saldo,
      pct,
      // Mismo tratamiento de estado cero que ④: sin ejecución cargada, gris.
      metaFin: finPendiente ? SEM_PENDIENTE : SEM_META[semFinDePct(pct)],
      finPendiente,
      metaFis: SEM_FISICO[semFis],
      pctFis: semFis === "sin_dato" ? null : promFis,
      fisPendiente: semFis === "sin_dato",
    };
  }, [filasFocoA, filasFocoB, fisicoMap]);

  // ②③ · Adaptación al molde deck. Solo re-empaqueta lo ya calculado arriba:
  // el estado financiero de cada mecanismo se conserva EXACTAMENTE como estaba
  // (Mec A: SEM_META[sem], pendiente = sem "sin_ppto"; Mec B: SEM_PENDIENTE
  // cuando no hay ejecución cargada). Ninguna query nueva, ningún recálculo.
  const deckA = useMemo(
    () =>
      areasA.map((g) => ({
        label: g.label,
        filas: g.entidades.map((e): FilaDeck => {
          // Físico: join por nombre contra v_seco_fisico. Sin fila o sin meta
          // física → 'sin_dato' → disco gris "Sin meta" y pct en "—".
          const fis = fisicoMap.get(e.nombre);
          const semFis = normalizarSemFisico(fis?.sem);
          const fisSinDato = semFis === "sin_dato";
          return {
            key: e.key,
            nombre: e.nombre,
            region: e.region,
            ppto: e.ppto,
            avance: e.avance,
            saldo: e.saldo,
            pct: e.pct,
            metaFin: SEM_META[e.sem],
            finPendiente: e.sem === "sin_ppto",
            metaFis: SEM_FISICO[semFis],
            pctFis: fisSinDato ? null : (fis?.pct ?? null),
            fisPendiente: fisSinDato,
          };
        }),
      })),
    [areasA, fisicoMap],
  );

  const deckB = useMemo(
    () =>
      cadenasB.map((g) => ({
        label: g.label,
        filas: g.entidades.map((e): FilaDeck => {
          // Mismo join por nombre que ②; el eje físico es idéntico en A y B.
          const fis = fisicoMap.get(e.nombre);
          const semFis = normalizarSemFisico(fis?.sem);
          const fisSinDato = semFis === "sin_dato";
          return {
            key: e.key,
            nombre: e.nombre,
            region: e.region,
            ppto: e.ppto,
            avance: e.avance,
            saldo: e.saldo,
            pct: e.pct,
            metaFin: e.sinEjecucion ? SEM_PENDIENTE : SEM_META[e.sem],
            finPendiente: e.sinEjecucion,
            metaFis: SEM_FISICO[semFis],
            pctFis: fisSinDato ? null : (fis?.pct ?? null),
            fisPendiente: fisSinDato,
          };
        }),
      })),
    [cadenasB, fisicoMap],
  );

  return (
    <>
      {/* ───────────────── ① Resumen ───────────────── */}
      <div id="resumen" className="dg-section">
        <div className="mb-[18px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <div className="dg-page-title">{t("cabecera.titulo")}</div>
            {corte?.periodo && (
              <span className="inline-flex items-center rounded-full border border-[#e2e8f0] bg-[#ffffff] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#022f2e]">
                {t("cabecera.pillReporte", { periodo: corte.periodo })}
              </span>
            )}
            {/* S6·2 · Conmutador de idioma. Se suma como un hijo más de la fila
                existente y se empuja a la derecha con ml-auto: ni el título ni
                la píldora de período cambian de clase. Los rótulos son códigos
                ISO de idioma, no cadenas traducibles. */}
            <div className="ml-auto flex items-center gap-1">
              {(["es", "en"] as const).map((codigo) => (
                <Button
                  key={codigo}
                  type="button"
                  size="sm"
                  variant={idioma === codigo ? "default" : "outline"}
                  aria-pressed={idioma === codigo}
                  className="h-7 px-2.5 text-[11px] font-semibold uppercase tracking-[0.06em]"
                  onClick={() => setIdioma(codigo)}
                >
                  {codigo}
                </Button>
              ))}
            </div>
          </div>
          <div className="dg-page-sub">{t("cabecera.subtitulo")}</div>
          {fechaCorteLarga && (
            <div className="dg-page-sub font-medium text-[#022f2e]">
              {t("cabecera.corteFinanciero", { fecha: fechaCorteLarga })}
            </div>
          )}
        </div>

        {/* DEMO-44: vista con hilo conductor (cómo leer, contribución, metas, aporte, riesgos y logro). */}
        <VistaDonante />
      </div>

      {/* DEMO-44: la vista anterior (cifras del convenio, fichas por entidad y consolidación)
          queda como detalle plegado al final. */}
      <details id="detalle" className="dg-section group rounded-xl border border-[#e2e8f0] bg-white p-4">
        <summary className="cursor-pointer select-none text-base font-semibold text-[#0f172a]">
          Detalle por entidad y cifras del convenio
          <span className="ml-2 text-sm font-normal text-[#475569]">Fichas de cada iniciativa y proyecto, con su semáforo</span>
        </summary>
        <div className="mt-4">
      <div className="dg-section">
        <div className="dg-section-head">
          <div className="dg-section-title">{t("cabecera.seccionCifras")}</div>
        </div>

        {paramsQ.isLoading ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#475569]">
              {t("cabecera.cargando")}
            </div>
          </div>
        ) : cifras.length === 0 ? (
          <div className="dg-panel">
            <div className="dg-panel-body">
              <div className="rounded-md border border-dashed border-[#e2e8f0] bg-[#ffffff]/50 px-4 py-6 text-center text-sm text-[#475569]">
                {t("cabecera.vacio")}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {cifras.map((g, gi) => (
              <div key={g.titulo ?? `raiz-${gi}`} className="dg-panel">
                <div className="dg-panel-body">
                  {g.titulo && <div className="dg-section-title mb-3">{g.titulo}</div>}
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
                    {g.cifras.map((c) => (
                      <div key={c.key}>
                        <div className="dg-kpi-label">{c.label}</div>
                        <div
                          className={`mt-1 text-[15px] font-semibold tabular-nums ${
                            c.value === POR_DEFINIR ? "font-normal text-[#64748b] italic" : ""
                          }`}
                        >
                          {displayGrupo(c.value, t)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ───────────────── S6·1 · Focalización ───────────────── */}
      {/* Barra en cascada arriba del deck. El encabezado recomputado solo se
          monta con un foco activo: en "Todo el programa" ni la barra ni nada
          más altera el resumen ① (cifras marco) ni la consolidación ④. */}
      <div id="focalizacion" className="dg-section">
        <div className="dg-section-head">
          <div>
            <div className="dg-section-title">{t("foco.tituloSeccion")}</div>
            <div className="text-[11px] text-[#64748b] mt-0.5">
              {t("foco.subtitulo", {
                nivel: foco.mecanismo === "B" ? t("foco.nivel.cadena") : t("foco.nivel.area"),
              })}
            </div>
          </div>
        </div>

        <BarraFoco
          foco={foco}
          setFoco={setFoco}
          agrupadores={agrupadoresFoco}
          entidades={entidadesFoco}
        />

        {focoActivo && <ResumenFoco etiqueta={etiquetaFoco} d={resumenFoco} />}
      </div>

      {/* ───────────────── ② Mecanismo A por área estratégica ───────────────── */}
      {/* Molde deck: encabezado de área + una fila por entidad con narrativa,
          par de discos (físico | financiero) y cifras. Misma FILA que ③. */}
      {foco.mecanismo !== "B" && (
      <div id="mecanismo-a" className="dg-section">
        <div className="dg-section-head">
          <div>
            <div className="dg-section-title">{t("mecA.titulo")}</div>
            <div className="text-[11px] text-[#64748b] mt-0.5">{t("mecA.subtitulo")}</div>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-start gap-4">
          <LeyendaSemaforo />
          <LeyendaFisica />
        </div>

        {entidadesAQ.isLoading ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#475569]">
              {t("mecA.cargando")}
            </div>
          </div>
        ) : entidadesAQ.isError ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#b42318]">
              {t("mecA.error")}
            </div>
          </div>
        ) : deckA.length === 0 ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#475569]">
              {t("mecA.vacio")}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {deckA.map((g) => (
              <GrupoDeck
                key={g.label}
                label={g.label}
                descriptor={descriptorMap[g.label] ?? ""}
                filas={g.filas}
                narrativaMap={narrativaMap}
              />
            ))}
          </div>
        )}
      </div>
      )}

      {/* ───────────────── ③ Mecanismo B por cadena de valor ───────────────── */}
      {/* Gemelo de ②: mismo molde deck, con la cadena de valor como llave de
          agrupación en lugar del área estratégica. */}
      {foco.mecanismo !== "A" && (
      <div id="mecanismo-b" className="dg-section">
        <div className="dg-section-head">
          <div>
            <div className="dg-section-title">{t("mecB.titulo")}</div>
            <div className="text-[11px] text-[#64748b] mt-0.5">{t("mecB.subtitulo")}</div>
          </div>
        </div>

        {entidadesBQ.isLoading ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#475569]">
              {t("mecB.cargando")}
            </div>
          </div>
        ) : entidadesBQ.isError ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#b42318]">
              {t("mecB.error")}
            </div>
          </div>
        ) : deckB.length === 0 ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#475569]">
              {t("mecB.vacio")}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {deckB.map((g) => (
              <GrupoDeck
                key={g.label}
                label={g.label}
                descriptor={descriptorMap[g.label] ?? ""}
                filas={g.filas}
                narrativaMap={narrativaMap}
              />
            ))}
          </div>
        )}
      </div>
      )}

      {/* ───────────────── ④ Consolidación financiera ───────────────── */}
      {!focoActivo && (
      <div id="consolidacion" className="dg-section">
        <div className="dg-section-head">
          <div>
            <div className="dg-section-title">{t("consolidacion.titulo")}</div>
            <div className="text-[11px] text-[#64748b] mt-0.5">
              {t("consolidacion.subtitulo")}
            </div>
          </div>
        </div>

        <div className="mb-4">
          <LeyendaSemaforo />
        </div>

        {finQ.isLoading ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#475569]">
              {t("consolidacion.cargando")}
            </div>
          </div>
        ) : finQ.isError ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#b42318]">
              {t("consolidacion.error")}
            </div>
          </div>
        ) : tarjetas.length === 0 ? (
          <div className="dg-panel">
            <div className="dg-panel-body text-[13px] text-[#475569]">
              {t("consolidacion.vacio")}
            </div>
          </div>
        ) : (
          <div className="dg-grid-3">
            {tarjetas.map((tarjeta) => {
              const meta = tarjeta.sinEjecucion ? SEM_PENDIENTE : SEM_META[tarjeta.sem];
              const pctShow = tarjeta.sinEjecucion ? 0 : Math.max(0, Math.min(100, tarjeta.pct ?? 0));
              return (
                <div key={tarjeta.key} className="dg-kpi">
                  <div className={`dg-kpi-bar ${meta.bar}`} />
                  <div className="dg-kpi-label" style={{ marginBottom: 0 }}>
                    {tarjeta.titulo}
                  </div>

                  <div className="mt-4 flex justify-center">
                    <SemaforoDisco size="lg" meta={meta} pct={tarjeta.pct} pendiente={tarjeta.sinEjecucion} />
                  </div>

                  <div className="mt-4 dg-kpi-value mono">{fmtUSD(tarjeta.ppto)}</div>
                  <div className="dg-kpi-meta">{t("consolidacion.cifra.presupuesto")}</div>

                  <div className="mt-3 flex items-center justify-between text-[12px]">
                    <span className="text-[#475569]">
                      {t("consolidacion.cifra.avanceEjecucion")}
                    </span>
                    <span className="tabular-nums font-medium">
                      {tarjeta.sinEjecucion || tarjeta.pct == null ? "—" : `${tarjeta.pct.toFixed(1)}%`}
                    </span>
                  </div>
                  <div className="dg-progress mt-1.5">
                    <div className={meta.fill} style={{ width: `${pctShow}%` }} />
                  </div>

                  {tarjeta.sinEjecucion ? (
                    <div className="mt-3 rounded-md border border-dashed border-[#e2e8f0] bg-[#ffffff]/60 px-3 py-2 text-[11px] text-[#475569]">
                      {t("consolidacion.pendiente")}
                    </div>
                  ) : (
                    <div className="mt-3 space-y-1.5 text-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#475569]">
                          {t("consolidacion.cifra.avanceAcumulado")}
                        </span>
                        <span className="mono tabular-nums">{fmtUSD(tarjeta.avance)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#475569]">{t("consolidacion.cifra.saldo")}</span>
                        <span className="mono tabular-nums">{fmtUSD(tarjeta.saldo)}</span>
                      </div>
                    </div>
                  )}

                  {tarjeta.sinEjecucion && (
                    <div className="mt-3 space-y-1.5 text-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#475569]">{t("consolidacion.cifra.saldo")}</span>
                        <span className="mono tabular-nums">{fmtUSD(tarjeta.saldo)}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}
        </div>
      </details>
    </>
  );
}
