import { createFileRoute, redirect } from "@tanstack/react-router";

// B5/F6 — marco honesto DG: maqueta 100% estática (historial de reportes y
// calificaciones SECO ficticios, solicitudes de no objeción inventadas).
// Demolida; la URL redirige al panel de dirección. Lo real que insinuaba ya
// existe en otro lado: no-objeciones en la bandeja de reasignaciones y el
// export "estado del programa" llega con B14.
export const Route = createFileRoute("/_authenticated/dashboard/direccion/donante")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/direccion" });
  },
});
