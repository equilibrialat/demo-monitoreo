import { createFileRoute } from "@tanstack/react-router";
import { SaldoRemesasEntidadPage } from "./dashboard.entidad.saldo-remesas";

// ML-02 · "Ver como entidad": el estado de desembolsos (Mec B, sin escritura).
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/saldo-remesas",
)({
  component: Page,
});

function Page() {
  return <SaldoRemesasEntidadPage />;
}
