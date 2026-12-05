import { createFileRoute, redirect } from "@tanstack/react-router";

// REC-03 — El Gestor / Coordinador de Mecanismo A NO revisa el reporte trimestral:
// en la cadena de no-objeción del trimestral técnico (REC-03) Mec A el único
// peldaño es la Asesora, y el financiero cierra en Administración. La pantalla del
// gestor quedaba como bandeja vacía, así que se retiró del sidebar y esta URL
// redirige a su panel. Se mantiene la ruta para no dejar enlaces viejos rotos.
export const Route = createFileRoute("/_authenticated/dashboard/gestor/trimestral")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/gestor" });
  },
});
