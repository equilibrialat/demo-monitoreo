import { createFileRoute, redirect } from "@tanstack/react-router";

// ZOOM-77: en MEL, Indicadores de Programa quedó solo con vista Anual.
export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/semestral")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/mel/indicadores-programa/anual" });
  },
});
