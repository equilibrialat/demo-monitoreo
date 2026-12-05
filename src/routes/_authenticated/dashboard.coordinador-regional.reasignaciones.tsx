import { createFileRoute, redirect } from "@tanstack/react-router";

// Quick win B7/ZOOM-13 (aviso C→B, C2): esta vista huérfana (fuera del
// sidebar, alcanzable por URL) escribía reasignaciones.estado directamente
// con el modelo viejo, en bypass de la cadena real (reasignacion_paso /
// fn_visar_paso). Demolida; la URL redirige a la bandeja de aprobación
// compartida — la vista madura a la que su sidebar ya apunta. Mismo patrón
// que el mock de conciliación demolido en el carril C.
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/reasignaciones")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/aprobacion/reasignaciones" });
  },
});
