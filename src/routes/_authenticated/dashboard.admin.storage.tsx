import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { storageStats } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/dashboard/admin/storage")({
  component: Page,
  head: () => ({ meta: [{ title: "Storage · Admin" }] }),
});

function fmt(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function Page() {
  const fn = useServerFn(storageStats);
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-storage"], queryFn: () => fn() });

  const totalFiles = data.reduce((a, r) => a + r.files, 0);
  const totalStorage = data.reduce((a, r) => a + r.storage_bytes, 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Monitor de Storage</h1>
        <p className="text-sm text-muted-foreground">Consumo de archivos por entidad (bucket evidencias-avance).</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Entidades</div><div className="text-2xl font-bold">{data.length}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Archivos totales</div><div className="text-2xl font-bold">{totalFiles}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Storage total</div><div className="text-2xl font-bold">{fmt(totalStorage)}</div></CardContent></Card>
      </div>

      <Card><CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr><th className="p-2 text-left">Entidad</th><th className="p-2 text-left">Mecanismo</th><th className="p-2 text-right">Archivos</th><th className="p-2 text-right">Storage</th></tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">Cargando…</td></tr>}
            {data.map((r) => (
              <tr key={r.entidad_id} className="border-t">
                <td className="p-2 font-medium">{r.nombre}</td>
                <td className="p-2"><Badge variant="outline">{r.mecanismo}</Badge></td>
                <td className="p-2 text-right">{r.files}</td>
                <td className="p-2 text-right">{fmt(r.storage_bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}