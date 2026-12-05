import { createFileRoute } from "@tanstack/react-router";
import { FichaBody } from "./dashboard.coordinador-regional.entidad.$entidadId.index";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/entidad/$entidadId/")({
  component: Page,
  head: () => ({ meta: [{ title: "Ficha (lectura) — Coordinación de cadenas · Monitoreo demo" }] }),
});

// ZOOM-61: reutiliza la ficha de solo lectura del CORE (composición vigente/SECO/
// contrapartidas + avance global + resultados + alertas de contrato).
function Page() {
  const { entidadId } = Route.useParams();
  return <FichaBody entidadId={entidadId} />;
}
