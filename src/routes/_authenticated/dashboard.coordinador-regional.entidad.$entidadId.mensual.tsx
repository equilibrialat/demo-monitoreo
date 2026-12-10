import { createFileRoute } from "@tanstack/react-router";
import { MensualView } from "./dashboard.entidad.mensual";

export const Route = createFileRoute(
  "/_authenticated/dashboard/coordinador-regional/entidad/$entidadId/mensual",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Reporte mensual (lectura) · Monitoreo · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <MensualView entidadId={entidadId} canEdit={false} />;
}
