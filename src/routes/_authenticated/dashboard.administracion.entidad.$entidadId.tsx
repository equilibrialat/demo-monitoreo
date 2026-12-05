import { createFileRoute } from "@tanstack/react-router";
import { AdministracionEntidadShell } from "@/components/administracion-entidad-shell";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId",
)({
  component: LayoutAdministracionEntidad,
  head: () => ({ meta: [{ title: "Entidad (lectura) — Administración · Monitoreo demo" }] }),
});

// Ruta padre = layout: renderiza el shell (encabezado + pestañas + banner de
// solo lectura) y un <Outlet/> donde se montan las sub-vistas hijas.
function LayoutAdministracionEntidad() {
  const { entidadId } = Route.useParams();
  return <AdministracionEntidadShell entidadId={entidadId} />;
}
