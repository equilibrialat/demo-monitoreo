import { cn } from "@/lib/utils";

// Umbral compartido de "sin movimiento" con las tablas de reasignación.
const EPS = 0.005;

// ZOOM-78: umbral del manual operativo. Variaciones ≥10 % del presupuesto de
// la actividad requieren aprobación del facilitador nacional; por debajo, la
// entidad puede modificarlo directamente. Es solo aviso visual — la cadena
// real de aprobación se define por reglas_reasignacion y v_reasignacion_clasificada.
export const UMBRAL_FACILITADOR_NACIONAL_PCT = 10;

const fmtMonto = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type SentidoMovimiento = "sale" | "entra" | "neutro";

export function sentidoDeDelta(delta: number): SentidoMovimiento {
  if (delta > EPS) return "entra";
  if (delta < -EPS) return "sale";
  return "neutro";
}

/**
 * Porcentaje de variación (|delta| / presupuesto vigente de la actividad de
 * origen). Devuelve null si no hay base válida o el delta es cero: no se
 * pinta la línea de porcentaje en ese caso (evita "0.0 %" ruidoso o "NaN %"
 * cuando la actividad tiene presupuesto 0).
 */
export function computePctVariacion(delta: number, pptoBase: number | null | undefined): number | null {
  if (pptoBase == null || pptoBase <= 0) return null;
  if (Math.abs(delta) <= EPS) return null;
  return (Math.abs(delta) / pptoBase) * 100;
}

const fmtPct = (n: number) =>
  `${n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/**
 * Línea auxiliar con el % de variación y, si corresponde, el aviso de
 * "requiere no objeción del facilitador nacional". Se usa dentro de la celda
 * `MontoMovimientoCell` y también fuera de tablas (p.ej. formulario de
 * creación) — por eso vive suelta. Ámbar coherente con otros avisos de la
 * app (p.ej. "No aprobable en plataforma" en la bandeja de aprobación).
 */
export function PctVariacionInfo({
  delta,
  pptoBase,
  align = "right",
  sinAvisoUmbral = false,
  className,
}: {
  delta: number;
  pptoBase: number | null | undefined;
  align?: "left" | "right";
  /** Muestra solo el %, sin el aviso de umbral (ver MontoMovimientoCell). */
  sinAvisoUmbral?: boolean;
  className?: string;
}) {
  const pct = computePctVariacion(delta, pptoBase);
  if (pct == null) return null;
  const supera = !sinAvisoUmbral && pct >= UMBRAL_FACILITADOR_NACIONAL_PCT;
  return (
    <div
      className={cn(
        "mt-0.5 flex flex-wrap items-center gap-1 text-[10px] leading-tight",
        align === "right" ? "justify-end" : "justify-start",
        className,
      )}
    >
      <span className="tabular-nums text-muted-foreground">{fmtPct(pct)}</span>
      {supera && (
        <span
          className={cn(
            "inline-flex items-center rounded-sm px-1 py-[1px] font-medium uppercase tracking-wide",
            "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
          )}
          title="Según el manual operativo, variaciones ≥ 10 % del presupuesto de la actividad requieren no objeción del facilitador nacional."
        >
          ≥10% · no objeción facilitador nacional
        </span>
      )}
    </div>
  );
}

/**
 * Color por sentido a nivel de celda: origen (sale) vs destino (entra).
 * Color ADEMÁS del signo (no en lugar de). Coherente con Tailwind v4/shadcn.
 * Vive en el componente compartido para sobrevivir a la unificación futura
 * de listado + historial de reasignaciones.
 */
const CELDA: Record<SentidoMovimiento, string> = {
  sale: "bg-rose-50 text-rose-700 dark:bg-rose-950/20 dark:text-rose-300",
  entra: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300",
  neutro: "text-muted-foreground",
};

/**
 * Celda `<td>` del monto de un movimiento de reasignación.
 * `delta` firmado: negativo = sale (origen), positivo = entra (destino), 0 = sin movimiento.
 *
 * ZOOM-78: cuando el llamador pasa `pptoBase` (presupuesto vigente de la
 * actividad de origen), se muestra debajo del monto el porcentaje de
 * variación y, si supera el 10 %, el badge de "requiere facilitador nacional".
 */
export function MontoMovimientoCell({
  delta,
  pptoBase,
  sinAvisoUmbral = false,
  className,
}: {
  delta: number;
  pptoBase?: number | null;
  /**
   * Oculta el aviso "≥10% · no objeción facilitador nacional" por línea. Lo usan
   * el detalle de la bandeja de aprobación y el historial de la entidad: el
   * veredicto de ruteo es de la
   * SOLICITUD (v_reasignacion_clasificada, "Parámetros de evaluación"), no de
   * cada línea, y en monitoreo el 10% no aplica nunca.
   */
  sinAvisoUmbral?: boolean;
  className?: string;
}) {
  const sentido = sentidoDeDelta(delta);
  const signo = sentido === "entra" ? "+" : sentido === "sale" ? "−" : "";
  return (
    <td
      className={cn(
        "px-3 py-2 text-right font-mono tabular-nums",
        CELDA[sentido],
        className,
      )}
    >
      {sentido === "neutro" ? "—" : `${signo}${fmtMonto(Math.abs(delta))}`}
      {sentido !== "neutro" && (
        <PctVariacionInfo
          delta={delta}
          pptoBase={pptoBase}
          align="right"
          sinAvisoUmbral={sinAvisoUmbral}
        />
      )}
    </td>
  );
}
