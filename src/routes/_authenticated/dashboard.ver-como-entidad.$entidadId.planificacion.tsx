import { createFileRoute } from "@tanstack/react-router";
import { PlanificacionView } from "./dashboard.entidad.planificacion";

// ML-02 · "Ver como entidad": la planificación real de la entidad: descarga e historial sí, crear reasignación no.
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/planificacion",
)({
  component: Page,
});

function Page() {
  return <PlanificacionView />;
}
