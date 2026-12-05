import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KPI } from "@/components/kpi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Building2, AlertCircle, ArrowLeftRight, ClipboardCheck, Eye, ArrowUp, ArrowDown } from "lucide-react";
import { fmtPct } from "@/lib/utils";
import { fetchAvanceFisicoEntidad, pctFisicoDe, hayAvanceFisico, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { semaforoDesdePct, SEMAFORO_LABEL, SEMAFORO_TEXT } from "@/lib/semaforo";
import { fetchEstadosReporte, estadoDe, fetchFinancieroEntidades } from "@/lib/estado-reportes";
import { ultimoTrimestreCerrado, trimestresSelector, etiquetaTrim } from "@/lib/periodo-supervision";
import { fetchPasosPendientesTipos } from "@/lib/no-objecion";
import { usePasosPendientesCount } from "@/lib/reasignaciones-bandeja";
import { AvisoEstados, EstadoReporteBadge, SelectorPeriodo } from "@/components/estado-reporte-badge";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-regional/")({
  component: Page,
  head: () => ({ meta: [{ title: "Panel de Coordinador Regional — Monitoreo demo" }] }),
});

function Page() {
  const { usuario } = useAuth();
  // S2: abre en el último trimestre cerrado (el que se está reportando), con selector.
  const [q, setQ] = useState<string>(() => ultimoTrimestreCerrado());
  const trimestres = useMemo(() => trimestresSelector(), []);
  // ZOOM-79: ordenamiento del listado por avance, con destaque de mayor y menor.
  const [ordenCampo, setOrdenCampo] = useState<"tec" | "fin">("fin");
  const [ordenDir, setOrdenDir] = useState<"desc" | "asc">("asc");

  // REC-22b: la cartera del CORE ya NO se filtra por región. La RLS de `entidades`
  // (puede_ver_entidad → core_entidad) devuelve exactamente las entidades que el
  // admin le asignó — el mismo surface que alimenta sus bandejas. La región queda
  // como etiqueta informativa por entidad, nunca como filtro.
  const { data: entidades } = useQuery({
    queryKey: ["cr-entidades", usuario?.id],
    enabled: !!usuario?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, cadena_valor, region, mecanismo")
        .order("nombre");
      if (error) throw error;
      return data ?? [];
    },
  });

  const entidadIds = (entidades ?? []).map((e) => e.id);

  // F1B-01: % físico acumulado por entidad (v_avance_fisico_entidad), sin corte por trimestre.
  const { data: fisico } = useQuery({
    queryKey: ["cr-fisico", entidadIds.join(",")],
    enabled: entidadIds.length > 0,
    queryFn: () => fetchAvanceFisicoEntidad(entidadIds),
  });

  // S2 · L2: % financiero = ejecutado ÷ vigente (total de partidas) desde v_fichas_inicio.
  const { data: fin } = useQuery({
    queryKey: ["cr-fin", entidadIds.join(",")],
    enabled: entidadIds.length > 0,
    queryFn: () => fetchFinancieroEntidades(entidadIds),
  });

  // S2 · A5: estado del trimestral técnico y financiero desde el motor (reporte_cabecera).
  const { data: estados, error: errEstados, isLoading: cargEstados } = useQuery({
    queryKey: ["cr-estados", q],
    queryFn: () => fetchEstadosReporte(["trimestral", "trimestral_financiero"], q),
  });

  // Reportes que esperan la no objeción del CORE (su peldaño en el motor, cualquier periodo).
  const { data: pasosCore = [] } = useQuery({
    queryKey: ["cr-pasos-core"],
    queryFn: () => fetchPasosPendientesTipos(["mensual", "trimestral", "trimestral_financiero"], "coordinador_regional"),
  });

  const summary = (entidades ?? []).map((e) => {
    const fisEnt = fisico?.get(e.id);
    const pctTec = pctFisicoDe(fisEnt);
    const semTec = semaforoDesdePct(pctTec, { hayAvance: hayAvanceFisico(fisEnt) });
    const finEnt = fin?.get(e.id);
    const pctFin = finEnt?.pct ?? null;
    const semFin = semaforoDesdePct(pctFin, { hayAvance: !!finEnt && finEnt.vigente > 0 });
    const estTec = estadoDe(estados, e.id, "trimestral");
    const estFin = estadoDe(estados, e.id, "trimestral_financiero");
    // Decisión de Luva (29-oct): las Mec A asignadas a un CORE se ven solo en lectura, sin bandeja ni flujo.
    const soloLectura = e.mecanismo === "A";
    return { ...e, pctTec, semTec, pctFin, semFin, estTec, estFin, soloLectura };
  });

  const kEntidades = summary.length;
  const kPendientes = pasosCore.length;
  const kObs = summary.filter((s) => s.estTec === "observado" || s.estFin === "observado").length;

  // ZOOM-79: ranking sobre valores ya calculados (sin nueva query).
  const { rankedRows, idMax, idMin } = useMemo(() => {
    const key = ordenCampo === "tec" ? "pctTec" : "pctFin";
    const conDato = summary.filter((s) => s[key] !== null);
    const idMax = conDato.length ? [...conDato].sort((a, b) => (b[key] as number) - (a[key] as number))[0]?.id : null;
    const idMin = conDato.length ? [...conDato].sort((a, b) => (a[key] as number) - (b[key] as number))[0]?.id : null;
    const rankedRows = [...summary].sort((a, b) => {
      const av = a[key] === null ? -1 : (a[key] as number);
      const bv = b[key] === null ? -1 : (b[key] as number);
      return ordenDir === "asc" ? av - bv : bv - av;
    });
    return { rankedRows, idMax, idMin };
  }, [summary, ordenCampo, ordenDir]);

  // Reasignaciones en el peldaño del CORE (misma vista que su bandeja: v_paso_pendiente).
  const { data: reasPend = 0 } = usePasosPendientesCount("coordinador_regional");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Panel de supervisión</h1>
        <p className="text-sm text-muted-foreground">
          Estado actual de las entidades a tu cargo · {etiquetaTrim(q)}
        </p>
        <div className="mt-2">
          <SelectorPeriodo value={q} opciones={trimestres} etiqueta={etiquetaTrim} onChange={setQ} label="Trimestre" />
        </div>
        <div className="mt-2"><AvisoEstados error={errEstados} cargando={cargEstados} /></div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI icon={<Building2 className="h-4 w-4" />} label="Entidades a cargo" value={kEntidades} sub="Asignadas por administración" />
        <KPI icon={<ClipboardCheck className="h-4 w-4" />} label="Reportes pendientes de revisión" value={kPendientes} sub="En tu bandeja de no objeción" color="text-amber-600" />
        <KPI icon={<AlertCircle className="h-4 w-4" />} label="Con observaciones" value={kObs} sub={`Trimestral ${etiquetaTrim(q)}, esperando corrección`} color="text-red-600" />
        <KPI icon={<ArrowLeftRight className="h-4 w-4" />} label="Reasignaciones en curso" value={reasPend} sub="Requieren tu aprobación" color="text-amber-700" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Estado por entidad · {etiquetaTrim(q)}
          </CardTitle>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Ordenar por:</span>
            <div className="inline-flex rounded-md border border-border overflow-hidden">
              <button
                type="button"
                onClick={() => setOrdenCampo("tec")}
                className={`px-2 py-1 ${ordenCampo === "tec" ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-muted"}`}
              >Técnico/físico</button>
              <button
                type="button"
                onClick={() => setOrdenCampo("fin")}
                className={`px-2 py-1 border-l border-border ${ordenCampo === "fin" ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-muted"}`}
              >Financiero</button>
            </div>
            <button
              type="button"
              onClick={() => setOrdenDir((d) => (d === "asc" ? "desc" : "asc"))}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 hover:bg-muted"
              title={ordenDir === "asc" ? "Menor a mayor" : "Mayor a menor"}
            >
              {ordenDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
              {ordenDir === "asc" ? "Menor primero" : "Mayor primero"}
            </button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Entidad</th>
                  <th className="py-2 px-2" title={NOTA_ACUMULADO_FISICO}>Avance técnico/físico acumulado</th>
                  <th className="py-2 px-2">Avance financiero</th>
                  <th className="py-2 px-2">Trimestral técnico</th>
                  <th className="py-2 px-2">Trimestral financiero</th>
                  <th className="py-2 px-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {rankedRows.map((s) => (
                  <tr key={s.id} className={`border-b last:border-0 hover:bg-muted/30 ${s.id === idMax ? "border-l-4 border-l-emerald-500" : s.id === idMin ? "border-l-4 border-l-red-500" : ""}`}>
                    <td className="py-3 px-2">
                      <div className="font-medium text-foreground flex items-center gap-1.5">
                        {s.nombre}
                        {s.id === idMax && <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">Mayor avance</Badge>}
                        {s.id === idMin && s.id !== idMax && <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">Menor avance</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {s.cadena_valor ?? "—"} · Mec {s.mecanismo}
                        {s.region ? ` · ${s.region}` : ""}
                      </div>
                    </td>
                    <td className="py-3 px-2 w-40">
                      <div className={`text-xs ${SEMAFORO_TEXT[s.semTec]}`}>
                        {s.pctTec !== null ? fmtPct(s.pctTec) : SEMAFORO_LABEL[s.semTec]}
                      </div>
                      <Progress value={s.pctTec ?? 0} className="h-1.5" />
                    </td>
                    <td className="py-3 px-2 w-40">
                      <div className={`text-xs ${SEMAFORO_TEXT[s.semFin]}`}>
                        {s.pctFin !== null ? fmtPct(s.pctFin) : SEMAFORO_LABEL[s.semFin]}
                      </div>
                      <Progress value={s.pctFin ?? 0} className="h-1.5" />
                    </td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={s.estTec} /></td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={s.estFin} /></td>
                    <td className="py-3 px-2 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link to="/dashboard/coordinador-regional/entidad/$entidadId" params={{ entidadId: s.id }}>
                          <Button size="sm" variant="outline" className="gap-1.5"><Eye className="h-3.5 w-3.5" /> Ver</Button>
                        </Link>
                        {s.soloLectura ? (
                          <Badge variant="outline" className="text-[10px]" title="Mec A asignada a tu coordinación: se ve en lectura, sin bandeja ni flujo de no objeción">Solo lectura</Badge>
                        ) : (
                          <Link to="/dashboard/coordinador-regional/trimestral" search={{ entidad: s.id, periodo: undefined }}>
                            <Button size="sm" variant="outline">Revisar</Button>
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {rankedRows.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Aún no tienes entidades asignadas.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
