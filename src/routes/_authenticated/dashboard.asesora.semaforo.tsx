import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronDown, ChevronRight, Download, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchMecAEntidades, fetchActividadesPorEntidad } from "@/lib/mec-a-shared";
import { toast } from "sonner";
import { hoyLima } from "@/lib/fecha";
import { colorAvance } from "@/lib/semaforo";
import { fetchFinancieroEntidades } from "@/lib/estado-reportes";
import { fetchAvanceFisicoEntidad, pctFisicoDe, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/semaforo")({
  component: Page,
  head: () => ({ meta: [{ title: "Semáforo de iniciativas Mec A" }] }),
});

type Row = {
  id: string;
  nombre: string;
  region: string | null;
  cadena: string | null;
  actividades: number;
  actConMeta: number;
  actConAvance: number;
  pctTec: number | null;
  pptoFin: number;
  ejecFin: number;
  pctFin: number | null;
  semTec: "verde" | "amarillo" | "rojo" | "sd";
  semFin: "verde" | "amarillo" | "rojo" | "sd";
};

const sem = (p: number | null): Row["semTec"] => colorAvance(p) ?? "sd";
const dot = (s: Row["semTec"]) =>
  s === "verde" ? "bg-emerald-500" : s === "amarillo" ? "bg-amber-500" : s === "rojo" ? "bg-red-500" : "bg-muted-foreground";

