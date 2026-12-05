import { createFileRoute } from "@tanstack/react-router";
import { PaginaInformes } from "@/components/informes/paginas-informes";
import { INTER_LINKS } from "@/components/informes/estilo";
import { INFORMES_URL } from "@/lib/informes";

// INFORMES-1B-06: pantalla "Informes" compartida por Dirección General, Asesora
// de Políticas Públicas, Coordinador de Cadenas de Valor, Coordinador Regional
// (CORE) y Responsable de Administración. Misma pantalla que la del Responsable
// MEL (/dashboard/mel/informes); el alcance y la función los dan las vistas.
export const Route = createFileRoute("/_authenticated/dashboard/informes/")({
  component: () => <PaginaInformes base={INFORMES_URL} />,
  head: () => ({
    meta: [{ title: "Informes — Monitoreo demo" }],
    links: INTER_LINKS,
  }),
});
