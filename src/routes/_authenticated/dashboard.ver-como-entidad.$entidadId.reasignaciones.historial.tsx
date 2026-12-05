import { createFileRoute } from "@tanstack/react-router";
import { HistorialReasignacionesEntidad } from "./dashboard.entidad.reasignaciones.historial";

// ML-02 · "Ver como entidad": el historial de reasignaciones, sin corregir ni editar (la descarga queda).
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/reasignaciones/historial",
)({
  component: Page,
});

function Page() {
  return <HistorialReasignacionesEntidad />;
}
