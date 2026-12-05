/**
 * IND-02 — Resultados de Iniciativas y Proyectos (indicadores por proyecto).
 *
 * Réplica de la vista homónima del tablero Power BI: tabla de indicadores
 * propios de cada iniciativa (Mec A) / proyecto (Mec B) con valor, meta y
 * % de avance con semáforo, filtrable por mecanismo → nivel → proyecto.
 *
 * Fuente: vista `v_indicadores_proyecto_publico` (creada por canal Lovable,
 * 2026-07-13): lectura transversal para todos los perfiles — expone solo el
 * último avance APROBADO de indicadores no-demo, sin RLS de entidad.
 * La vista aún no está en types.ts (se regenera desde Lovable), por eso el
 * cast local tipado con `VistaRow`.
 */
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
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
import { ArrowLeft, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { demoWb } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/proyectos")({
  component: Page,
  head: () => ({ meta: [{ title: "Resultados de Iniciativas y Proyectos · Monitoreo demo" }] }),
});

type VistaRow = {
  entidad_id: string;
  entidad_nombre: string;
  mecanismo: "A" | "B";
  cadena_valor: string | null;
  indicador_id: string;
  codigo_indicador: string;
  descripcion: string;
  nivel: "impacto" | "final" | "intermedio" | "producto";
  resultado_desc: string | null;
  unidad_medida: string | null;
  linea_base: string | null;
  meta: string | null;
  valor_actual: number | null;
  anio_avance: number | null;
  tipo_periodo_avance: string | null;
  numero_periodo_avance: number | null;
};

const NIVEL_LABEL: Record<VistaRow["nivel"], string> = {
  impacto: "Resultado de Impacto",
  final: "Resultado Final",
  intermedio: "Resultado Intermedio",
  producto: "Producto",
};
const NIVEL_ORDER: VistaRow["nivel"][] = ["impacto", "final", "intermedio", "producto"];

// Semáforo del programa (misma escala del tablero físico-financiero Power BI):
// 100% culminado · 66–99% avanzado · 36–65% intermedio · 1–35% en inicio · 0% no iniciado.
type Semaforo = { label: string; clase: string; pct: number | null };

// La meta de los indicadores de proyecto llega como TEXTO desde
// v_indicadores_proyecto_publico (no es el catálogo de indicadores de programa
// y no tiene meta_numerica), así que aquí se conserva el parseo del texto tal
// como estaba. IND-MEL-01 solo cambió la meta de los indicadores de programa.
function metaDeTexto(m: string | null): number | null {
  if (!m) return null;
  const n = Number(String(m).replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function semaforo(valor: number | null, meta: string | null): Semaforo {
  const metaNum = metaDeTexto(meta);
  if (valor == null || metaNum == null) {
    return { label: "Sin dato", clase: "bg-muted text-muted-foreground", pct: null };
  }
  const pct = (valor / metaNum) * 100;
  if (pct >= 100) return { label: "Culminado", clase: "bg-emerald-100 text-emerald-800", pct };
  if (pct >= 66) return { label: "Avanzado", clase: "bg-lime-100 text-lime-800", pct };
  if (pct >= 36) return { label: "Intermedio", clase: "bg-amber-100 text-amber-800", pct };
  if (pct > 0) return { label: "En inicio", clase: "bg-red-100 text-red-800", pct };
  return { label: "No iniciado", clase: "bg-muted text-muted-foreground", pct };
}

function periodoLabel(r: VistaRow): string {
  if (r.anio_avance == null) return "—";
  const pref =
    r.tipo_periodo_avance === "trimestral"
      ? `T${r.numero_periodo_avance ?? "?"} `
      : r.tipo_periodo_avance === "semestral"
        ? `S${r.numero_periodo_avance ?? "?"} `
        : "";
  return `${pref}${r.anio_avance}`;
}

const fmt = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });

