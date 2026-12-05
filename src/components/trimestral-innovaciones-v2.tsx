// Fila 188: sección "Innovaciones y transferencia tecnológica" del informe
// trimestral técnico en formato nuevo (fn_trimestral_formato_nuevo = true).
// Una línea por entidad + trimestre + tipo (UNIQUE en BD, como antes): formulario
// (alta o edición de una fila) y, debajo, la tabla de filas guardadas. Solo se
// ofrecen los tipos activos del grupo elegido; lo cargado con tipos dados de baja
// se muestra de solo lectura. Compartido Mec A / Mec B (captura a nivel de entidad).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lightbulb, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { BloqueCard, T } from "@/components/trimestral-bloque";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export type InnovTipoV2 = {
  id: string; nombre: string; unidad: string | null; activo: boolean;
  grupo: "espacio" | "innovacion" | null; letra: string | null; orden: number | null;
  pide_especificar: boolean;
};

type Grupo = "espacio" | "innovacion";
const GRUPOS: Array<{ value: Grupo; label: string; ayuda: string }> = [
  {
    value: "espacio",
    label: "Espacios para la innovación y transferencia tecnológica",
    ayuda: "Describe brevemente en qué consiste, el estado en que se encuentra (diseñado, operativo, implementado o escalado) y su contribución.",
  },
  {
    value: "innovacion",
    label: "Innovaciones desarrolladas",
    ayuda: "Describe en qué consiste la innovación, el estado en que se encuentra (diseñado, operativo, implementado o escalado) y qué resultados se observan.",
  },
];
// Igual al CHECK de innovacion_trimestral.detalle.
const TOPE_COMENTARIO = 700;

type Guardada = {
  id: string; tipo_innovacion_id: string; cantidad: number | null;
  detalle: string | null; otro_especificar: string | null; estado: string | null;
};
type Form = {
  id: string | null; grupo: Grupo | ""; tipo_innovacion_id: string;
  cantidad: string; otro_especificar: string; detalle: string;
};
const FORM_VACIO: Form = { id: null, grupo: "", tipo_innovacion_id: "", cantidad: "", otro_especificar: "", detalle: "" };
const MSG_DUPLICADO = "Ese tipo ya está registrado. Edita esa fila.";

const tipoLabel = (t: InnovTipoV2) => `${t.letra ? `${t.letra}. ` : ""}${t.nombre}`;

