import { createFileRoute } from "@tanstack/react-router";
import { SemestralEntidadPage } from "./dashboard.entidad.semestral";

// ML-02 · "Ver como entidad": el reporte semestral en soloLectura (la descarga Word queda).
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/semestral",
)({
  component: Page,
});

function Page() {
  return <SemestralEntidadPage />;
}
