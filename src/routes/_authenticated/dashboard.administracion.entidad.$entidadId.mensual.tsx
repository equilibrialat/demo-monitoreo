import { createFileRoute } from "@tanstack/react-router";
import { MensualView } from "./dashboard.entidad.mensual";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId/mensual",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Reporte mensual (lectura) · Administración · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <MensualView entidadId={entidadId} canEdit={false} />;
}
