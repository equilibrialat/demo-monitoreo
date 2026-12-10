import { createFileRoute } from "@tanstack/react-router";
import { DireccionIndicadoresProgramaPanel } from "@/components/indicadores-programa/direccion-panel";

export const Route = createFileRoute("/_authenticated/dashboard/direccion/indicadores-programa/semestral")({
  component: () => <DireccionIndicadoresProgramaPanel tipo_periodo="semestral" />,
  head: () => ({ meta: [{ title: "Indicadores de Programa · semestral · Monitoreo demo" }] }),
});
