import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { fetchAllEntidades, fetchActMap } from "@/lib/mel-shared";

type GroupKey = "mecanismo" | "cadena_valor" | "region";

export function MelBreakdownSummary({ periodo, groupBy, titulo }: { periodo: string; groupBy: GroupKey; titulo: string }) {
  const { data: ents = [] } = useQuery({ queryKey: ["mel-ents-all"], queryFn: fetchAllEntidades });
  const entIds = ents.map((e) => e.id);

  const { data } = useQuery({
    queryKey: ["mel-breakdown", periodo, groupBy, entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: async () => {
      const map = await fetchActMap(entIds);
      const { data: avs } = map.actIds.length
        ? await supabase.from("avance_operativo").select("actividad_id, estado, plan_meta, ejec_meta").in("actividad_id", map.actIds).eq("periodo", periodo)
        : { data: [] as Array<{ actividad_id: string; estado: string; plan_meta: number | null; ejec_meta: number | null }> };
      return { map, avs: (avs ?? []) };
    },
  });

  const groups = new Map<string, { ents: number; actTotal: number; aprobadas: number; plan: number; ejec: number }>();
  ents.forEach((e) => {
    const key = (e[groupBy] as string | null) ?? "Sin asignar";
    if (!groups.has(key)) groups.set(key, { ents: 0, actTotal: 0, aprobadas: 0, plan: 0, ejec: 0 });
    const g = groups.get(key)!;
    g.ents++;
    const actEnt = Object.keys(data?.map.actToEnt ?? {}).filter((aid) => data!.map.actToEnt[aid] === e.id);
    g.actTotal += actEnt.length;
    const avs = (data?.avs ?? []).filter((a) => actEnt.includes(a.actividad_id));
    g.aprobadas += avs.filter((a) => a.estado === "aprobado").length;
    g.plan += avs.reduce((s, a) => s + Number(a.plan_meta ?? 0), 0);
    g.ejec += avs.reduce((s, a) => s + Number(a.ejec_meta ?? 0), 0);
  });

  const rows = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">{titulo}</CardTitle></CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 px-2">{groupBy === "mecanismo" ? "Mecanismo" : groupBy === "cadena_valor" ? "Cadena de valor" : "Región"}</th>
                <th className="py-2 px-2">Entidades</th>
                <th className="py-2 px-2">Actividades</th>
                <th className="py-2 px-2">Aprobadas</th>
                <th className="py-2 px-2">Plan</th>
                <th className="py-2 px-2">Ejecutado</th>
                <th className="py-2 px-2">% avance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([k, g]) => {
                const pct = g.actTotal ? Math.round((g.aprobadas / g.actTotal) * 100) : 0;
                return (
                  <tr key={k} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-2 px-2 font-medium">{k}</td>
                    <td className="py-2 px-2">{g.ents}</td>
                    <td className="py-2 px-2">{g.actTotal}</td>
                    <td className="py-2 px-2">{g.aprobadas}</td>
                    <td className="py-2 px-2">{g.plan.toLocaleString()}</td>
                    <td className="py-2 px-2">{g.ejec.toLocaleString()}</td>
                    <td className="py-2 px-2 w-44"><div className="flex items-center gap-2"><Progress value={pct} className="h-1.5 flex-1" /><Badge variant="outline" className="text-xs">{pct}%</Badge></div></td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">Sin datos.</td></tr>}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}