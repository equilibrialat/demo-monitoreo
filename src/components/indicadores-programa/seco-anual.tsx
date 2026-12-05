import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLink, CheckCircle2, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useEntidadActiva } from "@/lib/ver-como-entidad";

type Cat = {
  codigo: string;
  denominacion: string;
  meta_programa: string | null;
  vinculo_seco: string | null;
  frecuencia_tipo: string;
};
type Contrib = {
  indicador_codigo: string;
  valor_numerico: number | null;
  descripcion_avance: string | null;
  estado: "borrador" | "enviado" | "en_revision" | "observado" | "aprobado";
};

const ESTADO_LABEL: Record<Contrib["estado"] | "pendiente", string> = {
  pendiente: "Pendiente",
  borrador: "En progreso",
  enviado: "Enviado",
  en_revision: "En revisión",
  observado: "Observado",
  aprobado: "Aprobado",
};
function estadoClasses(e: Contrib["estado"] | "pendiente") {
  switch (e) {
    case "aprobado": return "bg-emerald-100 text-emerald-800";
    case "enviado":
    case "en_revision": return "bg-sky-100 text-sky-800";
    case "observado": return "bg-red-100 text-red-800";
    case "borrador": return "bg-amber-100 text-amber-800";
    default: return "bg-muted text-muted-foreground";
  }
}

export function IndicadoresSECOAnual({
  entidadId, anio,
}: { entidadId: string | null; anio: number }) {
  // ML-02: en "Ver como entidad" el enlace va a la ruta de lectura y no se
  // le pide a quien mira que reporte nada.
  const { base, soloLectura } = useEntidadActiva();
  const asig = useQuery({
    queryKey: ["seco-anual-asig", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_entidad_asignacion")
        .select("indicador_codigo")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      return (data ?? []).map((r) => r.indicador_codigo as string);
    },
  });

  const codes = asig.data ?? [];
  const cat = useQuery({
    queryKey: ["seco-anual-cat", codes.slice().sort().join(",")],
    enabled: codes.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo,denominacion,meta_programa,vinculo_seco,frecuencia_tipo")
        .in("codigo", codes)
        .eq("frecuencia_tipo", "anual");
      if (error) throw error;
      return (data ?? []) as Cat[];
    },
  });

  const annualCodes = (cat.data ?? []).map((c) => c.codigo);
  const contrib = useQuery({
    queryKey: ["seco-anual-contrib", entidadId, anio, annualCodes.slice().sort().join(",")],
    enabled: !!entidadId && annualCodes.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contribucion_indicador_programa")
        .select("indicador_codigo,valor_numerico,descripcion_avance,estado")
        .eq("entidad_id", entidadId!)
        .eq("tipo_periodo", "anual")
        .eq("anio", anio)
        .is("numero_periodo", null)
        .in("indicador_codigo", annualCodes);
      if (error) throw error;
      return (data ?? []) as Contrib[];
    },
  });

  const loading = asig.isLoading || cat.isLoading || contrib.isLoading;
  const error = asig.error || cat.error || contrib.error;

  if (loading) return <div className="text-sm text-muted-foreground">Cargando indicadores…</div>;
  if (error) return <div className="text-sm text-destructive">Error: {String((error as Error).message)}</div>;

  const rows = (cat.data ?? []).slice().sort((a, b) => a.codigo.localeCompare(b.codigo));

  if (rows.length === 0) {
    return (
      <div className="text-sm text-muted-foreground">
        Esta entidad no tiene indicadores de programa anuales asignados.
      </div>
    );
  }

  const byCode = new Map((contrib.data ?? []).map((c) => [c.indicador_codigo, c]));
  const reportedStates = new Set<Contrib["estado"]>(["enviado", "en_revision", "aprobado"]);
  const allReported = rows.every((r) => {
    const c = byCode.get(r.codigo);
    return c && reportedStates.has(c.estado);
  });

  return (
    <div className="space-y-3">
      {allReported ? (
        <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Todos los indicadores de programa anuales han sido reportados en el módulo
            Indicadores de Programa.
          </span>
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Hay indicadores de programa anuales sin completar.
            {!soloLectura &&
              " Repórtalos en Indicadores de Programa → Anual antes de enviar este informe."}
          </span>
        </div>
      )}

      <div className="rounded-md border border-border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="text-left px-3 py-2">Código</th>
              <th className="text-left px-3 py-2">Ind. SECO</th>
              <th className="text-left px-3 py-2">Denominación</th>
              <th className="text-left px-3 py-2">Meta programa</th>
              <th className="text-left px-3 py-2">Valor reportado</th>
              <th className="text-left px-3 py-2">Descripción del avance</th>
              <th className="text-left px-3 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const c = byCode.get(r.codigo);
              const estado: Contrib["estado"] | "pendiente" = c?.estado ?? "pendiente";
              return (
                <tr key={r.codigo} className="border-t border-border align-top">
                  <td className="px-3 py-2 font-mono text-xs">{r.codigo}</td>
                  <td className="px-3 py-2">
                    {r.vinculo_seco ? <Badge variant="outline">{r.vinculo_seco}</Badge> : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-3 py-2 max-w-xs">{r.denominacion}</td>
                  <td className="px-3 py-2">{r.meta_programa ?? "—"}</td>
                  <td className="px-3 py-2">{c?.valor_numerico ?? "—"}</td>
                  <td className="px-3 py-2 max-w-sm whitespace-pre-wrap">{c?.descripcion_avance ?? "—"}</td>
                  <td className="px-3 py-2">
                    <span className={cn("inline-flex text-xs px-2 py-0.5 rounded-md", estadoClasses(estado))}>
                      {ESTADO_LABEL[estado]}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div>
        <Button asChild size="sm" variant="outline">
          <Link to={`${base}/indicadores-programa/anual` as string}>
            <ExternalLink className="h-4 w-4 mr-1" />
            Ir a Indicadores de Programa → Anual
          </Link>
        </Button>
      </div>
    </div>
  );
}