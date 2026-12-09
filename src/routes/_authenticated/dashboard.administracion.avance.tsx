import { createFileRoute } from "@tanstack/react-router";
import { AvancePrograma } from "@/components/avance-programa";

/** DEMO-42: Administración ve el mismo Avance de ejecución del programa que Monitoreo. */
export const Route = createFileRoute("/_authenticated/dashboard/administracion/avance")({
  component: AvancePrograma,
  head: () => ({ meta: [{ title: "Avance de ejecución — Administración · Monitoreo demo" }] }),
});
