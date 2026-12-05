import { createFileRoute } from "@tanstack/react-router";
import { TableroProductos } from "@/components/tablero-productos";

// ML-02 · "Ver como entidad": el tablero de productos acotado a la entidad elegida, sin marcar "En revisión".
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/kanban",
)({
  component: Page,
});

function Page() {
  return <TableroProductos esEntidad />;
}
