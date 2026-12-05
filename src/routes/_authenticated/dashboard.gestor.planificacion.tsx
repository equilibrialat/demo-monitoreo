import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Check, X, ChevronDown, ChevronRight, Inbox, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchMecAEntidades } from "@/lib/mec-a-shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/dashboard/gestor/planificacion")({
  component: Page,
  head: () => ({ meta: [{ title: "Planificación — Coordinador de Mecanismo A" }] }),
});

type Resultado = { id: string; codigo: string; descripcion: string };
type Producto = { id: string; codigo: string; descripcion: string; resultado_id: string };
type Actividad = { id: string; codigo: string; descripcion: string; unidad_medida: string | null; meta_total: number | null; producto_id: string };

function useMarcoLogico(entidadId: string | null) {
  return useQuery({
    queryKey: ["gestor-planif-marco", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: resultados } = await supabase.from("resultados").select("id, codigo, descripcion").eq("entidad_id", entidadId!).order("codigo");
      const rIds = (resultados ?? []).map((r) => r.id);
      if (!rIds.length) return { resultados: [] as Resultado[], productos: [] as Producto[], actividades: [] as Actividad[] };
      const { data: productos } = await supabase.from("productos").select("id, codigo, descripcion, resultado_id").in("resultado_id", rIds).order("codigo");
      const pIds = (productos ?? []).map((p) => p.id);
      let actividades: Actividad[] = [];
      if (pIds.length) {
        const { data } = await supabase.from("actividades").select("id, codigo, descripcion, unidad_medida, meta_total, producto_id").in("producto_id", pIds).order("codigo");
        actividades = (data ?? []) as Actividad[];
      }
      return { resultados: (resultados ?? []) as Resultado[], productos: (productos ?? []) as Producto[], actividades };
    },
  });
}

function EmptyBox({ msg }: { msg: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
      <Inbox className="h-5 w-5 opacity-60" />{msg}
    </div>
  );
}

