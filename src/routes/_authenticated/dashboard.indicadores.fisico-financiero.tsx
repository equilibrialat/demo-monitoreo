/**
 * IND-07 — Progreso Físico-Financiero del Programa.
 *
 * Réplica de las vistas "A. Reporte de Progreso Físico Financiero" y
 * "Detalle de Progreso Físico-Financiero" del tablero Power BI del equipo MEL,
 * sobre los datos REALES de planificación/actividades/presupuesto de la app.
 *
 * Fuente: vista `v_avance_fisico_financiero_publico` (creada por canal Lovable,
 * IND-07): espejo transversal (no-demo) de `v_avance_ejecucion` + `mecanismo`
 * de la entidad, con `security_invoker = off` para lectura de todos los perfiles
 * sin RLS de entidad. No hay datos personales (solo presupuesto y metas físicas).
 * La vista aún no está en types.ts (se regenera desde Lovable), por eso el cast.
 *
 * Semántica financiera BLOQUEADA (CLAUDE.md): avance = ejecutado + comprometido;
 * % avance = avance ÷ presupuesto vigente. El IGV se recupera aparte, no entra.
 * El físico es independiente de la fuente (misma meta para SECO/CM/CNM).
 *
 * Toggles de fuente: Total (SECO+CM+CNM) / Cofinanciamiento SeCo (SECO) /
 * Contrapartida (CM = monetaria + CNM = no monetaria).
 *
 * Semáforo físico y presupuestal de 5 niveles (misma escala del programa):
 * 100% culminado · 66–99% avanzado · 36–65% intermedio · 1–35% en inicio ·
 * 0%/sin dato no iniciado. Compartido Mec A y Mec B.
 */
import { montoUSD } from "@/lib/moneda";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
  Tooltip as RTooltip,
} from "recharts";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { demoWb } from "@/lib/demo-renombrar";

export const Route = createFileRoute(
  "/_authenticated/dashboard/indicadores/fisico-financiero",
)({
  component: Page,
  head: () => ({ meta: [{ title: "Progreso Físico-Financiero · Monitoreo demo" }] }),
});

type Mecanismo = "A" | "B";
type FuenteFiltro = "TOTAL" | "SECO" | "CONTRAPARTIDA";
type Nivel = "resultado" | "producto" | "actividad";

type VistaRow = {
  entidad_id: string;
  entidad: string | null;
  mecanismo: Mecanismo;
  fuente: string | null;
  nivel: Nivel;
  resultado: string | null;
  producto: string | null;
  actividad: string | null;
  actividad_desc: string | null;
  ppto_planificado_usd: number | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  avance_acumulado_usd: number | null;
  saldo_usd: number | null;
  pct_avance: number | null;
  meta_fisica: number | null;
  ejecutado_fisico: number | null;
  pct_fisico: number | null;
  unidad_fisica: string | null;
};

// ── Estados físicos (5 niveles, escala del programa) ────────────────────────
type Estado = "culminado" | "avanzado" | "intermedio" | "en_inicio" | "no_iniciado";
const ESTADO_ORDER: Estado[] = ["culminado", "avanzado", "intermedio", "en_inicio", "no_iniciado"];
const ESTADO_LABEL: Record<Estado, string> = {
  culminado: "Culminado",
  avanzado: "Avanzado",
  intermedio: "Intermedio",
  en_inicio: "En inicio",
  no_iniciado: "No iniciado",
};
const ESTADO_RANGO: Record<Estado, string> = {
  culminado: "100%",
  avanzado: "66–99%",
  intermedio: "36–65%",
  en_inicio: "1–35%",
  no_iniciado: "0% / sin dato",
};
const ESTADO_CLASE: Record<Estado, string> = {
  culminado: "bg-emerald-100 text-emerald-800",
  avanzado: "bg-lime-100 text-lime-800",
  intermedio: "bg-amber-100 text-amber-800",
  en_inicio: "bg-red-100 text-red-800",
  no_iniciado: "bg-muted text-muted-foreground",
};
const ESTADO_COLOR: Record<Estado, string> = {
  culminado: "#059669",
  avanzado: "#65a30d",
  intermedio: "#d97706",
  en_inicio: "#dc2626",
  no_iniciado: "#9ca3af",
};

