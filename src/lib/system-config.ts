import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// ─────────────────────────────────────────────────────────────────────────────
// Parámetros operativos del módulo de contratos, leídos de `system_config`
// (tabla existente, lectura permitida a autenticados). El frontend NO cablea
// valores por defecto: si la consulta falla, devuelve cero filas o le falta
// alguna llave, el estado es "no-disponible" y la pantalla lo dice. Un default
// cableado acá mentiría sobre el plazo real que aplica el servidor.
//
// Las llaves están agrupadas por lo que alimentan, y la disponibilidad se
// reporta POR GRUPO:
//   kanban → los tres plazos de la leyenda del tablero de productos.
//   tdr    → los topes de la tabla de tramos del flujo de TDR (Mec B).
//   tdrMecA→ SOLO el tope desde el que un TDR de Mec A sube a Dirección general.
//            Grupo propio: que falte no apaga el cuadro de Mec B, ni al revés.
//   puerta → SOLO `puerta_directa_b`, el interruptor que decide si la entidad
//            del Mec B puede registrar un contrato sin TDR aprobado.
// Cada grupo es todo-o-nada por separado y NO se contamina con los otros: que
// falte un tope del TDR no puede apagar la leyenda del Kanban ni al revés.
//
// `puerta_directa_b` tiene grupo propio a propósito. Antes viajaba dentro del
// grupo `tdr`, así que un tope faltante dejaba la puerta ABIERTA aunque la
// llave dijera `false`: el interruptor quedaba a merced de parámetros que no
// gobiernan lo mismo. Hoy se evalúa sola — si la llave existe y es `false`, la
// puerta se cierra falten o no los topes — y los topes gobiernan solo la tabla
// de tramos.
// ─────────────────────────────────────────────────────────────────────────────

/** Llaves leídas. El prefijo "contratos." es el filtro de la consulta. */
export const PREFIJO_PARAMS_CONTRATOS = "contratos.";

const KEY_PRODUCTO_POR_VENCER = "contratos.producto_por_vencer_dias";
const KEY_CONTRATO_POR_VENCER = "contratos.contrato_por_vencer_dias";
const KEY_ALERTA_HELVETAS = "contratos.alerta_helvetas_dias_habiles";

const KEY_TDR_TOPE_CORE = "contratos.tdr_tope_core_soles";
const KEY_TDR_TOPE_COORDINACION = "contratos.tdr_tope_coordinacion_soles";
const KEY_TDR_CORE_REVISA_TODOS = "contratos.tdr_core_revisa_todos";
const KEY_TDR_TOPE_DIRECCION_MEC_A = "contratos.tdr_tope_direccion_mec_a_soles";
const KEY_PUERTA_DIRECTA_B = "contratos.puerta_directa_b";

export type ParamsContratos = {
  /** Días antes de la fecha de entrega en que un producto pasa a "por vencer". */
  productoPorVencerDias: number;
  /** Días de vigencia en que un contrato empieza a avisar. */
  contratoPorVencerDias: number;
  /** Días hábiles de vencido tras los que se avisa al equipo HELVETAS. */
  alertaHelvetasDiasHabiles: number;
};

export type ParamsTdr = {
  /** Tope del tramo 1: hasta este monto la cadena termina en el CORE. */
  topeCoreSoles: number;
  /** Tope del tramo 2: hasta este monto la cadena llega a Coordinación de cadenas. */
  topeCoordinacionSoles: number;
  /** Si el CORE revisa todos los TDR, cualquiera sea el tramo. */
  coreRevisaTodos: boolean;
};

export type ParamsTdrMecA = {
  /** Desde este monto (inclusive) el TDR de Mec A pasa, después de la asesora,
   *  por Dirección general. */
  topeDireccionSoles: number;
};

export type ParamsContratosEstado = "cargando" | "ok" | "no-disponible";

export type ParamsContratosResult = {
  /** Plazos del tablero de productos. Null salvo que `estado` sea "ok". */
  params: ParamsContratos | null;
  /** Disponibilidad del grupo kanban (equivale a `disponibilidad.kanban`). */
  estado: ParamsContratosEstado;
  /** Topes del flujo de TDR. Null salvo que `estadoTdr` sea "ok". */
  paramsTdr: ParamsTdr | null;
  /** Disponibilidad del grupo tdr (equivale a `disponibilidad.tdr`). */
  estadoTdr: ParamsContratosEstado;
  /** Tope de la ruta de TDR de Mec A. Null salvo que `estadoTdrMecA` sea "ok". */
  paramsTdrMecA: ParamsTdrMecA | null;
  /** Disponibilidad del grupo tdrMecA (equivale a `disponibilidad.tdrMecA`). */
  estadoTdrMecA: ParamsContratosEstado;
  /** Interruptor de puerta directa del Mec B. Null salvo que `estadoPuerta` sea
   *  "ok"; nunca se infiere de los topes. */
  puertaDirectaB: boolean | null;
  /** Disponibilidad del grupo puerta (equivale a `disponibilidad.puerta`). */
  estadoPuerta: ParamsContratosEstado;
  /** Disponibilidad por grupo, para quien prefiera leerla junta. */
  disponibilidad: {
    kanban: ParamsContratosEstado;
    tdr: ParamsContratosEstado;
    tdrMecA: ParamsContratosEstado;
    puerta: ParamsContratosEstado;
  };
};

type ConfigRow = { key: string; value: unknown };

/** `value` es jsonb: puede llegar como número o como número serializado en texto.
 *  Cualquier otra cosa (null, objeto, texto no numérico) se trata como ausente. */
