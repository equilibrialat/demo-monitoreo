import { createFileRoute } from "@tanstack/react-router";
import { PresupuestoView } from "./dashboard.entidad.presupuesto";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/entidad/$entidadId/presupuesto")({
  component: Page,
  head: () => ({ meta: [{ title: "Ejecución presupuestal por actividad (lectura) — Monitoreo · Monitoreo demo" }] }),
});

function Page() {
  const { entidadId } = Route.useParams();
  // ASESORA-16NOV filas 73 y 80: título acorde con la pestaña "Ejecución presupuestal por actividad".
  return (
    <PresupuestoView
      entidadId={entidadId}
      canEdit={false}
      titulo="Ejecución presupuestal por actividad"
      subtitulo="Resumen financiero acumulado - desglose por actividad"
    />
  );
}
