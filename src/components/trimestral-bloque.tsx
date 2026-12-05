// Tarjeta de bloque y estilos de tabla compartidos por la cobertura (fila 185) y
// las innovaciones (fila 188) del trimestral en formato nuevo. Solo colores del
// sistema de diseño (tokens), sin colores sueltos.
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** Tarjeta con franja de título: número (opcional), ícono, nombre, cifras resumen y acción. */
export function BloqueCard({
  numero, icono: Icono, titulo, nota, chips, accion, children,
}: {
  numero?: number;
  icono: LucideIcon;
  titulo: string;
  /** Nota fija debajo del título (opcional). */
  nota?: string;
  /** Cifras resumen, cada una como chip con borde. */
  chips?: ReactNode[];
  /** Botón a la derecha de la franja. */
  accion?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-ring bg-card text-card-foreground">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-ring bg-muted px-4 py-2.5">
        {numero != null && (
          <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {numero}
          </span>
        )}
        <Icono className="h-4 w-4 flex-none text-foreground" />
        <h3 className="text-sm font-semibold text-foreground">{titulo}</h3>
        {chips?.map((c, i) => (
          <span key={i} className="rounded-full border border-ring bg-background px-2.5 py-0.5 text-xs text-foreground">
            {c}
          </span>
        ))}
        {accion && <div className="ml-auto">{accion}</div>}
      </header>
      <div className="space-y-3 p-4">
        {nota && <p className="text-xs text-foreground/80">{nota}</p>}
        {children}
      </div>
    </section>
  );
}

// Tablas con bordes visibles en todas las celdas y encabezado con texto oscuro.
const BORDE = "border border-foreground/20";
export const T = {
  marco: "overflow-x-auto",
  tabla: `w-full border-collapse text-xs ${BORDE}`,
  th: `${BORDE} bg-muted px-2 py-1.5 text-left font-semibold text-foreground`,
  thNum: `${BORDE} bg-muted px-2 py-1.5 text-right font-semibold text-foreground`,
  td: `${BORDE} px-2 py-1.5 align-top`,
  tdNum: `${BORDE} px-2 py-1.5 text-right align-top tabular-nums`,
  tdAcciones: `${BORDE} px-2 py-1 text-right whitespace-nowrap`,
  /** Fila "Total": fondo gris claro y negrita. */
  filaTotal: "bg-muted font-semibold",
  /** Texto secundario legible (no el gris más tenue). */
  detalle: "text-[11px] font-normal text-foreground/70",
} as const;
