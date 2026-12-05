import { useQuery, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { invalidarTrasCambioContrato } from "@/lib/contrato-invalidar";

// ─────────────────────────────────────────────────────────────────────────────
// TC del contrato (Mec B en soles) — capa de datos.
//
// Desde los pasos 31b–31l de BD cada contrato guarda su propio TC
// (`contrato.tc_referencia`, `tc_remesa_id`, `tc_origen`, `tc_nota`). El TC ya
// no se lee "en vivo" de la última remesa: lo elige la entidad al registrar
// (por defecto la remesa EN USO) y se cambia con `fn_actualizar_tc_contrato`.
//
// `fn_tc_remesa_en_uso`, `v_contrato_tc_aviso`, `fn_actualizar_tc_contrato` y las
// columnas nuevas de `contrato` NO están en los tipos generados: se llaman con
// cast (`as never`), igual que los importadores. Los tipos de abajo están
// escritos a mano y son el único lugar donde vive su forma.
//
// Nada de esto recalcula montos: la conversión real la hace la BD. El cliente
// solo ofrece opciones, manda la elección y muestra lo que la BD devuelve.
// ─────────────────────────────────────────────────────────────────────────────

export type TcOrigen = "remesa" | "manual" | "sunat";

/** Fila de `v_saldo_remesa` que alimenta el selector. */
export type RemesaConSaldo = {
  desembolso_id: string;
  num_remesa: string | null;
  fecha: string | null;
  tc_remesa: number;
  saldo_usd: number;
};

/** Resultado de `fn_tc_remesa_en_uso(p_entidad_id)`. `es_respaldo` = ninguna
 *  remesa tiene saldo y la BD propone la más reciente. */
export type TcRemesaEnUso = {
  desembolso_id: string;
  num_remesa: string | null;
  tc: number;
  saldo_usd: number;
  es_respaldo: boolean;
};

/** Fila de `v_contrato_tc_aviso` (una por contrato Mec B con pendientes). */
export type ContratoTcAviso = {
  contrato_id: string;
  remesa_contrato: string | null;
  saldo_remesa_contrato_usd: number | null;
  remesa_en_uso_id: string | null;
  remesa_en_uso: string | null;
  tc_en_uso: number | null;
  reservado_usd: number | null;
  usd_al_tc_en_uso: number | null;
  dif_usd: number | null;
  aviso_remesa_agotada: boolean | null;
};

/** TC guardado en el contrato (columnas nuevas de `contrato`). */
export type ContratoTc = {
  tc_referencia?: number | null;
  tc_remesa_id?: string | null;
  tc_origen?: TcOrigen | string | null;
  tc_nota?: string | null;
};

// ── Formato ──────────────────────────────────────────────────────────────────

export function fmtUsd2(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return `USD ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtSoles2(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return `S/ ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtTc(n: number | null | undefined): string {
  return Number(n ?? 0).toFixed(4);
}

/** TC manual tal como se escribió, entre 2 y 4 decimales ("3.40", "3.4125"). */
export function fmtTcManual(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  const txt = v.toFixed(4).replace(/0{1,2}$/, "");
  return txt;
}

/** `num_remesa` tal como viene de la BD ("Remesa 01", "Remesa-1", "Prueba 1").
 *  Solo si es únicamente numérico ("1") se antepone "Remesa ". */
export function etiquetaRemesa(num: string | null | undefined): string {
  const t = (num ?? "").trim();
  if (!t) return "—";
  return /^\d+$/.test(t) ? `Remesa ${t}` : t;
}

/** "Remesa 1 · TC 3.3460 · saldo USD 8,866.59" (+ " (en uso)"). */
export function etiquetaOpcionRemesa(r: RemesaConSaldo, enUso: boolean): string {
  return `${etiquetaRemesa(r.num_remesa)} · TC ${fmtTc(r.tc_remesa)} · saldo ${fmtUsd2(r.saldo_usd)}${
    enUso ? " (en uso)" : ""
  }`;
}

/** Texto del TC guardado en un contrato Mec B, o null si no tiene TC.
 *    remesa → "TC en uso: 3.3460 · Remesa 1 · saldo de la remesa USD 8,866.59"
 *    manual → "TC manual: 3.40 · nota: …" */
export function textoTcContrato(
  c: ContratoTc,
  remesaPorId: Map<string, RemesaConSaldo> | undefined,
): string | null {
  const tc = Number(c.tc_referencia ?? 0);
  if (c.tc_origen === "manual") {
    if (!(tc > 0)) return null;
    const nota = (c.tc_nota ?? "").trim();
    return `TC manual: ${fmtTcManual(tc)}${nota ? ` · nota: ${nota}` : ""}`;
  }
  const r = c.tc_remesa_id ? remesaPorId?.get(c.tc_remesa_id) : undefined;
  const tcMostrar = tc > 0 ? tc : r?.tc_remesa ?? 0;
  if (!(tcMostrar > 0)) return null;
  if (!r) return `TC en uso: ${fmtTc(tcMostrar)}`;
  return `TC en uso: ${fmtTc(tcMostrar)} · ${etiquetaRemesa(r.num_remesa)} · saldo de la remesa ${fmtUsd2(r.saldo_usd)}`;
}

// ── Lecturas ─────────────────────────────────────────────────────────────────

export const QK_TC_REMESAS = "contrato-tc-remesas";
export const QK_TC_EN_USO = "contrato-tc-en-uso";
export const QK_TC_AVISO = "contrato-tc-aviso";

/** Remesas de la entidad con saldo (opciones del selector), por fecha.
 *  `incluirId`: en edición, la remesa del contrato entra aunque ya no tenga
 *  saldo, para que el selector pueda mostrarla precargada. */
export function useRemesasConSaldo(
  entidadId: string | null | undefined,
  enabled = true,
  incluirId?: string | null,
) {
  return useQuery({
    queryKey: [QK_TC_REMESAS, entidadId, incluirId ?? null],
    enabled: enabled && !!entidadId,
    queryFn: async (): Promise<RemesaConSaldo[]> => {
      let q = supabase
        .from("v_saldo_remesa")
        .select("desembolso_id, num_remesa, fecha, tc_remesa, saldo_usd")
        .eq("entidad_id", entidadId!);
      q = incluirId
        ? q.or(`saldo_usd.gt.0,desembolso_id.eq.${incluirId}`)
        : q.gt("saldo_usd", 0);
      const { data, error } = await q.order("fecha", { ascending: true });
      if (error) throw error;
      return ((data ?? []) as unknown as RemesaConSaldo[])
        .filter((r) => !!r.desembolso_id && Number(r.tc_remesa) > 0)
        .map((r) => ({ ...r, tc_remesa: Number(r.tc_remesa), saldo_usd: Number(r.saldo_usd ?? 0) }));
    },
  });
}

/** num_remesa y saldo de TODAS las remesas visibles (RLS), por desembolso_id.
 *  Alimenta el texto "TC en uso … saldo de la remesa" del detalle. Sin
 *  `entidadId` trae todo el alcance (tablero multi-entidad de Administración). */
export function useRemesasPorId(entidadId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: [QK_TC_REMESAS, "por-id", entidadId ?? "todas"],
    enabled,
    queryFn: async (): Promise<Map<string, RemesaConSaldo>> => {
      let q = supabase
        .from("v_saldo_remesa")
        .select("desembolso_id, num_remesa, fecha, tc_remesa, saldo_usd");
      if (entidadId) q = q.eq("entidad_id", entidadId);
      const { data, error } = await q;
      if (error) throw error;
      const m = new Map<string, RemesaConSaldo>();
      for (const r of (data ?? []) as unknown as RemesaConSaldo[]) {
        if (!r.desembolso_id) continue;
        m.set(r.desembolso_id, {
          ...r,
          tc_remesa: Number(r.tc_remesa ?? 0),
          saldo_usd: Number(r.saldo_usd ?? 0),
        });
      }
      return m;
    },
  });
}

