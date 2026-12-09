import { createFileRoute } from "@tanstack/react-router";
import { AvancePrograma } from "@/components/avance-programa";

export const Route = createFileRoute("/_authenticated/dashboard/mel/avance")({
  component: AvancePrograma,
  // ZOOM-53: se acepta ?mec= desde los enlaces antiguos; la vista nueva abre en
  // "Programa" y se filtra con sus propios chips.
  validateSearch: (search: Record<string, unknown>): { mec?: "A" | "B" } => {
    const m = search.mec;
    return m === "A" || m === "B" ? { mec: m } : {};
  },
  head: () => ({ meta: [{ title: "Avance de ejecución — Monitoreo · Monitoreo demo" }] }),
});
