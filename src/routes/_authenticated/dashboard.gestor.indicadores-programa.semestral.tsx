import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorIndicadoresProgramaPanel } from "@/components/indicadores-programa/coordinador-panel";

export const Route = createFileRoute("/_authenticated/dashboard/gestor/indicadores-programa/semestral")({
  component: () => <CoordinadorIndicadoresProgramaPanel tipo_periodo="semestral" role="mecA" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · semestral — Coordinador de Mecanismo A" }] }),
});