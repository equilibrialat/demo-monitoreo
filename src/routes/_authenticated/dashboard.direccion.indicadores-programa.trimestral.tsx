import { createFileRoute } from "@tanstack/react-router";
import { DireccionIndicadoresProgramaPanel } from "@/components/indicadores-programa/direccion-panel";

export const Route = createFileRoute("/_authenticated/dashboard/direccion/indicadores-programa/trimestral")({
  component: () => <DireccionIndicadoresProgramaPanel tipo_periodo="trimestral" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · trimestral — Monitoreo demo" }] }),
});
