import { createFileRoute } from "@tanstack/react-router";
import { PaginaInformes } from "@/components/informes/paginas-informes";
import { INTER_LINKS } from "@/components/informes/estilo";

// INFORMES-1B: entrada única "Informes" del Responsable MEL. Reemplaza el menú
// "Reportes" (Mensual, Trimestral, Semestral, Anual, Historial de reportes).
export const Route = createFileRoute("/_authenticated/dashboard/mel/informes/")({
  component: () => <PaginaInformes base="/dashboard/mel/informes" />,
  head: () => ({
    meta: [{ title: "Informes — Monitoreo · Monitoreo demo" }],
    links: INTER_LINKS,
  }),
});
