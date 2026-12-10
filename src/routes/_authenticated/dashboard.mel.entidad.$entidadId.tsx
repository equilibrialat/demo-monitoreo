import { createFileRoute } from "@tanstack/react-router";
import { MelEntidadShell } from "@/components/mel-entidad-shell";

export const Route = createFileRoute("/_authenticated/dashboard/mel/entidad/$entidadId")({
  component: Layout,
  head: () => ({ meta: [{ title: "Entidad (lectura) · Monitoreo · Monitoreo demo" }] }),
});

// Ruta padre = layout: renderiza el shell de solo lectura (encabezado + pestaña
// Planificación) y un <Outlet/> donde se monta la sub-vista.
function Layout() {
  const { entidadId } = Route.useParams();
  return <MelEntidadShell entidadId={entidadId} />;
}
