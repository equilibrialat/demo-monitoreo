import { createFileRoute } from "@tanstack/react-router";
import { MelImportadorTramas } from "@/components/indicadores-programa/mel-importador-tramas";
import { CicloIndicadores, PuertasRecoger } from "@/components/indicadores-programa/ciclo-indicadores";

// DEMO-54: Cargar trama vuelve al menú de Monitoreo como segunda puerta del paso 2 (Recoger).
export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/tramas")({
  component: () => (
    <div className="space-y-4">
      <div className="mx-auto max-w-5xl space-y-4 px-2 pt-2 sm:px-4 sm:pt-4">
        <CicloIndicadores paso="recoger" />
        <PuertasRecoger activa="tramas" />
        <p className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm text-slate-700">
          La trama es la fuente oficial. Al importarla, el aporte de cada entidad entra con no objeción y las gráficas del
          tablero se actualizan. Para probar, usa los Excel ficticios de la demo (R2.I5 y R2.P5.I2, tercer trimestre).
        </p>
      </div>
      <MelImportadorTramas />
    </div>
  ),
  head: () => ({ meta: [{ title: "Cargar trama · Monitoreo demo" }] }),
});
