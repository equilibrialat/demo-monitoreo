import { createFileRoute } from "@tanstack/react-router";
import { MensualView } from "./dashboard.entidad.mensual";

// ML-01 · "Ver como entidad": el reporte mensual real de la entidad. La entidad
// y la lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/mensual",
)({
  component: Page,
});

function Page() {
  return <MensualView />;
}
