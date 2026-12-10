import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { currentSemester } from "@/lib/mel-shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { MelSemestralConsolidado } from "@/components/mel-semestral-consolidado";
import { BandejaSemestralAnual } from "@/components/bandeja-semestral-anual";

export const Route = createFileRoute("/_authenticated/dashboard/mel/semestral")({
  component: Page,
  head: () => ({ meta: [{ title: "Semestral consolidado · Monitoreo" }] }),
});

/**
 * ZOOM-72 — El semestral del MEL, construido sobre el dato real: el reporte
 * semestral de las entidades vive en avance_indicador (matriz de indicadores,
 * periodo "YYYY-Sn"). Los bloques anteriores (MelPeriodConsolidated,
 * MelBreakdownSummary y la bandeja MelAprobacionPanel) leían avance_operativo
 * con periodo semestral, que no existe: salían vacíos siempre. La bandeja de
 * aprobación de 2do nivel del semestral queda pendiente de definir el flujo
 * de validación sobre avance_indicador (ver reporte de sesión).
 */
function Page() {
  const cur = currentSemester();
  const year = Number(cur.split("-")[0]);
  const opts = [year - 1, year].flatMap((y) => ["S1", "S2"].map((s) => `${y}-${s}`));
  const [p, setP] = useState(cur);
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Consolidación semestral</h1>
          <p className="text-sm text-muted-foreground">
            Reporte semestral técnico (matriz de indicadores) de todas las entidades del programa.
          </p>
        </div>
        <Badge variant="outline" className="bg-acompana-claro text-acompana">{p}</Badge>
      </div>
      <div className="flex items-center gap-2">
        <label className="text-sm text-muted-foreground">Semestre:</label>
        <Select value={p} onValueChange={setP}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{opts.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {/* FE-C3: el MEL es peldaño de la cadena semestral (A y B, antes de
          Dirección): visa u observa por el motor. */}
      <BandejaSemestralAnual
        perfil="responsable_mel"
        tipos={["semestral"]}
        titulo="No objeción · Reporte semestral (MEL)"
        descripcion="Reportes semestrales que esperan tu no objeción (Mec B tras Cadenas; Mec A tras la Asesora). Al darla, pasan a Dirección."
      />
      <MelSemestralConsolidado periodo={p} />
    </div>
  );
}
