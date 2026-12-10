import { createFileRoute } from "@tanstack/react-router";
import { MelIndicadoresProgramaPanel } from "@/components/indicadores-programa/mel-panel";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/anual")({
  component: () => <MelIndicadoresProgramaPanel tipo_periodo="anual" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · anual · Monitoreo demo" }] }),
});
