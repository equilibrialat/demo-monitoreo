import { createFileRoute } from "@tanstack/react-router";
import { PaginaInformeAbierto } from "@/components/informes/paginas-informes";
import { INTER_LINKS } from "@/components/informes/estilo";
import { INFORMES_URL, validarBusquedaInformeAbierto } from "@/lib/informes";

// INFORMES-1B-06: informe abierto para los roles que entran por la ruta
// compartida (la entidad completa en solo lectura, con panel de decisión e
// historial). Pestaña, tipo y periodo van en la URL.
export const Route = createFileRoute("/_authenticated/dashboard/informes/entidad/$entidadId")({
  validateSearch: validarBusquedaInformeAbierto,
  component: Page,
  head: () => ({
    meta: [{ title: "Informe — Monitoreo demo" }],
    links: INTER_LINKS,
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  return (
    <PaginaInformeAbierto base={INFORMES_URL} entidadId={entidadId} busqueda={Route.useSearch()} />
  );
}
