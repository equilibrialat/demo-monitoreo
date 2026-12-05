import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// Tablero de productos (opción F), en lectura. Dirección ve todo, con filtro de mecanismo; se renderiza dentro de DireccionGeneralLayout.
export const Route = createFileRoute("/_authenticated/dashboard/direccion/kanban")({
  component: Page,
  head: () => ({ meta: [{ title: "Tablero de productos — Dirección General · Monitoreo demo" }] }),
});

function Page() {
  return <TableroProductos conFiltroMecanismo />;
}
