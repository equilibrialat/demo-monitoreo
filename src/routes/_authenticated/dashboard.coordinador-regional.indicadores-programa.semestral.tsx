import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/indicadores-programa/semestral")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="semestral" role="regional" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · semestral — Coordinador Regional" }] }),
});
