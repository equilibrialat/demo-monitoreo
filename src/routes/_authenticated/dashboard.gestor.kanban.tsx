import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// Tablero de productos (opción F), en lectura. La vista le entrega solo el Mecanismo A.
export const Route = createFileRoute("/_authenticated/dashboard/gestor/kanban")({
  component: Page,
  head: () => ({
    meta: [{ title: "Tablero de productos — Coordinador de Mecanismo A · Monitoreo demo" }],
  }),
});

function Page() {
  return <TableroProductos />;
}
