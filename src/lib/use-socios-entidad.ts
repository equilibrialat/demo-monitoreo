import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { montoUSD } from "@/lib/moneda";

// SOCIOS-F1 — Fuente ÚNICA de socios y de líneas para los formularios de
// captura (comprobante y CNM, Mec A y Mec B).

export type FuenteCaptura = "SECO" | "CM" | "CNM";

/** SECO no lleva socio: su línea es por tipo. CM y CNM sí. */
export function fuenteConSocio(fuente: string | null | undefined): boolean {
  return fuente === "CM" || fuente === "CNM";
}

// Comprobantes con fecha anterior a este corte exigen nota de regularización.
export const FECHA_CORTE_REGULARIZACION = "2026-07-01";

/**
 * Compara la fecha como TEXTO YYYY-MM-DD (sin pasar por Date) para evitar el
 * corrimiento de un día por zona horaria.
 */
export function requiereNotaRegularizacion(fecha: string | null | undefined): boolean {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  return fecha < FECHA_CORTE_REGULARIZACION;
}

// Fila de v_socios_entidad (vista nueva, aún no está en types.ts).
type SocioEntidadRow = { socio: string | null };

/**
 * Socios de la entidad para una fuente, desde v_socios_entidad.
 *
 * - El valor va EXACTAMENTE como viene de la vista (sin trim ni cambio de
 *   mayúsculas): el trigger lo compara contra recursos_ppto.nombre_socio.
 * - NO agrega el nombre de la entidad como socio.
 * - El filtro por entidad_id va SIEMPRE en la query, además de la RLS.
 */
export function useSociosEntidad(
  entidadId: string | null | undefined,
  fuente: string | null | undefined,
  enabled = true,
) {
  const activo = enabled && !!entidadId && fuenteConSocio(fuente);
  const q = useQuery({
    queryKey: ["v_socios_entidad", entidadId, fuente],
    enabled: activo,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from("v_socios_entidad" as never)
        .select("socio")
        .eq("entidad_id" as never, entidadId as never)
        .eq("fuente" as never, fuente as never)
        .order("socio" as never);
      if (error) throw error;
      const socios = ((data ?? []) as SocioEntidadRow[])
        .map((r) => r.socio)
        .filter((s): s is string => s != null && s !== "");
      // DISTINCT exacto (sin normalizar).
      return Array.from(new Set(socios));
    },
  });
  return { opciones: activo ? (q.data ?? []) : [], isLoading: activo && q.isLoading };
}

/** REAS-F3b-7: texto de sobregiro, p. ej. "Sobregirada: $ 1,250.00". */
export function textoSobregiro(sobregiro: number): string {
  return `Sobregirada: ${montoUSD(Math.abs(sobregiro))}`;
}

/** Etiqueta de un tipo en el selector de captura, con su sobregiro si lo hay. */
export function etiquetaConSobregiro(etiqueta: string, saldo: LineaSaldo | undefined): string {
  const sg = saldo ? sobregiroLinea(saldo) : null;
  return sg == null ? etiqueta : `${etiqueta} — ${textoSobregiro(sg)}`;
}

type LineaRow = { id: string; tipo_gasto_cat: string | null; nombre_socio: string | null };

/**
 * REAS-F3b-6/7 — Saldo de una línea (v_linea_saldo, grano recurso_ppto_id; la
 * vista aún no está en types.ts).
 */
export type LineaSaldo = {
  recurso_ppto_id: string;
  ppto_vigente_usd: number | null;
  avance_acumulado_usd: number | null;
  saldo_usd: number | null;
};

/** Línea abierta en cero y sin movimiento: vigente 0 y avance 0. */
export function lineaSinPresupuesto(l: LineaSaldo): boolean {
  return (
    Math.abs(Number(l.ppto_vigente_usd ?? 0)) < 0.005 &&
    Math.abs(Number(l.avance_acumulado_usd ?? 0)) < 0.005
  );
}

/**
 * Sobregiro de una línea, solo para mostrar (negativo) o null si no lo hay.
 * saldo_usd si viene negativo; si no (puede venir con piso en 0), vigente −
 * avance cuando da negativo. No cambia ninguna validación.
 */
export function sobregiroLinea(
  l: Pick<LineaSaldo, "ppto_vigente_usd" | "avance_acumulado_usd" | "saldo_usd">,
): number | null {
  const saldo = Number(l.saldo_usd ?? 0);
  if (saldo < -0.005) return saldo;
  const calc = Number(l.ppto_vigente_usd ?? 0) - Number(l.avance_acumulado_usd ?? 0);
  return calc < -0.005 ? Math.round(calc * 100) / 100 : null;
}

