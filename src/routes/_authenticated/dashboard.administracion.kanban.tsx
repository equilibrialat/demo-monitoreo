import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// Tablero de productos (opción F), en lectura. Administración ve todo, con filtro de mecanismo.
export const Route = createFileRoute("/_authenticated/dashboard/administracion/kanban")({
  component: Page,
  head: () => ({ meta: [{ title: "Tablero de productos — Administración · Monitoreo demo" }] }),
});

function Page() {
  return <TableroProductos conFiltroMecanismo />;
}
