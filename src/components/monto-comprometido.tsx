import { montoUSD } from "@/lib/moneda";
// Figura propia para el monto comprometido, pensada para acompañar a la dona
// de composición del presupuesto: el comprometido sigue siendo un segmento de
// la dona y acá aparece ampliado, en el MISMO amarillo, para que se lea como la
// misma cosa y no como otro dato.
//
// Muestra solo el monto: sin porcentaje. El porcentaje ya lo da la leyenda de
// la dona.

// Amarillo del segmento "Comprometido" de la dona. Vive acá para que la figura
// y la dona no puedan divergir: ambas lo toman de este único lugar.
export const COLOR_COMPROMETIDO = "#E0A100";

// Mismo formato que usa la dona para sus montos (USD sin decimales).
function fmtUSD(n: number) {
  return montoUSD(n, 0);
}

export function MontoComprometido({
  monto,
  className,
}: {
  monto: number | null | undefined;
  className?: string;
}) {
  const valor = Math.max(0, Number(monto ?? 0));

  // Sin comprometido no hay segmento amarillo en la dona; una figura amarilla
  // apuntando a nada confundiría. Misma regla que el segmento.
  if (valor <= 0) return null;

  return (
    <div
      className={`rounded-lg border border-border bg-card px-3 py-2.5 ${className ?? ""}`}
      style={{ borderLeftWidth: 4, borderLeftColor: COLOR_COMPROMETIDO }}
    >
      <div className="flex items-center gap-1.5">
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
          style={{ background: COLOR_COMPROMETIDO }}
        />
        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Comprometido
        </span>
      </div>
      <div
        className="mt-0.5 text-2xl font-semibold tabular-nums"
        style={{ color: COLOR_COMPROMETIDO }}
      >
        {fmtUSD(valor)}
      </div>
    </div>
  );
}
