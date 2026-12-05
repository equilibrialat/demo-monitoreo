import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { colorAvance } from "@/lib/semaforo";
import {
  fetchMetaTrimestral, periodosConMeta, sumarMeta, aporteAdicionalTrimestre, etiquetaTrimestre, anexoMeta,
} from "@/lib/meta-trimestral";
import { topePctFinanciero, fmtMontoExcedente } from "@/lib/excedente-financiero";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/presupuesto")({
  component: Page,
  head: () => ({ meta: [{ title: "Presupuesto — Entidad Implementadora · Monitoreo demo" }] }),
});

function fmtUSD(n: number) {
  return montoUSD(n || 0, 0);
}

// QW-01: insignia de % ejecutado con el helper único de lib/semaforo.
// Sin presupuesto → gris neutro, nunca rojo.
function pctEjecBadge(pct: number, ppto: number) {
  const c = ppto > 0 ? colorAvance(pct) : null;
  if (c === "verde") return { label: "Verde", cls: "bg-green-100 text-green-800" };
  if (c === "amarillo") return { label: "Amarillo", cls: "bg-amber-100 text-amber-800" };
  if (c === "rojo") return { label: "Rojo", cls: "bg-red-100 text-red-800" };
  return { label: "Sin presupuesto", cls: "bg-muted text-muted-foreground" };
}

function useEntidadActividadIds(entidadId: string | null) {
  return useQuery({
    queryKey: ["entidad-act-ids", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId!);
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return [] as string[];
      const { data: prods } = await supabase.from("productos").select("id").in("resultado_id", rIds);
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return [] as string[];
      const { data: acts } = await supabase.from("actividades").select("id, codigo, descripcion").in("producto_id", pIds);
      return (acts ?? []) as { id: string; codigo: string; descripcion: string }[];
    },
  });
}

// S2 · L5 (4-nov-2026): todo sale de `v_linea_saldo` (única fuente de verdad del
// saldo por línea: vigente, ejecutado, comprometido y saldo). Antes el
// comprometido salía de `contratos` (legado, 0 filas) y el gráfico de
// `ejec_trimestral` (0 filas): el comprometido salía siempre en 0.
type LineaSaldo = {
  actividad_id: string | null;
  fuente: string | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
};

function useLineasSaldo(entidadId: string | null) {
  return useQuery({
    queryKey: ["presupuesto-linea-saldo", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const out: LineaSaldo[] = [];
      for (let p = 0; p < 20; p++) {
        const { data, error } = await supabase
          .from("v_linea_saldo")
          .select("actividad_id, fuente, ppto_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd")
          .eq("entidad_id", entidadId!)
          // Orden total para paginar sin perder ni repetir filas: una línea es
          // recurso × fuente × socio × tipo de gasto (recurso_ppto_id puede repetirse).
          .order("recurso_ppto_id", { nullsFirst: true })
          .order("actividad_id", { nullsFirst: true })
          .order("fuente", { nullsFirst: true })
          .order("nombre_socio", { nullsFirst: true })
          .order("tipo_gasto_cat", { nullsFirst: true })
          .range(p * 1000, p * 1000 + 999);
        if (error) throw error;
        const lote = (data ?? []) as LineaSaldo[];
        out.push(...lote);
        if (lote.length < 1000) break;
      }
      return out;
    },
  });
}

// S2 · L5: el gráfico por trimestre se reemplaza por el cumplimiento de la meta
// trimestral (v_meta_trimestral_cumplimiento), la misma vista del modo trimestre
// de Avance de ejecución. Lo histórico entró como acumulado, así que un gráfico
// del ejecutado por trimestre solo mostraría desde jul-set 2026 y se leería mal.
function useMetaTrimestral(entidadId: string | null) {
  return useQuery({
    queryKey: ["meta-trimestral-cumplimiento", entidadId],
    enabled: !!entidadId,
    queryFn: () => fetchMetaTrimestral(entidadId!),
  });
}

function Page() {
  return <PresupuestoView />;
}

