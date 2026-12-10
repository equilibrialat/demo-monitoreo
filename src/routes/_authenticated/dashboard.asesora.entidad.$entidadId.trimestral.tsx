import { createFileRoute } from "@tanstack/react-router";
import { TrimestralView } from "./dashboard.entidad.trimestral";

export const Route = createFileRoute(
  "/_authenticated/dashboard/asesora/entidad/$entidadId/trimestral",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Informe trimestral (lectura) · Monitoreo · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <TrimestralView entidadId={entidadId} canEdit={false} />;
}
