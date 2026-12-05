import { createFileRoute } from "@tanstack/react-router";
import { EntidadIndicadoresProgramaPanel } from "@/components/indicadores-programa/entidad-panel";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/indicadores-programa/trimestral")({
  component: () => <EntidadIndicadoresProgramaPanel tipo_periodo="trimestral" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · trimestral — Monitoreo demo" }] }),
});
