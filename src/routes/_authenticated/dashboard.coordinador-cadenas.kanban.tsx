import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// Tablero de productos (opción F), en lectura. La vista le entrega solo el Mecanismo B.
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/kanban")({
  component: Page,
  head: () => ({ meta: [{ title: "Tablero de productos — Cadenas de Valor · Monitoreo demo" }] }),
});

function Page() {
  return <TableroProductos />;
}
