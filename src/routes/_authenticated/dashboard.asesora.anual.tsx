import { createFileRoute } from "@tanstack/react-router";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/anual")({
  // Se conserva el parámetro `entidad` de enlaces previos (la bandeja no lo usa).
  validateSearch: (s: Record<string, unknown>) => ({
    entidad: typeof s.entidad === "string" && s.entidad ? s.entidad : undefined,
  }),
  component: Comp,
  head: () => ({ meta: [{ title: "No objeción · Anual · Monitoreo" }] }),
});

// FE-C3: cadena anual Mec A (P75): asesora → MEL → Dirección.
function Comp() {
  return (
    <BandejaSemestralAnual
      perfil="asesora_politicas_publicas"
      tipos={["anual"]}
      titulo="No objeción · Informe anual (Mec A)"
      descripcion="Informes anuales de las iniciativas del Mecanismo A que esperan tu no objeción. Al darla, pasan al MEL."
    />
  );
}