/**
 * Tipos de gasto (código del catálogo) que tienen línea en recursos_ppto para
 * actividad + fuente (+ socio exacto en CM/CNM). Es la misma llave con la que
 * el trigger valida la línea (recursos_ppto.tipo_gasto_cat).
 *
 * `codigos` es null mientras falte algún dato previo (actividad, o el socio en
 * CM/CNM) o la consulta no haya resuelto: "todavía no se sabe", distinto de
 * "no hay líneas" (Set vacío).
 *
 * REAS-F3b-6: `ofrecibles` es `codigos` sin los tipos cuya línea está en cero y
 * sin movimiento (`sinPresupuesto`); es lo que se ofrece para registrar.
 */
export function useTiposConLinea(
  actividadId: string | null | undefined,
  fuente: string | null | undefined,
  socio: string | null | undefined,
  enabled = true,
) {
  const activo = enabled && !!actividadId && !!fuente;
  const q = useQuery({
    queryKey: ["lineas-captura", actividadId, fuente],
    enabled: activo,
    queryFn: async (): Promise<LineaRow[]> => {
      const { data, error } = await supabase
        .from("recursos_ppto")
        .select("id, tipo_gasto_cat, nombre_socio")
        .eq("actividad_id", actividadId!)
        .eq("fuente", fuente as FuenteCaptura);
      if (error) throw error;
      return (data ?? []) as LineaRow[];
    },
  });

  const conSocio = fuenteConSocio(fuente);
  // Líneas de actividad + fuente (+ socio exacto en CM/CNM).
  const filas = useMemo(() => {
    if (!activo || !q.data) return null;
    if (conSocio && !socio) return null;
    return q.data.filter((l) => !!l.tipo_gasto_cat && (!conSocio || l.nombre_socio === socio));
  }, [activo, q.data, conSocio, socio]);
  const codigos = useMemo(
    () => (filas ? new Set(filas.map((l) => l.tipo_gasto_cat as string)) : null),
    [filas],
  );

  // REAS-F3b-6: saldo por línea (v_linea_saldo) para saber cuáles están en
  // cero y sin movimiento. Clave bajo "lineas-captura" para que se refresque
  // con el mismo invalidate.
  const ids = useMemo(() => (filas ?? []).map((l) => l.id).sort(), [filas]);
  const saldoQ = useQuery({
    queryKey: ["lineas-captura", "saldo", ids],
    enabled: ids.length > 0,
    queryFn: async (): Promise<LineaSaldo[]> => {
      const { data, error } = await supabase
        .from("v_linea_saldo" as never)
        .select("recurso_ppto_id, ppto_vigente_usd, avance_acumulado_usd, saldo_usd")
        .in("recurso_ppto_id" as never, ids as never);
      if (error) throw error;
      return (data ?? []) as LineaSaldo[];
    },
  });

  // Por código de tipo: saldo de su línea (si hubiera más de una, la primera
  // con presupuesto o movimiento).
  const saldoPorCodigo = useMemo(() => {
    const m = new Map<string, LineaSaldo>();
    if (!filas || !saldoQ.data) return m;
    const byId = new Map(saldoQ.data.map((r) => [r.recurso_ppto_id, r]));
    for (const l of filas) {
      const r = byId.get(l.id);
      if (!r) continue;
      const cod = l.tipo_gasto_cat as string;
      const prev = m.get(cod);
      if (!prev || (lineaSinPresupuesto(prev) && !lineaSinPresupuesto(r))) m.set(cod, r);
    }
    return m;
  }, [filas, saldoQ.data]);

  // Tipos con línea pero sin presupuesto ni movimiento: no se ofrecen.
  const sinPresupuesto = useMemo(() => {
    const set = new Set<string>();
    for (const [cod, r] of saldoPorCodigo) if (lineaSinPresupuesto(r)) set.add(cod);
    return set;
  }, [saldoPorCodigo]);

  // null mientras no se sepa (incluye el saldo todavía cargando).
  const ofrecibles = useMemo(() => {
    if (!codigos) return null;
    // Si la vista falla, no se bloquea la captura: se ofrece como antes.
    if (saldoQ.isError) return codigos;
    if (codigos.size > 0 && !saldoQ.data) return null;
    return new Set([...codigos].filter((c) => !sinPresupuesto.has(c)));
  }, [codigos, saldoQ.data, saldoQ.isError, sinPresupuesto]);

  return {
    codigos,
    ofrecibles,
    sinPresupuesto,
    saldoPorCodigo,
    isLoading: activo && (q.isLoading || (ids.length > 0 && saldoQ.isLoading)),
  };
}

