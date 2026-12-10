import { createFileRoute } from "@tanstack/react-router";
import { PlanificacionView } from "./dashboard.entidad.planificacion";

export const Route = createFileRoute("/_authenticated/dashboard/mel/entidad/$entidadId/")({
  component: Page,
  head: () => ({
    meta: [{ title: "Planificación (lectura) · Monitoreo · Monitoreo demo" }],
  }),
});

// Pestaña de aterrizaje del visor MEL: la misma "Planificación operativa y
// financiera" que usa Administración, en solo lectura. Reusa el componente por
// entidad_id; sirve por igual para Mecanismo A y B.
function Page() {
  const { entidadId } = Route.useParams();
  return <PlanificacionView entidadId={entidadId} canEdit={false} />;
}
