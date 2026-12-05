import { createFileRoute } from "@tanstack/react-router";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";

// FE-C3: cadena anual Mec B (P75): CORE → cadenas → MEL → Dirección.
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/anual")({
  component: () => (
    <BandejaSemestralAnual
      perfil="coordinador_cadenas_valor"
      tipos={["anual"]}
      titulo="No objeción · Informe anual (Mec B · 2.° nivel)"
      descripcion="Informes anuales que esperan tu no objeción (tras el Coordinador Regional). Al darla, pasan al MEL."
    />
  ),
  head: () => ({ meta: [{ title: "No objeción · Anual — Coord. Cadenas Valor" }] }),
});
