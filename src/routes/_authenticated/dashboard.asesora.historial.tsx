import { createFileRoute } from "@tanstack/react-router";
import { HistorialReportes } from "@/components/historial-reportes";

// S2 · A5 (4-nov-2026): historial desde el motor de no objeción (reporte_cabecera +
// v_reporte_traza), no desde avance_operativo. Alcance: Mec A.
export const Route = createFileRoute("/_authenticated/dashboard/asesora/historial")({
  component: Page,
  head: () => ({ meta: [{ title: "Historial · Monitoreo" }] }),
});

function Page() {
  return <HistorialReportes titulo="Historial de validaciones" descripcion="Reportes de las iniciativas del Mecanismo A, por periodo, y su recorrido en la cadena de no objeción." mecanismo="A" archivo="historial_asesora" />;
}
