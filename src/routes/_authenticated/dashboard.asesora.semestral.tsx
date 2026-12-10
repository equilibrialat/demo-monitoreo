import { createFileRoute } from "@tanstack/react-router";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/semestral")({
  // Se conserva el parámetro `entidad` de enlaces previos (la bandeja no lo usa).
  validateSearch: (s: Record<string, unknown>) => ({
    entidad: typeof s.entidad === "string" && s.entidad ? s.entidad : undefined,
  }),
  component: Comp,
  head: () => ({ meta: [{ title: "No objeción · Semestral · Monitoreo" }] }),
});

// FE-C3: cadena semestral Mec A (P75): asesora → MEL → Dirección.
function Comp() {
  return (
    <BandejaSemestralAnual
      perfil="asesora_politicas_publicas"
      tipos={["semestral"]}
      titulo="No objeción · Reporte semestral (Mec A)"
      descripcion="Reportes semestrales de las iniciativas del Mecanismo A que esperan tu no objeción. Al darla, pasan al MEL."
    />
  );
}
