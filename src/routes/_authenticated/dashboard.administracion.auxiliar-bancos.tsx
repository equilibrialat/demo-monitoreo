import { createFileRoute } from "@tanstack/react-router";
import { AdministracionEntidadesLista } from "@/components/administracion-entidades-lista";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/auxiliar-bancos",
)({
  component: AuxiliarBancosLector,
  head: () => ({ meta: [{ title: "Auxiliar de bancos — Administración · Monitoreo demo" }] }),
});

// Reusa la lista de entidades; al elegir una, aterriza directo en la pestaña
// Auxiliar de bancos del shell de solo lectura.
function AuxiliarBancosLector() {
  return (
    <AdministracionEntidadesLista
      destino="bancos"
      titulo="Auxiliar de bancos"
      subtitulo="Elige una entidad para ver su auxiliar de bancos (Anexo 9.4) en solo lectura."
    />
  );
}
