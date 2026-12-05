import { createFileRoute } from "@tanstack/react-router";
import { AlertasEntidad } from "./dashboard.entidad.alertas";

// ML-01 · "Ver como entidad": el centro de alertas de la entidad, en lectura.
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/alertas",
)({
  component: AlertasEntidad,
});
