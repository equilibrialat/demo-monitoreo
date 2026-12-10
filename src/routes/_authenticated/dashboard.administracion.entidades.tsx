import { createFileRoute } from "@tanstack/react-router";
import { AdministracionEntidadesLista } from "@/components/administracion-entidades-lista";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/entidades")({
  component: EntidadesLector,
  head: () => ({ meta: [{ title: "Entidades · Administración · Monitoreo demo" }] }),
});

function EntidadesLector() {
  return (
    <AdministracionEntidadesLista
      destino="conciliacion"
      titulo="Entidades"
      subtitulo="Consulta de solo lectura de la información financiera de cada entidad implementadora."
    />
  );
}
