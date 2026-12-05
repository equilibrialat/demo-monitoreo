import { createFileRoute } from "@tanstack/react-router";
import { MelImportadorTramas } from "@/components/indicadores-programa/mel-importador-tramas";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/tramas")({
  component: () => <MelImportadorTramas />,
  head: () => ({ meta: [{ title: "Cargar trama · MEL — Monitoreo demo" }] }),
});
