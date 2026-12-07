import { supabase } from "@/integrations/supabase/client";

// Ejecutado registrado en periodos POSTERIORES al trimestre de un informe.
//
// El Informe financiero trimestral toma el ejecutado acumulado de las vistas de
// avance (v_avance_ejecucion, v_avance_consolidado_91,
// v_contrapartida_socio_actividad), que suman TODO lo registrado a hoy, sin
// periodo. Para el informe del trimestre T hay que quitar lo de periodo > T
// (kickoff FE 25-nov-2026, caso de una entidad 2026-Q3).
//
// Lo posterior se calcula aquí con la MISMA regla con que v_linea_saldo arma
// su ejecutado (capa 2), para que lo que se resta sea exactamente lo que la
// vista sumó:
//   comprobantes (cualquier fuente), sin demo:
//     RESUMEN_MENSUAL o Mec A → comprobantes.importe_usd
//     resto (Mec B)           → suma de comprobante_imputacion.importe_usd,
//                               o comprobantes.importe_usd si no hay imputación
//   valorizaciones_cnm:
//     importe_usd, o round(importe_soles / desembolsos.tipo_cambio, 2)
// Línea = actividad + fuente + tipo de gasto (+ socio en CM y CNM), como en
// v_linea_saldo. Solo lee tablas que la plataforma ya lee; sin objetos nuevos.
//
// Los periodos se comparan como texto (formato AAAA-Qn).

const LOTE = 150;
const PAGINA = 1000;

export type LineaPosterior = {
  fuente: "SECO" | "CM" | "CNM";
  actividad: string;
  socio: string;
  tipo: string;
  usd: number;
  /** Comprobantes / valorizaciones que la forman. */
  n: number;
};

/** Clave de línea igual a la de las filas de recurso (SECO) y socio (CM, CNM) del informe. */
export function claveLinea(l: Pick<LineaPosterior, "fuente" | "actividad" | "socio" | "tipo">) {
  return l.fuente === "SECO"
    ? `R|${l.actividad}|${l.tipo}`
    : `S|${l.actividad}|${l.socio}|${l.tipo}`;
}

const n = (v: unknown) => (v == null || v === "" ? null : Number(v));

async function enLotes<T>(
  ids: string[],
  armar: (
    lote: string[],
    desde: number,
    hasta: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += LOTE) {
    const lote = ids.slice(i, i + LOTE);
    for (let p = 0; ; p++) {
      const { data, error } = await armar(lote, p * PAGINA, p * PAGINA + PAGINA - 1);
      if (error) throw new Error(error.message);
      const filas = (data ?? []) as T[];
      out.push(...filas);
      if (filas.length < PAGINA) break;
    }
  }
  return out;
}

/** Actividades de la entidad: id → código. */
async function actividadesEntidad(entidadId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const { data: res, error: e1 } = await supabase
    .from("resultados")
    .select("id")
    .eq("entidad_id", entidadId);
  if (e1) throw new Error(e1.message);
  const resIds = (res ?? []).map((r) => r.id);
  if (!resIds.length) return out;
  const prods = await enLotes<{ id: string }>(resIds, (l, d, h) =>
    supabase.from("productos").select("id").in("resultado_id", l).order("id").range(d, h),
  );
  const acts = await enLotes<{ id: string; codigo: string }>(
    prods.map((p) => p.id),
    (l, d, h) =>
      supabase
        .from("actividades")
        .select("id, codigo")
        .in("producto_id", l)
        .order("id")
        .range(d, h),
  );
  for (const a of acts) out.set(a.id, a.codigo ?? "");
  return out;
}

type Comp = {
  id: string;
  actividad_id: string;
  fuente: string | null;
  socio: string | null;
  tipo_gasto: string | null;
  clase_doc: string | null;
  importe_usd: number | null;
  is_demo: boolean | null;
};
type Val = {
  id: string;
  actividad_id: string;
  socio: string | null;
  tipo_gasto: string | null;
  importe_usd: number | null;
  importe_soles: number | null;
  desembolso_id: string | null;
};

/**
 * Líneas con ejecutado de periodo > `periodo` de la entidad, con la regla de
 * v_linea_saldo. Sin periodo AAAA-Qn válido devuelve [] (no resta nada).
 */
