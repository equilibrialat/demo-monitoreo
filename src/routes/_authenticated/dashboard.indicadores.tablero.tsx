/**
 * IND-04 — Layout del Tablero de Control (padre de la landing y de los
 * dashboards por indicador $codigo). Solo renderiza el Outlet.
 */
import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/tablero")({
  component: () => <Outlet />,
});