export function TrimestralInnovacionesV2({
  entidadId, periodo, canEdit, bloqueado, tipos,
}: {
  entidadId: string;
  periodo: string;
  canEdit: boolean;
  bloqueado: boolean;
  /** Catálogo completo de innovacion_tipo (activos e inactivos). */
  tipos: InnovTipoV2[];
}) {
  const qc = useQueryClient();
  const soloLectura = !canEdit || bloqueado;
  const tipoById = useMemo(() => new Map(tipos.map((t) => [t.id, t] as [string, InnovTipoV2])), [tipos]);
  const activosDe = (g: Grupo | "") =>
    tipos
      .filter((t) => t.activo && t.grupo === g)
      .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre, "es"));

  const { data: guardadas = [] } = useQuery({
    queryKey: ["tri-innovacion-v2", entidadId, periodo],
    queryFn: async () => {
      // otro_especificar aún no está en los tipos generados.
      const { data, error } = await supabase
        .from("innovacion_trimestral")
        .select("id, tipo_innovacion_id, cantidad, detalle, otro_especificar, estado" as never)
        .eq("entidad_id", entidadId).eq("periodo_trimestre", periodo);
      if (error) throw error;
      return (data ?? []) as unknown as Guardada[];
    },
  });

  const esEditable = (r: Guardada) => {
    const t = tipoById.get(r.tipo_innovacion_id);
    return !!t && t.activo && t.grupo != null;
  };
  // Lo cargado con tipos dados de baja: solo lectura.
  const anteriores = guardadas.filter((r) => !esEditable(r));
  const filas = guardadas
    .filter(esEditable)
    .map((r) => ({ r, t: tipoById.get(r.tipo_innovacion_id)! }))
    .sort((a, b) =>
      GRUPOS.findIndex((g) => g.value === a.t.grupo) - GRUPOS.findIndex((g) => g.value === b.t.grupo)
      || (a.t.orden ?? 0) - (b.t.orden ?? 0));

  // Formulario abierto (uno a la vez): alta (id null) o edición de una fila.
  const [form, setForm] = useState<Form | null>(null);
  useEffect(() => { setForm(null); }, [entidadId, periodo]);
  const f = soloLectura ? null : form;
  const patch = (p: Partial<Form>) => setForm((prev) => (prev ? { ...prev, ...p } : prev));
  const tipoForm = f ? tipoById.get(f.tipo_innovacion_id) : undefined;
  const grupoForm = f ? GRUPOS.find((g) => g.value === f.grupo) : undefined;

  const saveMut = useMutation({
    mutationFn: async (v: Form) => {
      if (!v.grupo) throw new Error("Selecciona el grupo");
      const t = tipoById.get(v.tipo_innovacion_id);
      if (!t) throw new Error("Selecciona el tipo");
      if (guardadas.some((r) => r.tipo_innovacion_id === t.id && r.id !== v.id)) throw new Error(MSG_DUPLICADO);
      if (t.pide_especificar && !v.otro_especificar.trim()) throw new Error("Especifica el tipo");
      const cantidad = Number(v.cantidad);
      if (v.cantidad.trim() === "" || Number.isNaN(cantidad)) throw new Error("Ingresa la cantidad");
      if (cantidad < 0) throw new Error("La cantidad no puede ser negativa");
      if (Array.from(v.detalle).length > TOPE_COMENTARIO) {
        throw new Error(`El comentario supera los ${TOPE_COMENTARIO} caracteres`);
      }
      const campos = {
        cantidad,
        otro_especificar: t.pide_especificar ? v.otro_especificar.trim() : null,
        detalle: v.detalle.trim() || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = v.id
        ? await supabase.from("innovacion_trimestral").update(campos as never).eq("id", v.id)
        : await supabase.from("innovacion_trimestral").insert({
            ...campos,
            entidad_id: entidadId,
            periodo_trimestre: periodo,
            tipo_innovacion_id: t.id,
            // El estado va descrito en el comentario (formato nuevo).
            estado: null,
          } as never);
      if (error) throw error;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["tri-innovacion-v2", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["tri-innovacion", entidadId, periodo] });
      setForm(null);
      toast.success("Innovación guardada");
    },
    onError: (e) => {
      const code = (e as { code?: string } | null)?.code;
      toast.error(
        code === "23505" ? MSG_DUPLICADO
          : e instanceof Error ? e.message
          : (e as { message?: string } | null)?.message ?? "Error al guardar la innovación",
      );
    },
  });

  // Borrado real de una fila guardada, con confirmación (el tipo queda fijo al
  // editar: un tipo equivocado se corrige borrando la fila y agregando otra).
  const [aBorrar, setABorrar] = useState<Guardada | null>(null);
  const borrarMut = useMutation({
    mutationFn: async (r: Guardada) => {
      // .select() para confirmar que la fila se borró de verdad (con RLS, un
      // DELETE sin permiso no da error: solo no borra nada).
      const { data, error } = await supabase
        .from("innovacion_trimestral").delete().eq("id", r.id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("No se pudo borrar la innovación");
    },
    onSettled: () => setABorrar(null),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["tri-innovacion-v2", entidadId, periodo] });
      qc.invalidateQueries({ queryKey: ["tri-innovacion", entidadId, periodo] });
      toast.success("Innovación borrada");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : (e as { message?: string } | null)?.message ?? "Error al borrar la innovación"),
  });

  // Texto recortado; completo al pasar el mouse.
  const celdaTexto = (s: string | null) =>
    s?.trim() ? <div className="max-w-[320px] truncate" title={s}>{s}</div> : "—";

  return (
    <BloqueCard
      icono={Lightbulb}
      titulo="Innovaciones y transferencia tecnológica"
      accion={!soloLectura && (
        <Button type="button" size="sm" variant="outline" disabled={!!f} onClick={() => setForm({ ...FORM_VACIO })}>
          <Plus className="h-3.5 w-3.5 mr-1" /> Agregar fila
        </Button>
      )}
    >
        {/* Formulario (alta o edición de una fila) */}
        {f && (
          <div className="rounded-md border border-foreground/20 bg-muted/40 p-3 space-y-2">
            {/* Grupo y tipo identifican la fila: al editar no se cambian. */}
            <div className="grid gap-2 lg:grid-cols-2">
              <div>
                <label className="text-xs font-medium">Grupo</label>
                <Select value={f.grupo} disabled={!!f.id}
                  onValueChange={(v) => patch({ grupo: v as Grupo, tipo_innovacion_id: "", otro_especificar: "" })}>
                  <SelectTrigger className="bg-background"><SelectValue placeholder="Selecciona el grupo" /></SelectTrigger>
                  <SelectContent>
                    {GRUPOS.map((g) => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {f.grupo && (
                <div>
                  <label className="text-xs font-medium">Tipo</label>
                  <Select value={f.tipo_innovacion_id} disabled={!!f.id}
                    onValueChange={(v) => patch({ tipo_innovacion_id: v, otro_especificar: "" })}>
                    <SelectTrigger className="bg-background"><SelectValue placeholder="Selecciona el tipo" /></SelectTrigger>
                    <SelectContent>
                      {activosDe(f.grupo).map((t) => <SelectItem key={t.id} value={t.id}>{t.nombre}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            {tipoForm && (
              <>
                {tipoForm.pide_especificar && (
                  <div>
                    <label className="text-xs font-medium">Especificar</label>
                    <Input className="bg-background" value={f.otro_especificar} onChange={(e) => patch({ otro_especificar: e.target.value })} />
                  </div>
                )}
                <div className="grid gap-2 grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="text-xs font-medium">Cantidad{tipoForm.unidad ? ` (${tipoForm.unidad})` : ""}</label>
                    <Input type="number" min={0} className="bg-background" value={f.cantidad} onChange={(e) => patch({ cantidad: e.target.value })} />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium">Comentario</label>
                  <Textarea rows={3} className="bg-background" maxLength={TOPE_COMENTARIO} placeholder={grupoForm?.ayuda} value={f.detalle}
                    onChange={(e) => patch({ detalle: e.target.value })} />
                  <p className="mt-1 text-[11px] text-foreground/70">
                    {Array.from(f.detalle).length} de {TOPE_COMENTARIO} caracteres
                  </p>
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" disabled={saveMut.isPending} onClick={() => setForm(null)}>
                Cancelar
              </Button>
              <Button type="button" size="sm" disabled={saveMut.isPending} onClick={() => saveMut.mutate(f)}>
                <Save className="h-3.5 w-3.5 mr-1" /> Guardar
              </Button>
            </div>
          </div>
        )}

        {!f && filas.length === 0 && anteriores.length === 0 && (
          <div className="text-xs text-muted-foreground">Sin filas. Agrega una para empezar.</div>
        )}

        {/* Tabla de filas guardadas */}
        {filas.length > 0 && (
          <div className={T.marco}>
            <table className={T.tabla}>
              <thead>
                <tr>
                  <th className={T.th}>Grupo</th>
                  <th className={T.th}>Tipo</th>
                  <th className={T.th}>Especificar</th>
                  <th className={T.thNum}>Cantidad</th>
                  <th className={T.th}>Comentario</th>
                  {!soloLectura && <th className={cn(T.th, "w-40")}></th>}
                </tr>
              </thead>
              <tbody>
                {filas.map(({ r, t }) => (
                  <tr key={r.id} className={cn(f?.id === r.id && "bg-accent")}>
                    <td className={T.td}>{GRUPOS.find((g) => g.value === t.grupo)?.label ?? "—"}</td>
                    <td className={T.td}>{tipoLabel(t)}</td>
                    <td className={T.td}>{r.otro_especificar?.trim() || "—"}</td>
                    <td className={cn(T.tdNum, "whitespace-nowrap")}>
                      {r.cantidad == null ? "—" : Number(r.cantidad).toLocaleString("es-PE")}{t.unidad ? ` ${t.unidad}` : ""}
                    </td>
                    <td className={T.td}>{celdaTexto(r.detalle)}</td>
                    {!soloLectura && (
                      <td className={T.tdAcciones}>
                        <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" disabled={!!f}
                          onClick={() => setForm({
                            id: r.id, grupo: t.grupo ?? "", tipo_innovacion_id: r.tipo_innovacion_id,
                            cantidad: r.cantidad == null ? "" : String(r.cantidad),
                            otro_especificar: r.otro_especificar ?? "", detalle: r.detalle ?? "",
                          })}>
                          <Pencil className="h-3 w-3" /> Editar
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" disabled={!!f}
                          onClick={() => setABorrar(r)}>
                          <Trash2 className="h-3 w-3 text-destructive" /> Borrar
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {anteriores.length > 0 && (
          <ul className="pt-2 text-xs space-y-0.5">
            {anteriores.map((r) => {
              const t = tipoById.get(r.tipo_innovacion_id);
              return (
                <li key={r.id}>
                  • {t?.nombre ?? "—"}: {Number(r.cantidad ?? 0).toLocaleString("es-PE")} {t?.unidad ?? ""}
                  {r.estado ? ` [${r.estado}]` : ""}
                  {r.detalle ? ` — ${r.detalle}` : ""}
                </li>
              );
            })}
          </ul>
        )}

      <AlertDialog open={!!aBorrar} onOpenChange={(o) => { if (!o && !borrarMut.isPending) setABorrar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar esta innovación?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={borrarMut.isPending}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={borrarMut.isPending}
              onClick={() => { if (aBorrar) borrarMut.mutate(aBorrar); }}>
              Borrar
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </BloqueCard>
  );
}
