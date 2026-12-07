import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AlertTriangle, ArrowUpCircle } from "lucide-react";
import { emitirAlerta, type AlertaTipo } from "@/lib/alertas";
import { colorAvance } from "@/lib/semaforo";
import { fetchFinancieroEntidades } from "@/lib/estado-reportes";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/coherencia")({
  component: Page,
  head: () => ({ meta: [{ title: "Coherencia y riesgos — Modalidad Productiva" }] }),
});

type Alerta = { entidadId: string; entidad: string; region: string; tipo: "técnica" | "financiera" | "contrapartida"; descripcion: string; severidad: "alta" | "media" };

function Page() {
  const { usuario } = useAuth();
  const qc = useQueryClient();

  const { data: ents } = useQuery({
    queryKey: ["cc-coh-ents"],
    queryFn: async () => {
      const { data } = await supabase.from("entidades").select("id, nombre, region, contrapartida_comprometida, ppto_total_seco").eq("mecanismo", "B");
      return data ?? [];
    },
  });

  const entIds = (ents ?? []).map((e) => e.id);

  const { data: fin } = useQuery({
    queryKey: ["cc-coh-fin", entIds.join(",")],
    enabled: entIds.length > 0,
    // S2 · L2: ejecutado ÷ vigente (total de partidas) desde v_fichas_inicio, no v_resumen_validacion.
    queryFn: () => fetchFinancieroEntidades(entIds),
  });

  const alertas: Alerta[] = [];
  (ents ?? []).forEach((e) => {
    const f = fin?.get(e.id);
    // Sin presupuesto vigente = sin dato: no genera alerta (E0, nunca rojo por ausencia).
    const pct = f?.pct ?? null;
    const color = colorAvance(pct);
    if (color === "rojo") alertas.push({ entidadId: e.id, entidad: e.nombre, region: e.region ?? "—", tipo: "financiera", descripcion: `Avance financiero bajo (${pct}%)`, severidad: "alta" });
    else if (color === "amarillo") alertas.push({ entidadId: e.id, entidad: e.nombre, region: e.region ?? "—", tipo: "financiera", descripcion: `Avance financiero bajo lo esperado (${pct}%)`, severidad: "media" });
    if (e.contrapartida_comprometida && Number(e.contrapartida_comprometida) > 0 && Number(e.ppto_total_seco ?? 0) > 0) {
      const ratio = Number(e.contrapartida_comprometida) / Number(e.ppto_total_seco);
      if (ratio < 0.1) alertas.push({ entidadId: e.id, entidad: e.nombre, region: e.region ?? "—", tipo: "contrapartida", descripcion: "Contrapartida comprometida baja", severidad: "media" });
    }
  });

  // Coherencia v2: "Escalar" emite una alerta REAL por el motor (emitirAlerta, con
  // dedupe por clave) dirigida a Dirección, en vez de insertar una fila falsa en
  // reasignaciones con estado inexistente (bypass del modelo). La alerta crítica de
  // Mec B es visible para Dirección en su centro de alertas.
  const escalar = useMutation({
    mutationFn: async (a: Alerta) => {
      const tipo: AlertaTipo = a.tipo === "contrapartida" ? "contrapartida_baja" : "desfase_tecnico_financiero";
      const { error } = await emitirAlerta({
        clave: `coherencia-cc:${a.tipo}:${a.entidadId}`,
        entidad_id: a.entidadId,
        tipo,
        severidad: "critica",
        mecanismo: "B",
        titulo: `Coherencia escalada a Dirección — ${a.entidad}`,
        descripcion: a.descripcion,
        datos_contexto: { origen: "coherencia_cc", tipo_local: a.tipo, escalado_por: usuario?.id ?? null },
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Alerta escalada a Dirección"); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Coherencia y riesgos</h1>
        <p className="text-sm text-muted-foreground">Alertas por entidad — Mecanismo B</p>
      </div>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Alertas activas ({alertas.length})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 px-2">Entidad</th><th className="py-2 px-2">Región</th><th className="py-2 px-2">Tipo</th>
                <th className="py-2 px-2">Descripción</th><th className="py-2 px-2">Severidad</th><th className="py-2 px-2 text-right">Acción</th>
              </tr></thead>
              <tbody>
                {alertas.map((a, i) => (
                  <tr key={i} className="border-b last:border-0">
                    <td className="py-2 px-2 font-medium">{a.entidad}</td>
                    <td className="py-2 px-2 text-xs">{a.region}</td>
                    <td className="py-2 px-2"><Badge variant="outline" className="capitalize">{a.tipo}</Badge></td>
                    <td className="py-2 px-2 text-xs"><AlertTriangle className="h-3 w-3 inline mr-1 text-amber-600" />{a.descripcion}</td>
                    <td className="py-2 px-2"><Badge variant="outline" className={a.severidad==="alta"?"bg-red-100 text-red-800":"bg-amber-100 text-amber-800"}>{a.severidad}</Badge></td>
                    <td className="py-2 px-2 text-right">
                      <Button size="sm" variant="outline" disabled={escalar.isPending} onClick={() => escalar.mutate(a)}>
                        <ArrowUpCircle className="h-4 w-4 mr-1" />Escalar
                      </Button>
                    </td>
                  </tr>
                ))}
                {alertas.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">Sin alertas activas.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}