function numeroDeJsonb(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const n = Number(value.trim());
    return value.trim() !== "" && Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Igual que `numeroDeJsonb` pero para banderas: admite el booleano jsonb y el
 *  texto "true"/"false" (las llaves de configuración se cargan a mano y las dos
 *  formas conviven en la tabla). Cualquier otra cosa se trata como ausente. */
function booleanoDeJsonb(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const t = value.trim().toLowerCase();
    if (t === "true") return true;
    if (t === "false") return false;
  }
  return null;
}

/** Lee las llaves "contratos.*" de system_config. Una sola consulta alimenta los
 *  tres grupos; cada uno resuelve su propio estado. Un grupo es "no-disponible"
 *  si la consulta erró, si no vino ninguna fila o si le falta cualquiera de SUS
 *  llaves: media leyenda (o medio cuadro de tramos) confunde más que ninguna. */
export function useParamsContratos(): ParamsContratosResult {
  const q = useQuery({
    queryKey: ["system-config-contratos"],
    queryFn: async (): Promise<ConfigRow[]> => {
      const { data, error } = await supabase
        .from("system_config")
        .select("key, value")
        .like("key", `${PREFIJO_PARAMS_CONTRATOS}%`);
      if (error) throw error;
      return (data ?? []) as ConfigRow[];
    },
    // Parámetros de configuración: no cambian dentro de una sesión de trabajo.
    staleTime: 10 * 60_000,
    retry: false,
  });

  const resultado = (
    params: ParamsContratos | null,
    estado: ParamsContratosEstado,
    paramsTdr: ParamsTdr | null,
    estadoTdr: ParamsContratosEstado,
    puertaDirectaB: boolean | null,
    estadoPuerta: ParamsContratosEstado,
    paramsTdrMecA: ParamsTdrMecA | null,
    estadoTdrMecA: ParamsContratosEstado,
  ): ParamsContratosResult => ({
    params,
    estado,
    paramsTdr,
    estadoTdr,
    paramsTdrMecA,
    estadoTdrMecA,
    puertaDirectaB,
    estadoPuerta,
    disponibilidad: {
      kanban: estado,
      tdr: estadoTdr,
      tdrMecA: estadoTdrMecA,
      puerta: estadoPuerta,
    },
  });

  if (q.isLoading) {
    return resultado(null, "cargando", null, "cargando", null, "cargando", null, "cargando");
  }
  if (q.isError || !q.data || q.data.length === 0) {
    return resultado(
      null,
      "no-disponible",
      null,
      "no-disponible",
      null,
      "no-disponible",
      null,
      "no-disponible",
    );
  }

  const byKey = new Map<string, unknown>();
  for (const r of q.data) byKey.set(r.key, r.value);

  // ── Grupo kanban ──────────────────────────────────────────────────────────
  const productoPorVencerDias = numeroDeJsonb(byKey.get(KEY_PRODUCTO_POR_VENCER));
  const contratoPorVencerDias = numeroDeJsonb(byKey.get(KEY_CONTRATO_POR_VENCER));
  const alertaHelvetasDiasHabiles = numeroDeJsonb(byKey.get(KEY_ALERTA_HELVETAS));

  const kanbanOk =
    productoPorVencerDias != null &&
    contratoPorVencerDias != null &&
    alertaHelvetasDiasHabiles != null;

  const params: ParamsContratos | null = kanbanOk
    ? {
        productoPorVencerDias: productoPorVencerDias!,
        contratoPorVencerDias: contratoPorVencerDias!,
        alertaHelvetasDiasHabiles: alertaHelvetasDiasHabiles!,
      }
    : null;

  // ── Grupo tdr (solo la tabla de tramos) ───────────────────────────────────
  const topeCoreSoles = numeroDeJsonb(byKey.get(KEY_TDR_TOPE_CORE));
  const topeCoordinacionSoles = numeroDeJsonb(byKey.get(KEY_TDR_TOPE_COORDINACION));
  const coreRevisaTodos = booleanoDeJsonb(byKey.get(KEY_TDR_CORE_REVISA_TODOS));

  const tdrOk = topeCoreSoles != null && topeCoordinacionSoles != null && coreRevisaTodos != null;

  const paramsTdr: ParamsTdr | null = tdrOk
    ? {
        topeCoreSoles: topeCoreSoles!,
        topeCoordinacionSoles: topeCoordinacionSoles!,
        coreRevisaTodos: coreRevisaTodos!,
      }
    : null;

  // ── Grupo tdrMecA (una sola llave, evaluada sola) ─────────────────────────
  const topeDireccionMecASoles = numeroDeJsonb(byKey.get(KEY_TDR_TOPE_DIRECCION_MEC_A));
  const paramsTdrMecA: ParamsTdrMecA | null =
    topeDireccionMecASoles != null ? { topeDireccionSoles: topeDireccionMecASoles } : null;

  // ── Grupo puerta (una sola llave, evaluada sola) ──────────────────────────
  // Basta con que la llave exista y sea legible: no depende de ningún tope.
  const puertaDirectaB = booleanoDeJsonb(byKey.get(KEY_PUERTA_DIRECTA_B));

  return resultado(
    params,
    kanbanOk ? "ok" : "no-disponible",
    paramsTdr,
    tdrOk ? "ok" : "no-disponible",
    puertaDirectaB,
    puertaDirectaB != null ? "ok" : "no-disponible",
    paramsTdrMecA,
    paramsTdrMecA ? "ok" : "no-disponible",
  );
}