/** Clasifica un % (0–100+) en uno de los 5 estados del programa. */
function estadoDePct(pct: number | null): Estado {
  if (pct == null) return "no_iniciado";
  if (pct >= 100) return "culminado";
  if (pct >= 66) return "avanzado";
  if (pct >= 36) return "intermedio";
  if (pct > 0) return "en_inicio";
  return "no_iniciado";
}

/** ¿La fuente (SECO/CM/CNM) entra en el filtro elegido? */
function fuenteEnFiltro(f: string | null, filtro: FuenteFiltro): boolean {
  const up = (f ?? "").toUpperCase();
  if (filtro === "TOTAL") return up === "SECO" || up === "CM" || up === "CNM";
  if (filtro === "SECO") return up === "SECO";
  return up === "CM" || up === "CNM"; // CONTRAPARTIDA = monetaria + no monetaria
}

const FUENTE_LABEL: Record<FuenteFiltro, string> = {
  TOTAL: "Total del proyecto",
  SECO: "Cofinanciamiento SeCo",
  CONTRAPARTIDA: "Contrapartida",
};

const fmtUSD = (n: number) =>
  montoUSD(n, 0);
const fmtPct = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);
const fmtNum = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });

// ── Agregación por entidad ──────────────────────────────────────────────────
interface EntAgg {
  entidad_id: string;
  nombre: string;
  mecanismo: Mecanismo;
  // Financiero (según fuente elegida)
  planificado: number;
  vigente: number;
  ejecutado: number;
  comprometido: number;
  avance: number;
  saldo: number;
  pctFin: number | null; // avance ÷ vigente
  // Físico (independiente de la fuente)
  actTotal: number;
  porEstado: Record<Estado, number>;
  pctFisico: number | null; // culminadas ÷ planificadas (estilo tablero Power BI)
}

function nuevoPorEstado(): Record<Estado, number> {
  return { culminado: 0, avanzado: 0, intermedio: 0, en_inicio: 0, no_iniciado: 0 };
}

function agregarPorEntidad(rows: VistaRow[], filtro: FuenteFiltro): EntAgg[] {
  const porEnt = new Map<
    string,
    {
      nombre: string;
      mecanismo: Mecanismo;
      resRows: VistaRow[]; // nivel resultado (para financiero, ya agregado por la vista)
      actPct: Map<string, number | null>; // actividad → pct_fisico (dedupe entre fuentes)
    }
  >();

  for (const r of rows) {
    let e = porEnt.get(r.entidad_id);
    if (!e) {
      e = {
        nombre: r.entidad ?? "—",
        mecanismo: r.mecanismo,
        resRows: [],
        actPct: new Map(),
      };
      porEnt.set(r.entidad_id, e);
    }
    if (r.nivel === "resultado") e.resRows.push(r);
    if (r.nivel === "actividad" && r.actividad) {
      // Física por actividad: misma meta entre fuentes → tomar el primer % con dato.
      const prev = e.actPct.get(r.actividad);
      if (prev === undefined || (prev == null && r.pct_fisico != null)) {
        e.actPct.set(r.actividad, r.pct_fisico ?? null);
      }
    }
  }

  const out: EntAgg[] = [];
  for (const [entidad_id, e] of porEnt) {
    let planificado = 0, vigente = 0, ejecutado = 0, comprometido = 0, avance = 0, saldo = 0;
    for (const r of e.resRows) {
      if (!fuenteEnFiltro(r.fuente, filtro)) continue;
      planificado += Number(r.ppto_planificado_usd ?? 0);
      vigente += Number(r.ppto_vigente_usd ?? 0);
      ejecutado += Number(r.ejecutado_usd ?? 0);
      comprometido += Number(r.comprometido_usd ?? 0);
      avance += Number(r.avance_acumulado_usd ?? 0);
      saldo += Number(r.saldo_usd ?? 0);
    }
    const porEstado = nuevoPorEstado();
    for (const pct of e.actPct.values()) {
      porEstado[estadoDePct(pct)] += 1;
    }
    const actTotal = e.actPct.size;
    out.push({
      entidad_id,
      nombre: e.nombre,
      mecanismo: e.mecanismo,
      planificado,
      vigente,
      ejecutado,
      comprometido,
      avance,
      saldo,
      pctFin: vigente > 0 ? (avance / vigente) * 100 : null,
      actTotal,
      porEstado,
      pctFisico: actTotal > 0 ? (porEstado.culminado / actTotal) * 100 : null,
    });
  }
  out.sort((a, b) => a.mecanismo.localeCompare(b.mecanismo) || a.nombre.localeCompare(b.nombre));
  return out;
}

