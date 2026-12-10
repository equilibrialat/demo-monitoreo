import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FichaBody } from "./dashboard.coordinador-regional.entidad.$entidadId.index";
import { AvanceTrimestralBarras } from "@/components/avance-trimestral-barras";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/entidad/$entidadId/")({
  component: Page,
  head: () => ({ meta: [{ title: "Resumen ejecutivo (lectura) · Monitoreo · Monitoreo demo" }] }),
});

// ASESORA-16NOV fila 69: el PDF es la impresión del navegador (mismo patrón que
// Uso de la plataforma, sin librerías nuevas). Este CSS solo existe mientras la
// vista está montada: oculta el menú, la barra superior y los controles.
const CSS_IMPRESION = `
@media print {
  @page { size: A4 portrait; margin: 12mm; }
  html, body { background: #fff !important; }
  .peer[data-variant], header.sticky, [data-radix-popper-content-wrapper], [role="dialog"] { display: none !important; }
  main { overflow: visible !important; padding: 0 !important; margin: 0 !important; }
  .min-h-screen, .min-h-svh { min-height: 0 !important; }
  .resumen-print * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}`;

// ZOOM-61: reutiliza la ficha de solo lectura del CORE (composición vigente/SECO/
// contrapartidas + avance global + resultados + alertas de contrato).
// ASESORA-16NOV fila 69: encima del pie, los gráficos de barras por trimestre
// (físico y financiero) y la descarga en PDF de toda la vista.
function Page() {
  const { entidadId } = Route.useParams();
  return (
    <div className="resumen-print space-y-4">
      <style>{CSS_IMPRESION}</style>
      <div className="flex justify-end print:hidden">
        <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
          <Download className="h-4 w-4" /> Descargar PDF
        </Button>
      </div>
      <AvanceTrimestralBarras entidadId={entidadId} />
      <FichaBody entidadId={entidadId} />
    </div>
  );
}
