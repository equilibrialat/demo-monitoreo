import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { listSystemConfig, upsertSystemConfig, deleteSystemConfig } from "@/lib/admin.functions";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/admin/config")({
  component: Page,
  head: () => ({ meta: [{ title: "Configuración · Admin" }] }),
});

function Page() {
  const list = useServerFn(listSystemConfig);
  const upsert = useServerFn(upsertSystemConfig);
  const del = useServerFn(deleteSystemConfig);
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-config"], queryFn: () => list() });

  const [form, setForm] = useState({ key: "", value: "", description: "" });

  const upsertMut = useMutation({
    mutationFn: async () => {
      let parsedValue: unknown = form.value;
      try { parsedValue = JSON.parse(form.value); } catch { /* keep as string */ }
      return upsert({ data: { key: form.key, value: parsedValue, description: form.description || null } });
    },
    onSuccess: () => { toast.success("Guardado"); qc.invalidateQueries({ queryKey: ["admin-config"] }); setForm({ key: "", value: "", description: "" }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: (key: string) => del({ data: { key } }),
    onSuccess: () => { toast.success("Eliminado"); qc.invalidateQueries({ queryKey: ["admin-config"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Configuración del sistema</h1>
        <p className="text-sm text-muted-foreground">Variables globales en formato clave-valor (JSON o texto).</p>
      </div>

      <Card><CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <Input placeholder="clave (ej. tipo_cambio_actual)" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
        <Input placeholder="valor (JSON o texto)" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
        <Input placeholder="descripción (opcional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <Button className="md:col-span-3" disabled={!form.key || upsertMut.isPending} onClick={() => upsertMut.mutate()}>
          {upsertMut.isPending ? "Guardando…" : "Guardar / Actualizar"}
        </Button>
      </CardContent></Card>

      <Card><CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr><th className="p-2 text-left">Clave</th><th className="p-2 text-left">Valor</th><th className="p-2 text-left">Descripción</th><th className="p-2 text-left">Actualizado</th><th className="p-2"></th></tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Cargando…</td></tr>}
            {data.map((r) => (
              <tr key={r.key} className="border-t align-top">
                <td className="p-2 font-mono text-xs">{r.key}</td>
                <td className="p-2"><pre className="text-[10px] bg-muted/30 rounded p-1 max-w-xs whitespace-pre-wrap">{JSON.stringify(r.value, null, 2)}</pre></td>
                <td className="p-2 text-xs text-muted-foreground">{r.description ?? "—"}</td>
                <td className="p-2 text-xs">{r.updated_at ? formatFechaHora(r.updated_at) : "—"}</td>
                <td className="p-2"><Button size="sm" variant="destructive" onClick={() => { if (confirm(`¿Eliminar ${r.key}?`)) delMut.mutate(r.key); }}>Eliminar</Button></td>
              </tr>
            ))}
            {data.length === 0 && !isLoading && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Sin configuración</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}