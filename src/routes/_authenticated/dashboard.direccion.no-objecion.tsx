import { createFileRoute, redirect } from "@tanstack/react-router";

// Pantalla "No objeción" de Dirección General retirada: duplicaba la bandeja
// compartida de reasignaciones (Mec A accionable + Mec B informativo), que ya
// muestra el peldaño de DG ("Dar no objeción" en el paso final) y la actividad
// de todas las entidades. Además devolvía con fn_devolver_reasignacion (sin
// SECURITY DEFINER), que fallaba por RLS. La URL redirige a la bandeja para no
// romper enlaces guardados. Mismo patrón que dashboard.asesora.reasignaciones.
export const Route = createFileRoute("/_authenticated/dashboard/direccion/no-objecion")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/aprobacion/reasignaciones" });
  },
});
