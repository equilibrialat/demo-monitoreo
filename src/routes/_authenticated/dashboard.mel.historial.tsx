import { createFileRoute } from "@tanstack/react-router";
import { HistorialReportes } from "@/components/historial-reportes";

// S2 · A5 (4-nov-2026): historial desde el motor de no objeción (reporte_cabecera +
// v_reporte_traza), no desde avance_operativo. Alcance: todas las entidades.
export const Route = createFileRoute("/_authenticated/dashboard/mel/historial")({
  component: Page,
  head: () => ({ meta: [{ title: "Historial — Monitoreo" }] }),
});

function Page() {
  return <HistorialReportes titulo="Historial de reportes" descripcion="Reportes de todas las entidades, por periodo, y su recorrido en la cadena de no objeción." archivo="historial_mel" />;
}
