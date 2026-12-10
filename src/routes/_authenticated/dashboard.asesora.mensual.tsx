import { createFileRoute } from "@tanstack/react-router";
import { MensualBandejaRevisor } from "@/components/mensual-bandeja-revisor";
import { ConsultaPorEstado } from "@/components/consulta-por-estado";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/mensual")({
  // Se conserva el parámetro `entidad` de enlaces previos (hoy la bandeja no lo usa).
  validateSearch: (s: Record<string, unknown>) => ({
    entidad: typeof s.entidad === "string" && s.entidad ? s.entidad : undefined,
  }),
  component: Comp,
  head: () => ({ meta: [{ title: "Reporte mensual · Monitoreo" }] }),
});

function Comp() {
  // Cadena mensual Mec A (REC-01): Asesora es el único peldaño (final).
  return (
    <div className="space-y-8">
    {/* ASESORA-16NOV filas 86 a 97. La asesora sigue siendo el último peldaño (fila 95). */}
    <MensualBandejaRevisor
      perfil="asesora_politicas_publicas"
      titulo="Reporte mensual (Mec A)"
      aprobarLabel="Dar no objeción"
      modoAsesora
    />
    {/* FE-C2: consulta por estado, borradores incluidos, en lectura. Filas 98 a 103. */}
    <ConsultaPorEstado tipo="mensual" mecanismo="A" modoAsesora />
    </div>
  );
}
