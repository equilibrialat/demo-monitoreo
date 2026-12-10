import { createFileRoute } from "@tanstack/react-router";
import { AvanceEntidad } from "@/components/avance-entidad";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId/avance",
)({
  component: Page,
  head: () => ({ meta: [{ title: "Avance (lectura) · Administración · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return (
    <div className="mx-auto max-w-6xl">
      <AvanceEntidad entidadId={entidadId} />
    </div>
  );
}