function MarcoTree({ resultados, productos, actividades }: { resultados: Resultado[]; productos: Producto[]; actividades: Actividad[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    const o: Record<string, boolean> = {};
    resultados.forEach((r) => (o[`r:${r.id}`] = true));
    return o;
  });
  const toggle = (k: string) => setOpen((s) => ({ ...s, [k]: !s[k] }));
  if (!resultados.length) return <EmptyBox msg="La planificación aún no ha sido cargada para esta entidad." />;
  return (
    <div className="rounded-lg border border-border bg-card">
      {resultados.map((r) => {
        const rOpen = !!open[`r:${r.id}`];
        const ps = productos.filter((p) => p.resultado_id === r.id);
        return (
          <div key={r.id} className="border-b border-border last:border-b-0">
            <button type="button" onClick={() => toggle(`r:${r.id}`)} className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-muted/50">
              {rOpen ? <ChevronDown className="h-4 w-4 opacity-60" /> : <ChevronRight className="h-4 w-4 opacity-60" />}
              <span className="text-xs font-mono text-muted-foreground w-12">{r.codigo}</span>
              <span className="text-sm font-medium">{r.descripcion}</span>
            </button>
            {rOpen && ps.map((p) => {
              const pOpen = open[`p:${p.id}`] ?? true;
              const acts = actividades.filter((a) => a.producto_id === p.id);
              return (
                <div key={p.id} className="border-t border-border/50 bg-muted/20">
                  <button type="button" onClick={() => toggle(`p:${p.id}`)} className="w-full flex items-center gap-2 pl-8 pr-3 py-2 text-left hover:bg-muted/40">
                    {pOpen ? <ChevronDown className="h-3.5 w-3.5 opacity-60" /> : <ChevronRight className="h-3.5 w-3.5 opacity-60" />}
                    <span className="text-xs font-mono text-muted-foreground w-12">{p.codigo}</span>
                    <span className="text-sm">{p.descripcion}</span>
                  </button>
                  {pOpen && acts.length > 0 && (
                    <div className="pl-16 pr-3 pb-2">
                      <table className="w-full text-xs">
                        <thead><tr className="text-muted-foreground"><th className="text-left font-normal py-1.5 w-16">Código</th><th className="text-left font-normal py-1.5">Actividad</th><th className="text-left font-normal py-1.5 w-28">Unidad</th><th className="text-right font-normal py-1.5 w-24">Meta total</th></tr></thead>
                        <tbody>{acts.map((a) => (<tr key={a.id} className="border-t border-border/50"><td className="py-1.5 font-mono text-muted-foreground">{a.codigo}</td><td className="py-1.5">{a.descripcion}</td><td className="py-1.5 text-muted-foreground">{a.unidad_medida ?? "—"}</td><td className="py-1.5 text-right">{a.meta_total ?? "—"}</td></tr>))}</tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function CronogramaTable({ actividades, cronograma }: { actividades: Actividad[]; cronograma: { actividad_id: string; periodo: string; meta_programada: number | null }[] }) {
  const periodos = useMemo(() => Array.from(new Set(cronograma.map((c) => c.periodo))).sort(), [cronograma]);
  const map = useMemo(() => { const m = new Map<string, number>(); cronograma.forEach((c) => m.set(`${c.actividad_id}|${c.periodo}`, Number(c.meta_programada ?? 0))); return m; }, [cronograma]);
  if (!actividades.length) return <EmptyBox msg="No hay actividades planificadas." />;
  if (!periodos.length) return <EmptyBox msg="No se ha registrado cronograma planificado." />;
  return (
    <div className="rounded-lg border border-border bg-card overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="bg-muted/40 text-muted-foreground"><tr><th className="text-left font-medium px-3 py-2 sticky left-0 bg-muted/40">Actividad</th>{periodos.map((p) => <th key={p} className="text-right font-medium px-2 py-2 whitespace-nowrap">{p}</th>)}</tr></thead>
        <tbody>{actividades.map((a) => (
          <tr key={a.id} className="border-t border-border/50">
            <td className="px-3 py-1.5 sticky left-0 bg-card"><span className="font-mono text-muted-foreground mr-2">{a.codigo}</span><span>{a.descripcion}</span></td>
            {periodos.map((p) => { const v = map.get(`${a.id}|${p}`) ?? 0; return <td key={p} className={"px-2 py-1.5 text-right tabular-nums " + (v > 0 ? "bg-sky-100 text-sky-900 font-medium" : "text-muted-foreground")}>{v > 0 ? v : "—"}</td>; })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function PresupuestoTable({ actividades, recursos }: { actividades: Actividad[]; recursos: { actividad_id: string | null; tipo_gasto: string | null; recurso: string | null; desc_recurso: string | null; fuente: string; total_ppto_usd: number | null }[] }) {
  const actMap = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);
  const totales = useMemo(() => { const t: Record<string, number> = {}; recursos.forEach((r) => { t[r.fuente] = (t[r.fuente] ?? 0) + Number(r.total_ppto_usd ?? 0); }); return t; }, [recursos]);
  const fmt = (n: number) => montoUSD(n, 0);
  if (!recursos.length) return <EmptyBox msg="No se ha registrado presupuesto planificado." />;
  return (
    <div className="rounded-lg border border-border bg-card overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="bg-muted/40 text-muted-foreground"><tr><th className="text-left font-medium px-3 py-2">Actividad</th><th className="text-left font-medium px-3 py-2">Tipo de gasto</th><th className="text-left font-medium px-3 py-2">Recurso</th><th className="text-left font-medium px-3 py-2 w-24">Fuente</th><th className="text-right font-medium px-3 py-2 w-32">Ppto. USD</th></tr></thead>
        <tbody>{recursos.map((r, i) => { const a = r.actividad_id ? actMap.get(r.actividad_id) : null; return (
          <tr key={i} className="border-t border-border/50">
            <td className="px-3 py-1.5">{a ? (<><span className="font-mono text-muted-foreground mr-2">{a.codigo}</span><span>{a.descripcion}</span></>) : <span className="text-muted-foreground">—</span>}</td>
            <td className="px-3 py-1.5">{r.tipo_gasto ?? "—"}</td>
            <td className="px-3 py-1.5">{r.desc_recurso ?? r.recurso ?? "—"}</td>
            <td className="px-3 py-1.5"><span className="inline-block px-2 py-0.5 rounded-md bg-muted text-foreground/80 text-[11px] font-medium uppercase">{r.fuente}</span></td>
            <td className="px-3 py-1.5 text-right tabular-nums">{fmt(Number(r.total_ppto_usd ?? 0))}</td>
          </tr>
        ); })}</tbody>
        <tfoot className="bg-muted/30 font-medium">{Object.entries(totales).map(([fuente, total]) => (
          <tr key={fuente} className="border-t border-border"><td colSpan={3} className="px-3 py-1.5 text-right text-muted-foreground">Total {fuente}</td><td className="px-3 py-1.5"><span className="inline-block px-2 py-0.5 rounded-md bg-muted text-foreground/80 text-[11px] font-medium uppercase">{fuente}</span></td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(total)}</td></tr>
        ))}</tfoot>
      </table>
    </div>
  );
}

function MetasAnualesTable({ actividades, metas }: { actividades: Actividad[]; metas: { actividad_id: string; anio: number; meta: number }[] }) {
  const actMap = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);
  if (!metas.length) return <EmptyBox msg="No se han registrado metas anuales." />;
  return (
    <div className="rounded-lg border border-border bg-card overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="bg-muted/40 text-muted-foreground"><tr><th className="text-left font-medium px-3 py-2">Actividad</th><th className="text-left font-medium px-3 py-2 w-28">Unidad</th><th className="text-right font-medium px-3 py-2 w-20">Año</th><th className="text-right font-medium px-3 py-2 w-24">Meta</th></tr></thead>
        <tbody>{metas.map((m, i) => { const a = actMap.get(m.actividad_id); return (
          <tr key={i} className="border-t border-border/50">
            <td className="px-3 py-1.5">{a ? (<><span className="font-mono text-muted-foreground mr-2">{a.codigo}</span><span>{a.descripcion}</span></>) : "—"}</td>
            <td className="px-3 py-1.5 text-muted-foreground">{a?.unidad_medida ?? "—"}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{m.anio}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{m.meta}</td>
          </tr>
        ); })}</tbody>
      </table>
    </div>
  );
}

function Page() {
  const [entidadId, setEntidadId] = useState<string | null>(null);

  const { data: entidades } = useQuery({
    queryKey: ["gestor-planif-entidades"],
    queryFn: fetchMecAEntidades,
  });

  const { data: estado } = useQuery({
    queryKey: ["gestor-planif"],
    queryFn: async () => {
      const ents = await fetchMecAEntidades();
      const ids = ents.map((e) => e.id);
      if (!ids.length) return [];
      const { data: res } = await supabase.from("resultados").select("id, entidad_id").in("entidad_id", ids);
      const resIds = (res ?? []).map((r) => r.id);
      const { data: prods } = resIds.length
        ? await supabase.from("productos").select("id, resultado_id").in("resultado_id", resIds)
        : { data: [] as { id: string; resultado_id: string }[] };
      const prodIds = (prods ?? []).map((p) => p.id);
      const { data: acts } = prodIds.length
        ? await supabase.from("actividades").select("id, producto_id").in("producto_id", prodIds)
        : { data: [] as { id: string; producto_id: string }[] };
      const actIds = (acts ?? []).map((a) => a.id);
      const { data: crono } = actIds.length ? await supabase.from("cronograma").select("actividad_id").in("actividad_id", actIds) : { data: [] as { actividad_id: string }[] };
      const { data: rec } = actIds.length ? await supabase.from("recursos_ppto").select("actividad_id").in("actividad_id", actIds) : { data: [] as { actividad_id: string }[] };
      const prodToEnt = new Map<string, string>();
      (res ?? []).forEach((r) => (prods ?? []).filter((p) => p.resultado_id === r.id).forEach((p) => prodToEnt.set(p.id, r.entidad_id)));
      const actToEnt = new Map<string, string>();
      (acts ?? []).forEach((a) => { const e = prodToEnt.get(a.producto_id); if (e) actToEnt.set(a.id, e); });
      const cronoSet = new Set((crono ?? []).map((c) => actToEnt.get(c.actividad_id)).filter(Boolean) as string[]);
      const recSet = new Set((rec ?? []).map((r) => actToEnt.get(r.actividad_id)).filter(Boolean) as string[]);
      const actsPorEnt = new Map<string, number>();
      (acts ?? []).forEach((a) => { const e = actToEnt.get(a.id); if (e) actsPorEnt.set(e, (actsPorEnt.get(e) ?? 0) + 1); });
      return ents.map((e) => ({ ...e, tiene_marco: (actsPorEnt.get(e.id) ?? 0) > 0, tiene_cronograma: cronoSet.has(e.id), tiene_presupuesto: recSet.has(e.id) }));
    },
  });

  const YN = ({ ok }: { ok: boolean }) => ok ? <Check className="h-4 w-4 text-emerald-600" /> : <X className="h-4 w-4 text-muted-foreground" />;

  const marco = useMarcoLogico(entidadId);
  const actividades = marco.data?.actividades ?? [];
  const actIds = useMemo(() => actividades.map((a) => a.id), [actividades]);
  const { data: cronograma } = useQuery({
    queryKey: ["gestor-cron", actIds],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("cronograma").select("actividad_id, periodo, meta_programada").in("actividad_id", actIds);
      return data ?? [];
    },
  });
  const { data: recursos } = useQuery({
    queryKey: ["gestor-rec", actIds],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("recursos_ppto").select("actividad_id, tipo_gasto, recurso, desc_recurso, fuente, total_ppto_usd").in("actividad_id", actIds);
      return data ?? [];
    },
  });
  const { data: metasAnuales } = useQuery({
    queryKey: ["gestor-metas", actIds],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("actividad_metas_anuales").select("actividad_id, anio, meta").in("actividad_id", actIds).order("anio");
      return data ?? [];
    },
  });

  const entidadSel = (entidades ?? []).find((e) => e.id === entidadId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Planificación de iniciativas</h1>
        <p className="text-sm text-muted-foreground">Consulta de solo lectura del Marco Lógico, cronograma y presupuesto por iniciativa Mec A — línea base para la validación de 1er nivel.</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Iniciativas Mec A</CardTitle></CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 px-2">Iniciativa</th>
                <th className="py-2 px-2 text-center">Marco lógico</th>
                <th className="py-2 px-2 text-center">Cronograma</th>
                <th className="py-2 px-2 text-center">Presupuesto</th>
                <th className="py-2 px-2 text-right">Acción</th>
              </tr>
            </thead>
            <tbody>
              {(estado ?? []).map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="py-3 px-2"><div className="font-medium">{e.nombre}</div><div className="text-xs text-muted-foreground">{e.region ?? "—"}</div></td>
                  <td className="py-3 px-2 text-center"><YN ok={e.tiene_marco} /></td>
                  <td className="py-3 px-2 text-center"><YN ok={e.tiene_cronograma} /></td>
                  <td className="py-3 px-2 text-center"><YN ok={e.tiene_presupuesto} /></td>
                  <td className="py-3 px-2 text-right">
                    <button type="button" onClick={() => setEntidadId(e.id)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-border hover:bg-muted">
                      <Eye className="h-3 w-3" /> Consultar
                    </button>
                  </td>
                </tr>
              ))}
              {!estado?.length && <tr><td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">Sin iniciativas.</td></tr>}
            </tbody>
          </table>
          <div className="mt-3 flex gap-2 text-xs"><Badge variant="outline" className="gap-1.5"><Check className="h-3 w-3 text-emerald-600" />Completo</Badge><Badge variant="outline" className="gap-1.5"><X className="h-3 w-3" />Falta</Badge></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Línea base de la iniciativa</CardTitle>
              <p className="text-xs text-muted-foreground mt-1">Vista de solo lectura idéntica a la del perfil Entidad Implementadora (P1).</p>
            </div>
            <div className="w-72">
              <Select value={entidadId ?? ""} onValueChange={(v) => setEntidadId(v || null)}>
                <SelectTrigger><SelectValue placeholder="Iniciativa" /></SelectTrigger>
                <SelectContent>
                  {(entidades ?? []).map((e) => (<SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-8">
          {!entidadId ? (
            <EmptyBox msg="Selecciona una iniciativa para consultar su línea base." />
          ) : (
            <>
              <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                Consultando: <span className="font-medium text-foreground">{entidadSel?.nombre}</span>{entidadSel?.region ? ` · ${entidadSel.region}` : ""} · <span className="uppercase">solo lectura</span>
              </div>
              <section>
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">Árbol del Marco Lógico</h3>
                {marco.isLoading ? <div className="text-sm text-muted-foreground">Cargando…</div> : (
                  <MarcoTree resultados={marco.data?.resultados ?? []} productos={marco.data?.productos ?? []} actividades={actividades} />
                )}
              </section>
              <section>
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">Cronograma planificado</h3>
                <CronogramaTable actividades={actividades} cronograma={cronograma ?? []} />
              </section>
              <section>
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">Presupuesto planificado</h3>
                <PresupuestoTable actividades={actividades} recursos={recursos ?? []} />
              </section>
              <section>
                <h3 className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">Metas anuales</h3>
                <MetasAnualesTable actividades={actividades} metas={metasAnuales ?? []} />
              </section>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}