interface Totales {
  planificado: number;
  vigente: number;
  ejecutado: number;
  comprometido: number;
  avance: number;
  saldo: number;
  pctFin: number | null;
  actTotal: number;
  porEstado: Record<Estado, number>;
  pctFisico: number | null;
  enEjecucion: number;
  entidades: number;
}

function totalizar(aggs: EntAgg[]): Totales {
  const t: Totales = {
    planificado: 0, vigente: 0, ejecutado: 0, comprometido: 0, avance: 0, saldo: 0,
    pctFin: null, actTotal: 0, porEstado: nuevoPorEstado(), pctFisico: null,
    enEjecucion: 0, entidades: aggs.length,
  };
  for (const a of aggs) {
    t.planificado += a.planificado;
    t.vigente += a.vigente;
    t.ejecutado += a.ejecutado;
    t.comprometido += a.comprometido;
    t.avance += a.avance;
    t.saldo += a.saldo;
    t.actTotal += a.actTotal;
    for (const s of ESTADO_ORDER) t.porEstado[s] += a.porEstado[s];
    const iniciadas = a.actTotal - a.porEstado.no_iniciado;
    if (a.avance > 0 || iniciadas > 0) t.enEjecucion += 1;
  }
  t.pctFin = t.vigente > 0 ? (t.avance / t.vigente) * 100 : null;
  t.pctFisico = t.actTotal > 0 ? (t.porEstado.culminado / t.actTotal) * 100 : null;
  return t;
}

// ── UI helpers ──────────────────────────────────────────────────────────────
function KPI({
  label, value, sub, tone,
}: { label: string; value: string; sub?: string; tone?: Estado }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        {tone && (
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: ESTADO_COLOR[tone] }} />
        )}
      </div>
      <div className="mt-1 text-xl font-semibold text-foreground">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function PctBadge({ pct }: { pct: number | null }) {
  const est = estadoDePct(pct);
  return (
    <span
      className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", ESTADO_CLASE[est])}
      title={ESTADO_LABEL[est]}
    >
      {pct == null ? "—" : `${pct.toFixed(1)}%`}
    </span>
  );
}

