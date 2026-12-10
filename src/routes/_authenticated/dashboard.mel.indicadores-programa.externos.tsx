import { createFileRoute } from "@tanstack/react-router";
import { MelExternosPanel } from "@/components/indicadores-programa/mel-externos-panel";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/externos")({
  component: () => <MelExternosPanel />,
  head: () => ({ meta: [{ title: "Indicadores externos · MEL · Monitoreo demo" }] }),
});