import { createFileRoute } from "@tanstack/react-router";
import { PresupuestoView } from "./dashboard.entidad.presupuesto";

// ML-02 · "Ver como entidad": la ejecución presupuestal de la entidad (sin escritura; no está en el menú).
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/presupuesto",
)({
  component: Page,
});

function Page() {
  return <PresupuestoView />;
}
