import { createFileRoute } from "@tanstack/react-router";
import { TdrBandeja } from "@/components/tdr-bandeja";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/tdr")({
  component: Page,
  head: () => ({
    meta: [{ title: "Aprobación de TDR · Monitoreo · Monitoreo demo" }],
  }),
});

function Page() {
  return <TdrBandeja perfil="coordinador_regional" />;
}
