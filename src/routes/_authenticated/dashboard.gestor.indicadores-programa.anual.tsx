import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/gestor/indicadores-programa/anual")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="anual" role="mecA" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · anual — Coordinador de Mecanismo A" }] }),
});