import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/indicadores-programa/semestral")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="semestral" role="cadenas" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · semestral — Coordinador de Cadenas" }] }),
});
