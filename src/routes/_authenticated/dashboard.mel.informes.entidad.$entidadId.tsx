import { createFileRoute } from "@tanstack/react-router";
import { PaginaInformeAbierto } from "@/components/informes/paginas-informes";
import { INTER_LINKS } from "@/components/informes/estilo";
import { validarBusquedaInformeAbierto } from "@/lib/informes";

// INFORMES-1B: informe abierto del Responsable MEL (la entidad completa en solo
// lectura, con panel de validación e historial). Pestaña, tipo y periodo van en la URL.
export const Route = createFileRoute("/_authenticated/dashboard/mel/informes/entidad/$entidadId")({
  validateSearch: validarBusquedaInformeAbierto,
  component: Page,
  head: () => ({
    meta: [{ title: "Informe · Monitoreo · Monitoreo demo" }],
    links: INTER_LINKS,
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return (
    <PaginaInformeAbierto
      base="/dashboard/mel/informes"
      entidadId={entidadId}
      busqueda={Route.useSearch()}
    />
  );
}
