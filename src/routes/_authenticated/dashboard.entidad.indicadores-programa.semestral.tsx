import { createFileRoute } from "@tanstack/react-router";
import { EntidadIndicadoresProgramaPanel } from "@/components/indicadores-programa/entidad-panel";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/indicadores-programa/semestral")({
  component: () => <EntidadIndicadoresProgramaPanel tipo_periodo="semestral" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · semestral — Monitoreo demo" }] }),
});
