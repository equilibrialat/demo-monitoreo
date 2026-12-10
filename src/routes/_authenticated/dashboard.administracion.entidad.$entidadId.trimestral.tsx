import { createFileRoute } from "@tanstack/react-router";
import { TrimestralView } from "./dashboard.entidad.trimestral";

// REC-06b: el aterrizaje al abrir/observar el financiero debe caer en la pestaña
// y el trimestre correctos. La ruta acepta `tab` y `periodo` como search params y
// los reenvía a TrimestralView (initialTab / initialPeriodo). Sin ellos, mantiene
// el comportamiento por defecto (pestaña técnica + trimestre actual).
type TrimestralSearch = { tab?: string; periodo?: string };

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId/trimestral",
)({
  validateSearch: (search: Record<string, unknown>): TrimestralSearch => ({
    tab: typeof search.tab === "string" ? search.tab : undefined,
    periodo: typeof search.periodo === "string" ? search.periodo : undefined,
  }),
  component: Page,
  head: () => ({
    meta: [{ title: "Comprobantes (lectura) · Administración · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  const { tab, periodo } = Route.useSearch();
  return (
    <TrimestralView entidadId={entidadId} canEdit={false} initialTab={tab} initialPeriodo={periodo} />
  );
}
