import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// Tablero de productos (opción F). La entidad ve solo lo suyo (lo recorta la
// vista) y es el único perfil que opera la casilla "En revisión". Mismo código
// para Mec A y Mec B.
export const Route = createFileRoute("/_authenticated/dashboard/entidad/kanban")({
  component: Page,
  head: () => ({
    meta: [{ title: "Tablero de productos — Entidad Implementadora · Monitoreo demo" }],
  }),
});

function Page() {
  return <TableroProductos esEntidad />;
}