/** Remesa en uso de la entidad (sugerencia por defecto). */
export function useTcRemesaEnUso(entidadId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: [QK_TC_EN_USO, entidadId],
    enabled: enabled && !!entidadId,
    queryFn: async (): Promise<TcRemesaEnUso | null> => {
      const { data, error } = await supabase.rpc(
        "fn_tc_remesa_en_uso" as never,
        { p_entidad_id: entidadId } as never,
      );
      if (error) throw error;
      // Función set-returning: llega como arreglo (o como objeto si es escalar).
      const raw = data as unknown;
      const fila = (Array.isArray(raw) ? raw[0] : raw) as TcRemesaEnUso | null | undefined;
      if (!fila || !fila.desembolso_id || !(Number(fila.tc) > 0)) return null;
      return {
        ...fila,
        tc: Number(fila.tc),
        saldo_usd: Number(fila.saldo_usd ?? 0),
        es_respaldo: !!fila.es_respaldo,
      };
    },
  });
}

/** Avisos de TC por contrato. La RLS da el alcance; se acota a los ids dados. */
export function useContratoTcAvisos(contratoIds: string[], enabled = true) {
  const key = contratoIds.slice().sort().join(",");
  return useQuery({
    queryKey: [QK_TC_AVISO, key],
    enabled: enabled && contratoIds.length > 0,
    queryFn: async (): Promise<Map<string, ContratoTcAviso>> => {
      const { data, error } = await supabase
        .from("v_contrato_tc_aviso" as never)
        .select("*")
        .in("contrato_id" as never, contratoIds as never);
      if (error) throw error;
      const m = new Map<string, ContratoTcAviso>();
      for (const r of (data ?? []) as unknown as ContratoTcAviso[]) m.set(r.contrato_id, r);
      return m;
    },
  });
}