export function PresupuestoView({
  entidadId: entidadIdProp,
  titulo = "Ejecución presupuestal",
  subtitulo = "Resumen financiero acumulado · desglose por partida y actividad · cumplimiento de la meta por trimestre",
}: { entidadId?: string | null; canEdit?: boolean; titulo?: string; subtitulo?: string } = {}) {
  // La prop tiene prioridad; si no viene, la entidad activa (la del usuario o,
  // en "Ver como entidad", la elegida en modo lectura · ML-02).
  const activa = useEntidadActiva();
  const entidadId = entidadIdProp ?? activa.entidadId;
  const actsQ = useEntidadActividadIds(entidadId);
  const acts = (actsQ.data ?? []) as { id: string; codigo: string; descripcion: string }[];
  const actMap = useMemo(() => {
    const m = new Map<string, { codigo: string; descripcion: string }>();
    for (const a of acts) m.set(a.id, { codigo: a.codigo, descripcion: a.descripcion });
    return m;
  }, [acts]);

  const lineasQ = useLineasSaldo(entidadId);
  const metaQ = useMetaTrimestral(entidadId);

  const finRows = lineasQ.data ?? [];
  const num = (v: number | null | undefined) => Number(v ?? 0) || 0;

  const totals = useMemo(() => {
    const ppto = finRows.reduce((s, r) => s + num(r.ppto_vigente_usd), 0);
    const ejec = finRows.reduce((s, r) => s + num(r.ejecutado_usd), 0);
    const comp = finRows.reduce((s, r) => s + num(r.comprometido_usd), 0);
    const saldo = ppto - ejec - comp;
    const pctSaldo = ppto > 0 ? (saldo / ppto) * 100 : 0;
    return { ppto, ejec, comp, saldo, pctSaldo };
  }, [finRows]);

  const porFuente = useMemo(() => {
    const m = new Map<string, { ppto: number; ejec: number; comp: number }>();
    for (const r of finRows) {
      const k = r.fuente ?? "—";
      const cur = m.get(k) ?? { ppto: 0, ejec: 0, comp: 0 };
      cur.ppto += num(r.ppto_vigente_usd);
      cur.ejec += num(r.ejecutado_usd);
      cur.comp += num(r.comprometido_usd);
      m.set(k, cur);
    }
    const orden = ["SECO", "CM", "CNM"];
    return Array.from(m.entries()).map(([fuente, v]) => ({
      fuente, ...v, pct: v.ppto > 0 ? (v.ejec / v.ppto) * 100 : 0,
    })).sort((a, b) => {
      const ia = orden.indexOf(a.fuente), ib = orden.indexOf(b.fuente);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.fuente.localeCompare(b.fuente);
    });
  }, [finRows]);

  const porActividad = useMemo(() => {
    const m = new Map<string, { ppto: number; ejec: number; comp: number }>();
    for (const r of finRows) {
      if (!r.actividad_id) continue;
      const cur = m.get(r.actividad_id) ?? { ppto: 0, ejec: 0, comp: 0 };
      cur.ppto += num(r.ppto_vigente_usd);
      cur.ejec += num(r.ejecutado_usd);
      cur.comp += num(r.comprometido_usd);
      m.set(r.actividad_id, cur);
    }
    return Array.from(m.entries()).map(([id, v]) => ({
      id,
      codigo: actMap.get(id)?.codigo ?? "",
      descripcion: actMap.get(id)?.descripcion ?? "",
      ppto: v.ppto,
      ejec: v.ejec,
      comp: v.comp,
      saldo: v.ppto - v.ejec - v.comp,
      pct: v.ppto > 0 ? (v.ejec / v.ppto) * 100 : 0,
    })).sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [finRows, actMap]);

  // Cumplimiento de la meta por trimestre y partida (meta del anexo vs registrado en el trimestre).
  const metaRows = metaQ.data ?? [];
  const anexo = anexoMeta(metaRows[0]?.mecanismo);
  const trimestreData = useMemo(() => {
    const periodos = periodosConMeta(metaRows);
    return periodos.map((periodo) => {
      const dePeriodo = metaRows.filter((r) => r.periodo === periodo);
      const fuentes = (["SECO", "CM", "CNM"] as const).map((f) => {
        const suma = sumarMeta(dePeriodo.filter((r) => r.fuente === f));
        return { fuente: f, suma, aporte: aporteAdicionalTrimestre(f, suma) };
      });
      return { periodo, fuentes };
    });
  }, [metaRows]);

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <header>
        <h1 className="text-lg font-semibold">{titulo}</h1>
        <p className="text-sm text-muted-foreground">{subtitulo}</p>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <SummaryCard label="Presupuesto vigente" value={fmtUSD(totals.ppto)} />
        <SummaryCard label="Ejecutado acumulado" value={fmtUSD(totals.ejec)} tone="warn" />
        <SummaryCard label="Comprometido (contratos)" value={fmtUSD(totals.comp)} tone="info" />
        <SummaryCard
          label="Saldo disponible real"
          value={fmtUSD(totals.saldo)}
          extra={<div className="text-xs text-muted-foreground mt-1 tabular-nums">{totals.pctSaldo.toFixed(1)}% del presupuesto</div>}
        />
      </section>

      <Card>
        <CardHeader><CardTitle className="text-base">Desglose por fuente</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Partida</TableHead>
                <TableHead className="text-right">Presupuesto vigente</TableHead>
                <TableHead className="text-right">Ejecutado</TableHead>
                <TableHead className="text-right">Comprometido</TableHead>
                <TableHead className="text-right">% Ejecución</TableHead>
                <TableHead>Semáforo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {porFuente.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground py-4">Sin datos</TableCell></TableRow>
              ) : porFuente.map((f) => (
                <TableRow key={f.fuente}>
                  <TableCell className="font-medium">{f.fuente}</TableCell>
                  <TableCell className="text-right">{fmtUSD(f.ppto)}</TableCell>
                  <TableCell className="text-right">{fmtUSD(f.ejec)}</TableCell>
                  <TableCell className="text-right">{fmtUSD(f.comp)}</TableCell>
                  <TableCell className="text-right">{Math.min(f.pct, 100).toFixed(1)}%</TableCell>
                  <TableCell>{(() => { const b = pctEjecBadge(f.pct, f.ppto); return <Badge className={`${b.cls} hover:${b.cls}`}>{b.label}</Badge>; })()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Desglose por actividad</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Actividad</TableHead>
                  <TableHead className="text-right">Presupuesto vigente</TableHead>
                  <TableHead className="text-right">Ejecutado</TableHead>
                  <TableHead className="text-right">Comprometido</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead className="text-right">% Ejec.</TableHead>
                  <TableHead>Semáforo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {porActividad.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground py-4">Sin datos</TableCell></TableRow>
                ) : porActividad.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="max-w-[320px]">
                      <div className="font-mono text-xs">{a.codigo}</div>
                      <div className="text-sm truncate" title={a.descripcion}>{a.descripcion}</div>
                    </TableCell>
                    <TableCell className="text-right">{fmtUSD(a.ppto)}</TableCell>
                    <TableCell className="text-right">{fmtUSD(a.ejec)}</TableCell>
                    <TableCell className="text-right">{fmtUSD(a.comp)}</TableCell>
                    <TableCell className="text-right">{fmtUSD(a.saldo)}</TableCell>
                    <TableCell className="text-right">{Math.min(a.pct, 100).toFixed(1)}%</TableCell>
                    <TableCell>{(() => { const b = pctEjecBadge(a.pct, a.ppto); return <Badge className={`${b.cls} hover:${b.cls}`}>{b.label}</Badge>; })()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cumplimiento de la meta por trimestre</CardTitle>
          <p className="text-xs text-muted-foreground">
            Meta financiera del trimestre ({anexo}) contra lo registrado en ese trimestre, por partida. Las regularizaciones no suman. Es la misma información del modo trimestre de Avance de ejecución.
          </p>
        </CardHeader>
        <CardContent>
          {metaQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : trimestreData.length === 0 ? (
            <p className="text-sm text-muted-foreground">La entidad no tiene meta trimestral cargada.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Trimestre</TableHead>
                    <TableHead>Partida</TableHead>
                    <TableHead className="text-right">Meta</TableHead>
                    <TableHead className="text-right">Registrado</TableHead>
                    <TableHead className="text-right">% Cumplimiento</TableHead>
                    <TableHead>Semáforo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {trimestreData.flatMap((t) =>
                    t.fuentes.map((f, i) => {
                      const pct = f.suma.pct;
                      const b = pct === null ? null : pctEjecBadge(pct, f.suma.meta);
                      return (
                        <TableRow key={`${t.periodo}-${f.fuente}`}>
                          <TableCell className="font-medium">{i === 0 ? etiquetaTrimestre(t.periodo) : ""}</TableCell>
                          <TableCell>{f.fuente}</TableCell>
                          <TableCell className="text-right">{f.suma.meta > 0 ? fmtUSD(f.suma.meta) : "—"}</TableCell>
                          <TableCell className="text-right">{fmtUSD(f.suma.ejecutado)}</TableCell>
                          <TableCell className="text-right">
                            {pct === null ? "—" : `${(topePctFinanciero(pct) ?? 0).toFixed(1)}%`}
                            {f.aporte > 0 && (
                              <div className="text-[11px] text-muted-foreground">Aporte adicional: USD {fmtMontoExcedente(f.aporte)}</div>
                            )}
                          </TableCell>
                          <TableCell>
                            {b ? <Badge className={`${b.cls} hover:${b.cls}`}>{b.label}</Badge> : <span className="text-xs text-muted-foreground">{f.suma.sinMeta ? "Sin meta" : "—"}</span>}
                          </TableCell>
                        </TableRow>
                      );
                    }),
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryCard({
  label, value, tone, extra,
}: { label: string; value: string; tone?: "ok" | "warn" | "danger" | "info"; extra?: React.ReactNode }) {
  const toneCls =
    tone === "ok" ? "text-green-700" :
    tone === "warn" ? "text-amber-700" :
    tone === "danger" ? "text-red-700" :
    tone === "info" ? "text-blue-700" : "text-foreground";
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`text-xl font-semibold mt-1 ${toneCls}`}>{value}</div>
        {extra}
      </CardContent>
    </Card>
  );
}