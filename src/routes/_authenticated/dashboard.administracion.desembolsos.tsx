import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Pencil } from "lucide-react";
import { fetchEntidades, fmtSoles } from "@/lib/admin-shared";
import { ExportButton } from "@/components/export-button";
import { todayStamp } from "@/lib/export";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/desembolsos")({
  component: Page,
  head: () => ({ meta: [{ title: "Remesas · Administración" }] }),
});

const fmtUsd = (n: number | null | undefined) =>
  n == null
    ? "—"
    : montoUSD(Number(n), 2);

const fmtTC = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toFixed(4);

type Remesa = {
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

function Page() {
  const qc = useQueryClient();
  const [filtroEnt, setFiltroEnt] = useState<string>("__all__");
  const [editing, setEditing] = useState<Remesa | null>(null);
  const [obsDraft, setObsDraft] = useState("");

  const { data: entidades = [] } = useQuery({ queryKey: ["adm-d-ent"], queryFn: fetchEntidades });
  const { data: desemb = [] } = useQuery<Remesa[]>({
    queryKey: ["adm-remesas-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("desembolsos")
        .select("id, entidad_id, num_remesa, requisito, fecha, periodo, monto_soles, tipo_cambio, monto_usd, observacion");
      if (error) throw error;
      return (data ?? []) as Remesa[];
    },
  });

  const entMap = useMemo(
    () => Object.fromEntries(entidades.map((e) => [e.id, e])),
    [entidades],
  );

  const rows = useMemo(() => {
    const filtered =
      filtroEnt === "__all__" ? desemb : desemb.filter((d) => d.entidad_id === filtroEnt);
    return [...filtered].sort((a, b) => {
      const na = entMap[a.entidad_id]?.nombre ?? "";
      const nb = entMap[b.entidad_id]?.nombre ?? "";
      if (na !== nb) return na.localeCompare(nb);
      return (a.fecha ?? "").localeCompare(b.fecha ?? "");
    });
  }, [desemb, filtroEnt, entMap]);

  const mutObs = useMutation({
    mutationFn: async ({ id, observacion }: { id: string; observacion: string | null }) => {
      const { error } = await supabase
        .from("desembolsos")
        .update({ observacion })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["adm-remesas-list"] });
      toast.success("Observación guardada");
      setEditing(null);
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo guardar"),
  });

  const openEdit = (r: Remesa) => {
    setEditing(r);
    setObsDraft(r.observacion ?? "");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Remesas · Verificación</h1>
        <p className="text-sm text-muted-foreground">
          Listado de remesas registradas por las entidades implementadoras. Verifica contra tu correo y deja
          una observación solo si corresponde.
        </p>
      </div>

      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-wrap items-end gap-3 justify-between">
            <div className="min-w-[260px]">
              <label className="text-xs text-muted-foreground">Filtrar por entidad</label>
              <Select value={filtroEnt} onValueChange={setFiltroEnt}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Todas las entidades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas las entidades</SelectItem>
                  {entidades.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <ExportButton
              kind="excel"
              label="Exportar"
              filename={`remesas_${todayStamp()}`}
              build={() => [{
                name: "Remesas",
                columns: [
                  { header: "Entidad", key: "entidad", width: 32 },
                  { header: "N° Remesa", key: "remesa", width: 16 },
                  { header: "Requisito", key: "requisito", width: 28 },
                  { header: "Fecha", key: "fecha", width: 12 },
                  { header: "Periodo", key: "periodo", width: 12 },
                  { header: "Monto S/", key: "soles", width: 14 },
                  { header: "Tipo cambio", key: "tc", width: 12 },
                  { header: "Monto USD", key: "usd", width: 14 },
                  { header: "Observación", key: "obs", width: 40 },
                ],
                rows: rows.map((d) => ({
                  entidad: entMap[d.entidad_id]?.nombre ?? "",
                  remesa: d.num_remesa,
                  requisito: d.requisito ?? "",
                  fecha: d.fecha ?? "",
                  periodo: d.periodo ?? "",
                  soles: Number(d.monto_soles ?? 0),
                  tc: Number(d.tipo_cambio ?? 0),
                  usd: Number(d.monto_usd ?? 0),
                  obs: d.observacion ?? "",
                })),
              }]}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                <tr className="border-b text-left">
                  <th className="py-2 px-2">Entidad</th>
                  <th className="py-2 px-2">N° Remesa</th>
                  <th className="py-2 px-2">Requisito</th>
                  <th className="py-2 px-2">Fecha</th>
                  <th className="py-2 px-2">Periodo</th>
                  <th className="py-2 px-2 text-right">Monto S/</th>
                  <th className="py-2 px-2 text-right">T.C.</th>
                  <th className="py-2 px-2 text-right">Monto USD</th>
                  <th className="py-2 px-2">Observación</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="border-b last:border-0 hover:bg-muted/30 align-top">
                    <td className="py-2 px-2 font-medium">{entMap[d.entidad_id]?.nombre ?? "—"}</td>
                    <td className="py-2 px-2 text-xs">{d.num_remesa}</td>
                    <td className="py-2 px-2 text-xs text-muted-foreground">{d.requisito ?? "—"}</td>
                    <td className="py-2 px-2 text-xs">{d.fecha ?? "—"}</td>
                    <td className="py-2 px-2 text-xs">{d.periodo ?? "—"}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmtSoles(d.monto_soles)}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-xs">{fmtTC(d.tipo_cambio)}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{fmtUsd(d.monto_usd)}</td>
                    <td className="py-2 px-2 text-xs text-muted-foreground max-w-[260px]">
                      {d.observacion?.trim() ? (
                        <span className="whitespace-pre-wrap">{d.observacion}</span>
                      ) : (
                        <span className="italic opacity-60">Sin observación</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(d)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        {d.observacion?.trim() ? "Editar" : "Agregar"}
                      </Button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-6 text-center text-sm text-muted-foreground">
                      Sin remesas registradas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Observación de verificación</DialogTitle>
            <DialogDescription>
              {editing && (
                <>
                  {entMap[editing.entidad_id]?.nombre ?? "Entidad"} · Remesa{" "}
                  <span className="font-mono">{editing.num_remesa}</span>
                  {editing.fecha ? ` · ${editing.fecha}` : ""}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={obsDraft}
            onChange={(e) => setObsDraft(e.target.value)}
            rows={5}
            placeholder="Anota aquí solo si al verificar contra el correo encuentras algo que observar. Si todo coincide, deja vacío."
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() =>
                editing &&
                mutObs.mutate({
                  id: editing.id,
                  observacion: obsDraft.trim() ? obsDraft.trim() : null,
                })
              }
              disabled={mutObs.isPending}
            >
              {mutObs.isPending ? "Guardando..." : "Guardar observación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}