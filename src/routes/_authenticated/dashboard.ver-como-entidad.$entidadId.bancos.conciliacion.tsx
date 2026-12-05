import { createFileRoute } from "@tanstack/react-router";
import { BancosConciliacionEntidadPage } from "./dashboard.entidad.bancos.conciliacion";

// ML-02 · "Ver como entidad": la conciliación bancaria y los pendientes al cierre (Mec B), solo ver.
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/bancos/conciliacion",
)({
  component: Page,
});

function Page() {
  return <BancosConciliacionEntidadPage />;
}
