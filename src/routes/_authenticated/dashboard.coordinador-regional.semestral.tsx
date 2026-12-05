import { createFileRoute } from "@tanstack/react-router";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/semestral")({
  component: Page,
  head: () => ({ meta: [{ title: "No objeción · Semestral y anual — Coordinador Regional" }] }),
});

// FE-C3: cadenas semestral y anual Mec B (P75): CORE → cadenas → MEL →
// Dirección. El CORE no tiene ruta anual propia: su bandeja trae los dos.
// (Antes: MecBReportPanel sobre avance_operativo, que la entidad no escribe.)
function Page() {
  return (
    <BandejaSemestralAnual
      perfil="coordinador_regional"
      tipos={["semestral", "anual"]}
      titulo="No objeción · Semestral y anual (Mec B · 1.er nivel)"
      descripcion="Reportes semestrales e informes anuales de tus entidades que esperan tu no objeción. Al darla, pasan a Coordinación de Cadenas de Valor."
    />
  );
}
