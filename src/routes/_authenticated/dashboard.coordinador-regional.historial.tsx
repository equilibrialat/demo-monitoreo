import { createFileRoute } from "@tanstack/react-router";
import { HistorialReportes } from "@/components/historial-reportes";

// S2 · A5 (4-nov-2026): historial desde el motor de no objeción (reporte_cabecera +
// v_reporte_traza), no desde avance_operativo. Alcance: las entidades asignadas al CORE (RLS por core_entidad), ya no por región.
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/historial")({
  component: Page,
  head: () => ({ meta: [{ title: "Historial — Coordinador Regional" }] }),
});

function Page() {
  return <HistorialReportes titulo="Historial" descripcion="Reportes de las entidades asignadas a tu coordinación, por periodo, y su recorrido en la cadena de no objeción." archivo="historial_core" />;
}
