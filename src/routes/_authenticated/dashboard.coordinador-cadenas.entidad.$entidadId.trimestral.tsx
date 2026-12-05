import { createFileRoute } from "@tanstack/react-router";
import { TrimestralView } from "./dashboard.entidad.trimestral";

export const Route = createFileRoute(
  "/_authenticated/dashboard/coordinador-cadenas/entidad/$entidadId/trimestral",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Informe trimestral (lectura) — Coordinación de cadenas · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <TrimestralView entidadId={entidadId} canEdit={false} />;
}
