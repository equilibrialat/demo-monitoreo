import { createFileRoute, redirect } from "@tanstack/react-router";

// B5/F6 — marco honesto DG: maqueta 100% estática (82%, S/ 11.2M, hitos 2025
// con entidades que no existen en el programa). Demolida; la URL redirige a
// la vista real de indicadores del programa (anual).
export const Route = createFileRoute("/_authenticated/dashboard/direccion/balance")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/direccion/indicadores-programa/anual" });
  },
});
