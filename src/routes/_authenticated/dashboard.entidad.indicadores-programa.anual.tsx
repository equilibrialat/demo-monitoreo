import { createFileRoute } from "@tanstack/react-router";
import { EntidadIndicadoresProgramaPanel } from "@/components/indicadores-programa/entidad-panel";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/indicadores-programa/anual")({
  component: () => <EntidadIndicadoresProgramaPanel tipo_periodo="anual" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · anual · Monitoreo demo" }] }),
});
