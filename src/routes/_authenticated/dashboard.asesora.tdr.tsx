import { createFileRoute } from "@tanstack/react-router";
import { TdrBandeja } from "@/components/tdr-bandeja";

// C4 (prueba 8-nov): ruta propia de la bandeja de TDR de la asesora (antes en su Inicio).
export const Route = createFileRoute("/_authenticated/dashboard/asesora/tdr")({
  component: Page,
  head: () => ({ meta: [{ title: "Aprobación de TDR — Monitoreo · Monitoreo demo" }] }),
});

function Page() {
  return (
    <TdrBandeja
      perfil="asesora_politicas_publicas"
      titulo="Aprobación de TDR · Mec A"
      descripcion="Términos de referencia de las iniciativas del Mecanismo A que esperan tu revisión."
    />
  );
}
