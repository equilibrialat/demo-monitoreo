import { createFileRoute } from "@tanstack/react-router";
import { TrimestralBandejaRevisor } from "@/components/trimestral-bandeja-revisor";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/trimestral")({
  component: Comp,
  head: () => ({ meta: [{ title: "Validación trimestral — Administración" }] }),
});

function Comp() {
  // REC-03 · Hito 2 — Administración (Administración) es el peldaño FINAL de la ruta
  // FINANCIERA del trimestral (Mec A: Asesora → Administración; Mec B: CORE → Coord.
  // Cadenas → Administración). No revisa el técnico. Ve el reporte completo en solo
  // lectura y observa en un bloque único.
  return (
    <TrimestralBandejaRevisor
      perfil="responsable_administracion"
      tipos={["trimestral_financiero"]}
      titulo="Validación trimestral"
      descripcion="Validación financiera final de los informes trimestrales (ambos mecanismos). Ves el informe completo en solo lectura; las observaciones van en un bloque único. Es independiente de la revisión técnica."
      aprobarLabel="Validar"
      modoValidacion
    />
  );
}
