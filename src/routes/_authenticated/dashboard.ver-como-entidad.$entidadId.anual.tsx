import { createFileRoute } from "@tanstack/react-router";
import { AnualEntidadPage } from "./dashboard.entidad.anual";

// ML-02 · "Ver como entidad": el informe anual en soloLectura (la descarga Word queda).
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute("/_authenticated/dashboard/ver-como-entidad/$entidadId/anual")(
  {
    component: Page,
  },
);

function Page() {
  return <AnualEntidadPage />;
}
