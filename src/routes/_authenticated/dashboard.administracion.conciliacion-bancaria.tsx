import { createFileRoute } from "@tanstack/react-router";
import { AdministracionEntidadesLista } from "@/components/administracion-entidades-lista";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/conciliacion-bancaria",
)({
  component: ConciliacionBancariaLector,
  head: () => ({ meta: [{ title: "Conciliación bancaria — Administración · Monitoreo demo" }] }),
});

// Reusa la lista de entidades; al elegir una, aterriza directo en la pestaña
// Conciliación (ruta índice) del shell de solo lectura.
function ConciliacionBancariaLector() {
  return (
    <AdministracionEntidadesLista
      destino="conciliacion"
      titulo="Conciliación bancaria"
      subtitulo="Elige una entidad para ver su conciliación bancaria (Anexo 9.5) en solo lectura."
    />
  );
}
