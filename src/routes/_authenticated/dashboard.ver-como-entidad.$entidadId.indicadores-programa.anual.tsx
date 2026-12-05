import { createFileRoute } from "@tanstack/react-router";
import { EntidadIndicadoresProgramaPanel } from "@/components/indicadores-programa/entidad-panel";

// ML-02 · "Ver como entidad": indicadores de programa · anual (panel sin escritura).
// La entidad y el modo lectura salen del contexto del layout (useEntidadActiva).
export const Route = createFileRoute(
  "/_authenticated/dashboard/ver-como-entidad/$entidadId/indicadores-programa/anual",
)({
  component: Page,
});

function Page() {
  return <EntidadIndicadoresProgramaPanel tipo_periodo="anual" />;
}
