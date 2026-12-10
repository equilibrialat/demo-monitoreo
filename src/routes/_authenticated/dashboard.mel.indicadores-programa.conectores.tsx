import { createFileRoute } from "@tanstack/react-router";
import { MelConectoresPage } from "@/components/indicadores-programa/mel-conectores-page";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/conectores")({
  component: () => <MelConectoresPage />,
  head: () => ({ meta: [{ title: "Conectores · MEL · Monitoreo demo" }] }),
});