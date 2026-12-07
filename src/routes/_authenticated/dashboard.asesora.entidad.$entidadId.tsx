import { createFileRoute } from "@tanstack/react-router";
import { AsesoraEntidadShell } from "@/components/asesora-entidad-shell";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/entidad/$entidadId")({
  component: Layout,
  head: () => ({ meta: [{ title: "Entidad (lectura) — Monitoreo · Monitoreo demo" }] }),
});

function Layout() {
  const { entidadId } = Route.useParams();
  return <AsesoraEntidadShell entidadId={entidadId} />;
}
