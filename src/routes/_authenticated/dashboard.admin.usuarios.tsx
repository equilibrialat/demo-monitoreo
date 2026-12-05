import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { listUsers, createUser, updateUser, resetUserPassword, deleteUser } from "@/lib/admin.functions";
import { PERFIL_LABEL, type PerfilUsuario } from "@/lib/perfiles";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/admin/usuarios")({
  component: Page,
  head: () => ({ meta: [{ title: "Usuarios · Admin" }] }),
});

function Page() {
  const list = useServerFn(listUsers);
  const create = useServerFn(createUser);
  const update = useServerFn(updateUser);
  const resetPwd = useServerFn(resetUserPassword);
  const del = useServerFn(deleteUser);
  const qc = useQueryClient();
  const { data: users = [], isLoading } = useQuery({ queryKey: ["admin-users"], queryFn: () => list() });

  const createMut = useMutation({
    mutationFn: (d: { email: string; password: string; nombre: string; perfil: PerfilUsuario }) => create({ data: d }),
    onSuccess: () => { toast.success("Usuario creado"); qc.invalidateQueries({ queryKey: ["admin-users"] }); setShowForm(false); },
    onError: (e: Error) => toast.error(e.message),
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ email: "", password: "", nombre: "", perfil: "entidad_implementadora" as PerfilUsuario });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Gestión de Usuarios</h1>
        <Button onClick={() => setShowForm(!showForm)}>{showForm ? "Cancelar" : "+ Nuevo usuario"}</Button>
      </div>

      {showForm && (
        <Card><CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input placeholder="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
          <Input placeholder="Contraseña (min 8)" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={form.perfil} onChange={(e) => setForm({ ...form, perfil: e.target.value as PerfilUsuario })}>
            {Object.entries(PERFIL_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <Button className="md:col-span-2" disabled={createMut.isPending} onClick={() => createMut.mutate(form)}>
            {createMut.isPending ? "Creando…" : "Crear usuario"}
          </Button>
        </CardContent></Card>
      )}

      <Card><CardContent className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr><th className="p-2 text-left">Nombre</th><th className="p-2 text-left">Email</th><th className="p-2 text-left">Perfil</th><th className="p-2 text-left">Último acceso</th><th className="p-2 text-left">Acciones</th></tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Cargando…</td></tr>}
            {users.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="p-2 font-medium">{u.nombre ?? "—"}</td>
                <td className="p-2 text-muted-foreground">{u.email}</td>
                <td className="p-2"><Badge variant="outline">{PERFIL_LABEL[u.perfil as PerfilUsuario] ?? u.perfil}</Badge></td>
                <td className="p-2 text-xs text-muted-foreground">{u.last_sign_in_at ? formatFechaHora(u.last_sign_in_at) : "Nunca"}</td>
                <td className="p-2 flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => {
                    const np = prompt("Nueva contraseña (min 8 caracteres):");
                    if (np && np.length >= 8) resetPwd({ data: { id: u.id, newPassword: np } }).then(() => toast.success("Contraseña actualizada")).catch((e) => toast.error(e.message));
                  }}>Reset pwd</Button>
                  <Button size="sm" variant="outline" onClick={() => {
                    const np = prompt("Cambiar perfil a:", u.perfil);
                    if (np) update({ data: { id: u.id, perfil: np as PerfilUsuario } }).then(() => { toast.success("Actualizado"); qc.invalidateQueries({ queryKey: ["admin-users"] }); }).catch((e) => toast.error(e.message));
                  }}>Editar</Button>
                  <Button size="sm" variant="destructive" onClick={() => {
                    if (confirm(`¿Eliminar a ${u.email}? Esta acción no se puede deshacer.`))
                      del({ data: { id: u.id } }).then(() => { toast.success("Eliminado"); qc.invalidateQueries({ queryKey: ["admin-users"] }); }).catch((e) => toast.error(e.message));
                  }}>Eliminar</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent></Card>
    </div>
  );
}