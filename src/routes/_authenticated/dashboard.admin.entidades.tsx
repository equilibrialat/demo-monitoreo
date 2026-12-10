import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { listEntidades } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/dashboard/admin/entidades")({
  component: Page,
  head: () => ({ meta: [{ title: "Entidades · Admin" }] }),
});

function Page() {
  const list = useServerFn(listEntidades);
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-entidades"], queryFn: () => list() });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Entidades ({data.length})</h1>
      <Card><CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr><th className="p-2 text-left">Entidad</th><th className="p-2">Mec.</th><th className="p-2 text-left">Región</th><th className="p-2 text-left">Cadena</th><th className="p-2">Estado</th></tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Cargando…</td></tr>}
            {data.map((e) => (
              <tr key={e.id} className="border-t">
                <td className="p-2 font-medium">{e.nombre}</td>
                <td className="p-2 text-center"><Badge variant="outline">{e.mecanismo}</Badge></td>
                <td className="p-2 text-muted-foreground">{e.region ?? "—"}</td>
                <td className="p-2 text-muted-foreground">{e.cadena_valor ?? "—"}</td>
                <td className="p-2 text-center"><Badge variant="outline">{e.estado}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
      <p className="text-xs text-muted-foreground">La edición y creación de entidades todavía no está disponible.</p>
    </div>
  );
}