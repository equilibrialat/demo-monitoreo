import { esContrapartida } from "@/lib/excedente-financiero";
import { montoUSD } from "@/lib/moneda";

/**
 * F1B-07 — Aviso del excedente de una fuente (ver lib/excedente-financiero):
 * sobregiro en rojo para SECO, "Aporte adicional" neutro para CM/CNM. Sin excedente o fuente desconocida → nada.
 * `conFuente` antepone la fuente (para listas con varias fuentes).
 */
export function AvisoExcedenteFinanciero({
  fuente,
  monto,
  conFuente = false,
  className,
}: {
  fuente: string | null | undefined;
  monto: number;
  conFuente?: boolean;
  className?: string;
}) {
  if (!(monto > 0)) return null;
  const f = (fuente ?? "").toUpperCase();
  const prefijo = conFuente ? `${f} · ` : "";
  if (f === "SECO") {
    return (
      <div className={`text-xs font-medium text-destructive ${className ?? ""}`}>
        {prefijo}Sobregiro: {montoUSD(monto)}
      </div>
    );
  }
  if (esContrapartida(f)) {
    return (
      <div
        className={`text-xs text-muted-foreground ${className ?? ""}`}
        title="Aporte de los socios por encima del vigente de contrapartida. No cuenta como sobregiro."
      >
        {prefijo}Aporte adicional: {montoUSD(monto)}
      </div>
    );
  }
  return null;
}
