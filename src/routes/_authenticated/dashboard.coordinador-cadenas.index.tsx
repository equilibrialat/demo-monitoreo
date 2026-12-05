import { useCoreEntidad } from "@/lib/core-entidad";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KPI } from "@/components/kpi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Building2, AlertCircle, ClipboardCheck, ArrowUp, ArrowDown } from "lucide-react";
import { fmtPct } from "@/lib/utils";
import { fetchAvanceFisicoEntidad, pctFisicoDe, hayAvanceFisico, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { semaforoDesdePct, promedioPct, SEMAFORO_LABEL, SEMAFORO_TEXT, UMBRALES_SEMAFORO } from "@/lib/semaforo";
import { fetchEstadosReporte, estadoDe, fetchFinancieroEntidades } from "@/lib/estado-reportes";
import { ultimoTrimestreCerrado, trimestresSelector, etiquetaTrim } from "@/lib/periodo-supervision";
import { fetchPasosPendientesTipos } from "@/lib/no-objecion";
import { AvisoEstados, EstadoReporteBadge, SelectorPeriodo } from "@/components/estado-reporte-badge";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/")({
  component: Page,
  head: () => ({ meta: [{ title: "Panel — Coordinador de Cadenas de Valor (Mec B)" }] }),
});

function Page() {
  // S2: abre en el último trimestre cerrado (el que se está reportando), con selector.
  const [q, setQ] = useState<string>(() => ultimoTrimestreCerrado());
  const trimestres = useMemo(() => trimestresSelector(), []);
  // ZOOM-79: ranking por avance con destaque de mayor / menor.
  const [ordenCampo, setOrdenCampo] = useState<"tec" | "fin">("fin");
  const [ordenDir, setOrdenDir] = useState<"desc" | "asc">("asc");

  const { data: entidades } = useQuery({
    queryKey: ["cc-entidades"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, cadena_valor, region, mecanismo, estado")
        .eq("mecanismo", "B")
        .order("region");
      if (error) throw error;
      return data ?? [];
    },
  });

  const entIds = (entidades ?? []).map((e) => e.id);

  // S2 · L2: % financiero = ejecutado ÷ vigente (total de partidas) desde v_fichas_inicio.
  const { data: fin } = useQuery({
    queryKey: ["cc-fin", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: () => fetchFinancieroEntidades(entIds),
  });

  // S2 · A5: estado del trimestral técnico y financiero desde el motor (reporte_cabecera).
  const { data: estados, error: errEstados, isLoading: cargEstados } = useQuery({
    queryKey: ["cc-estados", q],
    queryFn: () => fetchEstadosReporte(["trimestral", "trimestral_financiero"], q),
  });

  // Pendientes de 2.° nivel = pasos del motor en el peldaño de cadenas (ya pasaron por el CORE).
  const { data: pasosCadenas = [] } = useQuery({
    queryKey: ["cc-pasos-cadenas"],
    queryFn: () => fetchPasosPendientesTipos(["mensual", "trimestral", "trimestral_financiero"], "coordinador_cadenas_valor"),
  });

  // F1B-01: % físico acumulado por entidad (v_avance_fisico_entidad), sin corte por trimestre.
  const { data: fisico } = useQuery({
    queryKey: ["cc-fisico", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: () => fetchAvanceFisicoEntidad(entIds),
  });

  // REC-10: la "Autorización de desembolsos" quedó fuera del alcance de la
  // reconexión y su pantalla se ocultó, así que el KPI "Desembolsos por
  // autorizar" (y su consulta) se retiran para no dejar un camino muerto.

  const coreQ = useCoreEntidad();
  const summary = (entidades ?? []).map((e) => {
    const finEnt = fin?.get(e.id);
    const pctFin = finEnt?.pct ?? null;
    const semFin = semaforoDesdePct(pctFin, { hayAvance: !!finEnt && finEnt.vigente > 0 });
    const fisEnt = fisico?.get(e.id);
    const pctTec = pctFisicoDe(fisEnt);
    const semTec = semaforoDesdePct(pctTec, { hayAvance: hayAvanceFisico(fisEnt) });
    const pendNivel2 = pasosCadenas.filter((p) => p.entidad_id === e.id).length;
    const estTec = estadoDe(estados, e.id, "trimestral");
    const estFin = estadoDe(estados, e.id, "trimestral_financiero");
    return { ...e, pctTec, semTec, pctFin, semFin, pendNivel2, estTec, estFin };
  });

  // FE-C5: se agrupa por CORE (core_entidad, legible para cadenas desde P74).
  // Si no hay asignaciones legibles, se agrupa por región como antes.
  const hayCores = (coreQ.data?.cores.length ?? 0) > 0;
  // Nota 25 (prueba 8-nov): una tarjeta por CORE, con sus entidades por nombre.
  // Si una entidad tiene dos CORE, aparece en las dos tarjetas (sin grupos combinados).
  const regionsMap: Record<string, typeof summary> = {};
  summary.forEach((s) => {
    const grupos = hayCores
      ? (() => {
          const ids = coreQ.data?.coresDeEntidad.get(s.id) ?? [];
          return ids.length
            ? ids.map((id) => coreQ.data?.cores.find((c) => c.usuarioId === id)?.nombre ?? "CORE")
            : ["Sin CORE asignado"];
        })()
      : [s.region ?? "—"];
    for (const r of grupos) {
      if (!regionsMap[r]) regionsMap[r] = [];
      regionsMap[r].push(s);
    }
  });

  const kEnt = summary.length;
  // F1/E0-4: solo entidades CON dato pueden estar en alerta; sin dato = neutro.
  const kAlert = summary.filter((s) => s.semFin === "rojo").length;
  const kPendN2 = pasosCadenas.length;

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Panel de supervisión — Mec. B</h1>
        <p className="text-sm text-muted-foreground">Panorama de las entidades del Mecanismo B · {etiquetaTrim(q)}</p>
        <div className="mt-2">
          <SelectorPeriodo value={q} opciones={trimestres} etiqueta={etiquetaTrim} onChange={setQ} label="Trimestre" />
        </div>
        <div className="mt-2"><AvisoEstados error={errEstados} cargando={cargEstados} /></div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <KPI icon={<Building2 className="h-4 w-4" />} label="Entidades activas Mec. B" value={kEnt} sub={`${Object.keys(regionsMap).length} ${hayCores ? "CORE" : "regiones"}`} />
        <KPI icon={<ClipboardCheck className="h-4 w-4" />} label="Pendientes de 2.° nivel" value={kPendN2} sub="Con no objeción del CORE, en tu bandeja" color="text-amber-600" />
        <KPI icon={<AlertCircle className="h-4 w-4" />} label="Entidades en alerta" value={kAlert} sub={`Ejecución < ${UMBRALES_SEMAFORO.amarillo} %`} color="text-red-600" />
      </div>

      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">{hayCores ? "Resumen por CORE" : "Resumen por región"}</div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {Object.entries(regionsMap).sort(([a], [b]) => a.localeCompare(b, "es")).map(([region, ents]) => {
            const avgFin = promedioPct(ents.map((e) => e.pctFin));
            const avgTec = promedioPct(ents.map((e) => e.pctTec));
            const pend = ents.reduce((a, e) => a + e.pendNivel2, 0);
            const alerts = ents.filter((e) => e.semFin === "rojo").length;
            return (
              <Card key={region}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="text-sm">{region}</CardTitle>
                      <p className="text-xs text-muted-foreground mt-1">{ents.length} {ents.length === 1 ? "entidad" : "entidades"}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">{ents.map((e) => e.nombre).join(" · ")}</p>
                    </div>
                    {pend > 0 ? <Badge variant="outline" className="bg-amber-100 text-amber-800">{pend} pendiente{pend>1?"s":""}</Badge> : <Badge variant="outline" className="bg-emerald-100 text-emerald-800">Al día</Badge>}
                  </div>
                </CardHeader>
                <CardContent className="space-y-1 text-xs">
                  <Row k="Avance financiero promedio" v={avgFin !== null ? fmtPct(avgFin) : "sin avance aún"} color={SEMAFORO_TEXT[semaforoDesdePct(avgFin, { hayAvance: avgFin !== null })]} />
                  <Row k="Avance técnico/físico promedio" v={avgTec !== null ? fmtPct(avgTec) : "sin avance aún"} color={SEMAFORO_TEXT[semaforoDesdePct(avgTec, { hayAvance: avgTec !== null })]} />
                  <Row k="Entidades en alerta" v={alerts ? `${alerts}` : "Ninguna"} color={alerts?"text-red-600":""} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Estado por entidad · {etiquetaTrim(q)}</CardTitle>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Ordenar por:</span>
            <div className="inline-flex rounded-md border border-border overflow-hidden">
              <button type="button" onClick={() => setOrdenCampo("tec")} className={`px-2 py-1 ${ordenCampo === "tec" ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-muted"}`}>Técnico/físico</button>
              <button type="button" onClick={() => setOrdenCampo("fin")} className={`px-2 py-1 border-l border-border ${ordenCampo === "fin" ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-muted"}`}>Financiero</button>
            </div>
            <button type="button" onClick={() => setOrdenDir((d) => (d === "asc" ? "desc" : "asc"))} className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 hover:bg-muted" title={ordenDir === "asc" ? "Menor a mayor" : "Mayor a menor"}>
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
                  <th className="py-2 px-2">Región</th>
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
                      <div className="font-medium flex items-center gap-1.5">
                        {/* Nota 12 (prueba 8-nov): entra a la ficha de la entidad (avance, mensual, trimestral). */}
                        <Link
                          to="/dashboard/coordinador-cadenas/entidad/$entidadId/avance"
                          params={{ entidadId: s.id }}
                          className="underline-offset-2 hover:underline"
                        >
                          {s.nombre}
                        </Link>
                        {s.id === idMax && <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">Mayor avance</Badge>}
                        {s.id === idMin && s.id !== idMax && <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">Menor avance</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">{s.cadena_valor ?? "—"}</div>
                    </td>
                    <td className="py-3 px-2 text-xs">{s.region ?? "—"}</td>
                    <td className="py-3 px-2 w-40"><div className={`text-xs ${SEMAFORO_TEXT[s.semTec]}`}>{s.pctTec !== null ? fmtPct(s.pctTec) : SEMAFORO_LABEL[s.semTec]}</div><Progress value={s.pctTec ?? 0} className="h-1.5" /></td>
                    <td className="py-3 px-2 w-40"><div className={`text-xs ${SEMAFORO_TEXT[s.semFin]}`}>{s.pctFin !== null ? fmtPct(s.pctFin) : SEMAFORO_LABEL[s.semFin]}</div><Progress value={s.pctFin ?? 0} className="h-1.5" /></td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={s.estTec} /></td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={s.estFin} /></td>
                    <td className="py-3 px-2 text-right">
                      <Link to="/dashboard/coordinador-cadenas/trimestral" search={{ entidad: s.id, periodo: undefined }}>
                        <Button size="sm" variant="outline">Revisar</Button>
                      </Link>
                    </td>
                  </tr>
                ))}
                {rankedRows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No hay entidades del Mecanismo B.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div className="flex justify-between py-0.5">
      <span className="text-muted-foreground">{k}</span>
      <span className={`font-medium ${color ?? ""}`}>{v}</span>
    </div>
  );
}