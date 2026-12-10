import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/historial")({
  component: Page,
  head: () => ({ meta: [{ title: "Historial · Socio implementador" }] }),
});

function Page() {
  const { usuario } = useAuth();
  const entidadId = usuario?.entidad_id ?? null;

  const { data = [], isLoading } = useQuery({
    queryKey: ["entidad-hist", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId!);
      const resIds = (res ?? []).map((r) => r.id);
      if (!resIds.length) return [];
      const { data: prods } = await supabase.from("productos").select("id").in("resultado_id", resIds);
      const prodIds = (prods ?? []).map((p) => p.id);
      if (!prodIds.length) return [];
      const { data: acts } = await supabase.from("actividades").select("id, codigo, descripcion").in("producto_id", prodIds);
      const actIds = (acts ?? []).map((a) => a.id);
      if (!actIds.length) return [];
      const { data: av } = await supabase
        .from("avance_operativo")
        .select("actividad_id, periodo, estado, updated_at")
        .in("actividad_id", actIds)
        .order("updated_at", { ascending: false })
        .limit(200);
      return (av ?? []).map((a) => {
        const act = (acts ?? []).find((x) => x.id === a.actividad_id);
        return { ...a, actividad: act ? `${act.codigo} · ${act.descripcion}` : "—" };
      });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Historial de reportes</h1>
        <p className="text-sm text-muted-foreground">Movimientos recientes de avances de tus actividades.</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Últimos {data.length} movimientos</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Actividad</th>
                  <th className="py-2 px-2">Periodo</th>
                  <th className="py-2 px-2">Estado</th>
                  <th className="py-2 px-2">Actualizado</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">Cargando…</td></tr>}
                {data.map((r, i) => (
                  <tr key={i} className="border-b last:border-0">
                    <td className="py-2 px-2">{r.actividad}</td>
                    <td className="py-2 px-2 text-muted-foreground">{r.periodo}</td>
                    <td className="py-2 px-2"><Badge variant="outline">{r.estado}</Badge></td>
                    <td className="py-2 px-2 text-xs text-muted-foreground">{formatFechaHora(r.updated_at)}</td>
                  </tr>
                ))}
                {!isLoading && data.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">Sin historial.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}