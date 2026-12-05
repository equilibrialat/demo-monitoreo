import { createFileRoute } from "@tanstack/react-router";
import { CoordinadorEntidadShell } from "@/components/coordinador-entidad-shell";

export const Route = createFileRoute(
  "/_authenticated/dashboard/coordinador-regional/entidad/$entidadId",
)({
  component: LayoutCoordinadorEntidad,
  head: () => ({ meta: [{ title: "Entidad (lectura) — Coordinación Regional · Monitoreo demo" }] }),
});

// Ruta padre = layout: renderiza el shell (encabezado + pestañas + guard de región)
// y un <Outlet/> donde se montan las sub-vistas hijas (ficha índice, planificación, etc.).
function LayoutCoordinadorEntidad() {
  const { entidadId } = Route.useParams();
  return <CoordinadorEntidadShell entidadId={entidadId} />;
}
