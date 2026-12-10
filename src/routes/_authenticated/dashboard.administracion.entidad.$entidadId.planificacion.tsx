import { createFileRoute } from "@tanstack/react-router";
import { PlanificacionView } from "./dashboard.entidad.planificacion";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId/planificacion",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Planificación (lectura) · Administración · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <PlanificacionView entidadId={entidadId} canEdit={false} />;
}
