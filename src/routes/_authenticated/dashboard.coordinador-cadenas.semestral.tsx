import { createFileRoute } from "@tanstack/react-router";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";

// FE-C3: cadena semestral Mec B (P75): CORE → cadenas → MEL → Dirección.
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/semestral")({
  component: () => (
    <BandejaSemestralAnual
      perfil="coordinador_cadenas_valor"
      tipos={["semestral"]}
      titulo="No objeción · Reporte semestral (Mec B · 2.° nivel)"
      descripcion="Reportes semestrales que esperan tu no objeción (tras el Coordinador Regional). Al darla, pasan al MEL."
    />
  ),
  head: () => ({ meta: [{ title: "No objeción · Semestral — Coord. Cadenas Valor" }] }),
});
