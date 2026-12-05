import { createFileRoute } from "@tanstack/react-router";
import { TdrEntidadPage } from "./dashboard.entidad.tdr";

// ML-02 · "Ver como entidad": los TDR de la entidad, solo con "Ver".
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute("/_authenticated/dashboard/ver-como-entidad/$entidadId/tdr")({
  component: Page,
});

function Page() {
  return <TdrEntidadPage />;
}
