import { createFileRoute } from "@tanstack/react-router";
import { SemestralEntidadView } from "./dashboard.entidad.semestral";

// ASESORA-16NOV fila 72: "Informe semestral" de la entidad, en solo lectura.
export const Route = createFileRoute("/_authenticated/dashboard/asesora/entidad/$entidadId/semestral")({
  component: Page,
  head: () => ({ meta: [{ title: "Informe semestral (lectura) · Monitoreo · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return <SemestralEntidadView entidadId={entidadId} />;
}
