import { createFileRoute } from "@tanstack/react-router";
import { TdrBandeja } from "@/components/tdr-bandeja";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/tdr")({
  component: Page,
  head: () => ({ meta: [{ title: "Aprobación de TDR — Cadenas de Valor · Monitoreo demo" }] }),
});

function Page() {
  return <TdrBandeja perfil="coordinador_cadenas_valor" />;
}
