import { createFileRoute } from "@tanstack/react-router";
import { AnualView } from "./dashboard.entidad.anual";

// ASESORA-16NOV fila 72: "Informe anual" de la entidad, en solo lectura.
export const Route = createFileRoute("/_authenticated/dashboard/asesora/entidad/$entidadId/anual")({
  component: Page,
  head: () => ({ meta: [{ title: "Informe anual (lectura) · Monitoreo · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <AnualView entidadId={entidadId} soloLectura />;
}
