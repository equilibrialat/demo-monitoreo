import { createFileRoute } from "@tanstack/react-router";
import { DonanteReporte } from "@/components/indicadores-programa/donante-reporte";

export const Route = createFileRoute("/_authenticated/dashboard/mel/reportes-donante")({
  component: Page,
  head: () => ({ meta: [{ title: "Reportes SECO — Monitoreo" }] }),
});

function Page() {
  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Reportes SECO</h1>
        <p className="text-sm text-muted-foreground">
          Vista consolidada de los indicadores marcados como visibles para SECO, lista para exportar y enviar al
          donante.
        </p>
      </div>
      <DonanteReporte />
    </div>
  );
}
