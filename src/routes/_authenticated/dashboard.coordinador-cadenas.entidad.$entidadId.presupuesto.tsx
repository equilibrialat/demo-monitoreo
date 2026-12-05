import { createFileRoute } from "@tanstack/react-router";
import { PresupuestoView } from "./dashboard.entidad.presupuesto";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/entidad/$entidadId/presupuesto")({
  component: Page,
  head: () => ({ meta: [{ title: "Presupuesto (lectura) — Coordinación de cadenas · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <PresupuestoView entidadId={entidadId} canEdit={false} />;
}
