import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { fetchMecAEntidades, fetchActividadesPorEntidad } from "@/lib/mec-a-shared";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/gestor/historial")({
  component: Page,
  head: () => ({ meta: [{ title: "Historial — Coordinador de Mecanismo A" }] }),
});

function Page() {
  const { data } = useQuery({
    queryKey: ["gestor-hist"],
    queryFn: async () => {
      const ents = await fetchMecAEntidades();
      const { acts, actToEnt } = await fetchActividadesPorEntidad(ents.map((e) => e.id));
      const actIds = acts.map((a) => a.id);
      if (!actIds.length) return [];
      const { data: av } = await supabase.from("avance_operativo").select("actividad_id, periodo, estado, updated_at").in("actividad_id", actIds).order("updated_at", { ascending: false }).limit(200);
      return (av ?? []).map((a) => ({ ...a, entidad: ents.find((e) => e.id === actToEnt[a.actividad_id])?.nombre ?? "—" }));
    },
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Historial de reportes</h1>
      <Card>
        <CardHeader><CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Últimos {data?.length ?? 0} movimientos</CardTitle></CardHeader>
        <CardContent>
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="py-2 px-2">Iniciativa</th><th className="py-2 px-2">Periodo</th><th className="py-2 px-2">Estado</th><th className="py-2 px-2">Actualizado</th></tr></thead>
            <tbody>
              {(data ?? []).map((r, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-2 px-2">{r.entidad}</td>
                  <td className="py-2 px-2 text-muted-foreground">{r.periodo}</td>
                  <td className="py-2 px-2"><Badge variant="outline">{r.estado}</Badge></td>
                  <td className="py-2 px-2 text-xs text-muted-foreground">{formatFechaHora(r.updated_at)}</td>
                </tr>
              ))}
              {!data?.length && <tr><td colSpan={4} className="py-8 text-center text-sm text-muted-foreground">Sin historial.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}