function Page() {
  const [fuente, setFuente] = useState<FuenteFiltro>("TOTAL");
  const [vista, setVista] = useState<"resumen" | "detalle">("resumen");
  const [ejeChart, setEjeChart] = useState<"mecanismo" | "iniciativa" | "proyecto">("mecanismo");

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["ind-fisico-financiero-publico"],
    queryFn: async () => {
      // Cast: la vista no está en types.ts todavía (ver cabecera del archivo).
      const { data, error } = await (supabase as any)
        .from("v_avance_fisico_financiero_publico")
        .select("*");
      if (error) throw error;
      return (data ?? []) as VistaRow[];
    },
  });

  const aggs = useMemo(() => agregarPorEntidad(rows, fuente), [rows, fuente]);
  const total = useMemo(() => totalizar(aggs), [aggs]);
  const mecA = useMemo(() => aggs.filter((a) => a.mecanismo === "A"), [aggs]);
  const mecB = useMemo(() => aggs.filter((a) => a.mecanismo === "B"), [aggs]);

  // Datos de gráficos
  const chartActividades = useMemo(() => {
    if (ejeChart === "mecanismo") {
      return (["A", "B"] as Mecanismo[]).map((m) => {
        const g = aggs.filter((a) => a.mecanismo === m);
        return {
          name: m === "A" ? "Mecanismo A" : "Mecanismo B",
          finalizadas: g.reduce((s, a) => s + a.porEstado.culminado, 0),
          programadas: g.reduce((s, a) => s + a.actTotal, 0),
        };
      });
    }
    const g = ejeChart === "iniciativa" ? mecA : mecB;
    return g.map((a) => ({
      name: a.nombre,
      finalizadas: a.porEstado.culminado,
      programadas: a.actTotal,
    }));
  }, [aggs, mecA, mecB, ejeChart]);

  const chartPresupuesto = useMemo(
    () =>
      (["A", "B"] as Mecanismo[]).map((m) => {
        const g = aggs.filter((a) => a.mecanismo === m);
        return {
          name: m === "A" ? "Mecanismo A" : "Mecanismo B",
          ejecutado: Math.round(g.reduce((s, a) => s + a.avance, 0)),
          planificado: Math.round(g.reduce((s, a) => s + a.vigente, 0)),
        };
      }),
    [aggs],
  );

  const exportar = () => {
    const wb = XLSX.utils.book_new();
    const resumen = aggs.map((a) => ({
      Grupo: a.mecanismo === "A" ? "Iniciativa (Mec A)" : "Proyecto (Mec B)",
      Nombre: a.nombre,
      "Actividades planificadas": a.actTotal,
      Culminadas: a.porEstado.culminado,
      Avanzadas: a.porEstado.avanzado,
      Intermedio: a.porEstado.intermedio,
      "En inicio": a.porEstado.en_inicio,
      "No iniciadas": a.porEstado.no_iniciado,
      "% avance físico": a.pctFisico != null ? Number(a.pctFisico.toFixed(1)) : "",
      "Presupuesto vigente (USD)": Math.round(a.vigente),
      "Ejecutado (USD)": Math.round(a.ejecutado),
      "Comprometido (USD)": Math.round(a.comprometido),
      "Avance acum. (USD)": Math.round(a.avance),
      "Saldo (USD)": Math.round(a.saldo),
      "% avance financiero": a.pctFin != null ? Number(a.pctFin.toFixed(1)) : "",
    }));
    const ws = XLSX.utils.json_to_sheet(resumen);
    XLSX.utils.book_append_sheet(wb, ws, `Físico-financiero ${fuente}`.slice(0, 31));
    XLSX.writeFile(demoWb(wb), `progreso_fisico_financiero_${fuente.toLowerCase()}.xlsx`);
  };

  const toneFis = estadoDePct(total.pctFisico);
  const toneFin = estadoDePct(total.pctFin);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-2 sm:p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Progreso Físico-Financiero</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Avance físico (actividades por estado) y financiero (ejecución sobre presupuesto
            vigente) del Programa, por iniciativa (Mecanismo A) y proyecto (Mecanismo B). Datos de
            la planificación y ejecución registradas en la plataforma.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportar} disabled={aggs.length === 0}>
            <Download className="h-4 w-4" /> Exportar
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/indicadores">
              <ArrowLeft className="h-4 w-4" /> Tablero de Indicadores
            </Link>
          </Button>
        </div>
      </header>

      {/* Controles: fuente + vista */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex overflow-hidden rounded-md border border-border">
          {(["TOTAL", "SECO", "CONTRAPARTIDA"] as FuenteFiltro[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFuente(f)}
              className={cn(
                "px-3 py-1.5 text-xs font-medium",
                fuente === f ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-muted",
              )}
            >
              {FUENTE_LABEL[f]}
            </button>
          ))}
        </div>
        <div className="inline-flex overflow-hidden rounded-md border border-border">
          {(["resumen", "detalle"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVista(v)}
              className={cn(
                "px-3 py-1.5 text-xs font-medium capitalize",
                vista === v ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-muted",
              )}
            >
              {v === "resumen" ? "Resumen" : "Detalle"}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Cargando…
        </div>
      ) : error ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-destructive">
          No se pudo cargar el progreso físico-financiero.
        </div>
      ) : aggs.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Aún no hay planificación ni ejecución registrada.
        </div>
      ) : vista === "resumen" ? (
        <>
          {/* KPIs físicos */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KPI
              label="En ejecución"
              value={`${total.enEjecucion} de ${total.entidades}`}
              sub="iniciativas y proyectos con avance"
            />
            <KPI label="Avance físico" value={fmtPct(total.pctFisico)} tone={toneFis} sub="actividades culminadas ÷ planificadas" />
            <KPI label="Actividades finalizadas" value={fmtNum.format(total.porEstado.culminado)} />
            <KPI label="Actividades planificadas" value={fmtNum.format(total.actTotal)} />
          </div>

          {/* KPIs financieros */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KPI label="Avance financiero" value={fmtPct(total.pctFin)} tone={toneFin} sub="avance acum. ÷ ppto. vigente" />
            <KPI label="Avance acumulado" value={fmtUSD(total.avance)} sub="ejecutado + comprometido" />
            <KPI label="Presupuesto vigente" value={fmtUSD(total.vigente)} sub={FUENTE_LABEL[fuente]} />
            <KPI label="Saldo" value={fmtUSD(total.saldo)} />
          </div>

          {/* Desglose por estado */}
          <Card>
            <CardHeader className="py-3">
              <CardTitle className="text-base">Actividades por estado de avance</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
                {ESTADO_ORDER.map((s) => (
                  <div key={s} className="rounded-lg border border-border p-3 text-center">
                    <div className="text-2xl font-semibold" style={{ color: ESTADO_COLOR[s] }}>
                      {fmtNum.format(total.porEstado[s])}
                    </div>
                    <div className="text-xs font-medium">{ESTADO_LABEL[s]}</div>
                    <div className="text-[10px] text-muted-foreground">{ESTADO_RANGO[s]}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Gráfico actividades finalizadas vs programadas */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 py-3">
              <CardTitle className="text-base">Actividades finalizadas vs. programadas</CardTitle>
              <div className="inline-flex overflow-hidden rounded-md border border-border text-xs">
                {([
                  ["mecanismo", "Por mecanismo"],
                  ["iniciativa", "Por iniciativa"],
                  ["proyecto", "Por proyecto"],
                ] as const).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEjeChart(k)}
                    className={cn(
                      "px-2.5 py-1 font-medium",
                      ejeChart === k ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={chartActividades} margin={{ top: 8, right: 8, bottom: 40, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="name" angle={-20} textAnchor="end" interval={0} height={60} tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <RTooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="programadas" name="Programadas" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="finalizadas" name="Finalizadas" fill={ESTADO_COLOR.culminado} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Gráfico presupuesto ejecutado vs planificado por mecanismo */}
          <Card>
            <CardHeader className="py-3">
              <CardTitle className="text-base">
                Presupuesto: avance acumulado vs. vigente por mecanismo · {FUENTE_LABEL[fuente]}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={chartPresupuesto} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `USD ${(v / 1000).toLocaleString("en-US")}k`} />
                  <RTooltip formatter={(v: number) => fmtUSD(v)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="planificado" name="Ppto. vigente" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="ejecutado" name="Avance acum." fill="#2563eb" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Leyenda />
        </>
      ) : (
        <>
          {/* KPIs de estado (resumen numérico también en detalle) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            <KPI label="Planificadas" value={fmtNum.format(total.actTotal)} />
            {ESTADO_ORDER.map((s) => (
              <KPI key={s} label={ESTADO_LABEL[s]} value={fmtNum.format(total.porEstado[s])} tone={s} />
            ))}
          </div>

          <TablaDetalle titulo="Progreso según iniciativa (Mecanismo A)" grupo={mecA} etiqueta="Iniciativa" total={total} soloEste="A" />
          <TablaDetalle titulo="Progreso según proyecto (Mecanismo B)" grupo={mecB} etiqueta="Proyecto" total={total} soloEste="B" />
          <TablaEstados titulo="Avance físico según estado · iniciativas (Mec A)" grupo={mecA} etiqueta="Iniciativa" />
          <TablaEstados titulo="Avance físico según estado · proyectos (Mec B)" grupo={mecB} etiqueta="Proyecto" />
          <Leyenda />
        </>
      )}
    </div>
  );
}

function TablaDetalle({
  titulo, grupo, etiqueta, total, soloEste,
}: { titulo: string; grupo: EntAgg[]; etiqueta: string; total: Totales; soloEste: Mecanismo }) {
  const sub = grupo.reduce(
    (acc, a) => {
      acc.actTotal += a.actTotal;
      acc.culminado += a.porEstado.culminado;
      acc.vigente += a.vigente;
      acc.avance += a.avance;
      return acc;
    },
    { actTotal: 0, culminado: 0, vigente: 0, avance: 0 },
  );
  const pctFisSub = sub.actTotal > 0 ? (sub.culminado / sub.actTotal) * 100 : null;
  const pctFinSub = sub.vigente > 0 ? (sub.avance / sub.vigente) * 100 : null;
  void total;
  void soloEste;
  return (
    <Card>
      <CardHeader className="py-3">
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {grupo.length === 0 ? (
          <div className="p-4 text-center text-sm text-muted-foreground">Sin datos.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="p-2">{etiqueta}</th>
                  <th className="p-2 text-right">Activ. plan.</th>
                  <th className="p-2 text-right">Culminadas</th>
                  <th className="p-2 text-right">% avance físico</th>
                  <th className="p-2 text-right">Ppto. vigente</th>
                  <th className="p-2 text-right">Avance acum.</th>
                  <th className="p-2 text-right">% avance presup.</th>
                </tr>
              </thead>
              <tbody>
                {grupo.map((a) => (
                  <tr key={a.entidad_id} className="border-b align-top">
                    <td className="p-2 font-medium">{a.nombre}</td>
                    <td className="p-2 text-right tabular-nums">{fmtNum.format(a.actTotal)}</td>
                    <td className="p-2 text-right tabular-nums">{fmtNum.format(a.porEstado.culminado)}</td>
                    <td className="p-2 text-right"><PctBadge pct={a.pctFisico} /></td>
                    <td className="p-2 text-right tabular-nums">{fmtUSD(a.vigente)}</td>
                    <td className="p-2 text-right tabular-nums">{fmtUSD(a.avance)}</td>
                    <td className="p-2 text-right"><PctBadge pct={a.pctFin} /></td>
                  </tr>
                ))}
                <tr className="border-t-2 bg-muted/40 font-medium">
                  <td className="p-2">Total</td>
                  <td className="p-2 text-right tabular-nums">{fmtNum.format(sub.actTotal)}</td>
                  <td className="p-2 text-right tabular-nums">{fmtNum.format(sub.culminado)}</td>
                  <td className="p-2 text-right"><PctBadge pct={pctFisSub} /></td>
                  <td className="p-2 text-right tabular-nums">{fmtUSD(sub.vigente)}</td>
                  <td className="p-2 text-right tabular-nums">{fmtUSD(sub.avance)}</td>
                  <td className="p-2 text-right"><PctBadge pct={pctFinSub} /></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TablaEstados({ titulo, grupo, etiqueta }: { titulo: string; grupo: EntAgg[]; etiqueta: string }) {
  if (grupo.length === 0) return null;
  return (
    <Card>
      <CardHeader className="py-3">
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="p-2">{etiqueta}</th>
                {ESTADO_ORDER.map((s) => (
                  <th key={s} className="p-2 text-right">{ESTADO_LABEL[s]}</th>
                ))}
                <th className="p-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {grupo.map((a) => (
                <tr key={a.entidad_id} className="border-b">
                  <td className="p-2 font-medium">{a.nombre}</td>
                  {ESTADO_ORDER.map((s) => (
                    <td key={s} className="p-2 text-right tabular-nums">{fmtNum.format(a.porEstado[s])}</td>
                  ))}
                  <td className="p-2 text-right tabular-nums font-medium">{fmtNum.format(a.actTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function Leyenda() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
      <span className="font-medium">Semáforo (físico y presupuestal):</span>
      {ESTADO_ORDER.map((s) => (
        <span key={s} className={cn("inline-flex items-center rounded-full px-2 py-0.5 font-medium", ESTADO_CLASE[s])}>
          {ESTADO_RANGO[s]} {ESTADO_LABEL[s].toLowerCase()}
        </span>
      ))}
    </div>
  );
}
