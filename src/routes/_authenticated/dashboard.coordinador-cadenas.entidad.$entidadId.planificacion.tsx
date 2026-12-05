import { createFileRoute } from "@tanstack/react-router";
import { PlanificacionView } from "./dashboard.entidad.planificacion";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/entidad/$entidadId/planificacion")({
  component: Page,
  head: () => ({ meta: [{ title: "Planificación (lectura) — Coordinación de cadenas · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <PlanificacionView entidadId={entidadId} canEdit={false} />;
}
