import { createFileRoute } from "@tanstack/react-router";
import { TrimestralBandejaRevisor } from "@/components/trimestral-bandeja-revisor";
import { ConsultaPorEstado } from "@/components/consulta-por-estado";
import { FinancieroTrimestralEstado } from "@/components/financiero-trimestral-estado";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/trimestral")({
  // Se conserva el parámetro `entidad` de enlaces previos (hoy la bandeja no lo usa).
  validateSearch: (s: Record<string, unknown>) => ({
    entidad: typeof s.entidad === "string" && s.entidad ? s.entidad : undefined,
  }),
  component: Comp,
  head: () => ({ meta: [{ title: "No objeción · Trimestral técnico · Monitoreo" }] }),
});

function Comp() {
  // Mec A (REC-03): la Asesora revisa el TÉCNICO (peldaño final) y el FINANCIERO
  // (antes de Administración). Son reportes/aprobaciones independientes; la bandeja los
  // muestra etiquetados y se aprueban por separado.
  // FE-B3 (P68): el financiero ya no pasa por este perfil; queda en lectura.
  return (
    <div className="space-y-6">
    <TrimestralBandejaRevisor
      perfil="asesora_politicas_publicas"
      tipos={["trimestral"]}
      titulo="No objeción · Informe trimestral (Mec A)"
      descripcion="Informes trimestrales técnicos del Mecanismo A pendientes de tu no objeción; el técnico cierra en la Asesora. El financiero lo valida Administración: abajo ves su estado."
      aprobarLabel="Dar no objeción"
    />
    {/* FE-C2: consulta por estado, borradores incluidos, en lectura. */}
    <ConsultaPorEstado tipo="trimestral" mecanismo="A" />
    <FinancieroTrimestralEstado mecanismo="A" />
    </div>
  );
}
