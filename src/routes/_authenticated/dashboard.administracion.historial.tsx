import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { fmtSoles } from "@/lib/admin-shared";
import { HistorialReportes } from "@/components/historial-reportes";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/historial")({
  component: Page,
  head: () => ({ meta: [{ title: "Historial financiero · Administración" }] }),
});

// S2 (4-nov-2026): sale la "Cronología de ciclos" fija en el código (maqueta
// 2024-2025) y los botones sin acción. El historial del trimestral financiero
// sale del motor (reporte_cabecera + v_reporte_traza); las remesas Mec B por año
// se mantienen (datos reales de `desembolsos`), sin la columna de estado fija.

function Page() {
  const { data: desemb = [] } = useQuery({
    queryKey: ["adm-hist-desemb"],
    queryFn: async () => {
      const { data } = await supabase.from("desembolsos").select("id, fecha, monto_soles, entidad_id");
      return data ?? [];
    },
  });

  const byYear: Record<string, { n: number; total: number; ent: Set<string> }> = {};
  desemb.forEach((d) => {
    // `fecha` es DATE ('YYYY-MM-DD'): el año sale del texto. `new Date()` la
    // leía como medianoche UTC y un desembolso del 01/01 caía en el año anterior.
    const y = d.fecha ? d.fecha.slice(0, 4) : "Sin fecha";
    if (!byYear[y]) byYear[y] = { n: 0, total: 0, ent: new Set() };
    byYear[y].n += 1;
    byYear[y].total += Number(d.monto_soles ?? 0);
    byYear[y].ent.add(d.entidad_id);
  });

  return (
    <div className="space-y-6">
      <HistorialReportes
        titulo="Historial financiero"
        descripcion="Trimestrales financieros de las entidades, por periodo, y su recorrido en la cadena de no objeción."
        tipos={["trimestral_financiero"]}
        archivo="historial_financiero"
      />

      <Card><CardContent className="p-4">
        <div className="text-sm font-semibold mb-2">Remesas Mec. B por año</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b text-left">
                <th className="py-2 px-2">Año</th>
                <th className="py-2 px-2">N° remesas</th>
                <th className="py-2 px-2">Monto total</th>
                <th className="py-2 px-2">Entidades</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(byYear).sort(([a], [b]) => b.localeCompare(a)).map(([y, v]) => (
                <tr key={y} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="py-2 px-2 font-medium">{y}</td>
                  <td className="py-2 px-2">{v.n}</td>
                  <td className="py-2 px-2">{fmtSoles(v.total)}</td>
                  <td className="py-2 px-2">{v.ent.size}</td>
                </tr>
              ))}
              {Object.keys(byYear).length === 0 && <tr><td colSpan={4} className="py-6 text-center text-sm text-muted-foreground">Sin remesas registradas.</td></tr>}
            </tbody>
          </table>
        </div>
      </CardContent></Card>
    </div>
  );
}
