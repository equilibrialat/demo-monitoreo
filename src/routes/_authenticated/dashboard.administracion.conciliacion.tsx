import { createFileRoute, redirect } from "@tanstack/react-router";

// La pantalla mock (datos fabricados) fue retirada. Este path se conserva solo
// como redirect para que enlaces o favoritos viejos aterricen en la conciliación
// real (lista de entidades -> pestaña Conciliación en solo lectura).
export const Route = createFileRoute("/_authenticated/dashboard/administracion/conciliacion")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/administracion/conciliacion-bancaria" });
  },
});
