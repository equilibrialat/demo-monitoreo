import { createFileRoute } from "@tanstack/react-router";
import { BancosAuxiliarEntidadPage } from "./dashboard.entidad.bancos.auxiliar";

// ML-02 · "Ver como entidad": el auxiliar de bancos (Mec B) en readOnly; la descarga queda.
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/bancos/auxiliar",
)({
  component: Page,
});

function Page() {
  return <BancosAuxiliarEntidadPage />;
}