export async function ejecutadoPosterior(
  entidadId: string,
  mecanismo: "A" | "B",
  periodo: string,
): Promise<LineaPosterior[]> {
  if (!/^\d{4}-Q[1-4]$/.test(periodo)) return [];
  const acts = await actividadesEntidad(entidadId);
  const actIds = Array.from(acts.keys());
  if (!actIds.length) return [];

  const comps = (
    await enLotes<Comp>(actIds, (l, d, h) =>
      supabase
        .from("comprobantes")
        .select("id, actividad_id, fuente, socio, tipo_gasto, clase_doc, importe_usd, is_demo")
        .in("actividad_id", l)
        .gt("periodo", periodo)
        .order("id")
        .range(d, h),
    )
  ).filter((c) => !c.is_demo);

  // Imputaciones (solo Mec B y comprobantes que no son RESUMEN_MENSUAL).
  const conImp =
    mecanismo === "B"
      ? comps.filter((c) => c.clase_doc !== "RESUMEN_MENSUAL").map((c) => c.id)
      : [];
  const imp = new Map<string, number | null>();
  for (const r of await enLotes<{ id: string; comprobante_id: string; importe_usd: number | null }>(
    conImp,
    (l, d, h) =>
      supabase
        .from("comprobante_imputacion")
        .select("id, comprobante_id, importe_usd")
        .in("comprobante_id", l)
        .order("id")
        .range(d, h),
  )) {
    const v = n(r.importe_usd);
    const prev = imp.get(r.comprobante_id);
    // SUM de SQL: null solo si todas son null.
    imp.set(r.comprobante_id, v == null ? (prev ?? null) : (prev ?? 0) + v);
  }

  const vals = await enLotes<Val>(actIds, (l, d, h) =>
    supabase
      .from("valorizaciones_cnm")
      .select("id, actividad_id, socio, tipo_gasto, importe_usd, importe_soles, desembolso_id")
      .in("actividad_id", l)
      .gt("periodo", periodo)
      .order("id")
      .range(d, h),
  );
  const desIds = Array.from(
    new Set(
      vals.filter((v) => n(v.importe_usd) == null && v.desembolso_id).map((v) => v.desembolso_id!),
    ),
  );
  const tc = new Map<string, number | null>();
  for (const d of await enLotes<{ id: string; tipo_cambio: number | null }>(desIds, (l, a, b) =>
    supabase.from("desembolsos").select("id, tipo_cambio").in("id", l).order("id").range(a, b),
  ))
    tc.set(d.id, n(d.tipo_cambio));

  const lineas = new Map<string, LineaPosterior>();
  const sumar = (l: Omit<LineaPosterior, "usd" | "n">, usd: number) => {
    const k = claveLinea(l);
    const x = lineas.get(k) ?? { ...l, usd: 0, n: 0 };
    x.usd += usd;
    x.n += 1;
    lineas.set(k, x);
  };
  for (const c of comps) {
    const fuente = (c.fuente ?? "") as LineaPosterior["fuente"];
    if (fuente !== "SECO" && fuente !== "CM" && fuente !== "CNM") continue;
    const usd =
      c.clase_doc === "RESUMEN_MENSUAL" || mecanismo === "A"
        ? (n(c.importe_usd) ?? 0)
        : (imp.get(c.id) ?? n(c.importe_usd) ?? 0);
    sumar(
      {
        fuente,
        actividad: acts.get(c.actividad_id) ?? "",
        socio: fuente === "SECO" ? "" : (c.socio ?? ""),
        tipo: c.tipo_gasto ?? "",
      },
      usd,
    );
  }
  for (const v of vals) {
    const t = v.desembolso_id ? tc.get(v.desembolso_id) : null;
    const usd =
      n(v.importe_usd) ??
      (n(v.importe_soles) != null && t ? Math.round((n(v.importe_soles)! / t) * 100) / 100 : 0);
    sumar(
      {
        fuente: "CNM",
        actividad: acts.get(v.actividad_id) ?? "",
        socio: v.socio ?? "",
        tipo: v.tipo_gasto ?? "",
      },
      usd,
    );
  }
  return Array.from(lineas.values()).filter((l) => Math.round(l.usd * 100) !== 0);
}
