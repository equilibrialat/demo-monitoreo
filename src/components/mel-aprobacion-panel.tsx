import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { ShieldCheck, MessageSquareWarning } from "lucide-react";

type AvanceRow = {
  id: string;
  actividad_id: string;
  entidad_id: string;
  estado: string;
  nivel_aprobacion: number | null;
  descripcion_avance: string | null;
  mecanismo: string;
  entidad_nombre: string;
  actividad_codigo: string;
  actividad_desc: string;
};

export function MelAprobacionPanel({
  periodo,
  reporteTipo,
  titulo,
}: {
  periodo: string;
  reporteTipo: "trimestral" | "semestral" | "anual";
  titulo: string;
}) {
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const [obsText, setObsText] = useState<Record<string, string>>({});
  const qk = ["mel-aprob", reporteTipo, periodo];

  const { data: rows } = useQuery({
    queryKey: qk,
    queryFn: async (): Promise<AvanceRow[]> => {
      const { data: avs, error } = await supabase
        .from("avance_operativo")
        .select("id, actividad_id, estado, nivel_aprobacion, descripcion_avance")
        .eq("periodo", periodo)
        .eq("estado", "aprobado")
        .eq("nivel_aprobacion", 1);
      if (error) throw error;
      const list = avs ?? [];
      if (!list.length) return [];
      const actIds = list.map((a) => a.actividad_id);
      const { data: acts } = await supabase
        .from("actividades").select("id, codigo, descripcion, producto_id").in("id", actIds);
      const prodIds = Array.from(new Set((acts ?? []).map((a) => a.producto_id)));
      const { data: prods } = await supabase.from("productos").select("id, resultado_id").in("id", prodIds);
      const resIds = Array.from(new Set((prods ?? []).map((p) => p.resultado_id)));
      const { data: resu } = await supabase.from("resultados").select("id, entidad_id").in("id", resIds);
      const entIds = Array.from(new Set((resu ?? []).map((r) => r.entidad_id)));
      const { data: ents } = await supabase.from("entidades").select("id, nombre, mecanismo").in("id", entIds);
      const prodToEnt: Record<string, string> = {};
      (resu ?? []).forEach((r) => (prods ?? []).filter((p) => p.resultado_id === r.id).forEach((p) => { prodToEnt[p.id] = r.entidad_id; }));
      const actToEnt: Record<string, string> = {};
      (acts ?? []).forEach((a) => { actToEnt[a.id] = prodToEnt[a.producto_id]; });
      const entMap = new Map((ents ?? []).map((e) => [e.id, e]));
      const actMap = new Map((acts ?? []).map((a) => [a.id, a]));
      return list.map((av) => {
        const entId = actToEnt[av.actividad_id];
        const ent = entMap.get(entId);
        const act = actMap.get(av.actividad_id);
        return {
          id: av.id,
          actividad_id: av.actividad_id,
          entidad_id: entId,
          estado: av.estado,
          nivel_aprobacion: av.nivel_aprobacion,
          descripcion_avance: av.descripcion_avance,
          mecanismo: ent?.mecanismo ?? "—",
          entidad_nombre: ent?.nombre ?? "—",
          actividad_codigo: act?.codigo ?? "—",
          actividad_desc: act?.descripcion ?? "—",
        };
      });
    },
  });

  const aprobar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("avance_operativo").update({ nivel_aprobacion: 2 }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Aprobado por MEL"); qc.invalidateQueries({ queryKey: qk }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const observar = useMutation({
    mutationFn: async ({ row, texto }: { row: AvanceRow; texto: string }) => {
      if (!texto.trim()) throw new Error("Ingresa una observación");
      if (!usuario?.id) throw new Error("Sesión no disponible");
      const { error: e1 } = await supabase.from("avance_operativo")
        .update({ estado: "observado", nivel_aprobacion: 0 }).eq("id", row.id);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from("observaciones").insert({
        autor_id: usuario.id,
        texto: texto.trim(),
        reporte_id: row.id,
        reporte_tipo: reporteTipo,
        entidad_id: row.entidad_id,
        actividad_id: row.actividad_id,
      });
      if (e2) throw e2;
    },
    onSuccess: (_d, v) => { toast.success("Observación registrada"); setObsText((p) => ({ ...p, [v.row.id]: "" })); qc.invalidateQueries({ queryKey: qk }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{titulo}</CardTitle>
        <p className="text-xs text-muted-foreground mt-1">Reportes aprobados en 1er nivel pendientes de validación final por MEL ({reporteTipo}).</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {(rows ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground py-6 text-center">No hay reportes pendientes de aprobación final para {periodo}.</p>
        )}
        {(rows ?? []).map((r) => (
          <div key={r.id} className="rounded-md border p-3 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium">{r.entidad_nombre} · <Badge variant="outline">Mec {r.mecanismo}</Badge></div>
                <div className="text-xs text-muted-foreground mt-1">{r.actividad_codigo} · {r.actividad_desc}</div>
              </div>
            </div>
            {r.descripcion_avance && (
              <p className="text-xs text-muted-foreground whitespace-pre-wrap">{r.descripcion_avance}</p>
            )}
            <Textarea
              placeholder="Observación (requerida para observar)…"
              value={obsText[r.id] ?? ""}
              onChange={(e) => setObsText((p) => ({ ...p, [r.id]: e.target.value }))}
              rows={2}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={observar.isPending || !(obsText[r.id] ?? "").trim()}
                onClick={() => observar.mutate({ row: r, texto: obsText[r.id] ?? "" })}>
                <MessageSquareWarning className="h-4 w-4 mr-1" />Observar
              </Button>
              <Button size="sm" disabled={aprobar.isPending} onClick={() => aprobar.mutate(r.id)}>
                <ShieldCheck className="h-4 w-4 mr-1" />Aprobar
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}