import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertTriangle, Database, Trash2, Loader2 } from "lucide-react";
import { demoDataStatus, seedDemoData, purgeDemoData } from "@/lib/demo.functions";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/admin/demo-data")({
  component: Page,
  head: () => ({ meta: [{ title: "Datos de demostración · Admin" }] }),
});

function Page() {
  const qc = useQueryClient();
  const statusFn = useServerFn(demoDataStatus);
  const seedFn = useServerFn(seedDemoData);
  const purgeFn = useServerFn(purgeDemoData);

  const { data, isLoading } = useQuery({ queryKey: ["demo-status"], queryFn: () => statusFn() });
  const [confirm, setConfirm] = useState("");

  const seedMut = useMutation({
    mutationFn: () => seedFn(),
    onSuccess: (r) => {
      toast.success(`Datos de ejemplo cargados: ${Object.values(r.counts).reduce((a: number, b: any) => a + Number(b || 0), 0)} registros`);
      qc.invalidateQueries({ queryKey: ["demo-status"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const purgeMut = useMutation({
    mutationFn: () => purgeFn({ data: { confirm: "ELIMINAR DEMO" } }),
    onSuccess: () => {
      toast.success("Datos de demostración eliminados");
      setConfirm("");
      qc.invalidateQueries({ queryKey: ["demo-status"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Database className="h-5 w-5" /> Datos de demostración
        </h1>
        <p className="text-sm text-muted-foreground">
          Carga información de ejemplo para que todos los perfiles puedan recorrer la plataforma. Antes de empezar la operación real, borra aquí esos datos para dejar la base limpia.
        </p>
      </div>

      <div className="rounded-md border border-amber-300 bg-amber-50 p-3 flex gap-2 text-sm text-amber-900">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          Todos los registros creados aquí quedan marcados con <code className="text-xs">is_demo = true</code> y se enumeran en <code className="text-xs">demo_seed_log</code>. La purga elimina <strong>únicamente</strong> esos registros, sin tocar datos reales.
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">Cargar datos de demostración</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Carga indicadores, trama MEL, presupuesto trimestral, comprobantes adicionales, reasignaciones, alertas, observaciones y desembolsos de ejemplo para el período actual. Si lo vuelves a usar, el lote se genera de nuevo desde cero, sin duplicar.
            </p>
            <Button onClick={() => seedMut.mutate()} disabled={seedMut.isPending}>
              {seedMut.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Database className="h-4 w-4 mr-2" />}
              Cargar / Regenerar demo
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm text-red-700">Eliminar datos de demostración</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Escribe <code className="text-xs font-mono">ELIMINAR DEMO</code> para confirmar.
            </p>
            <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="ELIMINAR DEMO" />
            <Button
              variant="destructive"
              onClick={() => purgeMut.mutate()}
              disabled={confirm !== "ELIMINAR DEMO" || purgeMut.isPending}
            >
              {purgeMut.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
              Purgar datos demo
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-sm">Lotes registrados</CardTitle></CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : !data?.batches?.length ? (
            <p className="text-sm text-muted-foreground">No hay lotes de demostración cargados.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 px-2">Fecha</th>
                    <th className="py-2 px-2">Tag</th>
                    <th className="py-2 px-2">Creado por</th>
                    <th className="py-2 px-2">Registros por tabla</th>
                  </tr>
                </thead>
                <tbody>
                  {data.batches.map((b: any) => (
                    <tr key={b.id} className="border-b last:border-0 align-top">
                      <td className="py-2 px-2 text-xs font-mono">{formatFechaHora(b.created_at)}</td>
                      <td className="py-2 px-2 text-xs">{b.batch_tag}</td>
                      <td className="py-2 px-2 text-xs">{b.created_by_email ?? "—"}</td>
                      <td className="py-2 px-2 text-xs">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(b.counts ?? {}).map(([k, v]) => (
                            <span key={k} className="rounded bg-muted px-1.5 py-0.5">
                              {k}: <strong>{String(v)}</strong>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}