import { createFileRoute } from "@tanstack/react-router";
import { CadenasEntidadShell } from "@/components/cadenas-entidad-shell";

// Nota 12 (prueba 8-nov): ficha por entidad para el coordinador de cadenas.
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/entidad/$entidadId")({
  component: Layout,
  head: () => ({ meta: [{ title: "Entidad (lectura) — Coordinación de cadenas · Monitoreo demo" }] }),
});

function Layout() {
  const { entidadId } = Route.useParams();
  return <CadenasEntidadShell entidadId={entidadId} />;
}