// ── Escritura ────────────────────────────────────────────────────────────────

/** Cambia el TC de un contrato. Sin remesa ni TC = la remesa en uso. El error
 *  sube con el mensaje de la BD tal cual (p. ej. sobrecompromiso). */
export async function actualizarTcContrato(args: {
  contratoId: string;
  remesaId?: string | null;
  tc?: number | null;
  nota?: string | null;
}): Promise<unknown> {
  const params: Record<string, unknown> = { p_contrato_id: args.contratoId };
  if (args.remesaId) params.p_remesa_id = args.remesaId;
  if (args.tc != null) {
    params.p_tc = args.tc;
    params.p_nota = args.nota ?? null;
  }
  const { data, error } = await supabase.rpc("fn_actualizar_tc_contrato" as never, params as never);
  if (error) throw new Error(error.message);
  return data;
}

/** Tras cualquier cambio de TC: contratos, Kanban, inicio y los avisos de TC. */
export function invalidarTrasCambioTc(qc: QueryClient) {
  invalidarTrasCambioContrato(qc);
  qc.invalidateQueries({ queryKey: [QK_TC_AVISO] });
  qc.invalidateQueries({ queryKey: [QK_TC_REMESAS] });
  qc.invalidateQueries({ queryKey: [QK_TC_EN_USO] });
}

// ── Selección del formulario / diálogo ───────────────────────────────────────

/** Valor del selector: una remesa, "otro TC" o nada elegido todavía. */
export type SeleccionTc =
  | { modo: "remesa"; remesaId: string }
  | { modo: "manual"; tc: string; nota: string }
  | { modo: "" };

export const VALOR_TC_MANUAL = "__tc_manual__";

/** TC numérico válido (> 0, hasta 4 decimales). */
export function tcManualValido(s: string): boolean {
  const t = s.trim();
  if (!/^\d+(\.\d{1,4})?$/.test(t)) return false;
  return Number(t) > 0;
}

/** TC efectivo de la selección (para convertir en el navegador). */
export function tcDeSeleccion(
  sel: SeleccionTc,
  remesas: RemesaConSaldo[],
  enUso: TcRemesaEnUso | null | undefined,
): number | null {
  if (sel.modo === "manual") return tcManualValido(sel.tc) ? Number(sel.tc) : null;
  if (sel.modo === "remesa") {
    const r = remesas.find((x) => x.desembolso_id === sel.remesaId);
    if (r) return r.tc_remesa;
    if (enUso && enUso.desembolso_id === sel.remesaId) return enUso.tc;
  }
  return null;
}

/** La selección está completa (manual exige TC válido y nota). */
export function seleccionTcCompleta(sel: SeleccionTc): boolean {
  if (sel.modo === "remesa") return !!sel.remesaId;
  if (sel.modo === "manual") return tcManualValido(sel.tc) && sel.nota.trim().length > 0;
  return false;
}