function Page() {
  const [regionFilter, setRegionFilter] = useState<string>("__all");
  const [entFilter, setEntFilter] = useState<string>("__all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const { data } = useQuery({
    queryKey: ["asesora-semaforo-extended"],
    queryFn: async () => {
      const ents = await fetchMecAEntidades();
      const { actToEnt } = await fetchActividadesPorEntidad(ents.map((e) => e.id));
      // F1B-01: físico acumulado por entidad (v_avance_fisico_entidad, tope 100 por actividad).
      const fis = await fetchAvanceFisicoEntidad(ents.map((e) => e.id));
      // S2 · L2: ejecutado ÷ vigente (total de partidas) por entidad_id desde
      // v_fichas_inicio. Antes: planificado original y cruce por nombre de entidad.
      const fin = await fetchFinancieroEntidades(ents.map((e) => e.id));
      const rows: Row[] = ents.map((e) => {
        const aIds = Object.keys(actToEnt).filter((k) => actToEnt[k] === e.id);
        const fisEnt = fis.get(e.id);
        const actConMeta = Number(fisEnt?.n_actividades_con_meta ?? 0);
        const actConAvance = Number(fisEnt?.n_actividades_con_avance ?? 0);
        const pf = pctFisicoDe(fisEnt);
        const pctTec = pf === null ? null : Math.round(pf);
        const finEnt = fin.get(e.id);
        const pptoFin = finEnt?.vigente ?? 0;
        const ejecFin = finEnt?.ejecutado ?? 0;
        const pctFin = finEnt?.pct === null || finEnt?.pct === undefined ? null : Math.round(finEnt.pct);
        return {
          id: e.id, nombre: e.nombre, region: e.region, cadena: e.cadena_valor,
          actividades: aIds.length, actConMeta, actConAvance, pctTec, pptoFin, ejecFin, pctFin,
          semTec: sem(pctTec), semFin: sem(pctFin),
        };
      });
      return rows;
    },
  });

  const regiones = useMemo(() => Array.from(new Set((data ?? []).map((r) => r.region).filter(Boolean))) as string[], [data]);
  const filtered = useMemo(() => (data ?? []).filter((r) =>
    (regionFilter === "__all" || r.region === regionFilter) &&
    (entFilter === "__all" || r.id === entFilter)
  ), [data, regionFilter, entFilter]);

  const exportCsv = () => {
    const header = ["Iniciativa", "Región", "Cadena", "Actividades", "Act. con meta", "Act. con avance", "% téc. acum.", "Ppto vigente USD", "Ejec. USD", "% fin."];
    const lines = [header.join(";")].concat(filtered.map((r) => [
      `"${r.nombre.replace(/"/g, '""')}"`, r.region ?? "", r.cadena ?? "", r.actividades,
      r.actConMeta, r.actConAvance, r.pctTec ?? "", r.pptoFin.toFixed(2), r.ejecFin.toFixed(2), r.pctFin ?? "",
    ].join(";")));
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `semaforo-iniciativas-meca-${hoyLima()}.csv`;
    a.click(); URL.revokeObjectURL(url);
    toast.success("Análisis comparativo exportado");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Semáforo de iniciativas Mec A</h1>
          <p className="text-sm text-muted-foreground">Avance técnico/físico y financiero por iniciativa.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-48">
            <Select value={regionFilter} onValueChange={setRegionFilter}>
              <SelectTrigger><SelectValue placeholder="Región" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all">Todas las regiones</SelectItem>
                {regiones.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="w-64">
            <Select value={entFilter} onValueChange={setEntFilter}>
              <SelectTrigger><SelectValue placeholder="Iniciativa" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all">Todas las iniciativas</SelectItem>
                {(data ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!filtered.length}>
            <Download className="h-4 w-4 mr-1" />Exportar CSV
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
            Iniciativas · {filtered.length}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2 w-8"></th>
                  <th className="py-2 px-2">Iniciativa</th>
                  <th className="py-2 px-2">Región</th>
                  <th className="py-2 px-2">Actividades</th>
                  <th className="py-2 px-2" title={NOTA_ACUMULADO_FISICO}>Avance técnico/físico acumulado</th>
                  <th className="py-2 px-2">Avance financiero</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <Fragment key={e.id}>
                    <tr className="border-b last:border-0 hover:bg-muted/30">
                      <td className="py-3 px-2">
                        <button onClick={() => setExpanded((p) => ({ ...p, [e.id]: !p[e.id] }))} className="text-muted-foreground hover:text-foreground">
                          {expanded[e.id] ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                      </td>
                      <td className="py-3 px-2 font-medium">{e.nombre}</td>
                      <td className="py-3 px-2 text-muted-foreground">{e.region ?? "—"}</td>
                      <td className="py-3 px-2 tabular-nums">{e.actividades}</td>
                      <td className="py-3 px-2 w-44">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${dot(e.semTec)}`} />
                          <span className="text-xs tabular-nums">{e.pctTec === null ? "s/d" : `${e.pctTec}%`}</span>
                        </div>
                        <Progress value={e.pctTec ?? 0} className="h-1.5 mt-1" />
                      </td>
                      <td className="py-3 px-2 w-44">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${dot(e.semFin)}`} />
                          <span className="text-xs tabular-nums">{e.pctFin === null ? "s/d" : `${e.pctFin}%`}</span>
                        </div>
                        <Progress value={e.pctFin ?? 0} className="h-1.5 mt-1" />
                      </td>
                      <td className="py-3 px-2 text-right">
                        <Button asChild size="sm" variant="ghost">
                          <Link to="/dashboard/asesora/trimestral" search={{ entidad: e.id }}>
                            <ExternalLink className="h-3.5 w-3.5 mr-1" />Profundizar
                          </Link>
                        </Button>
                      </td>
                    </tr>
                    {expanded[e.id] && (
                      <tr className="border-b last:border-0 bg-muted/20">
                        <td></td>
                        <td colSpan={6} className="py-3 px-2">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                            <Metric label="Actividades con meta" value={e.actConMeta.toLocaleString()} />
                            <Metric label="Actividades con avance" value={e.actConAvance.toLocaleString()} />
                            <Metric label="Presupuesto vigente USD" value={`USD ${e.pptoFin.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
                            <Metric label="Ejecución USD" value={`USD ${e.ejecFin.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
                            <Metric label="Cadena de valor" value={e.cadena ?? "—"} />
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {!filtered.length && <tr><td colSpan={7} className="py-8 text-center text-sm text-muted-foreground">Sin iniciativas para los filtros aplicados.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="font-medium tabular-nums">{value}</div>
    </div>
  );
}