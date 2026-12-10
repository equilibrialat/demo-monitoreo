import { createFileRoute } from "@tanstack/react-router";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";

// FE-D2 (P75): Dirección es el peldaño final (direccion_general) de las
// cadenas semestral y anual de Mec A y Mec B. Da la no objeción final desde
// aquí, con las mismas funciones del motor. (Antes, esta URL redirigía a los
// indicadores del programa: la maqueta estática se había demolido.)
export const Route = createFileRoute("/_authenticated/dashboard/direccion/semestral")({
  component: Page,
  head: () => ({ meta: [{ title: "No objeción final · Semestral y anual · Monitoreo" }] }),
});

function Page() {
  return (
    <BandejaSemestralAnual
      perfil="direccion_general"
      tipos={["semestral", "anual"]}
      titulo="No objeción final · Semestral y anual"
      descripcion="Reportes semestrales e informes anuales (Mec A y Mec B) que llegaron a la última revisión. Con tu no objeción quedan cerrados."
    />
  );
}
