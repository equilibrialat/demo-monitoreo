import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { MelPeriodConsolidated } from "@/components/mel-period-consolidated";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";
import { currentYear } from "@/lib/mel-shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MelBreakdownSummary } from "@/components/mel-breakdown-summary";
import { MelMarcoLogicoComparison } from "@/components/mel-marco-logico-comparison";

export const Route = createFileRoute("/_authenticated/dashboard/mel/anual")({
  component: Page,
  head: () => ({ meta: [{ title: "Anual consolidado · Monitoreo" }] }),
});

function Page() {
  const cur = currentYear();
  const y = Number(cur);
  const opts = [y - 2, y - 1, y, y + 1].map(String);
  const [p, setP] = useState(cur);
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <label className="text-sm text-muted-foreground">Año:</label>
        <Select value={p} onValueChange={setP}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>{opts.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {/* FE-C1: MEL ve el anual por estado, en lectura. Ya no aprueba ni observa
          (el panel viejo escribía directo en avance_operativo); la no objeción
          va por el motor en las bandejas de cada peldaño. */}
      {/* FE-C3: el MEL es peldaño de la cadena anual (A y B, antes de Dirección). */}
      <BandejaSemestralAnual
        perfil="responsable_mel"
        tipos={["anual"]}
        titulo="No objeción · Informe anual (MEL)"
        descripcion="Informes anuales que esperan tu no objeción (Mec B tras Cadenas; Mec A tras la Asesora). Al darla, pasan a Dirección."
      />
      <MelPeriodConsolidated
        title="Cierre anual consolidado"
        subtitle="Todas las entidades del programa · estado en el flujo de no objeción"
        periodo={p}
        showEntityDrilldown
        motorTipos={["anual"]}
      />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <MelBreakdownSummary periodo={p} groupBy="mecanismo" titulo="Por mecanismo" />
        <MelBreakdownSummary periodo={p} groupBy="region" titulo="Por región" />
        <MelBreakdownSummary periodo={p} groupBy="cadena_valor" titulo="Por cadena de valor" />
      </div>
      <MelMarcoLogicoComparison anio={p} />
    </div>
  );
}