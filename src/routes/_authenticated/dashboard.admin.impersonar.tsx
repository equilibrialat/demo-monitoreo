import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { listUsers, startImpersonation, endImpersonation, listImpersonationLog } from "@/lib/admin.functions";
import { PERFIL_LABEL, type PerfilUsuario } from "@/lib/perfiles";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/admin/impersonar")({
  component: Page,
  head: () => ({ meta: [{ title: "Ver como… · Admin" }] }),
});

function Page() {
  const list = useServerFn(listUsers);
  const start = useServerFn(startImpersonation);
  const end = useServerFn(endImpersonation);
  const logFn = useServerFn(listImpersonationLog);
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [reason, setReason] = useState("");

  const { data: users = [] } = useQuery({ queryKey: ["admin-users"], queryFn: () => list() });
  const { data: log = [] } = useQuery({ queryKey: ["impersonation-log"], queryFn: () => logFn() });

  const startMut = useMutation({
    mutationFn: (id: string) => start({ data: { targetUserId: id, reason: reason || undefined } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["impersonation-log"] });
      if (r.actionLink) {
        navigator.clipboard?.writeText(r.actionLink).catch(() => {});
        toast.success("Magic link generado y copiado al portapapeles. Ábrelo en ventana privada.");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const endMut = useMutation({
    mutationFn: (id: string) => end({ data: { sessionLogId: id } }),
    onSuccess: () => { toast.success("Sesión cerrada"); qc.invalidateQueries({ queryKey: ["impersonation-log"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = users.filter((u) => u.perfil !== "admin" && (u.email?.toLowerCase().includes(filter.toLowerCase()) || u.nombre?.toLowerCase().includes(filter.toLowerCase())));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Ver como… (Impersonar)</h1>
        <p className="text-sm text-muted-foreground">Genera un magic link para iniciar sesión como otro usuario. Toda acción queda registrada.</p>
      </div>

      <Card><CardContent className="p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input placeholder="Buscar por nombre o email…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <Input placeholder="Motivo (opcional, queda en auditoría)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </CardContent></Card>

      <Card><CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr><th className="p-2 text-left">Nombre</th><th className="p-2 text-left">Email</th><th className="p-2 text-left">Perfil</th><th className="p-2 text-left">Acción</th></tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="p-2 font-medium">{u.nombre ?? "—"}</td>
                <td className="p-2 text-muted-foreground">{u.email}</td>
                <td className="p-2"><Badge variant="outline">{PERFIL_LABEL[u.perfil as PerfilUsuario] ?? u.perfil}</Badge></td>
                <td className="p-2">
                  <Button size="sm" disabled={startMut.isPending} onClick={() => startMut.mutate(u.id)}>Ver como…</Button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">Sin resultados</td></tr>}
          </tbody>
        </table>
      </CardContent></Card>

      <div>
        <h2 className="text-lg font-semibold mb-2">Historial de impersonaciones</h2>
        <Card><CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr><th className="p-2 text-left">Admin</th><th className="p-2 text-left">Destino</th><th className="p-2 text-left">Inicio</th><th className="p-2 text-left">Fin</th><th className="p-2 text-left">Motivo</th><th className="p-2"></th></tr>
            </thead>
            <tbody>
              {log.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2">{r.admin_email}</td>
                  <td className="p-2">{r.target_email}</td>
                  <td className="p-2 text-xs">{formatFechaHora(r.started_at)}</td>
                  <td className="p-2 text-xs">{r.ended_at ? formatFechaHora(r.ended_at) : <Badge>Activa</Badge>}</td>
                  <td className="p-2 text-xs text-muted-foreground">{r.reason ?? "—"}</td>
                  <td className="p-2">{!r.ended_at && <Button size="sm" variant="outline" onClick={() => endMut.mutate(r.id)}>Cerrar</Button>}</td>
                </tr>
              ))}
              {log.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Sin sesiones registradas</td></tr>}
            </tbody>
          </table>
        </CardContent></Card>
      </div>
    </div>
  );
}