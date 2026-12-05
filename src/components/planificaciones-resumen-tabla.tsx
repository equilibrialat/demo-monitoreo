// ZOOM-86 · Cuadro resumen de planificaciones con desglose por fuente y totales
// por mecanismo. Reemplaza los checks de marco/cronograma/presupuesto por los
// datos financieros que el MEL, coordinadores, asesora y dirección necesitan
// sin volver al Excel. Fuente única: v_fichas_inicio_fuente (planificado
// vigente por entidad×fuente). Los totales son agregación en cliente.
import { montoUSD } from "@/lib/moneda";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { formatFechaNumerica } from "@/lib/fecha";

export type PlanifResumenEntidad = {
  id: string;
  nombre: string;
  mecanismo: "A" | "B";
  region?: string | null;
  cadena_valor?: string | null;
  fecha_inicio_convenio?: string | null;
  fecha_fin_convenio?: string | null;
};

function fmtUSD(n: number) {
  return montoUSD(n, 0);
}

export function PlanificacionesResumenTabla({
  entidades,
  onConsultar,
  mostrarMecanismo = true,
  mecanismoLabel,
}: {
  entidades: PlanifResumenEntidad[];
  onConsultar: (entidad: PlanifResumenEntidad) => void;
  mostrarMecanismo?: boolean;
  // Etiqueta para la fila de total (ej. "Mecanismo A"). Si no se pasa y hay un
  // único mecanismo en la lista, se deduce.
  mecanismoLabel?: string;
}) {
  const ids = entidades.map((e) => e.id);
  const { data: pptoRows } = useQuery({
    queryKey: ["planif-resumen-fuente", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_fichas_inicio_fuente")
        .select("entidad_id, fuente, planificado_vigente_usd")
        .in("entidad_id", ids);
      if (error) throw error;
      return (data ?? []) as Array<{
        entidad_id: string;
        fuente: string | null;
        planificado_vigente_usd: number | null;
      }>;
    },
  });

  const porEntidad = useMemo(() => {
    const m = new Map<string, { SECO: number; CM: number; CNM: number; total: number }>();
    (pptoRows ?? []).forEach((r) => {
      const cur = m.get(r.entidad_id) ?? { SECO: 0, CM: 0, CNM: 0, total: 0 };
      const v = Number(r.planificado_vigente_usd ?? 0);
      if (r.fuente === "SECO") cur.SECO += v;
      else if (r.fuente === "CM") cur.CM += v;
      else if (r.fuente === "CNM") cur.CNM += v;
      cur.total += v;
      m.set(r.entidad_id, cur);
    });
    return m;
  }, [pptoRows]);

  const totales = useMemo(() => {
    const t = { SECO: 0, CM: 0, CNM: 0, total: 0 };
    entidades.forEach((e) => {
      const p = porEntidad.get(e.id);
      if (!p) return;
      t.SECO += p.SECO; t.CM += p.CM; t.CNM += p.CNM; t.total += p.total;
    });
    return t;
  }, [entidades, porEntidad]);

  const mecs = Array.from(new Set(entidades.map((e) => e.mecanismo)));
  const totalLabel =
    mecanismoLabel ??
    (mecs.length === 1 ? `Mecanismo ${mecs[0]}` : "Total");
  const colCount = mostrarMecanismo ? 8 : 7;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background z-10">
          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 px-2">Iniciativa</th>
            {mostrarMecanismo && <th className="py-2 px-2">Mec.</th>}
            <th className="py-2 px-2">Inicio</th>
            <th className="py-2 px-2">Fin</th>
            <th className="py-2 px-2 text-right">Presupuesto total</th>
            <th className="py-2 px-2 text-right">SECO</th>
            <th className="py-2 px-2 text-right">CM</th>
            <th className="py-2 px-2 text-right">CNM</th>
            <th className="py-2 px-2 text-right">Acción</th>
          </tr>
        </thead>
        <tbody>
          {entidades.map((e) => {
            const p = porEntidad.get(e.id) ?? { SECO: 0, CM: 0, CNM: 0, total: 0 };
            return (
              <tr key={e.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="py-3 px-2">
                  <div className="font-medium">{e.nombre}</div>
                  {(e.cadena_valor || e.region) && (
                    <div className="text-xs text-muted-foreground">
                      {[e.cadena_valor, e.region].filter(Boolean).join(" · ")}
                    </div>
                  )}
                </td>
                {mostrarMecanismo && (
                  <td className="py-3 px-2">
                    <Badge variant="outline" className={e.mecanismo === "A" ? "bg-violet-50 text-violet-700" : "bg-blue-50 text-blue-700"}>
                      {e.mecanismo}
                    </Badge>
                  </td>
                )}
                <td className="py-3 px-2 text-xs tabular-nums">{formatFechaNumerica(e.fecha_inicio_convenio)}</td>
                <td className="py-3 px-2 text-xs tabular-nums">{formatFechaNumerica(e.fecha_fin_convenio)}</td>
                <td className="py-3 px-2 text-right tabular-nums font-medium">{fmtUSD(p.total)}</td>
                <td className="py-3 px-2 text-right tabular-nums">{fmtUSD(p.SECO)}</td>
                <td className="py-3 px-2 text-right tabular-nums">{fmtUSD(p.CM)}</td>
                <td className="py-3 px-2 text-right tabular-nums">{fmtUSD(p.CNM)}</td>
                <td className="py-3 px-2 text-right">
                  <button
                    type="button"
                    onClick={() => onConsultar(e)}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-input hover:bg-accent"
                  >
                    <Eye className="h-3 w-3" /> Consultar
                  </button>
                </td>
              </tr>
            );
          })}
          {!entidades.length && (
            <tr>
              <td colSpan={colCount + 1} className="py-8 text-center text-sm text-muted-foreground">
                Sin entidades para los filtros aplicados.
              </td>
            </tr>
          )}
        </tbody>
        {entidades.length > 0 && (
          <tfoot className="bg-muted/30 font-medium">
            <tr className="border-t border-border">
              <td className="py-2 px-2 text-right text-muted-foreground" colSpan={mostrarMecanismo ? 4 : 3}>
                Total {totalLabel}
              </td>
              <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(totales.total)}</td>
              <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(totales.SECO)}</td>
              <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(totales.CM)}</td>
              <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(totales.CNM)}</td>
              <td className="py-2 px-2" />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}