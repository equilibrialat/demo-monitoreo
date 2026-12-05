import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fmtSoles2, fmtUsd2 } from "@/lib/contrato-tc";

// ─────────────────────────────────────────────────────────────────────────────
// Saldo en vivo del formulario de contrato (registro y edición).
//
// UNA llamada a fn_saldo_lineas_contrato(p_entidad_id, p_contrato_id) al abrir
// el formulario (en edición con el id, para que `disponible_usd` ya devuelva lo
// que este mismo contrato compromete). Todo lo demás se recalcula en el
// navegador: monto, TC, actividad, tipo, fuente, socio, productos agregados o
// quitados. La BD sigue siendo la guardia final al guardar.
//
// fn_saldo_lineas_contrato no está en los tipos generados: se llama con cast.
// ─────────────────────────────────────────────────────────────────────────────

/** Fila de fn_saldo_lineas_contrato. */
export type SaldoLineaContrato = {
  actividad_id: string;
  fuente: string;
  tipo_gasto_cat_id: string;
  tipo_gasto_codigo: string | null;
  nombre_socio: string | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  comprometido_este_contrato_usd: number | null;
  disponible_usd: number | null;
};

export const QK_SALDO_LINEAS_CONTRATO = "saldo-lineas-contrato";

/** Llave de línea: actividad + fuente + tipo + socio (solo fuera de SECO). */
export function llaveLinea(
  actividadId: string,
  fuente: string,
  tipoGastoCatId: string,
  socio: string | null | undefined,
): string {
  return [actividadId, fuente, tipoGastoCatId, fuente === "SECO" ? "" : (socio ?? "").trim()].join("|");
}

export function useSaldoLineasContrato(
  entidadId: string | null,
  contratoId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: [QK_SALDO_LINEAS_CONTRATO, entidadId, contratoId],
    enabled: enabled && !!entidadId,
    // Una sola lectura al abrir: el recálculo es en el navegador.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<Map<string, SaldoLineaContrato>> => {
      const { data, error } = await supabase.rpc(
        "fn_saldo_lineas_contrato" as never,
        { p_entidad_id: entidadId, p_contrato_id: contratoId } as never,
      );
      if (error) throw error;
      const m = new Map<string, SaldoLineaContrato>();
      for (const r of ((data as unknown) ?? []) as SaldoLineaContrato[]) {
        m.set(llaveLinea(r.actividad_id, r.fuente, r.tipo_gasto_cat_id, r.nombre_socio), r);
      }
      return m;
    },
  });
}

/** Una línea usada por los productos del formulario. */
export type LineaUso = {
  key: string;
  /** "A1.1 · Honorarios · SECO" (+ socio en CM). */
  etiqueta: string;
  /** USD que compromete este contrato en la línea; null si falta el TC. */
  esteContratoUsd: number | null;
};

export type EstadoLinea =
  | { tono: "rojo"; motivo: "sin_linea" }
  | { tono: "rojo"; motivo: "excede"; excesoUsd: number }
  | { tono: "ambar" | "verde" | "neutro" };

export type LineaEvaluada = LineaUso & {
  disponibleUsd: number | null;
  estado: EstadoLinea;
};

const TOLERANCIA = 0.005;

export function evaluarLineas(
  usos: LineaUso[],
  saldos: Map<string, SaldoLineaContrato> | undefined,
): LineaEvaluada[] {
  return usos.map((u) => {
    if (!saldos) return { ...u, disponibleUsd: null, estado: { tono: "neutro" } };
    const fila = saldos.get(u.key);
    if (!fila) return { ...u, disponibleUsd: null, estado: { tono: "rojo", motivo: "sin_linea" } };
    const x = Number(fila.disponible_usd ?? 0);
    const y = u.esteContratoUsd;
    if (y == null) return { ...u, disponibleUsd: x, estado: { tono: "neutro" } };
    if (y > x + TOLERANCIA)
      return { ...u, disponibleUsd: x, estado: { tono: "rojo", motivo: "excede", excesoUsd: y - x } };
    if (y > 0.9 * x) return { ...u, disponibleUsd: x, estado: { tono: "ambar" } };
    return { ...u, disponibleUsd: x, estado: { tono: "verde" } };
  });
}

const TONO_CLASE: Record<string, string> = {
  rojo: "border-red-200 bg-red-50 text-red-900",
  ambar: "border-amber-200 bg-amber-50 text-amber-900",
  verde: "border-emerald-200 bg-emerald-50 text-emerald-900",
  neutro: "border-border bg-muted/30 text-foreground",
};

/** Panel compacto: una fila por línea, debajo de la tabla de productos. */
export function SaldoLineasPanel({
  lineas,
  tc,
  cargando,
  error,
  sinTcMotivo,
}: {
  lineas: LineaEvaluada[];
  /** TC para el equivalente en soles; null = sin equivalente (contrato en USD). */
  tc: number | null;
  cargando: boolean;
  error: string | null;
  /** Texto a mostrar cuando el USD no se puede calcular (falta el TC). */
  sinTcMotivo?: string | null;
}) {
  const soles = (usd: number) => (tc ? ` (≈ ${fmtSoles2(Math.round(usd * tc * 100) / 100)})` : "");
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-muted-foreground">Saldo de las líneas de presupuesto</div>
      {error ? (
        <p className="text-xs text-destructive">No se pudo leer el saldo de las líneas: {error}</p>
      ) : cargando ? (
        <p className="text-xs text-muted-foreground">Cargando saldo de las líneas…</p>
      ) : lineas.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Elige actividad y tipo en los productos para ver el saldo de cada línea.
        </p>
      ) : (
        lineas.map((l) => (
          <div key={l.key} className={`rounded-md border px-3 py-1.5 text-xs ${TONO_CLASE[l.estado.tono]}`}>
            <div className="font-medium">{l.etiqueta}</div>
            {l.estado.tono === "rojo" && l.estado.motivo === "sin_linea" ? (
              <div>
                No existe la línea de presupuesto para esta actividad, fuente y tipo de gasto.
                Primero reasigna hacia esa línea.
              </div>
            ) : (
              <div className="tabular-nums">
                Disponible {fmtUsd2(l.disponibleUsd)}
                {soles(Number(l.disponibleUsd ?? 0))} · Este contrato{" "}
                {l.esteContratoUsd == null ? "—" : fmtUsd2(l.esteContratoUsd)}
                {l.esteContratoUsd != null && (
                  <>
                    {" "}
                    · Quedan {fmtUsd2(Number(l.disponibleUsd ?? 0) - l.esteContratoUsd)}
                    {soles(Number(l.disponibleUsd ?? 0) - l.esteContratoUsd)}
                  </>
                )}
                {l.estado.tono === "rojo" && l.estado.motivo === "excede" && (
                  <span className="font-medium">
                    {" "}
                    · Excede en{" "}
                    {tc
                      ? fmtSoles2(Math.round(l.estado.excesoUsd * tc * 100) / 100)
                      : fmtUsd2(l.estado.excesoUsd)}
                  </span>
                )}
                {l.esteContratoUsd == null && sinTcMotivo && (
                  <span className="text-muted-foreground"> · {sinTcMotivo}</span>
                )}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
