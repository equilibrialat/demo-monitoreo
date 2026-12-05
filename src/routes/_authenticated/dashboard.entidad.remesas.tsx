import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useEffect } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFechaCorta } from "@/lib/fecha";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/remesas")({
  component: RemesasEntidadPage,
  head: () => ({ meta: [{ title: "Remesas — Entidad Implementadora · Monitoreo demo" }] }),
});

type RemesaRow = {
  id: string;
  entidad_id: string;
  num_remesa: string;
  requisito: string | null;
  fecha: string | null;
  periodo: string | null;
  monto_soles: number | null;
  tipo_cambio: number | null;
  monto_usd: number | null;
  observacion: string | null;
};

function fmtPEN(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function fmtUSD(n: number | null | undefined) {
  if (n == null) return "—";
  return montoUSD(n, 2);
}
function fmtTC(n: number | null | undefined) {
  if (n == null) return "—";
  return n.toFixed(4);
}

function useMecanismo(entidadId: string | null) {
  return useQuery({
    queryKey: ["entidad-mec", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades").select("mecanismo").eq("id", entidadId!).maybeSingle();
      if (error) throw error;
      return (data?.mecanismo as "A" | "B") ?? null;
    },
  });
}

function useRemesas(entidadId: string | null) {
  return useQuery({
    queryKey: ["remesas-entidad", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<RemesaRow[]> => {
      const { data, error } = await supabase
        .from("desembolsos")
        .select("id, entidad_id, num_remesa, requisito, fecha, periodo, monto_soles, tipo_cambio, monto_usd, observacion")
        .eq("entidad_id", entidadId!)
        .order("fecha", { ascending: true, nullsFirst: true });
      if (error) throw error;
      return (data ?? []) as RemesaRow[];
    },
  });
}

// Una remesa está "en uso" cuando ya tiene comprobantes imputados contra ella
// (relación existente `comprobante_imputacion.desembolso_id`). Devolvemos el
// conjunto de ids de remesa consumidos para bloquear su edición en la UI.
const EMPTY_EN_USO: Set<string> = new Set();

function useRemesasEnUso(remesaIds: string[]) {
  return useQuery({
    queryKey: ["remesas-en-uso", [...remesaIds].sort()],
    enabled: remesaIds.length > 0,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase
        .from("comprobante_imputacion")
        .select("desembolso_id")
        .in("desembolso_id", remesaIds);
      if (error) throw error;
      return new Set((data ?? []).map((r) => r.desembolso_id as string));
    },
  });
}

// ML-02: exportada para "Ver como entidad". En modo lectura, canEdit=false oculta
// registrar, editar y eliminar remesa.
export function RemesasEntidadPage() {
  const { entidadId, soloLectura } = useEntidadActiva();
  return <RemesasView entidadId={entidadId} canEdit={!soloLectura} />;
}

// Vista reutilizable de remesas parametrizada por entidad. `canEdit` controla los
// controles de escritura (registrar / editar); por defecto true para preservar el
// comportamiento de la ruta de la entidad byte-a-byte. El drill-in de lectura la
// consume con canEdit={false}.
export function RemesasView({
  entidadId,
  canEdit = true,
}: {
  entidadId: string | null;
  canEdit?: boolean;
}) {
  const qc = useQueryClient();
  const mecQ = useMecanismo(entidadId);
  const remesasQ = useRemesas(entidadId);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RemesaRow | null>(null);
  const [borrar, setBorrar] = useState<RemesaRow | null>(null);

  const remesas = remesasQ.data ?? [];

  // Ids de remesa para detectar cuáles ya están "en uso" (con comprobantes
  // imputados). Se calcula siempre —antes de los early returns— para no romper
  // el orden de hooks.
  const remesaIds = useMemo(() => remesas.map((r) => r.id), [remesasQ.data]);
  const enUsoQ = useRemesasEnUso(remesaIds);
  const enUso = enUsoQ.data ?? EMPTY_EN_USO;

  // Eliminar remesa sin uso. La operación real la hace el RPC
  // `fn_eliminar_remesa`, que valida server-side que no existan comprobantes
  // imputados y borra en una transacción (rechaza con excepción si está en uso).
  // La FK `comprobante_imputacion.desembolso_id` es ON DELETE RESTRICT: red final
  // que impide toda cascada. `as never` porque el RPC no está en los tipos generados.
  const delMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc(
        "fn_eliminar_remesa" as never,
        { p_remesa_id: id } as never,
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Remesa eliminada");
      qc.invalidateQueries({ queryKey: ["remesas-entidad"] });
      qc.invalidateQueries({ queryKey: ["remesas-en-uso"] });
      setBorrar(null);
    },
    onError: (e: Error) =>
      toast.error(e.message || "No se pudo eliminar la remesa"),
  });

  // Tres estados: cargando -> spinner; B -> render; otro -> no disponible.
  if (mecQ.isPending || mecQ.data == null) {
    return <div className="max-w-6xl mx-auto p-6 text-sm text-muted-foreground">Cargando…</div>;
  }

  if (mecQ.data !== "B") {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            Las remesas aplican únicamente a entidades del Mecanismo B.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={200}>
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold">Remesas</h1>
          <p className="text-sm text-muted-foreground">
            Historial de remesas recibidas por la entidad
          </p>
        </div>
        {canEdit && (
          <Button onClick={() => { setEditing(null); setOpen(true); }}>
            <Plus className="h-4 w-4" /> Registrar remesa
          </Button>
        )}
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Historial ({remesas.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {remesasQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : remesas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin remesas registradas.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N° remesa</TableHead>
                    <TableHead>Requisito</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Período</TableHead>
                    <TableHead className="text-right">Monto S/</TableHead>
                    <TableHead className="text-right">TC</TableHead>
                    <TableHead className="text-right">Monto USD</TableHead>
                    <TableHead>Observación</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {remesas.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.num_remesa}</TableCell>
                      <TableCell className="text-sm max-w-[240px]">
                        <span className="line-clamp-2" title={r.requisito ?? ""}>{r.requisito ?? "—"}</span>
                      </TableCell>
                      <TableCell className="text-sm">{formatFechaCorta(r.fecha)}</TableCell>
                      <TableCell className="text-sm">{r.periodo ?? "—"}</TableCell>
                      <TableCell className="text-right text-sm">{fmtPEN(r.monto_soles)}</TableCell>
                      <TableCell className="text-right text-sm">{fmtTC(r.tipo_cambio)}</TableCell>
                      <TableCell className="text-right text-sm">{fmtUSD(r.monto_usd)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[220px]">
                        {r.observacion ? (
                          <span className="line-clamp-2" title={r.observacion}>{r.observacion}</span>
                        ) : ""}
                      </TableCell>
                      <TableCell>
                        {canEdit && (
                          <div className="flex items-center gap-1">
                            {enUso.has(r.id) ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span tabIndex={0} className="inline-flex">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled
                                      className="pointer-events-none"
                                      aria-label="Editar remesa"
                                      aria-disabled="true"
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  No se puede modificar: remesa en uso
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => { setEditing(r); setOpen(true); }}
                                aria-label="Editar remesa"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                            )}
                            {/* Eliminar: solo para remesas sin uso, y solo una vez
                                confirmado server-side que no tienen comprobantes
                                (enUsoQ resuelto), para no ofrecer el borrado a ciegas. */}
                            {enUsoQ.isSuccess && !enUso.has(r.id) && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setBorrar(r)}
                                aria-label="Eliminar remesa"
                                className="text-destructive hover:text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {canEdit && (
        <RemesaDialog
          open={open}
          onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null); }}
          entidadId={entidadId}
          editing={editing}
        />
      )}

      {canEdit && (
        <AlertDialog
          open={!!borrar}
          onOpenChange={(o) => { if (!o && !delMut.isPending) setBorrar(null); }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar esta remesa?</AlertDialogTitle>
              <AlertDialogDescription>
                Se eliminará la remesa <strong>{borrar?.num_remesa}</strong>. Esta
                acción no se puede deshacer. Solo es posible porque la remesa no
                tiene comprobantes imputados.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={delMut.isPending}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                disabled={delMut.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  if (borrar) delMut.mutate(borrar.id);
                }}
              >
                {delMut.isPending ? "Eliminando…" : "Eliminar remesa"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
    </TooltipProvider>
  );
}

type FormState = {
  num_remesa: string;
  requisito: string;
  fecha: string;
  periodo: string;
  monto_soles: string;
  tipo_cambio: string;
};

const EMPTY_FORM: FormState = {
  num_remesa: "",
  requisito: "",
  fecha: "",
  periodo: "",
  monto_soles: "",
  tipo_cambio: "",
};

function RemesaDialog({
  open, onOpenChange, entidadId, editing,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  entidadId: string | null;
  editing: RemesaRow | null;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        num_remesa: editing.num_remesa ?? "",
        requisito: editing.requisito ?? "",
        fecha: editing.fecha ?? "",
        periodo: editing.periodo ?? "",
        monto_soles: editing.monto_soles != null ? String(editing.monto_soles) : "",
        tipo_cambio: editing.tipo_cambio != null ? String(editing.tipo_cambio) : "",
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, editing]);

  const montoUsd = useMemo(() => {
    const s = parseFloat(form.monto_soles);
    const tc = parseFloat(form.tipo_cambio);
    if (!isFinite(s) || !isFinite(tc) || tc === 0) return null;
    return Math.round((s / tc) * 100) / 100;
  }, [form.monto_soles, form.tipo_cambio]);

  const valid =
    form.num_remesa.trim().length > 0 &&
    form.fecha.length > 0 &&
    form.monto_soles !== "" && isFinite(parseFloat(form.monto_soles)) &&
    form.tipo_cambio !== "" && isFinite(parseFloat(form.tipo_cambio)) && parseFloat(form.tipo_cambio) > 0;

  const mut = useMutation({
    mutationFn: async () => {
      if (!entidadId) throw new Error("Entidad no disponible");
      const payload = {
        num_remesa: form.num_remesa.trim(),
        requisito: form.requisito.trim() || null,
        fecha: form.fecha || null,
        periodo: form.periodo.trim() || null,
        monto_soles: parseFloat(form.monto_soles),
        tipo_cambio: parseFloat(form.tipo_cambio),
        monto_usd: montoUsd,
      };
      if (editing) {
        const { error } = await supabase
          .from("desembolsos")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("desembolsos")
          .insert({ ...payload, entidad_id: entidadId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Remesa actualizada" : "Remesa registrada");
      qc.invalidateQueries({ queryKey: ["remesas-entidad"] });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar remesa" : "Registrar remesa"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="N° remesa *">
            <Input
              value={form.num_remesa}
              onChange={(e) => setForm({ ...form, num_remesa: e.target.value })}
            />
          </Field>
          <Field label="Período (trimestre)">
            <Input
              placeholder="2025-T4"
              value={form.periodo}
              onChange={(e) => setForm({ ...form, periodo: e.target.value })}
            />
          </Field>
          <Field label="Requisito" full>
            <Textarea
              rows={2}
              value={form.requisito}
              onChange={(e) => setForm({ ...form, requisito: e.target.value })}
            />
          </Field>
          <Field label="Fecha *">
            <Input
              type="date"
              value={form.fecha}
              onChange={(e) => setForm({ ...form, fecha: e.target.value })}
            />
          </Field>
          <Field label="Monto S/ *">
            <Input
              type="number"
              step="0.01"
              value={form.monto_soles}
              onChange={(e) => setForm({ ...form, monto_soles: e.target.value })}
            />
          </Field>
          <Field label="Tipo de cambio *">
            <Input
              type="number"
              step="0.0001"
              value={form.tipo_cambio}
              onChange={(e) => setForm({ ...form, tipo_cambio: e.target.value })}
            />
          </Field>
          <Field label="Monto USD (calculado)">
            <Input readOnly value={montoUsd != null ? fmtUSD(montoUsd) : ""} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={!valid || mut.isPending} onClick={() => mut.mutate()}>
            {mut.isPending ? "Guardando…" : editing ? "Guardar cambios" : "Registrar remesa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, full, children }: { label: string; full?: boolean; children: React.ReactNode }) {
  return (
    <div className={full ? "col-span-2" : ""}>
      <label className="text-xs font-medium text-muted-foreground mb-1 block">{label}</label>
      {children}
    </div>
  );
}