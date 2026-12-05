import { AvisoReasignacionesMel } from "@/components/aviso-reasignaciones-mel";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KPI } from "@/components/kpi";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Building2, Activity, Wallet, AlertTriangle, Calendar, ArrowRight } from "lucide-react";
import { fetchAllEntidades } from "@/lib/mel-shared";
import { fetchEstadosReporte, estadoDe, fueEnviado, fetchFinancieroEntidades } from "@/lib/estado-reportes";
import { ultimoTrimestreCerrado, mesAnterior, trimestresSelector, mesesSelector, etiquetaTrim, etiquetaMes } from "@/lib/periodo-supervision";
import { ESTADO_LABEL } from "@/lib/reporte-shared";
import { AvisoEstados, EstadoReporteBadge, SelectorPeriodo } from "@/components/estado-reporte-badge";
import { fmtPct } from "@/lib/utils";
import { fetchAvanceFisicoEntidad, pctFisicoDe, hayAvanceFisico, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { LeyendaAvanceFisico } from "@/components/leyenda-avance-fisico";
import { semaforoDesdePct, promedioPct, SEMAFORO_LABEL, SEMAFORO_TEXT } from "@/lib/semaforo";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ExportButton } from "@/components/export-button";
import { todayStamp } from "@/lib/export";
import { IndicadoresProgramaKpiCard } from "@/components/indicadores-programa/kpi-card";

export const Route = createFileRoute("/_authenticated/dashboard/mel/")({
  component: Page,
  head: () => ({ meta: [{ title: "Panel MEL — SeCompetitivo" }] }),
});

