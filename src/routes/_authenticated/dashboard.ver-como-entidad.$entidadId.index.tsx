import { createFileRoute } from "@tanstack/react-router";
import { InicioEntidad } from "./dashboard.entidad.index";

// ML-01 · "Ver como entidad": el Inicio real de la entidad, en solo lectura.
// La entidad sale del contexto del layout (useEntidadActiva).
export const Route = createFileRoute("/_authenticated/dashboard/ver-como-entidad/$entidadId/")({
  component: InicioEntidad,
});
