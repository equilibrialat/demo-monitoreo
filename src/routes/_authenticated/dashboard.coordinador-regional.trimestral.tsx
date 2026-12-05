import { createFileRoute } from "@tanstack/react-router";
import { TrimestralBandejaRevisor } from "@/components/trimestral-bandeja-revisor";
import { ConsultaPorEstado } from "@/components/consulta-por-estado";
import { FinancieroTrimestralEstado } from "@/components/financiero-trimestral-estado";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/trimestral")({
  // Se conservan parámetros de enlaces previos (hoy la bandeja no los usa).
  validateSearch: (s: Record<string, unknown>) => ({
    entidad: typeof s.entidad === "string" ? s.entidad : undefined,
    periodo: typeof s.periodo === "string" ? s.periodo : undefined,
  }),
  component: Comp,
  head: () => ({ meta: [{ title: "No objeción · Trimestral técnico — Coordinador Regional" }] }),
});

function Comp() {
  // Mec B (REC-03): CORE es el 1.er peldaño del TÉCNICO y del FINANCIERO. Son
  // reportes/aprobaciones independientes; al dar no objeción, cada uno pasa al
  // Coordinador de Cadenas de Valor por su propia ruta.
  // FE-B3 (P68): el financiero ya no pasa por este perfil; queda en lectura.
  return (
    <div className="space-y-6">
    <TrimestralBandejaRevisor
      perfil="coordinador_regional"
      tipos={["trimestral"]}
      titulo="No objeción · Informe trimestral (Mec B · 1.er nivel)"
      descripcion="Informes trimestrales técnicos del Mecanismo B pendientes de tu primera revisión; al dar no objeción pasan al Coordinador de Cadenas de Valor. El financiero lo valida Administración: abajo ves su estado."
      aprobarLabel="Dar no objeción"
    />
    {/* FE-C2: consulta por estado, borradores incluidos, en lectura. */}
    <ConsultaPorEstado tipo="trimestral" mecanismo="B" />
    <FinancieroTrimestralEstado mecanismo="B" />
    </div>
  );
}
