import { createFileRoute, redirect } from "@tanstack/react-router";

// REC-02b — El Gestor Mecanismo A NO revisa el reporte mensual: en la cadena de
// no-objeción del mensual Mec A (REC-01) el único peldaño es la Asesora. La
// pantalla quedaba como bandeja vacía, así que se retiró del sidebar del gestor
// y esta URL redirige a su panel. Se mantiene la ruta (en vez de borrarla) para
// no dejar enlaces viejos rotos.
export const Route = createFileRoute("/_authenticated/dashboard/gestor/mensual")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/gestor" });
  },
});
