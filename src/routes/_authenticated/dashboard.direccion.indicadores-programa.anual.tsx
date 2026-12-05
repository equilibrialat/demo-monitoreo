import { createFileRoute } from "@tanstack/react-router";
import { DireccionIndicadoresProgramaPanel } from "@/components/indicadores-programa/direccion-panel";

export const Route = createFileRoute("/_authenticated/dashboard/direccion/indicadores-programa/anual")({
  component: () => <DireccionIndicadoresProgramaPanel tipo_periodo="anual" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · anual — Monitoreo demo" }] }),
});
