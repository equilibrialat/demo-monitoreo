import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// Tablero de productos (opción F), en lectura. La vista le entrega solo el Mecanismo A.
export const Route = createFileRoute("/_authenticated/dashboard/asesora/kanban")({
  component: Page,
  head: () => ({ meta: [{ title: "Tablero de productos — Asesora · Monitoreo demo" }] }),
});

function Page() {
  return <TableroProductos />;
}
