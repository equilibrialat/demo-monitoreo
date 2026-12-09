/**
 * IND-04 — Dashboard de un indicador del Tablero de Control.
 *
 * Genérico: KPIs desde v_contribucion_indicador_publico (valor vigente =
 * suma del último período aprobado por entidad, vs meta del catálogo) y
 * gráficos recharts calculados del detalle anonimizado
 * (v_contribucion_detalle_publico) según los specs por indicador de
 * `@/lib/indicadores-dashboards` (fallback: proyecto/género/región).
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
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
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
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseMeta, META_POR_DEFINIR } from "@/components/indicadores-programa/use-avance-programa";
import {
  specsPara,
  rangoEtario,
  ORDEN_ETARIO,
  avanceAgregado,
  KPIS_NUMERICOS,
  numDe,
  fmtValorIndicador,
  anioDeTrama,
  type ChartSpec,
  type ContribPublicaRow,
} from "@/lib/indicadores-dashboards";
import { CAMPOS_ANIO } from "@/lib/tramas-config";
import { useValorPrograma, valorMostrado } from "@/components/indicadores-programa/use-valor-programa";
import { MapaPeru } from "@/components/mapa-peru";
import { colorAvance, type ColorAvance } from "@/lib/semaforo";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/tablero/$codigo")({
  component: Page,
  head: () => ({ meta: [{ title: "Dashboard de indicador · Monitoreo demo" }] }),
});

type CatRow = {
  codigo: string;
  nivel: string;
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  meta_numerica: number | null;
  frecuencia_tipo: string;
};
type DetalleRow = {
  entidad_id: string;
  entidad_nombre: string;
  mecanismo: "A" | "B";
  anio: number;
  numero_periodo: number | null;
  tipo_registro: string | null;
  genero: string | null;
  region: string | null;
  campos_json: Record<string, unknown>;
};

const PALETA = ["#6b8e23", "#b8860b", "#8b5e3c", "#4a7c59", "#c46210", "#7d6608", "#556b2f", "#a0522d", "#2e6f40", "#9a7b4f"];
const fmtKpi = (v: number, unidad?: string) => {
  if (unidad === "USD")
    return montoUSD(v, 0);
  const dec = unidad === "TN/ha" ? 2 : 0;
  const n = v.toLocaleString("es-PE", { maximumFractionDigits: dec });
  return unidad ? `${n} ${unidad}` : n;
};

// IND-MEL-05: leyenda corta por tarjeta y gráfico: qué es, de dónde sale (trama
// o contribución aprobada), qué año y cómo se calcula. Dos únicas fuentes:
//  - trama: desagregaciones y KPIs de magnitud (campos_json / género / región /
//    proyecto de v_contribucion_detalle_publico).
//  - contribuciones aprobadas: valor de cabecera (v_contribucion_indicador_publico).
const LEYENDAS_CABECERA = {
  valor: (n: number) =>
    `Suma del último período aprobado por entidad (contribuciones aprobadas), ${entidadesTxt(n)}`,
  consolidado: "Lo cerró Monitoreo en el paso 3 (Consolidar): suma del año con no objeción",
  meta: "Meta numérica del catálogo (Leyenda de reporte)",
  pct: "Valor ÷ meta numérica",
  proyectos: "Entidades con contribución aprobada",
} as const;

// IND-MEL-06: semáforo único (rojo < 45 %, amarillo 45 a 65 %, verde > 65 %).
const TEXTO_SEMAFORO: Record<ColorAvance, string> = {
  verde: "text-emerald-700",
  amarillo: "text-amber-700",
  rojo: "text-red-700",
};

function entidadesTxt(n: number) {
  return `${n} ${n === 1 ? "entidad" : "entidades"}`;
}

/** "de la trama, año 2025, 6 entidades" (el período se omite si la trama no trae año). */
function origenTrama(filas: DetalleRow[], periodo: string | null) {
  const n = new Set(filas.map((d) => d.entidad_id)).size;
  return ["de la trama", periodo, entidadesTxt(n)].filter(Boolean).join(", ");
}