// ─── FE-LOTE1-MECA — Captura "socio primero" ─────────────────────────────

/** Saldo en USD con separador de miles, p. ej. "USD 1,250.00". */
export function textoSaldoUsd(monto: number): string {
  return montoUSD(monto);
}

/**
 * Etiqueta de un tipo con el saldo de su línea: "Honorarios — disp. $ 1,200.00"
 * o, si está sobregirada, "Honorarios — Sobregirada: $ 300.00".
 */
export function etiquetaConSaldo(
  etiqueta: string,
  saldo: LineaSaldo | undefined,
  disponible: number | undefined,
): string {
  const sg = saldo ? sobregiroLinea(saldo) : null;
  if (sg != null) return `${etiqueta} — ${textoSobregiro(sg)}`;
  if (disponible == null) return etiqueta;
  return `${etiqueta} — disp. ${textoSaldoUsd(disponible)}`;
}

// Fila de v_linea_reasignacion que usa la captura (mismas columnas y mismo
// saldo_disponible_usd, con su piso 0, que la reasignación).
type LineaCapturaRow = {
  recurso_ppto_id: string;
  actividad_id: string | null;
  actividad_codigo: string | null;
  actividad_desc: string | null;
  tipo_gasto_cat: string | null;
  nombre_socio: string | null;
  saldo_disponible_usd: number | null;
};

/** Actividad ofrecida en la captura, con el saldo de las líneas del socio. */
export type ActividadConSaldo = {
  id: string;
  codigo: string;
  descripcion: string;
  /** Suma de saldo_disponible_usd de sus líneas ofrecibles (piso 0 por línea). */
  saldo: number;
  /** Suma de los sobregiros (negativa) o null si ninguna línea está sobregirada. */
  sobregiro: number | null;
  /** Sin saldo positivo y con alguna línea sobregirada. */
  sobregirada: boolean;
};

/**
 * FE-LOTE1-MECA — Líneas de captura por fuente y socio, como en la
 * reasignación: socio → actividades del socio con saldo → tipos.
 *
 * Consultas propias (mismas vistas que la reasignación, que queda intacta):
 * v_linea_reasignacion y v_linea_saldo por entidad + fuente. Clave bajo
 * "lineas-captura" para que se refresquen con el mismo invalidate.
 *
 * - En CM/CNM, sin socio no hay actividades (todavía no se sabe).
 * - Las líneas con vigente 0 y avance 0 no se ofrecen (REAS-F3b-6).
 * - Orden: con saldo (las de saldo exacto 0 al final del bloque), luego las
 *   sobregiradas.
 * - Para la actividad elegida devuelve sus tipos con la misma forma que
 *   useTiposConLinea (codigos / ofrecibles / sinPresupuesto / saldoPorCodigo),
 *   más el saldo disponible por tipo.
 */
