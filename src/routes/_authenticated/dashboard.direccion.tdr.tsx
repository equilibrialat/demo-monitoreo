import { createFileRoute } from "@tanstack/react-router";
import { TdrBandeja } from "@/components/tdr-bandeja";

// Dirección General se renderiza dentro de DireccionGeneralLayout (dg-layout.tsx),
// que lo aplica _authenticated/route.tsx por perfil. Acá no hay nada especial que
// hacer: es una ruta más de dashboard.direccion.*.
export const Route = createFileRoute("/_authenticated/dashboard/direccion/tdr")({
  component: Page,
  head: () => ({ meta: [{ title: "Aprobación de TDR · Dirección General · Monitoreo demo" }] }),
});

function Page() {
  return <TdrBandeja perfil="direccion_general" />;
}