function leyendaGrafico(spec: ChartSpec, filas: DetalleRow[], periodo: string | null) {
  const calculo =
    spec.tipo === "multi" && spec.series
      ? "Suma de cada serie"
      : spec.sumar
        ? `Suma de ${spec.sumar} por categoría`
        : "Número de registros por categoría";
  return `${calculo} ${origenTrama(filas, periodo)}`;
}

/** Leyenda atenuada de la tarjeta o gráfico (estilo centralizado). */
function FuenteCaption({ texto }: { texto: string }) {
  return <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">{texto}</p>;
}

function valorDe(d: DetalleRow, spec: ChartSpec): string | null {
  if (spec.campo === "__entidad") return d.entidad_nombre;
  if (spec.campo === "__genero")
    return d.genero === "F" ? "Femenino" : d.genero === "M" ? "Masculino" : null;
  if (spec.campo === "__region") return d.region;
  if (spec.campo === "__edad") return rangoEtario(d.campos_json[spec.campoFecha ?? ""]);
  const v = d.campos_json[spec.campo];
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s.length > 40 ? s.slice(0, 40) + "…" : s;
}

function contar(detalle: DetalleRow[], spec: ChartSpec): { name: string; value: number }[] {
  if (spec.tipo === "multi" && spec.series) {
    return spec.series.map((se) => ({
      name: se.label,
      value: detalle.reduce((acc, d) => acc + numDe(d.campos_json[se.campo]), 0),
    }));
  }
  const m = new Map<string, number>();
  for (const d of detalle) {
    const v = valorDe(d, spec);
    if (v == null) continue;
    m.set(v, (m.get(v) ?? 0) + (spec.sumar ? numDe(d.campos_json[spec.sumar]) : 1));
  }
  let arr = [...m.entries()].map(([name, value]) => ({ name, value }));
  if (spec.campo === "__edad") {
    arr.sort((a, b) => ORDEN_ETARIO.indexOf(a.name) - ORDEN_ETARIO.indexOf(b.name));
  } else {
    arr.sort((a, b) => b.value - a.value);
    if (spec.top && arr.length > spec.top) {
      const resto = arr.slice(spec.top).reduce((s, x) => s + x.value, 0);
      arr = [...arr.slice(0, spec.top), { name: "Otros", value: resto }];
    }
  }
  return arr;
}

