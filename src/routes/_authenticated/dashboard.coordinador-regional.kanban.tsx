import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// Tablero de productos (opción F), en lectura. El CORE ve sus entidades asignadas (A o B).
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/kanban")({
  component: Page,
  head: () => ({
    meta: [{ title: "Tablero de productos — Coordinación Regional · Monitoreo demo" }],
  }),
});

function Page() {
  return <TableroProductos />;
}
