import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/gestor/indicadores-programa/trimestral")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="trimestral" role="mecA" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · trimestral — Coordinador de Mecanismo A" }] }),
});