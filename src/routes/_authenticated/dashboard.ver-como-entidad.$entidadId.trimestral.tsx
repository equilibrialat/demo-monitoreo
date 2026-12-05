import { createFileRoute } from "@tanstack/react-router";
import { TrimestralView } from "./dashboard.entidad.trimestral";

// ML-02 · "Ver como entidad": el informe trimestral técnico y financiero (Mec A y B) con canEdit=false.
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/trimestral",
)({
  component: Page,
});

function Page() {
  return <TrimestralView />;
}
