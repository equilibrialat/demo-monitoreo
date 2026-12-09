/**
 * IND-08 — Fortalecimiento de Capacidades.
 *
 * Réplica de la vista "B. Fortalecimiento de Capacidades" del tablero Power BI
 * (sidebar "Capacitación"), sobre los datos REALES de las tramas de capacitación
 * ya cargadas por MEL. Agrega la familia de indicadores de capacitación:
 *   - R2.P3.I1  MIPYME y organizaciones capacitadas (acciones formativas)
 *   - R2.I5     Personas que adquieren/mejoran capacidades y certifican
 *   - R2.P5.I2  Personas cuyas competencias laborales son evaluadas/certificadas
 *
 * Fuente: vistas públicas anonimizadas ya existentes (IND-04), sin SQL nuevo:
 *   - v_contribucion_detalle_publico (detalle por participante, campos_json)
 *   - v_contribucion_indicador_publico (valor vigente por indicador)
 *   - indicadores_programa_catalogo (denominación + meta)
 * Lectura transversal para TODOS los perfiles (las vistas no aplican RLS de
 * entidad y no exponen datos personales). Cast local porque las vistas no están
 * en types.ts (se regeneran desde Lovable).
 *
 * Valores de campos confirmados contra las tramas: TIPO_ACCION_FORMATIVA =
 * CAPACITACION / ASISTENCIA TECNICA / FORMACION DE FORMADORES; afirmativo = "SI".
 */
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
  PieChart,
  Pie,
  Cell,
  Legend,
  Tooltip as RTooltip,
} from "recharts";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { traerTodo } from "@/lib/traer-todo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Download, GraduationCap, Users, Award } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseMeta } from "@/components/indicadores-programa/use-avance-programa";
import { rangoEtario, ORDEN_ETARIO, avanceAgregado, type ContribPublicaRow } from "@/lib/indicadores-dashboards";
import { useValorPrograma, valorMostrado } from "@/components/indicadores-programa/use-valor-programa";
import { MapaPeru } from "@/components/mapa-peru";
import { demoWb } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/capacitacion")({
  component: Page,
  head: () => ({ meta: [{ title: "Fortalecimiento de Capacidades · Monitoreo demo" }] }),
});

const COD = { CAP: "R2.P3.I1", ADQ: "R2.I5", CERT: "R2.P5.I2" } as const;
const COD_LIST = [COD.CAP, COD.ADQ, COD.CERT];

type DetalleRow = {
  indicador_codigo: string;
  entidad_id: string;
  entidad_nombre: string;
  mecanismo: "A" | "B";
  anio: number;
  numero_periodo: number | null;
  genero: string | null;
  region: string | null;
  campos_json: Record<string, unknown>;
};
type CatRow = { codigo: string; denominacion: string; unidad_medida: string | null; meta_programa: string | null; meta_numerica: number | null };

