import { createFileRoute } from "@tanstack/react-router";
import { TrimestralBandejaRevisor } from "@/components/trimestral-bandeja-revisor";
import { FinancieroTrimestralEstado } from "@/components/financiero-trimestral-estado";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/trimestral")({
  // Se conservan parámetros de enlaces previos (hoy la bandeja no los usa).
  validateSearch: (s: Record<string, unknown>) => ({
    entidad: typeof s.entidad === "string" ? s.entidad : undefined,
    periodo: typeof s.periodo === "string" ? s.periodo : undefined,
  }),
  component: Comp,
  head: () => ({ meta: [{ title: "No objeción · Trimestral técnico 2.° nivel — Modalidad Productiva" }] }),
});

function Comp() {
  // Mec B (REC-03): Coord. de Cadenas es el peldaño FINAL del TÉCNICO y el 2.° del
  // FINANCIERO (que luego pasa a Administración). Reportes/aprobaciones independientes; la
  // bandeja los muestra etiquetados y se aprueban por separado.
  // FE-B3 (P68): el financiero ya no pasa por este perfil; queda en lectura.
  return (
    <div className="space-y-6">
    <TrimestralBandejaRevisor
      perfil="coordinador_cadenas_valor"
      tipos={["trimestral"]}
      titulo="No objeción · Informe trimestral (Mec B · 2.° nivel)"
      descripcion="Informes trimestrales técnicos del Mecanismo B pendientes de tu no objeción (tras el Coordinador Regional); el técnico cierra aquí. El financiero lo valida Administración: abajo ves su estado."
      aprobarLabel="Dar no objeción"
    />
    <FinancieroTrimestralEstado mecanismo="B" />
    </div>
  );
}
