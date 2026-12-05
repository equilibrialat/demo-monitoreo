import { createFileRoute } from "@tanstack/react-router";
import { RemesasEntidadPage } from "./dashboard.entidad.remesas";

// ML-02 · "Ver como entidad": las remesas (Mec B) sin registrar, editar ni eliminar.
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/remesas",
)({
  component: Page,
});

function Page() {
  return <RemesasEntidadPage />;
}
