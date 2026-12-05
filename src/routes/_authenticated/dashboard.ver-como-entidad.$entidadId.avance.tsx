import { createFileRoute } from "@tanstack/react-router";
import { AvanceEntidadPage } from "./dashboard.entidad.avance";

// ML-02 · "Ver como entidad": el avance de ejecución de la entidad (pantalla sin escritura).
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/avance",
)({
  component: Page,
});

function Page() {
  return <AvanceEntidadPage />;
}