export function useLineasCaptura(
  entidadId: string | null | undefined,
  fuente: string | null | undefined,
  socio: string | null | undefined,
  actividadId: string | null | undefined,
  enabled = true,
) {
  const activo = enabled && !!entidadId && (fuente === "SECO" || fuente === "CM" || fuente === "CNM");
  const conSocio = fuenteConSocio(fuente);

  const lineasQ = useQuery({
    queryKey: ["lineas-captura", "fuente", entidadId, fuente],
    enabled: activo,
    queryFn: async (): Promise<LineaCapturaRow[]> => {
      const { data, error } = await supabase
        .from("v_linea_reasignacion")
        .select("recurso_ppto_id, actividad_id, actividad_codigo, actividad_desc, tipo_gasto_cat, nombre_socio, saldo_disponible_usd")
        .eq("entidad_id", entidadId!)
        .eq("fuente", fuente as never);
      if (error) throw error;
      return (data ?? []) as unknown as LineaCapturaRow[];
    },
  });

  const saldoQ = useQuery({
    queryKey: ["lineas-captura", "saldo-fuente", entidadId, fuente],
    enabled: activo,
    queryFn: async (): Promise<Map<string, LineaSaldo>> => {
      const { data, error } = await supabase
        .from("v_linea_saldo" as never)
        .select("recurso_ppto_id, ppto_vigente_usd, avance_acumulado_usd, saldo_usd")
        .eq("entidad_id" as never, entidadId as never)
        .eq("fuente" as never, fuente as never);
      if (error) throw error;
      return new Map(((data ?? []) as LineaSaldo[]).map((r) => [r.recurso_ppto_id, r]));
    },
  });

  // Líneas del socio (o todas en SECO). null = todavía no se sabe.
  const filas = useMemo(() => {
    if (!activo || !lineasQ.data) return null;
    if (conSocio && !socio) return null;
    return lineasQ.data.filter(
      (l) => !!l.actividad_id && !!l.tipo_gasto_cat && (!conSocio || l.nombre_socio === socio),
    );
  }, [activo, lineasQ.data, conSocio, socio]);

  // Si v_linea_saldo falla no se bloquea la captura: se ofrece todo.
  const saldoListo = saldoQ.isError || !!saldoQ.data;
  const saldoDe = (id: string) => saldoQ.data?.get(id);
  const ofrecible = (id: string) => {
    const s = saldoDe(id);
    return !s || !lineaSinPresupuesto(s);
  };

  const actividades = useMemo((): ActividadConSaldo[] | null => {
    if (!filas || !saldoListo) return null;
    const m = new Map<string, ActividadConSaldo>();
    for (const l of filas) {
      if (!ofrecible(l.recurso_ppto_id)) continue;
      const aid = l.actividad_id as string;
      const e = m.get(aid) ?? {
        id: aid,
        codigo: l.actividad_codigo ?? "",
        descripcion: l.actividad_desc ?? "",
        saldo: 0,
        sobregiro: null,
        sobregirada: false,
      };
      e.saldo += Math.max(0, Number(l.saldo_disponible_usd ?? 0));
      const s = saldoDe(l.recurso_ppto_id);
      const sg = s ? sobregiroLinea(s) : null;
      if (sg != null) e.sobregiro = Math.round(((e.sobregiro ?? 0) + sg) * 100) / 100;
      m.set(aid, e);
    }
    const lista = [...m.values()].map((e) => ({
      ...e,
      saldo: Math.round(e.saldo * 100) / 100,
      sobregirada: e.saldo <= 0.005 && e.sobregiro != null,
    }));
    // Con saldo > 0, luego saldo exacto 0, luego sobregiradas; por código.
    const rango = (a: ActividadConSaldo) => (a.sobregirada ? 2 : a.saldo > 0.005 ? 0 : 1);
    return lista.sort(
      (a, b) => rango(a) - rango(b) || a.codigo.localeCompare(b.codigo, "es", { numeric: true }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, saldoListo, saldoQ.data]);

  // Tipos de la actividad elegida.
  const filasAct = useMemo(
    () => (filas && actividadId ? filas.filter((l) => l.actividad_id === actividadId) : null),
    [filas, actividadId],
  );
  const codigos = useMemo(
    () => (filasAct ? new Set(filasAct.map((l) => l.tipo_gasto_cat as string)) : null),
    [filasAct],
  );
  // Por código: la línea (si hubiera más de una, la primera con presupuesto o
  // movimiento), su saldo y su disponible.
  const { saldoPorCodigo, disponiblePorCodigo } = useMemo(() => {
    const sal = new Map<string, LineaSaldo>();
    const disp = new Map<string, number>();
    for (const l of filasAct ?? []) {
      const cod = l.tipo_gasto_cat as string;
      const r = saldoDe(l.recurso_ppto_id);
      const prev = sal.get(cod);
      if (r && (!prev || (lineaSinPresupuesto(prev) && !lineaSinPresupuesto(r)))) {
        sal.set(cod, r);
        disp.set(cod, Math.max(0, Number(l.saldo_disponible_usd ?? 0)));
      } else if (!disp.has(cod)) {
        disp.set(cod, Math.max(0, Number(l.saldo_disponible_usd ?? 0)));
      }
    }
    return { saldoPorCodigo: sal, disponiblePorCodigo: disp };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filasAct, saldoQ.data]);
  const sinPresupuesto = useMemo(() => {
    const set = new Set<string>();
    for (const [cod, r] of saldoPorCodigo) if (lineaSinPresupuesto(r)) set.add(cod);
    return set;
  }, [saldoPorCodigo]);
  const ofrecibles = useMemo(() => {
    if (!codigos || !saldoListo) return null;
    if (saldoQ.isError) return codigos;
    return new Set([...codigos].filter((c) => !sinPresupuesto.has(c)));
  }, [codigos, saldoListo, saldoQ.isError, sinPresupuesto]);

  return {
    /** null mientras falte la fuente o (en CM/CNM) el socio, o cargue. */
    actividades,
    codigos,
    ofrecibles,
    sinPresupuesto,
    saldoPorCodigo,
    disponiblePorCodigo,
    isLoading: activo && (!conSocio || !!socio) && (lineasQ.isLoading || saldoQ.isLoading),
    isError: lineasQ.isError,
  };
}
