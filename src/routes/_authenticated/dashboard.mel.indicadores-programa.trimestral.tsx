import { createFileRoute, redirect } from "@tanstack/react-router";

// ZOOM-77: en MEL, Indicadores de Programa quedó solo con vista Anual.
// La ruta trimestral se conserva y redirige a la anual para no romper enlaces.
export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/trimestral")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/mel/indicadores-programa/anual" });
  },
});
