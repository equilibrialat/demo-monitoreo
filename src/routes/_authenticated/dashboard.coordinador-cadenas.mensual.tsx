import { createFileRoute } from "@tanstack/react-router";
import { MensualBandejaRevisor } from "@/components/mensual-bandeja-revisor";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/mensual")({
  component: Page,
  head: () => ({ meta: [{ title: "No objeción · Mensual — Coord. de Cadenas" }] }),
});

function Page() {
  // Cadena mensual Mec B (REC-01): CORE -> Coord. de Cadenas (peldaño final).
  return (
    <MensualBandejaRevisor
      perfil="coordinador_cadenas_valor"
      titulo="No objeción · Reporte mensual (Mec B)"
      descripcion="No objeción final de los reportes mensuales de las cadenas de valor, ya visados por el coordinador regional."
      aprobarLabel="Dar no objeción"
    />
  );
}
