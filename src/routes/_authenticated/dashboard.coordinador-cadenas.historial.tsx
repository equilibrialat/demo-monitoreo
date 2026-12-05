import { createFileRoute } from "@tanstack/react-router";
import { HistorialReportes } from "@/components/historial-reportes";

// S2 · A5 (4-nov-2026): historial desde el motor de no objeción (reporte_cabecera +
// v_reporte_traza), no desde avance_operativo. Alcance: Mec B.
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/historial")({
  component: Page,
  head: () => ({ meta: [{ title: "Historial — Coordinador Cadenas" }] }),
});

function Page() {
  return <HistorialReportes titulo="Historial — Cadenas de valor" descripcion="Reportes de las entidades del Mecanismo B, por periodo, y su recorrido en la cadena de no objeción." mecanismo="B" archivo="historial_cadenas" />;
}
