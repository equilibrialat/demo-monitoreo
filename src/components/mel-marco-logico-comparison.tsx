import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { fetchAllEntidades, fetchActMap } from "@/lib/mel-shared";
import { colorAvance } from "@/lib/semaforo";
import { NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";

export function MelMarcoLogicoComparison({ anio }: { anio: string }) {
  const { data: ents = [] } = useQuery({ queryKey: ["mel-ents-all"], queryFn: fetchAllEntidades });
  const entIds = ents.map((e) => e.id);

  const { data } = useQuery({
    queryKey: ["mel-marco-logico", anio, entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: async () => {
      const map = await fetchActMap(entIds);
      const [actsRes, metasRes, avsRes] = await Promise.all([
        supabase.from("actividades").select("id, codigo, descripcion, meta_total, unidad_medida").in("id", map.actIds),
        supabase.from("actividad_metas_anuales").select("actividad_id, meta, anio").in("actividad_id", map.actIds).eq("anio", Number(anio)),
        // F1B-02: el ejecutado sale del acumulado físico por actividad (meses guardados).
        supabase.from("v_avance_fisico_acum").select("actividad_id, acumulado").in("entidad_id", entIds),
      ]);
      return {
        map,
        acts: actsRes.data ?? [],
        metas: metasRes.data ?? [],
        avs: avsRes.data ?? [],
      };
    },
  });

  const rows = ents.map((e) => {
    const actIds = Object.keys(data?.map.actToEnt ?? {}).filter((aid) => data!.map.actToEnt[aid] === e.id);
    const metaAnual = (data?.metas ?? []).filter((m) => actIds.includes(m.actividad_id)).reduce((s, m) => s + Number(m.meta ?? 0), 0);
    const metaMarco = (data?.acts ?? []).filter((a) => actIds.includes(a.id)).reduce((s, a) => s + Number(a.meta_total ?? 0), 0);
    const ejec = (data?.avs ?? []).filter((a) => !!a.actividad_id && actIds.includes(a.actividad_id)).reduce((s, a) => s + Number(a.acumulado ?? 0), 0);
    // Decisión 2 (Luva, 21-oct): % físico con tope de 100.
    const pctAnual = metaAnual ? Math.min(Math.round((ejec / metaAnual) * 100), 100) : 0;
    const pctMarco = metaMarco ? Math.min(Math.round((ejec / metaMarco) * 100), 100) : 0;
    return { id: e.id, nombre: e.nombre, mecanismo: e.mecanismo, region: e.region, cadena: e.cadena_valor, metaAnual, metaMarco, ejec, pctAnual, pctMarco };
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Comparación contra metas de Marco Lógico · {anio}</CardTitle>
        <p className="text-xs text-muted-foreground">Ejecución física acumulada a la fecha vs meta anual {anio} y meta total de marco lógico. {NOTA_ACUMULADO_FISICO}</p>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 px-2">Entidad</th>
                <th className="py-2 px-2">Mec.</th>
                <th className="py-2 px-2">Meta anual</th>
                <th className="py-2 px-2">Meta marco</th>
                <th className="py-2 px-2">Ejecutado acumulado</th>
                <th className="py-2 px-2">% vs anual</th>
                <th className="py-2 px-2">% vs marco</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                // QW-01: helper único; sin meta → gris, nunca rojo.
                const cls = (p: number, meta: number) => {
                  const c = meta ? colorAvance(p) : null;
                  return c === "verde" ? "bg-marca-claro text-primary" : c === "amarillo" ? "bg-amber-100 text-amber-800" : c === "rojo" ? "bg-red-100 text-red-800" : "bg-muted text-muted-foreground";
                };
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-2 px-2"><div className="font-medium">{r.nombre}</div><div className="text-xs text-muted-foreground">{r.region ?? "—"} · {r.cadena ?? "—"}</div></td>
                    <td className="py-2 px-2"><Badge variant="outline" className={r.mecanismo === "A" ? "bg-marca-claro text-primary" : "bg-acompana-claro text-acompana"}>{r.mecanismo}</Badge></td>
                    <td className="py-2 px-2">{r.metaAnual.toLocaleString()}</td>
                    <td className="py-2 px-2">{r.metaMarco.toLocaleString()}</td>
                    <td className="py-2 px-2">{r.ejec.toLocaleString()}</td>
                    <td className="py-2 px-2 w-44"><div className="flex items-center gap-2"><Progress value={Math.min(r.pctAnual, 100)} className="h-1.5 flex-1" /><Badge variant="outline" className={cls(r.pctAnual, r.metaAnual)}>{r.pctAnual}%</Badge></div></td>
                    <td className="py-2 px-2 w-44"><div className="flex items-center gap-2"><Progress value={Math.min(r.pctMarco, 100)} className="h-1.5 flex-1" /><Badge variant="outline" className={cls(r.pctMarco, r.metaMarco)}>{r.pctMarco}%</Badge></div></td>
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