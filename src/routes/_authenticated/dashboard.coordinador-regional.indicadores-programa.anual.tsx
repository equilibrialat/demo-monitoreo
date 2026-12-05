import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/indicadores-programa/anual")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="anual" role="regional" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · anual — Coordinador Regional" }] }),
});