const PALETA = ["#6b8e23", "#b8860b", "#8b5e3c", "#4a7c59", "#c46210", "#7d6608", "#556b2f", "#a0522d"];
const GEN_COLOR = { F: "#c2410c", M: "#4a7c59" };
const fmt = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
const pct1 = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)}%`);

const norm = (v: unknown) => (v == null ? "" : String(v).trim());
const esSi = (v: unknown) => norm(v).toUpperCase() === "SI";
const campo = (d: DetalleRow, k: string) => norm(d.campos_json[k]);

/** Conteo por valor de un campo del campos_json (descarta vacíos). */
function cuentaCampo(rows: DetalleRow[], k: string, opts?: { top?: number }): { name: string; value: number }[] {
  const m = new Map<string, number>();
  for (const d of rows) {
    const v = campo(d, k);
    if (v === "") continue;
    m.set(v, (m.get(v) ?? 0) + 1);
  }
  let arr = [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  if (opts?.top && arr.length > opts.top) {
    const resto = arr.slice(opts.top).reduce((s, x) => s + x.value, 0);
    arr = [...arr.slice(0, opts.top), { name: "Otros", value: resto }];
  }
  return arr;
}

function KPI({ label, value, icon: Icon, sub }: { label: string; value: string; icon?: React.ComponentType<{ className?: string }>; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />}
        <span>{label}</span>
      </div>
      <div className="mt-1 text-2xl font-semibold text-foreground">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function DonutCard({ titulo, data }: { titulo: string; data: { name: string; value: number }[] }) {
  return (
    <Card>
      <CardHeader className="py-3"><CardTitle className="text-sm">{titulo}</CardTitle></CardHeader>
      <CardContent className="pt-0">
        {data.length === 0 ? (
          <p className="p-6 text-center text-xs text-muted-foreground">Sin datos.</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                {data.map((_, i) => <Cell key={i} fill={PALETA[i % PALETA.length]} />)}
              </Pie>
              <RTooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

function BarrasCard({ titulo, data }: { titulo: string; data: { name: string; value: number }[] }) {
  return (
    <Card>
      <CardHeader className="py-3"><CardTitle className="text-sm">{titulo}</CardTitle></CardHeader>
      <CardContent className="pt-0">
        {data.length === 0 ? (
          <p className="p-6 text-center text-xs text-muted-foreground">Sin datos.</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data} margin={{ left: 0, right: 8, bottom: 30 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={54} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
              <RTooltip />
              <Bar dataKey="value" fill={PALETA[1]} radius={[4, 4, 0, 0]} label={{ position: "top", fontSize: 11 }} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

function Page() {
  const [anio, setAnio] = useState<string>("todos");

  const { data: detalle = [], isLoading } = useQuery({
    queryKey: ["cap-detalle"],
    queryFn: async () => {
      return traerTodo<DetalleRow>(() =>
        (supabase as any)
          .from("v_contribucion_detalle_publico")
          .select("indicador_codigo, entidad_id, entidad_nombre, mecanismo, anio, numero_periodo, genero, region, campos_json")
          .in("indicador_codigo", COD_LIST),
      );
    },
  });

  const { data: contribs = [] } = useQuery({
    queryKey: ["cap-contribs"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("v_contribucion_indicador_publico")
        .select("indicador_codigo, entidad_id, anio, numero_periodo, valor_numerico")
        .in("indicador_codigo", COD_LIST);
      if (error) throw error;
      return (data ?? []) as ContribPublicaRow[];
    },
  });

  const { data: catalogo = [] } = useQuery({
    queryKey: ["cap-catalogo"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, denominacion, unidad_medida, meta_programa, meta_numerica")
        .in("codigo", COD_LIST);
      if (error) throw error;
      return (data ?? []) as CatRow[];
    },
  });

  const anios = useMemo(() => [...new Set(detalle.map((d) => d.anio))].sort((a, b) => b - a), [detalle]);
  const det = useMemo(
    () => (anio === "todos" ? detalle : detalle.filter((d) => d.anio === Number(anio))),
    [detalle, anio],
  );

  const detP3 = useMemo(() => det.filter((d) => d.indicador_codigo === COD.CAP), [det]);
  const detI5 = useMemo(() => det.filter((d) => d.indicador_codigo === COD.ADQ), [det]);
  const detP5 = useMemo(() => det.filter((d) => d.indicador_codigo === COD.CERT), [det]);

  // KPIs por tipo de acción formativa (R2.P3.I1) + certificación (R2.P5.I2)
  const porTipo = useMemo(() => cuentaCampo(detP3, "TIPO_ACCION_FORMATIVA"), [detP3]);
  const nTipo = (t: string) => porTipo.find((x) => x.name.toUpperCase() === t)?.value ?? 0;
  const certificaron = useMemo(() => detP5.filter((d) => esSi(d.campos_json["APROBO_CERTIFICADO"])).length, [detP5]);

  // Género de participantes de acciones formativas (R2.P3.I1)
  const genero = useMemo(() => {
    let f = 0, m = 0;
    for (const d of detP3) {
      if (d.genero === "F") f++;
      else if (d.genero === "M") m++;
    }
    const tot = f + m;
    return { f, m, tot, pf: tot ? (f / tot) * 100 : null, pm: tot ? (m / tot) * 100 : null };
  }, [detP3]);

  // Barras apiladas por rango etario y género (R2.P3.I1)
  const edadGenero = useMemo(() => {
    const base = ORDEN_ETARIO.map((r) => ({ rango: r, Femenino: 0, Masculino: 0 }));
    for (const d of detP3) {
      const rg = rangoEtario(d.campos_json["FEC_NAC_PARTICIPANTE"]);
      if (!rg) continue;
      const slot = base.find((x) => x.rango === rg);
      if (!slot) continue;
      if (d.genero === "F") slot.Femenino++;
      else if (d.genero === "M") slot.Masculino++;
    }
    return base;
  }, [detP3]);

  // Tabla evaluadas/certificadas por departamento (R2.P5.I2)
  const porDepto = useMemo(() => {
    const m = new Map<string, { evaluadas: number; certificadas: number }>();
    for (const d of detP5) {
      const dep = campo(d, "DEPARTAMENTO_PROCEDENCIA") || "—";
      const r = m.get(dep) ?? { evaluadas: 0, certificadas: 0 };
      r.evaluadas += 1;
      if (esSi(d.campos_json["APROBO_CERTIFICADO"])) r.certificadas += 1;
      m.set(dep, r);
    }
    return [...m.entries()]
      .map(([depto, v]) => ({ depto, ...v, pct: v.evaluadas ? (v.certificadas / v.evaluadas) * 100 : null }))
      .sort((a, b) => b.evaluadas - a.evaluadas);
  }, [detP5]);

  // Comparación: recibió acción formativa (R2.I5) vs certificó competencias (R2.P5.I2)
  const comparativo = useMemo(
    () => [
      { name: "Recibió acción formativa", value: detI5.filter((d) => esSi(d.campos_json["RECIBIO_ACCION_FORMATIVA"])).length },
      { name: "Certificó competencias", value: certificaron },
    ],
    [detI5, certificaron],
  );

  // Indicadores relacionados: valor vigente vs meta
  const valores = useMemo(() => avanceAgregado(contribs), [contribs]);
  const { data: consolidados } = useValorPrograma();
  const relacionados = useMemo(
    () =>
      COD_LIST.map((c) => {
        const cat = catalogo.find((x) => x.codigo === c);
        const val = valorMostrado(c, consolidados, valores).valor;
        const meta = parseMeta(cat?.meta_numerica);
        return {
          codigo: c,
          denominacion: cat?.denominacion ?? c,
          valor: val,
          meta,
          pct: val != null && meta != null && meta > 0 ? (val / meta) * 100 : null,
        };
      }),
    [catalogo, valores, consolidados],
  );

  const totalOrg = useMemo(() => new Set(detP3.map((d) => d.entidad_id)).size, [detP3]);

  const exportar = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(porTipo.map((r) => ({ "Tipo de acción formativa": r.name, Personas: r.value }))),
      "Tipo acción",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        porDepto.map((r) => ({
          Departamento: r.depto,
          Evaluadas: r.evaluadas,
          Certificadas: r.certificadas,
          "% aprobación": r.pct != null ? Number(r.pct.toFixed(1)) : "",
        })),
      ),
      "Certificación x depto",
    );
    XLSX.writeFile(demoWb(wb), "fortalecimiento_capacidades.xlsx");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-2 sm:p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Fortalecimiento de Capacidades</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Acciones formativas, mejora de capacidades y certificación de competencias del Programa,
            a partir de las tramas de capacitación reportadas por las entidades.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {anios.length > 1 && (
            <Select value={anio} onValueChange={setAnio}>
              <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {anios.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={exportar} disabled={det.length === 0}>
            <Download className="h-4 w-4" /> Exportar
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/indicadores"><ArrowLeft className="h-4 w-4" /> Tablero de Indicadores</Link>
          </Button>
        </div>
      </header>

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">Cargando…</div>
      ) : det.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Aún no hay tramas de capacitación cargadas. MEL puede importarlas desde "Indicadores de Programa → Cargar trama".
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KPI label="Capacitaciones" value={fmt.format(nTipo("CAPACITACION"))} icon={GraduationCap} sub="acciones de capacitación" />
            <KPI label="Asistencia técnica" value={fmt.format(nTipo("ASISTENCIA TECNICA"))} icon={GraduationCap} />
            <KPI label="Formación de formadores" value={fmt.format(nTipo("FORMACION DE FORMADORES"))} icon={GraduationCap} />
            <KPI label="Certificaron competencias" value={fmt.format(certificaron)} icon={Award} sub="aprobó certificación (CCL)" />
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KPI label="Personas en acciones formativas" value={fmt.format(detP3.length)} icon={Users} />
            <KPI label="Personas evaluadas" value={fmt.format(detP5.length)} icon={Award} />
            <KPI label="Organizaciones participantes" value={fmt.format(totalOrg)} sub="iniciativas / proyectos" />
            <div className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground"><Users className="h-3.5 w-3.5" /><span>Participación por género</span></div>
              <div className="mt-2 flex items-end gap-4">
                <div>
                  <div className="text-lg font-semibold" style={{ color: GEN_COLOR.F }}>{fmt.format(genero.f)}</div>
                  <div className="text-[11px] text-muted-foreground">Femenino {pct1(genero.pf)}</div>
                </div>
                <div>
                  <div className="text-lg font-semibold" style={{ color: GEN_COLOR.M }}>{fmt.format(genero.m)}</div>
                  <div className="text-[11px] text-muted-foreground">Masculino {pct1(genero.pm)}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Gráficos principales */}
          <div className="grid gap-4 md:grid-cols-2">
            <DonutCard titulo="Personas por tipo de acción formativa" data={porTipo} />
            <Card>
              <CardHeader className="py-3"><CardTitle className="text-sm">Capacitadas por rango etario y género</CardTitle></CardHeader>
              <CardContent className="pt-0">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={edadGenero} margin={{ left: 0, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis dataKey="rango" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
                    <RTooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Femenino" stackId="g" fill={GEN_COLOR.F} radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Masculino" stackId="g" fill={GEN_COLOR.M} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <DonutCard titulo="Por modalidad" data={cuentaCampo(detP3, "MODALIDAD_ACCION FORMATIVA")} />
            <DonutCard titulo="Aplicó el aprendizaje" data={cuentaCampo(detP3, "APLICO_APRENDIZAJE")} />
            <BarrasCard titulo="Por cadena de valor" data={cuentaCampo(detP3, "CdV", { top: 8 })} />
            <BarrasCard titulo="Recibió acción formativa vs. certificó competencias" data={comparativo} />
          </div>

          {/* Mapa de capacitación por departamento */}
          <Card>
            <CardHeader className="py-3">
              <CardTitle className="text-base">Personas capacitadas por departamento</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <MapaPeru
                data={cuentaCampo(detP3, "DEPARTAMENTO_ACCION FORMATIVA")}
                unidad="personas"
              />
            </CardContent>
          </Card>

          {/* Tabla certificación por departamento */}
          <Card>
            <CardHeader className="py-3"><CardTitle className="text-base">Evaluadas y certificadas por departamento</CardTitle></CardHeader>
            <CardContent className="pt-0">
              {porDepto.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">Sin datos de certificación.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr className="border-b">
                        <th className="p-2">Departamento</th>
                        <th className="p-2 text-right">Evaluadas</th>
                        <th className="p-2 text-right">Certificadas</th>
                        <th className="p-2 text-right">% aprobación</th>
                      </tr>
                    </thead>
                    <tbody>
                      {porDepto.map((r) => (
                        <tr key={r.depto} className="border-b">
                          <td className="p-2 font-medium">{r.depto}</td>
                          <td className="p-2 text-right tabular-nums">{fmt.format(r.evaluadas)}</td>
                          <td className="p-2 text-right tabular-nums">{fmt.format(r.certificadas)}</td>
                          <td className="p-2 text-right tabular-nums">{pct1(r.pct)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Indicadores relacionados */}
          <Card>
            <CardHeader className="py-3"><CardTitle className="text-base">Indicadores de capacitación (avance vs. meta)</CardTitle></CardHeader>
            <CardContent className="pt-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="p-2">Código</th>
                      <th className="p-2 min-w-[280px]">Indicador</th>
                      <th className="p-2 text-right">Valor del programa</th>
                      <th className="p-2 text-right">Meta</th>
                      <th className="p-2 text-right">% avance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {relacionados.map((r) => (
                      <tr key={r.codigo} className="border-b align-top">
                        <td className="p-2 font-mono text-xs">
                          <Link to="/dashboard/indicadores/tablero/$codigo" params={{ codigo: r.codigo }} className="text-primary hover:underline">
                            {r.codigo}
                          </Link>
                        </td>
                        <td className="p-2">{r.denominacion}</td>
                        <td className="p-2 text-right tabular-nums">{r.valor != null ? fmt.format(r.valor) : "—"}</td>
                        <td className="p-2 text-right tabular-nums">{r.meta != null ? fmt.format(r.meta) : "—"}</td>
                        <td className="p-2 text-right">
                          <Badge
                            className={cn(
                              "font-medium",
                              r.pct == null ? "bg-muted text-muted-foreground"
                                : r.pct >= 100 ? "bg-emerald-100 text-emerald-800"
                                : r.pct >= 66 ? "bg-lime-100 text-lime-800"
                                : r.pct >= 36 ? "bg-amber-100 text-amber-800"
                                : "bg-red-100 text-red-800",
                            )}
                          >
                            {pct1(r.pct)}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