function Page() {
  // S2: abre en el último trimestre cerrado y en el mes anterior (los que se están reportando), con selector.
  const [q, setQ] = useState<string>(() => ultimoTrimestreCerrado());
  const [m, setM] = useState<string>(() => mesAnterior());
  const trimestres = useMemo(() => trimestresSelector(), []);
  const meses = useMemo(() => mesesSelector(), []);
  const [mecF, setMecF] = useState<"all" | "A" | "B">("all");
  const [regF, setRegF] = useState<string>("__all");
  const [cadF, setCadF] = useState<string>("__all");

  const { data: entidades = [] } = useQuery({ queryKey: ["mel-ents"], queryFn: fetchAllEntidades });
  const entIds = entidades.map((e) => e.id);

  // S2 · L2: % financiero = ejecutado ÷ vigente (total de partidas) desde v_fichas_inicio.
  const { data: fin } = useQuery({
    queryKey: ["mel-fin", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: () => fetchFinancieroEntidades(entIds),
  });

  // S2 · A5: estados desde el motor (reporte_cabecera), no desde avance_operativo.
  const { data: estQ, error: errQ, isLoading: cargQ } = useQuery({
    queryKey: ["mel-estados-q", q],
    queryFn: () => fetchEstadosReporte(["trimestral", "trimestral_financiero"], q),
  });
  const { data: estM, error: errM, isLoading: cargM } = useQuery({
    queryKey: ["mel-estados-m", m],
    queryFn: () => fetchEstadosReporte(["mensual"], m),
  });

  // F1B-01: % físico acumulado por entidad (v_avance_fisico_entidad), sin corte por trimestre.
  const { data: fisico } = useQuery({
    queryKey: ["mel-fisico", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: () => fetchAvanceFisicoEntidad(entIds),
  });

  const rows = entidades.map((e) => {
    const finEnt = fin?.get(e.id);
    const pctFin = finEnt?.pct ?? null;
    const semFin = semaforoDesdePct(pctFin, { hayAvance: !!finEnt && finEnt.vigente > 0 });
    const fisEnt = fisico?.get(e.id);
    const pctTec = pctFisicoDe(fisEnt);
    const semTec = semaforoDesdePct(pctTec, { hayAvance: hayAvanceFisico(fisEnt) });
    const estTec = estadoDe(estQ, e.id, "trimestral");
    const estFin = estadoDe(estQ, e.id, "trimestral_financiero");
    const estMen = estadoDe(estM, e.id, "mensual");
    const reporteAprobado = estTec === "aprobado";
    return { ...e, pctTec, semTec, pctFin, semFin, estTec, estFin, estMen, reporteAprobado };
  });

  const mecA = rows.filter((r) => r.mecanismo === "A");
  const mecB = rows.filter((r) => r.mecanismo === "B");
  const aprobA = mecA.filter((r) => r.reporteAprobado).length;
  const aprobB = mecB.filter((r) => r.reporteAprobado).length;

  const avgTec = promedioPct(rows.map((r) => r.pctTec));
  const avgFin = promedioPct(rows.map((r) => r.pctFin));
  // ZOOM-53: avance técnico/físico y financiero promedio POR mecanismo.
  const avgTecA = promedioPct(mecA.map((r) => r.pctTec));
  const avgFinA = promedioPct(mecA.map((r) => r.pctFin));
  const avgTecB = promedioPct(mecB.map((r) => r.pctTec));
  const avgFinB = promedioPct(mecB.map((r) => r.pctFin));

  // Mensual pendiente = la entidad aún no lo envía (ni enviado, ni observado, ni aprobado).
  const pendMonthly = rows.filter((r) => !fueEnviado(r.estMen)).length;
  // F1/E0-4: solo entidades CON dato pueden estar en alerta; sin dato = neutro.
  const alertEnts = rows.filter((r) => r.semFin === "rojo" || r.semTec === "rojo");

  // Bandeja de pendientes: mensual sin enviar o trimestral técnico sin aprobar.
  const pendingByEnt = useMemo(
    () =>
      rows
        .map((r) => ({ ...r, pendMensual: !fueEnviado(r.estMen), pendTrimestral: r.estTec !== "aprobado" }))
        .filter((r) => r.pendMensual || r.pendTrimestral),
    [rows],
  );

  const regiones = useMemo(() => Array.from(new Set(rows.map((r) => r.region).filter(Boolean))) as string[], [rows]);
  const cadenas = useMemo(() => Array.from(new Set(rows.map((r) => r.cadena_valor).filter(Boolean))) as string[], [rows]);

  const pendingFiltered = pendingByEnt.filter((r) =>
    (mecF === "all" || r.mecanismo === mecF) &&
    (regF === "__all" || r.region === regF) &&
    (cadF === "__all" || r.cadena_valor === cadF)
  );

  return (
    <div className="space-y-6">
      <AvisoReasignacionesMel />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Panel de control — Programa SeCompetitivo</h1>
          <p className="text-sm text-muted-foreground">
            Visión consolidada · Mec. A ({mecA.length}) + Mec. B ({mecB.length}) · {etiquetaTrim(q)}
          </p>
          <div className="mt-2 flex flex-wrap gap-3">
            <SelectorPeriodo value={q} opciones={trimestres} etiqueta={etiquetaTrim} onChange={setQ} label="Trimestre" />
            <SelectorPeriodo value={m} opciones={meses} etiqueta={etiquetaMes} onChange={setM} label="Mes" />
          </div>
          <div className="mt-2"><AvisoEstados error={errQ ?? errM} cargando={cargQ || cargM} /></div>
        </div>
        <div className="flex items-center gap-2">
                    <ExportButton
            kind="excel"
            filename={`consolidado_programa_${q}_${todayStamp()}`}
            build={() => [{
              name: "Consolidado",
              columns: [
                { header: "Entidad", key: "nombre", width: 36 },
                { header: "Mecanismo", key: "mec", width: 12 },
                { header: "Región", key: "region", width: 16 },
                { header: "Cadena", key: "cadena", width: 20 },
                { header: "% Técnico acumulado", key: "pctTec", width: 12 },
                { header: "% Financiero", key: "pctFin", width: 14 },
                { header: `Mensual ${m}`, key: "men", width: 14 },
                { header: `Trimestral técnico ${q}`, key: "rep", width: 16 },
                { header: `Trimestral financiero ${q}`, key: "repFin", width: 16 },
              ],
              rows: rows.map((r) => ({
                nombre: r.nombre, mec: r.mecanismo, region: r.region ?? "",
                cadena: r.cadena_valor ?? "", pctTec: r.pctTec !== null ? Math.round(r.pctTec) : "—", pctFin: r.pctFin ?? "—",
                men: ESTADO_LABEL[r.estMen],
                rep: ESTADO_LABEL[r.estTec],
                repFin: ESTADO_LABEL[r.estFin],
              })),
            }]}
          />
          <ExportButton
            kind="pdf"
            filename={`informe_consolidado_${q}_${todayStamp()}`}
            label="Generar informe PDF"
            build={() => ({
              title: `Informe consolidado · ${q}`,
              subtitle: "Programa SeCompetitivo Fase III",
              orientation: "landscape",
              meta: [
                { label: "Entidades", value: `${rows.length} (${mecA.length} Mec.A · ${mecB.length} Mec.B)` },
                { label: "Avance técnico/físico", value: fmtPct(avgTec) },
                { label: "Avance financiero", value: fmtPct(avgFin) },
                { label: `Mensual ${m} sin enviar`, value: String(pendMonthly) },
              ],
              sections: [
                {
                  kind: "table",
                  title: "Semáforo consolidado",
                  head: ["Entidad", "Mec.", "Región", "% Téc.", "% Fin.", "Trimestral técnico", "Trimestral financiero"],
                  body: rows.map((r) => [r.nombre, r.mecanismo, r.region ?? "—", fmtPct(r.pctTec), fmtPct(r.pctFin), ESTADO_LABEL[r.estTec], ESTADO_LABEL[r.estFin]]),
                },
                {
                  kind: "table",
                  title: "Entidades en alerta",
                  head: ["Entidad", "Mec.", "% Téc.", "% Fin."],
                  body: alertEnts.map((e) => [e.nombre, e.mecanismo, fmtPct(e.pctTec), fmtPct(e.pctFin)]),
                },
              ],
            })}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI icon={<Building2 className="h-4 w-4" />} label="Entidades activas" value={rows.length} sub={`${mecA.length} Mec. A · ${mecB.length} Mec. B`} />
        {/* ZOOM-54: rótulos con definición (hint) — brecha y meta acumulada aclaradas. */}
        <KPI icon={<Activity className="h-4 w-4" />} label="Avance técnico/físico promedio" value={avgTec !== null ? fmtPct(avgTec) : "Sin avance aún"} sub="Ejecutado acumulado vs. meta total" leyenda={<LeyendaAvanceFisico filas={entidades.map((e) => fisico?.get(e.id))} totalEntidades={rows.length} corte="a hoy" />} color={SEMAFORO_TEXT[semaforoDesdePct(avgTec, { hayAvance: avgTec !== null })]} />
        <KPI icon={<Wallet className="h-4 w-4" />} label="Avance financiero" value={avgFin !== null ? fmtPct(avgFin) : "Sin avance aún"} sub={avgTec !== null && avgFin !== null ? `Brecha: ${Math.abs(avgTec - avgFin)}pp` : "Brecha: —"} leyenda={<p className="text-xs leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">Cómo se calcula:</span> promedio simple de {rows.filter((r) => r.pctFin !== null).length} de {rows.length} entidades del % ejecutado ÷ presupuesto vigente (todas las fuentes, acumulado a hoy). Brecha: diferencia en puntos porcentuales entre el avance técnico/físico y el financiero; si es grande, se gasta a un ritmo distinto del que se avanza.</p>} color={SEMAFORO_TEXT[semaforoDesdePct(avgFin, { hayAvance: avgFin !== null })]} />
        <KPI icon={<AlertTriangle className="h-4 w-4" />} label="Mensual sin enviar" value={pendMonthly} sub={`Mensual ${etiquetaMes(m)}`} color="text-red-600" />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Bandeja de reportes pendientes · {pendingFiltered.length}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={mecF} onValueChange={(v) => setMecF(v as "all" | "A" | "B")}>
                <SelectTrigger className="w-36"><SelectValue placeholder="Mecanismo" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los mecanismos</SelectItem>
                  <SelectItem value="A">Mecanismo A</SelectItem>
                  <SelectItem value="B">Mecanismo B</SelectItem>
                </SelectContent>
              </Select>
              <Select value={regF} onValueChange={setRegF}>
                <SelectTrigger className="w-44"><SelectValue placeholder="Región" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">Todas las regiones</SelectItem>
                  {regiones.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={cadF} onValueChange={setCadF}>
                <SelectTrigger className="w-52"><SelectValue placeholder="Cadena de valor" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">Todas las cadenas</SelectItem>
                  {cadenas.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background z-10">
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Entidad</th>
                  <th className="py-2 px-2">Mec.</th>
                  <th className="py-2 px-2">Región / Cadena</th>
                  <th className="py-2 px-2">Mensual {etiquetaMes(m)}</th>
                  <th className="py-2 px-2">Trimestral técnico {etiquetaTrim(q)}</th>
                  <th className="py-2 px-2 text-right">Abrir</th>
                </tr>
              </thead>
              <tbody>
                {pendingFiltered.map((r) => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-3 px-2 font-medium">{r.nombre}</td>
                    <td className="py-3 px-2"><Badge variant="outline" className={r.mecanismo === "A" ? "bg-violet-50 text-violet-700" : "bg-blue-50 text-blue-700"}>{r.mecanismo}</Badge></td>
                    <td className="py-3 px-2 text-xs">
                      <div>{r.region ?? "—"}</div>
                      <div className="text-muted-foreground">{r.cadena_valor ?? "—"}</div>
                    </td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={r.estMen} /></td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={r.estTec} /></td>
                    <td className="py-3 px-2 text-right">
                      <div className="flex justify-end gap-1">
                        {r.pendMensual && (
                          <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-xs">
                            <Link to="/dashboard/mel/mensual">Mensual <ArrowRight className="h-3 w-3 ml-1" /></Link>
                          </Button>
                        )}
                        {r.pendTrimestral && (
                          <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-xs">
                            <Link to="/dashboard/mel/trimestral">Trimestral <ArrowRight className="h-3 w-3 ml-1" /></Link>
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!pendingFiltered.length && <tr><td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Sin reportes pendientes para los filtros aplicados.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Resumen Mec. A</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <Row k="Iniciativas activas" v={`${mecA.length}`} />
            {/* ZOOM-53: avance técnico y financiero por mecanismo, con drill al detalle. */}
            <Row k="Avance técnico/físico" v={avgTecA !== null ? fmtPct(avgTecA) : "Sin avance aún"} sub="acumulado" color={SEMAFORO_TEXT[semaforoDesdePct(avgTecA, { hayAvance: avgTecA !== null })]} />
            <Row k="Avance financiero" v={avgFinA !== null ? fmtPct(avgFinA) : "Sin avance aún"} color={SEMAFORO_TEXT[semaforoDesdePct(avgFinA, { hayAvance: avgFinA !== null })]} />
            <Row k="Trimestral técnico aprobado" v={`${aprobA} / ${mecA.length}`} sub={etiquetaTrim(q)} color="text-emerald-700" />
            <Row k="En alerta" v={`${mecA.filter((e) => e.semFin === "rojo").length}`} color="text-red-600" />
            <div className="pt-1">
              <Link to="/dashboard/mel/avance" search={{ mec: "A" }} className="text-xs text-primary hover:underline inline-flex items-center gap-1">
                Ver detalle de iniciativas <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Resumen Mec. B</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <Row k="Proyectos activos" v={`${mecB.length}`} />
            {/* ZOOM-53: avance técnico y financiero por mecanismo, con drill al detalle. */}
            <Row k="Avance técnico/físico" v={avgTecB !== null ? fmtPct(avgTecB) : "Sin avance aún"} sub="acumulado" color={SEMAFORO_TEXT[semaforoDesdePct(avgTecB, { hayAvance: avgTecB !== null })]} />
            <Row k="Avance financiero" v={avgFinB !== null ? fmtPct(avgFinB) : "Sin avance aún"} color={SEMAFORO_TEXT[semaforoDesdePct(avgFinB, { hayAvance: avgFinB !== null })]} />
            <Row k="Trimestral técnico aprobado" v={`${aprobB} / ${mecB.length}`} sub={etiquetaTrim(q)} color="text-emerald-700" />
            <Row k="En alerta" v={`${mecB.filter((e) => e.semFin === "rojo").length}`} color="text-red-600" />
            <div className="pt-1">
              <Link to="/dashboard/mel/avance" search={{ mec: "B" }} className="text-xs text-primary hover:underline inline-flex items-center gap-1">
                Ver detalle de iniciativas <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Semáforo consolidado · todas las entidades</CardTitle>
          {/* ZOOM-54: qué significa "consolidado" en este panel. */}
          <p className="text-xs text-muted-foreground">Consolidado = las entidades de ambos mecanismos en una sola tabla, con su avance técnico/físico y financiero acumulados y su reporte del trimestre {etiquetaTrim(q)}. {NOTA_ACUMULADO_FISICO}</p>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background z-10">
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Entidad</th>
                  <th className="py-2 px-2">Mec.</th>
                  <th className="py-2 px-2">Región</th>
                  <th className="py-2 px-2">Avance técnico/físico acumulado</th>
                  <th className="py-2 px-2">Avance financiero</th>
                  <th className="py-2 px-2">Trimestral técnico</th>
                  <th className="py-2 px-2">Trimestral financiero</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-3 px-2">
                      <div className="font-medium">{r.nombre}</div>
                      <div className="text-xs text-muted-foreground">{r.cadena_valor ?? "—"}</div>
                    </td>
                    <td className="py-3 px-2"><Badge variant="outline" className={r.mecanismo === "A" ? "bg-violet-50 text-violet-700" : "bg-blue-50 text-blue-700"}>{r.mecanismo}</Badge></td>
                    <td className="py-3 px-2 text-xs">{r.region ?? "—"}</td>
                    <td className="py-3 px-2 w-40"><div className={`text-xs ${SEMAFORO_TEXT[r.semTec]}`}>{r.pctTec !== null ? fmtPct(r.pctTec) : SEMAFORO_LABEL[r.semTec]}</div><Progress value={r.pctTec ?? 0} className="h-1.5" /></td>
                    <td className="py-3 px-2 w-40"><div className={`text-xs ${SEMAFORO_TEXT[r.semFin]}`}>{r.pctFin !== null ? fmtPct(r.pctFin) : SEMAFORO_LABEL[r.semFin]}</div><Progress value={r.pctFin ?? 0} className="h-1.5" /></td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={r.estTec} /></td>
                    <td className="py-3 px-2"><EstadoReporteBadge estado={r.estFin} /></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">Sin entidades registradas.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Calendar className="h-4 w-4" /> Reportes próximos</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row k={`Mensual ${etiquetaMes(m)}`} v="15 del mes" />
            <Row k={`Trimestral ${etiquetaTrim(q)}`} v="Mes siguiente al cierre" />
            <Row k="Semestral" v="30 días tras semestre" />
            <Row k="Anual" v="Marzo del año siguiente" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2 text-red-600"><AlertTriangle className="h-4 w-4" /> Alertas críticas</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {alertEnts.length === 0 && <p className="text-muted-foreground text-xs">Sin entidades en alerta.</p>}
            {alertEnts.slice(0, 6).map((e) => (
              <div key={e.id} className="flex justify-between text-xs">
                <span className="font-medium">{e.nombre}</span>
                <span className="text-red-600">Tec {fmtPct(e.pctTec)} · Fin {fmtPct(e.pctFin)}</span>
              </div>
            ))}
            {pendMonthly > 0 && <div className="text-xs text-amber-700 pt-2 border-t">⚠ {pendMonthly} entidades sin reporte mensual {etiquetaMes(m)} enviado</div>}
          </CardContent>
        </Card>
      </div>

      {/* ZOOM-55: indicadores del programa al final del panel, no en el inicio. */}
      <IndicadoresProgramaKpiCard
        gestionarHref="/dashboard/mel/indicadores-programa/anual"
        reporteHref="/dashboard/mel/reportes-donante"
      />
    </div>
  );
}
function Row({ k, v, color, sub }: { k: string; v: string; color?: string; sub?: string }) {
  return (
    <div className="flex justify-between py-0.5 gap-2">
      <span className="text-muted-foreground">{k}{sub && <span className="text-xs ml-1">({sub})</span>}</span>
      <span className={`font-medium ${color ?? ""}`}>{v}</span>
    </div>
  );
}