function Grafico({ spec, data }: { spec: ChartSpec; data: { name: string; value: number }[] }) {
  if (spec.tipo === "mapa") {
    return <MapaPeru data={data} />;
  }
  if (data.length === 0) {
    return <p className="p-6 text-center text-xs text-muted-foreground">Sin datos para este gráfico.</p>;
  }
  if (spec.tipo === "donut") {
    return (
      <ResponsiveContainer width="100%" height={240}>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
            {data.map((_, i) => (
              <Cell key={i} fill={PALETA[i % PALETA.length]} />
            ))}
          </Pie>
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }
  if (spec.tipo === "barrasH") {
    return (
      <ResponsiveContainer width="100%" height={Math.max(200, data.length * 32)}>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Bar dataKey="value" fill={PALETA[0]} radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 11 }} />
        </BarChart>
      </ResponsiveContainer>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ left: 0, right: 8 }}>
        <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={60} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={36} />
        <Tooltip />
        <Bar dataKey="value" fill={PALETA[1]} radius={[4, 4, 0, 0]} label={{ position: "top", fontSize: 11 }} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Page() {
  const { codigo } = Route.useParams();
  // null = el usuario aún no eligió: el filtro abre en el año más reciente de la trama.
  const [anioElegido, setAnioElegido] = useState<string | null>(null);

  const { data: cat } = useQuery({
    queryKey: ["dash-cat", codigo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, nivel, denominacion, unidad_medida, meta_programa, meta_numerica, frecuencia_tipo")
        .eq("codigo", codigo)
        .maybeSingle();
      if (error) throw error;
      return data as CatRow | null;
    },
  });

  const { data: contribs = [] } = useQuery({
    queryKey: ["dash-contribs", codigo],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("v_contribucion_indicador_publico")
        .select("indicador_codigo, entidad_id, anio, numero_periodo, valor_numerico")
        .eq("indicador_codigo", codigo);
      if (error) throw error;
      return (data ?? []) as ContribPublicaRow[];
    },
  });

  const { data: detalle = [], isLoading: loadingDet } = useQuery({
    queryKey: ["dash-detalle", codigo],
    queryFn: async () => {
      return traerTodo<DetalleRow>(() =>
        (supabase as any)
          .from("v_contribucion_detalle_publico")
          .select("entidad_id, entidad_nombre, mecanismo, anio, numero_periodo, tipo_registro, genero, region, campos_json")
          .eq("indicador_codigo", codigo),
      );
    },
  });

  // IND-MEL-03: el año es el de la trama (AÑO / PERIODO_DE_MEDICION_AÑO), no el
  // del período de la contribución. Con un solo año (o ninguno) no hay filtro.
  const anios = useMemo(
    () =>
      [...new Set(detalle.map((d) => anioDeTrama(d.campos_json)))]
        .filter((a): a is number => a != null)
        .sort((a, b) => b - a),
    [detalle],
  );
  const hayFiltroAnio = anios.length > 1;
  // Si lo elegido no existe en este indicador (se cambió de dashboard), vuelve al más reciente.
  const anio: string = !hayFiltroAnio
    ? "todos"
    : anioElegido != null && (anioElegido === "todos" || anios.includes(Number(anioElegido)))
      ? anioElegido
      : String(anios[0]);
  const detalleFiltrado = useMemo(
    () =>
      anio === "todos"
        ? detalle
        : detalle.filter((d) => anioDeTrama(d.campos_json) === Number(anio)),
    [detalle, anio],
  );

  const { data: consolidados } = useValorPrograma();
  const vm = valorMostrado(codigo, consolidados, avanceAgregado(contribs));
  const valor = vm.valor;
  const metaNum = parseMeta(cat?.meta_numerica);
  const pct = valor != null && metaNum != null ? (valor / metaNum) * 100 : null;
  const colorPct = colorAvance(pct);
  const nEntidades = new Set(contribs.map((c) => c.entidad_id)).size;
  const specs = specsPara(codigo);
  const kpisNum = KPIS_NUMERICOS[codigo];
  // Período que declaran las leyendas: el año elegido, "todos los años", o nada si la trama no trae año.
  const periodoTxt =
    anio !== "todos"
      ? `año ${anio}`
      : hayFiltroAnio
        ? "todos los años"
        : anios.length === 1
          ? `año ${anios[0]}`
          : null;
  const periodoTodos = anios.length > 1 ? "todos los años" : periodoTxt;
  const kpiValores = useMemo(() => {
    if (!kpisNum)
      return [] as {
        label: string;
        unidad?: string;
        valor: number;
        variacion: number | null;
        variacionBase: string | null;
        leyenda: string;
      }[];
    const sum = (rows: DetalleRow[], campo: string) =>
      rows.reduce((acc, d) => acc + numDe(d.campos_json[campo]), 0);
    return kpisNum.map((k) => {
      const total = k.ratio
        ? sum(detalleFiltrado, k.ratio.den) > 0
          ? sum(detalleFiltrado, k.ratio.num) / sum(detalleFiltrado, k.ratio.den)
          : 0
        : sum(detalleFiltrado, k.campo ?? "");
      let variacion: number | null = null;
      let variacionBase: string | null = null;
      if (k.variacion && k.campo) {
        const porAnio = new Map<number, number>();
        for (const d of detalle) {
          const a = anioDeTrama(d.campos_json);
          if (a == null) continue;
          porAnio.set(a, (porAnio.get(a) ?? 0) + numDe(d.campos_json[k.campo]));
        }
        const anios = [...porAnio.keys()].sort((x, y) => x - y);
        if (anios.length >= 2) {
          const prev = porAnio.get(anios[anios.length - 2]) ?? 0;
          const last = porAnio.get(anios[anios.length - 1]) ?? 0;
          variacion = prev > 0 ? ((last - prev) / prev) * 100 : null;
          variacionBase = `${anios[anios.length - 1]} vs. ${anios[anios.length - 2]}`;
        }
      }
      const calculo = k.ratio
        ? `Suma de ${k.ratio.num} ÷ suma de ${k.ratio.den}`
        : `Suma de ${k.campo ?? ""}`;
      return {
        label: k.label,
        unidad: k.unidad,
        valor: total,
        variacion,
        variacionBase,
        leyenda: `${calculo} ${origenTrama(detalleFiltrado, periodoTxt)}`,
      };
    });
  }, [kpisNum, detalleFiltrado, detalle, periodoTxt]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-2 sm:p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold">{codigo}</span>
            {cat && <Badge variant="outline" className="text-[10px] capitalize">{cat.nivel}</Badge>}
            {cat && <Badge variant="outline" className="text-[10px] capitalize">{cat.frecuencia_tipo}</Badge>}
          </div>
          <h1 className="mt-1 text-xl font-semibold leading-snug">{cat?.denominacion ?? "Indicador"}</h1>
        </div>
        <div className="flex items-center gap-2">
          {hayFiltroAnio && (
            <Select value={anio} onValueChange={setAnioElegido}>
              <SelectTrigger className="w-[120px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {anios.map((a) => (
                  <SelectItem key={a} value={String(a)}>{a}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/indicadores/tablero">
              <ArrowLeft className="h-4 w-4" /> Tablero de Control
            </Link>
          </Button>
        </div>
      </header>

      {/* KPIs numéricos de impacto (sumas + variación interanual) */}
      {kpisNum && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {kpiValores.map((k) => (
            <Card key={k.label}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                <p className="mt-1 text-2xl font-semibold">{fmtKpi(k.valor, k.unidad)}</p>
                {k.variacion != null && (
                  <p className={cn("mt-0.5 text-xs", k.variacion >= 0 ? "text-emerald-700" : "text-red-700")}>
                    {k.variacion >= 0 ? "▲" : "▼"} {Math.abs(k.variacion).toFixed(1)}% interanual{k.variacionBase ? ` (${k.variacionBase})` : ""}
                  </p>
                )}
                <FuenteCaption texto={k.leyenda} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* KPIs */}
      {!kpisNum && (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            t: vm.consolidado ? `Valor del programa ${vm.anio}` : "Valor (sin consolidar)",
            v: valor != null ? fmtValorIndicador(valor, cat?.unidad_medida) : "—",
            fuente: vm.consolidado ? LEYENDAS_CABECERA.consolidado : LEYENDAS_CABECERA.valor(nEntidades),
          },
          { t: "Meta del programa", v: metaNum != null ? fmtValorIndicador(metaNum, cat?.unidad_medida) : META_POR_DEFINIR, fuente: LEYENDAS_CABECERA.meta },
          { t: "% de avance", v: pct != null ? `${pct.toFixed(1)}%` : "—", fuente: LEYENDAS_CABECERA.pct },
          { t: "Proyectos con dato", v: String(nEntidades), fuente: LEYENDAS_CABECERA.proyectos },
        ].map((k) => (
          <Card key={k.t}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{k.t}</p>
              <p
                className={cn(
                  "mt-1 text-2xl font-semibold",
                  k.t === "% de avance" && colorPct != null && TEXTO_SEMAFORO[colorPct],
                )}
              >
                {k.v}
              </p>
              <FuenteCaption texto={k.fuente} />
            </CardContent>
          </Card>
        ))}
      </div>
      )}

      {/* Gráficos */}
      {loadingDet ? (
        <p className="p-8 text-center text-sm text-muted-foreground">Cargando detalle…</p>
      ) : detalleFiltrado.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Este indicador aún no tiene detalle de trama cargado. MEL puede importarlo desde
            "Indicadores de Programa → Cargar trama".
          </CardContent>
        </Card>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {detalleFiltrado.length} registros de detalle{anio !== "todos" ? ` · año ${anio}` : ""}.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {specs.map((spec) => {
              // Un gráfico "por año" muestra siempre todos los años.
              const porAnio = CAMPOS_ANIO.includes(spec.campo);
              const filas = porAnio ? detalle : detalleFiltrado;
              return (
                <Card key={spec.titulo}>
                  <CardHeader className="py-3">
                    <CardTitle className="text-sm">{spec.titulo}</CardTitle>
                    <FuenteCaption
                      texto={leyendaGrafico(spec, filas, porAnio ? periodoTodos : periodoTxt)}
                    />
                  </CardHeader>
                  <CardContent className="pt-0">
                    <Grafico spec={spec} data={contar(filas, spec)} />
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
