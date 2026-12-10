import { createFileRoute } from "@tanstack/react-router";
import { TdrBandeja } from "@/components/tdr-bandeja";

// DEMO: Monitoreo es el único peldaño de la aprobación de TDR (las dos modalidades).
export const Route = createFileRoute("/_authenticated/dashboard/mel/tdr")({
  component: Page,
  head: () => ({ meta: [{ title: "Aprobación de TDR · Monitoreo demo" }] }),
});

function Page() {
  return (
    <TdrBandeja
      perfil="responsable_mel"
      titulo="Aprobación de TDR"
      descripcion="Términos de referencia de las entidades que esperan tu revisión."
    />
  );
}
