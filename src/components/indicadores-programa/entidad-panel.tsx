import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  useAvancePrograma,
  estadoLabel,
  estadoClass,
  avanceKey,
  type TipoPeriodo,
  type EstadoContrib,
} from "./use-avance-programa";

type Nivel = "impacto" | "resultado" | "producto";
const NIVEL_LABEL: Record<Nivel, string> = {
  impacto: "Indicadores de impacto",
  resultado: "Indicadores de resultado",
  producto: "Indicadores de producto",
};
const NIVEL_ORDER: Nivel[] = ["impacto", "resultado", "producto"];

type CatalogoRow = {
  codigo: string;
  nivel: Nivel;
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  frecuencia_tipo: TipoPeriodo;
};

// Forma de cada fila del join asignación → catálogo. Supabase puede tipar la
// relación embebida como objeto o como arreglo según la inferencia; se normaliza abajo.
type AsignacionConCatalogo = {
  indicadores_programa_catalogo: CatalogoRow | CatalogoRow[] | null;
};

function tipoLabel(t: TipoPeriodo) {
  return t === "trimestral" ? "trimestral" : t === "semestral" ? "semestral" : "anual";
}

// En la vista de la entidad, "pendiente" se muestra como "Aún no reportado".
function labelEstadoEntidad(e: EstadoContrib | "pendiente") {
  return e === "pendiente" ? "Aún no reportado" : estadoLabel(e);
}

export function EntidadIndicadoresProgramaPanel({ tipo_periodo }: { tipo_periodo: TipoPeriodo }) {
  // ML-02: la entidad activa (la del usuario o la de "Ver como entidad"). Panel
  // de solo lectura: no hay controles que escriban.
  const { entidadId } = useEntidadActiva();
  if (!entidadId) {
    return (
      <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>
    );
  }
  return <Panel entidadId={entidadId} tipo_periodo={tipo_periodo} />;
}

function Panel({ entidadId, tipo_periodo }: { entidadId: string; tipo_periodo: TipoPeriodo }) {
  const now = new Date();
  const [anio, setAnio] = useState<number>(now.getFullYear());
  const periodOptions =
    tipo_periodo === "trimestral" ? [1, 2, 3, 4] : tipo_periodo === "semestral" ? [1, 2] : [1];
  const [numeroPeriodo, setNumeroPeriodo] = useState<number>(periodOptions[0]);
  const numeroForDb = tipo_periodo === "anual" ? null : numeroPeriodo;

  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    impacto: true,
    resultado: true,
    producto: true,
  });

  const {
    data: indicadores = [],
    isLoading: loadingInd,
    error: errInd,
  } = useQuery({
    queryKey: ["entidad-ipg-asignados", entidadId, tipo_periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_entidad_asignacion")
        .select(
          "indicador_codigo, aplica, indicadores_programa_catalogo!inner(codigo, nivel, denominacion, unidad_medida, meta_programa, frecuencia_tipo, ficha_activa)",
        )
        .eq("entidad_id", entidadId)
        .eq("aplica", true)
        .eq("indicadores_programa_catalogo.frecuencia_tipo", tipo_periodo)
        .eq("indicadores_programa_catalogo.ficha_activa", true);
      if (error) throw error;
      const rows = ((data ?? []) as unknown as AsignacionConCatalogo[]).flatMap((r) =>
        r.indicadores_programa_catalogo == null
          ? []
          : Array.isArray(r.indicadores_programa_catalogo)
            ? r.indicadores_programa_catalogo
            : [r.indicadores_programa_catalogo],
      );
      return rows.sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
  });

  const codigos = useMemo(() => indicadores.map((i) => i.codigo), [indicadores]);

  const { contribByKey } = useAvancePrograma({
    tipo_periodo,
    anio,
    numeroForDb,
    codigos,
    entidadIds: [entidadId],
  });

  const grupos = useMemo(() => {
    const g: Record<Nivel, CatalogoRow[]> = { impacto: [], resultado: [], producto: [] };
    for (const ind of indicadores) g[ind.nivel]?.push(ind);
    return g;
  }, [indicadores]);

  if (loadingInd) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;
  if (errInd)
    return <div className="p-6 text-sm text-destructive">Error al cargar indicadores.</div>;

  if (indicadores.length === 0) {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold mb-2">
          Indicadores de Programa · {tipoLabel(tipo_periodo)}
        </h1>
        <div className="rounded-lg border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          Esta entidad no tiene indicadores de programa asignados para el período{" "}
          {tipoLabel(tipo_periodo)}.
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">
            Indicadores de Programa · {tipoLabel(tipo_periodo)}
          </h1>
          <p className="text-sm text-muted-foreground">
            Avance de los indicadores del Marco Lógico a los que contribuye tu entidad, en solo
            lectura.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Año</label>
            <Select value={String(anio)} onValueChange={(v) => setAnio(Number(v))}>
              <SelectTrigger className="w-[110px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {tipo_periodo !== "anual" && (
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Período</label>
              <Select
                value={String(numeroPeriodo)}
                onValueChange={(v) => setNumeroPeriodo(Number(v))}
              >
                <SelectTrigger className="w-[110px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {periodOptions.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {tipo_periodo === "trimestral" ? `T${n}` : `S${n}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </header>

      {NIVEL_ORDER.map((nivel) => {
        const rows = grupos[nivel];
        if (!rows.length) return null;
        const open = expanded[nivel];
        return (
          <Card key={nivel}>
            <CardHeader
              className="cursor-pointer flex-row items-center justify-between space-y-0 py-3"
              onClick={() => setExpanded((s) => ({ ...s, [nivel]: !s[nivel] }))}
            >
              <div className="flex items-center gap-2">
                {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                <span className="font-medium">{NIVEL_LABEL[nivel]}</span>
                <span className="text-xs text-muted-foreground">({rows.length})</span>
              </div>
            </CardHeader>
            {open && (
              <CardContent className="pt-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr className="border-b">
                        <th className="p-2 w-24">Código</th>
                        <th className="p-2">Denominación</th>
                        <th className="p-2 w-28">Unidad</th>
                        <th className="p-2 w-28">Meta programa</th>
                        <th className="p-2 w-32">Avance período</th>
                        <th className="p-2 min-w-[240px]">Descripción del avance</th>
                        <th className="p-2 w-32">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((ind) => {
                        const ct = contribByKey.get(avanceKey(ind.codigo, entidadId));
                        const estado: EstadoContrib | "pendiente" = ct?.estado ?? "pendiente";
                        const descripcion = ct?.descripcion_avance?.trim();
                        return (
                          <tr key={ind.codigo} className="border-b align-top">
                            <td className="p-2 font-mono text-xs">{ind.codigo}</td>
                            <td className="p-2">{ind.denominacion}</td>
                            <td className="p-2 text-xs">{ind.unidad_medida ?? "—"}</td>
                            <td className="p-2 text-xs">{ind.meta_programa ?? "—"}</td>
                            <td className="p-2">
                              {ct?.valor_numerico != null
                                ? Number(ct.valor_numerico).toLocaleString()
                                : "—"}
                            </td>
                            <td className="p-2 text-muted-foreground">{descripcion || "—"}</td>
                            <td className="p-2">
                              <Badge
                                variant="outline"
                                className={cn("text-[10px]", estadoClass(estado))}
                              >
                                {labelEstadoEntidad(estado)}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            )}
          </Card>
        );
      })}
    </div>
  );
}
