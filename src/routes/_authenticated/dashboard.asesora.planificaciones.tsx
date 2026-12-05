import { createFileRoute, redirect } from "@tanstack/react-router";

// ASESORA-16NOV fila 68: "Planificaciones" pasó a llamarse "Iniciativas" y vive en
// /dashboard/asesora/iniciativas. La URL vieja redirige, para no romper enlaces
// guardados ni avisos que todavía apunten aquí.
export const Route = createFileRoute("/_authenticated/dashboard/asesora/planificaciones")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/asesora/iniciativas" });
  },
});
