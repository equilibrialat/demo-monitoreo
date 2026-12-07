import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/indicadores-programa/semestral")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="semestral" role="global" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · semestral — Monitoreo" }] }),
});