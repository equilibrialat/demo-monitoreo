import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KPI } from "@/components/kpi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Building2, AlertCircle, FileSignature, ClipboardCheck } from "lucide-react";
import { IndicadoresProgramaKpiCard } from "@/components/indicadores-programa/kpi-card";
import { fmtPct } from "@/lib/utils";
import { NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { semaforoDesdePct, promedioPct, SEMAFORO_LABEL, SEMAFORO_TEXT } from "@/lib/semaforo";
import { diasHastaFecha } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/gestor/")({
  component: Page,
  head: () => ({ meta: [{ title: "Panel de Coordinador de Mecanismo A — Monitoreo demo" }] }),
});

function currentQuarter() {
  const d = new Date();
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}
function quarterMonths(q: string) {
  const [y, n] = q.split("-Q").map(Number);
  const s = (n - 1) * 3 + 1;
  return [s, s + 1, s + 2].map((m) => `${y}-${String(m).padStart(2, "0")}`);
}

function Page() {
  const q = currentQuarter();
  const months = quarterMonths(q);

  const { data: entidades } = useQuery({
    queryKey: ["gestor-entidades"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, cadena_valor, region, mecanismo")
        .eq("mecanismo", "A")
        .order("nombre");
      if (error) throw error;
      return data ?? [];
    },
  });

  const ids = (entidades ?? []).map((e) => e.id);

  const { data: rows } = useQuery({
    queryKey: ["gestor-rows", ids.join(","), q],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id, entidad_id").in("entidad_id", ids);
      const resIds = (res ?? []).map((r) => r.id);
      const { data: prods } = resIds.length
        ? await supabase.from("productos").select("id, resultado_id").in("resultado_id", resIds)
        : { data: [] as { id: string; resultado_id: string }[] };
      const prodIds = (prods ?? []).map((p) => p.id);
      const { data: acts } = prodIds.length
        ? await supabase.from("actividades").select("id, producto_id, codigo, descripcion").in("producto_id", prodIds)
        : { data: [] as { id: string; producto_id: string; codigo: string; descripcion: string }[] };
      const actIds = (acts ?? []).map((a) => a.id);
      const { data: avance } = actIds.length
        ? await supabase.from("avance_operativo").select("actividad_id, periodo, estado").in("actividad_id", actIds).in("periodo", [...months, q])
        : { data: [] as Array<{ actividad_id: string; periodo: string; estado: string }> };
      // F1B-02: físico acumulado por actividad (una fila por actividad, tope 100 en BD).
      const { data: fisico, error: fisErr } = await supabase
        .from("v_avance_fisico_acum")
        .select("actividad_id, acumulado, meta_total, pct_cumplimiento")
        .in("entidad_id", ids);
      if (fisErr) throw fisErr;
      const { data: contratos } = actIds.length
        ? await supabase.from("contratos").select("actividad_id, fecha_fin, num_contrato").in("actividad_id", actIds)
        : { data: [] as Array<{ actividad_id: string; fecha_fin: string | null; num_contrato: string | null }> };

      const prodToEnt: Record<string, string> = {};
      (res ?? []).forEach((r) => (prods ?? []).filter((p) => p.resultado_id === r.id).forEach((p) => { prodToEnt[p.id] = r.entidad_id; }));
      const actToEnt: Record<string, string> = {};
      (acts ?? []).forEach((a) => { actToEnt[a.id] = prodToEnt[a.producto_id]; });
      return { acts: acts ?? [], actToEnt, avance: avance ?? [], contratos: contratos ?? [], fisico: fisico ?? [] };
    },
  });

  const actsQ = (rows?.acts ?? []).map((a) => {
    const av = (rows?.avance ?? []).filter((x) => x.actividad_id === a.id && months.includes(x.periodo));
    const fis = (rows?.fisico ?? []).find((f) => f.actividad_id === a.id);
    const plan = fis?.meta_total ?? null;
    const ejec = Number(fis?.acumulado ?? 0);
    const hayAvance = ejec > 0;
    const pctAct = hayAvance && fis?.pct_cumplimiento != null ? Number(fis.pct_cumplimiento) : null;
    const semAct = semaforoDesdePct(pctAct, { hayAvance });
    const estados = av.map((x) => x.estado);
    const estado = estados.includes("observado") ? "observado" : estados.includes("aprobado") ? "aprobado" : estados.includes("enviado") ? "enviado" : "no_iniciado";
    return { ...a, plan, ejec, pct: pctAct, sem: semAct, estado };
  });

  const avanceTec = promedioPct(actsQ.map((a) => a.pct));
  const semTecGlobal = semaforoDesdePct(avanceTec, { hayAvance: avanceTec !== null });
  const pendientes = actsQ.filter((a) => a.estado === "enviado").length;
  const totalContratos = (rows?.contratos ?? []).length;
  // `fecha_fin` es DATE: días de calendario, sin `new Date('YYYY-MM-DD')`
  // (medianoche UTC = día anterior en Lima).
  const venceProximo = (rows?.contratos ?? []).filter((c) => {
    if (!c.fecha_fin) return false;
    const diff = diasHastaFecha(c.fecha_fin);
    return diff >= 0 && diff <= 60;
  }).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Panel del Coordinador de Mecanismo A</h1>
        <p className="text-sm text-muted-foreground">Iniciativas Mec A bajo tu cargo · {q}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI icon={<ClipboardCheck className="h-4 w-4" />} label="Avance técnico/físico promedio" value={avanceTec !== null ? fmtPct(avanceTec) : "Sin avance aún"} sub="Promedio entre actividades (acumulado)" hint={NOTA_ACUMULADO_FISICO} color={SEMAFORO_TEXT[semTecGlobal]} />
        <KPI icon={<Building2 className="h-4 w-4" />} label="Iniciativas a cargo" value={(entidades ?? []).length} sub="Entidades Mec A" />
        <KPI icon={<FileSignature className="h-4 w-4" />} label="Contratos registrados" value={totalContratos} sub={`${venceProximo} próximos a vencer`} color={venceProximo > 0 ? "text-amber-600" : undefined} />
        <KPI icon={<AlertCircle className="h-4 w-4" />} label="Reportes pendientes" value={pendientes} sub="1er nivel de validación" color={pendientes > 0 ? "text-amber-600" : undefined} />
      </div>

      <IndicadoresProgramaKpiCard gestionarHref="/dashboard/gestor/indicadores-programa/anual" />

      <Card>
        <CardHeader><CardTitle className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Estado por actividad · {q}</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Código</th>
                  <th className="py-2 px-2">Actividad</th>
                  <th className="py-2 px-2" title={NOTA_ACUMULADO_FISICO}>Acumulado / meta total</th>
                  <th className="py-2 px-2">% avance acumulado</th>
                  <th className="py-2 px-2">Estado reporte</th>
                </tr>
              </thead>
              <tbody>
                {actsQ.map((a) => (
                  <tr key={a.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-3 px-2"><Badge variant="outline">{a.codigo}</Badge></td>
                    <td className="py-3 px-2 font-medium">{a.descripcion}</td>
                    <td className="py-3 px-2 text-xs tabular-nums">{a.ejec} / {a.plan ?? "—"}</td>
                    <td className="py-3 px-2 w-40">
                      <div className={`text-xs ${SEMAFORO_TEXT[a.sem]}`}>{a.pct !== null ? fmtPct(a.pct) : SEMAFORO_LABEL[a.sem]}</div>
                      <Progress value={a.pct ?? 0} className="h-1.5" />
                    </td>
                    <td className="py-3 px-2">
                      <Badge variant="outline" className="gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${
                          a.estado === "aprobado" ? "bg-emerald-500" :
                          a.estado === "enviado" ? "bg-amber-500" :
                          a.estado === "observado" ? "bg-red-500" : "bg-muted-foreground"
                        }`} />
                        {a.estado}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {actsQ.length === 0 && (
                  <tr><td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">Sin actividades para el trimestre.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Iniciativas a cargo</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y">
            {(entidades ?? []).map((e) => (
              <li key={e.id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="font-medium">{e.nombre}</div>
                  <div className="text-xs text-muted-foreground">{e.cadena_valor ?? "—"} · {e.region ?? "—"}</div>
                </div>
                <Link to="/dashboard/gestor/trimestral"><Button size="sm" variant="outline">Validar</Button></Link>
              </li>
            ))}
            {!entidades?.length && <li className="py-6 text-sm text-muted-foreground text-center">Sin iniciativas asignadas.</li>}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
