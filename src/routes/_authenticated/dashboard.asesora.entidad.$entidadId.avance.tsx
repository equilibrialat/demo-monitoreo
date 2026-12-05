import { createFileRoute } from "@tanstack/react-router";
import { AvanceEntidad } from "@/components/avance-entidad";

export const Route = createFileRoute(
  "/_authenticated/dashboard/asesora/entidad/$entidadId/avance",
)({
  component: Page,
  head: () => ({ meta: [{ title: "Avance (lectura) — Asesora · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return (
    <div className="w-full">
      <AvanceEntidad entidadId={entidadId} />
    </div>
  );
}
