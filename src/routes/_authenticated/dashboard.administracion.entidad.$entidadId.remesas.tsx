import { createFileRoute } from "@tanstack/react-router";
import { RemesasView } from "./dashboard.entidad.remesas";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId/remesas",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Remesas (lectura) · Administración · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <RemesasView entidadId={entidadId} canEdit={false} />;
}
