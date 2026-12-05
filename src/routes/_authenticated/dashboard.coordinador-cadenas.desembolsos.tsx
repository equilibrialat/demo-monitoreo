import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Coins, CheckCircle2, AlertCircle } from "lucide-react";
import { formatFechaNumerica } from "@/lib/fecha";

// REC-10: la "Autorización de desembolsos" quedó fuera del alcance de la
// reconexión de aprobaciones (decisión Luva). Se oculta a nivel de interfaz:
// se retiró del menú y aquí se gatea la ruta por URL directa. No se desmantela
// backend ni se toca la gestión operativa de remesas (REC-08) — solo se oculta
// esta superficie de autorización. El componente se conserva (limpieza = REC-17).
export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/desembolsos")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/coordinador-cadenas" });
  },
  component: Page,
  head: () => ({ meta: [{ title: "Desembolsos — Coord. Cadenas de Valor" }] }),
});

function currentQuarter() { const d = new Date(); return `${d.getFullYear()}-Q${Math.floor(d.getMonth()/3)+1}`; }

function Page() {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const q = currentQuarter();

  const { data: entidades } = useQuery({
    queryKey: ["cc-des-ents"],
    queryFn: async () => {
      const { data } = await supabase.from("entidades").select("id, nombre, region").eq("mecanismo", "B").order("nombre");
      return data ?? [];
    },
  });

  const entIds = (entidades ?? []).map((e) => e.id);
  const entMap = Object.fromEntries((entidades ?? []).map((e) => [e.id, e]));

  const { data: pendientes } = useQuery({
    queryKey: ["cc-des-pend", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("desembolsos").select("*").in("entidad_id", entIds).in("estado", ["pendiente","enviada"]).order("fecha", { ascending: false });
      return data ?? [];
    },
  });

  const { data: historial } = useQuery({
    queryKey: ["cc-des-hist", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("desembolsos").select("*").in("entidad_id", entIds).in("estado", ["aprobada","rechazada"]).order("autorizado_at", { ascending: false }).limit(50);
      return data ?? [];
    },
  });

  const autorizar = useMutation({
    mutationFn: async ({ id, condicional, observacion }: { id: string; condicional: boolean; observacion?: string }) => {
      const { error } = await supabase.from("desembolsos").update({
        estado: "aprobada",
        autorizado_por: usuario!.id,
        autorizado_at: new Date().toISOString(),
        observacion: observacion ?? null,
        condicional,
      } as never).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Desembolso autorizado");
      qc.invalidateQueries({ queryKey: ["cc-des-pend"] });
      qc.invalidateQueries({ queryKey: ["cc-des-hist"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Desembolsos — Mecanismo B</h1>
        <p className="text-sm text-muted-foreground">Autoriza desembolsos por entidad. {q}</p>
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Pendientes de autorización ({(pendientes ?? []).length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {(pendientes ?? []).map((d) => {
            const ent = entMap[d.entidad_id];
            return (
              <div key={d.id} className="rounded-md border p-3 flex items-start gap-3">
                <div className="rounded-md bg-violet-100 text-violet-700 p-2"><Coins className="h-5 w-5" /></div>
                <div className="flex-1">
                  <div className="text-sm font-medium">{ent?.nombre ?? "—"} · Remesa N° {d.num_remesa}</div>
                  <div className="text-xs text-muted-foreground">{ent?.region ?? "—"} · {d.proyecto ?? "—"}</div>
                  <div className="text-xs mt-1">Requisito: <span className="text-foreground">{d.requisito ?? "—"}</span></div>
                  <div className="text-xs mt-1">Monto: <span className="font-medium">USD {Number(d.monto_usd ?? 0).toLocaleString()}</span> · S/ {Number(d.monto_soles ?? 0).toLocaleString()}</div>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge variant="outline" className="bg-amber-100 text-amber-800">{d.estado}</Badge>
                    <span className="text-xs text-muted-foreground">{d.fecha ?? ""}</span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 items-end">
                  <Button size="sm" disabled={autorizar.isPending} onClick={() => autorizar.mutate({ id: d.id, condicional: false })}>
                    <CheckCircle2 className="h-4 w-4 mr-1" />Autorizar
                  </Button>
                  <CondicionalDialog onConfirm={(obs) => autorizar.mutate({ id: d.id, condicional: true, observacion: obs })} />
                </div>
              </div>
            );
          })}
          {(pendientes ?? []).length === 0 && <p className="text-sm text-muted-foreground text-center py-6">No hay desembolsos pendientes.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">Historial reciente</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 px-2">Entidad</th><th className="py-2 px-2">Remesa</th><th className="py-2 px-2">Fecha aut.</th>
                <th className="py-2 px-2 text-right">USD</th><th className="py-2 px-2">Estado</th><th className="py-2 px-2">Condicional</th>
              </tr></thead>
              <tbody>
                {(historial ?? []).map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="py-2 px-2">{entMap[d.entidad_id]?.nombre ?? "—"}</td>
                    <td className="py-2 px-2">{d.num_remesa}</td>
                    <td className="py-2 px-2 text-xs">{d.autorizado_at ? formatFechaNumerica(d.autorizado_at as string) : "—"}</td>
                    <td className="py-2 px-2 text-right">{Number(d.monto_usd ?? 0).toLocaleString()}</td>
                    <td className="py-2 px-2"><Badge variant="outline" className={d.estado === "aprobada" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}>{d.estado}</Badge></td>
                    <td className="py-2 px-2 text-xs">{(d as { condicional?: boolean }).condicional ? "Sí" : "—"}</td>
                  </tr>
                ))}
                {(historial ?? []).length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">Sin historial reciente.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function CondicionalDialog({ onConfirm }: { onConfirm: (obs: string) => void }) {
  const [open, setOpen] = useState(false);
  const [obs, setObs] = useState("");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">
          <AlertCircle className="h-4 w-4 mr-1" />Condicional
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Desembolso condicional</DialogTitle></DialogHeader>
        <Textarea placeholder="Indica las condiciones que la entidad debe cumplir..." value={obs} onChange={(e) => setObs(e.target.value)} rows={4} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button onClick={() => { if (!obs.trim()) return; onConfirm(obs); setOpen(false); setObs(""); }}>Confirmar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}