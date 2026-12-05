import { createFileRoute } from "@tanstack/react-router";
import { MensualView } from "./dashboard.entidad.mensual";

export const Route = createFileRoute(
  "/_authenticated/dashboard/coordinador-cadenas/entidad/$entidadId/mensual",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Reporte mensual (lectura) — Coordinación de cadenas · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <MensualView entidadId={entidadId} canEdit={false} />;
}
