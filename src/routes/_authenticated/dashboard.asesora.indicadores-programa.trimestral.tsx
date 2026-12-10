import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/indicadores-programa/trimestral")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="trimestral" role="global" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · trimestral · Monitoreo" }] }),
});