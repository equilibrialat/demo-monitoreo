import { createFileRoute } from "@tanstack/react-router";
import { AvanceEntidad } from "@/components/avance-entidad";

export const Route = createFileRoute(
  "/_authenticated/dashboard/coordinador-cadenas/entidad/$entidadId/avance",
)({
  component: Page,
  head: () => ({ meta: [{ title: "Avance (lectura) — Coordinación de cadenas · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return (
    <div className="mx-auto max-w-6xl">
      <AvanceEntidad entidadId={entidadId} />
    </div>
  );
}