function Page() {
  const [mecanismo, setMecanismo] = useState<"todos" | "A" | "B">("todos");
  const [nivel, setNivel] = useState<"todos" | VistaRow["nivel"]>("todos");
  const [entidad, setEntidad] = useState<string>("todos");

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ["ind-proyectos-publico"],
    queryFn: async () => {
      // Cast: la vista no está en types.ts todavía (ver cabecera del archivo).
      const { data, error } = await (supabase as any)
        .from("v_indicadores_proyecto_publico")
        .select("*");
      if (error) throw error;
      return (data ?? []) as VistaRow[];
    },
  });

  // Opciones de proyecto dependientes del mecanismo elegido (como en Power BI).
  const entidadesOpciones = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) {
      if (mecanismo !== "todos" && r.mecanismo !== mecanismo) continue;
      m.set(r.entidad_id, r.entidad_nombre);
    }
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows, mecanismo]);

  const nivelesPresentes = useMemo(() => {
    const s = new Set(
      rows
        .filter((r) => mecanismo === "todos" || r.mecanismo === mecanismo)
        .map((r) => r.nivel),
    );
    return NIVEL_ORDER.filter((n) => s.has(n));
  }, [rows, mecanismo]);

  const filtradas = useMemo(() => {
    return rows
      .filter((r) => mecanismo === "todos" || r.mecanismo === mecanismo)
      .filter((r) => nivel === "todos" || r.nivel === nivel)
      .filter((r) => entidad === "todos" || r.entidad_id === entidad)
      .sort(
        (a, b) =>
          a.entidad_nombre.localeCompare(b.entidad_nombre) ||
          NIVEL_ORDER.indexOf(a.nivel) - NIVEL_ORDER.indexOf(b.nivel) ||
          a.codigo_indicador.localeCompare(b.codigo_indicador),
      );
  }, [rows, mecanismo, nivel, entidad]);

  const exportar = () => {
    const data = filtradas.map((r) => {
      const s = semaforo(r.valor_actual, r.meta);
      return {
        "Iniciativa o Proyecto": r.entidad_nombre,
        Mecanismo: r.mecanismo,
        "Nivel del Indicador": NIVEL_LABEL[r.nivel],
        "Código": r.codigo_indicador,
        "Nombre Indicador": r.descripcion,
        "Unidad de Medida": r.unidad_medida ?? "",
        "Línea Base": r.linea_base ?? "",
        Meta: r.meta ?? "",
        "Valor Indicador": r.valor_actual ?? "",
        "Dato al": periodoLabel(r),
        "% Avance": s.pct != null ? Number(s.pct.toFixed(1)) : "",
        Estado: s.label,
      };
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Indicadores por proyecto");
    XLSX.writeFile(demoWb(wb), "resultados_iniciativas_proyectos.xlsx");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-2 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Resultados de Iniciativas y Proyectos</h1>
          <p className="text-sm text-muted-foreground">
            Indicadores propios de cada iniciativa (Mecanismo A) y proyecto (Mecanismo B): último
            valor aprobado, meta y % de avance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportar} disabled={filtradas.length === 0}>
            <Download className="h-4 w-4" /> Exportar
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard/indicadores">
              <ArrowLeft className="h-4 w-4" /> Tablero de Indicadores
            </Link>
          </Button>
        </div>
      </header>

      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Mecanismo</label>
            <Select
              value={mecanismo}
              onValueChange={(v) => {
                setMecanismo(v as typeof mecanismo);
                setEntidad("todos");
              }}
            >
              <SelectTrigger className="w-[130px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="A">Mecanismo A</SelectItem>
                <SelectItem value="B">Mecanismo B</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Nivel del indicador</label>
            <Select value={nivel} onValueChange={(v) => setNivel(v as typeof nivel)}>
              <SelectTrigger className="w-[210px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {nivelesPresentes.map((n) => (
                  <SelectItem key={n} value={n}>
                    {NIVEL_LABEL[n]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Iniciativa o proyecto</label>
            <Select value={entidad} onValueChange={setEntidad}>
              <SelectTrigger className="w-[240px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {entidadesOpciones.map(([id, nombre]) => (
                  <SelectItem key={id} value={id}>
                    {nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="ml-auto text-xs text-muted-foreground">
            {filtradas.length} indicador{filtradas.length === 1 ? "" : "es"}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="py-3">
          <CardTitle className="text-base">Indicadores de resultados por proyecto</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Cargando…</div>
          ) : error ? (
            <div className="p-8 text-center text-sm text-destructive">
              No se pudo cargar la información de indicadores.
            </div>
          ) : filtradas.length === 0 ? (
            <div className="rounded-lg border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
              No hay indicadores para los filtros seleccionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="p-2">Iniciativa o Proyecto</th>
                    <th className="p-2">Nivel del Indicador</th>
                    <th className="p-2 min-w-[260px]">Nombre Indicador</th>
                    <th className="p-2">Unidad de Medida</th>
                    <th className="p-2 text-right">Línea Base</th>
                    <th className="p-2 text-right">Meta</th>
                    <th className="p-2 text-right">Valor</th>
                    <th className="p-2">Dato al</th>
                    <th className="p-2 text-right">% Avance</th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.map((r) => {
                    const s = semaforo(r.valor_actual, r.meta);
                    return (
                      <tr key={r.indicador_id} className="border-b align-top">
                        <td className="p-2">
                          <div className="font-medium">{r.entidad_nombre}</div>
                          <div className="text-xs text-muted-foreground">
                            Mec. {r.mecanismo}
                            {r.cadena_valor ? ` · ${r.cadena_valor}` : ""}
                          </div>
                        </td>
                        <td className="p-2 text-xs">{NIVEL_LABEL[r.nivel]}</td>
                        <td className="p-2">
                          <span className="mr-1.5 font-mono text-[11px] text-muted-foreground">
                            {r.codigo_indicador}
                          </span>
                          {r.descripcion}
                        </td>
                        <td className="p-2 text-xs">{r.unidad_medida ?? "—"}</td>
                        <td className="p-2 text-right text-xs">{r.linea_base ?? "—"}</td>
                        <td className="p-2 text-right text-xs">{r.meta ?? "—"}</td>
                        <td className="p-2 text-right font-medium">
                          {r.valor_actual != null ? fmt.format(r.valor_actual) : "—"}
                        </td>
                        <td className="p-2 text-xs">{periodoLabel(r)}</td>
                        <td className="p-2 text-right">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                              s.clase,
                            )}
                            title={s.label}
                          >
                            {s.pct != null ? `${s.pct.toFixed(1)}%` : s.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Leyenda del semáforo (escala del programa) */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <span className="font-medium">Semáforo:</span>
        <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">100% culminado</Badge>
        <Badge className="bg-lime-100 text-lime-800 hover:bg-lime-100">66–99% avanzado</Badge>
        <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">36–65% intermedio</Badge>
        <Badge className="bg-red-100 text-red-800 hover:bg-red-100">1–35% en inicio</Badge>
        <Badge variant="outline">0% / sin dato</Badge>
      </div>
    </div>
  );
}
