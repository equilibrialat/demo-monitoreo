import { createFileRoute } from "@tanstack/react-router";
import { ContratosEntidadPage } from "./dashboard.entidad.contratos";

// ML-02 · "Ver como entidad": el seguimiento de contratos sin registrar, editar, eliminar, pre-corte, TC ni marcar revisión.
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/contratos",
)({
  component: Page,
});

function Page() {
  return <ContratosEntidadPage />;
}
