import { cn } from "@/lib/utils";

/**
 * MEL-CHIPS-FILTROS-ESTADO — pieza reusable para la fila de chips de conteo por
 * estado de las consolidaciones del MEL (mensual, trimestral, semestral).
 *
 * Cada chip es un control clickable que hace toggle de su estado dentro de un
 * Set<string> de selección (multi-select). El filtrado real de la lista lo hace
 * cada vista con ese Set: solo lectura, sin llamadas a datos aquí.
 *
 * - Set vacío → sin filtro (la vista muestra todas las filas).
 * - Chip seleccionado → marcado con anillo + aria-pressed.
 * - Chip con conteo 0 → atenuado y no clickable (disabled).
 * - Accesible por teclado: es un <button> nativo (role button, Enter y Espacio).
 *
 * Reusa el mismo shape de {estado, conteo, etiqueta, color} que ya producen los
 * conteos por estado de cada vista, y las clases de color de estado ya definidas.
 */
export type ChipEstadoItem = {
  /** valor técnico del estado (clave del Set de selección) */
  estado: string;
  conteo: number;
  etiqueta: string;
  /** clases de color de fondo/texto ya definidas para ese estado */
  color: string;
};

export function ChipsFiltroEstado({
  items,
  seleccionados,
  onToggle,
}: {
  items: ChipEstadoItem[];
  seleccionados: Set<string>;
  onToggle: (estado: string) => void;
}) {
  return (
    <>
      {items.map((c) => {
        const deshabilitado = c.conteo === 0;
        const activo = seleccionados.has(c.estado);
        return (
          <button
            key={c.estado}
            type="button"
            aria-pressed={activo}
            disabled={deshabilitado}
            onClick={() => onToggle(c.estado)}
            className={cn(
              "inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1",
              c.color,
              deshabilitado
                ? "opacity-40 cursor-not-allowed"
                : "cursor-pointer hover:opacity-80",
              activo && "ring-2 ring-offset-1 ring-foreground",
            )}
          >
            {c.etiqueta} · {c.conteo}
          </button>
        );
      })}
    </>
  );
}
