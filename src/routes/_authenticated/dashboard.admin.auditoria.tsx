import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { listAuditLog } from "@/lib/admin.functions";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/admin/auditoria")({
  component: Page,
  head: () => ({ meta: [{ title: "Auditoría · Admin" }] }),
});

function Page() {
  const fn = useServerFn(listAuditLog);
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-audit"], queryFn: () => fn() });
  const [q, setQ] = useState("");

  const filtered = data.filter((r) =>
    !q ||
    r.action?.toLowerCase().includes(q.toLowerCase()) ||
    r.actor_email?.toLowerCase().includes(q.toLowerCase()) ||
    r.table_name?.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Auditoría</h1>
        <p className="text-sm text-muted-foreground">Últimas 500 acciones administrativas registradas.</p>
      </div>

      <Input placeholder="Filtrar por acción, email o tabla…" value={q} onChange={(e) => setQ(e.target.value)} />

      <Card><CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-2 text-left">Fecha</th>
              <th className="p-2 text-left">Actor</th>
              <th className="p-2 text-left">Acción</th>
              <th className="p-2 text-left">Tabla</th>
              <th className="p-2 text-left">Registro</th>
              <th className="p-2 text-left">Detalle</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Cargando…</td></tr>}
            {filtered.map((r) => (
              <tr key={r.id} className="border-t align-top">
                <td className="p-2 text-xs whitespace-nowrap">{formatFechaHora(r.created_at)}</td>
                <td className="p-2 text-xs">{r.actor_email ?? "—"}</td>
                <td className="p-2"><Badge variant="outline">{r.action}</Badge></td>
                <td className="p-2 text-xs">{r.table_name ?? "—"}</td>
                <td className="p-2 text-xs font-mono text-muted-foreground">{r.row_id ?? "—"}</td>
                <td className="p-2 text-xs">
                  {(r.before || r.after) && (
                    <details><summary className="cursor-pointer text-muted-foreground">ver</summary>
                      <pre className="mt-1 max-w-md whitespace-pre-wrap text-[10px] bg-muted/30 rounded p-2">{JSON.stringify({ before: r.before, after: r.after }, null, 2)}</pre>
                    </details>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && !isLoading && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Sin registros</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}