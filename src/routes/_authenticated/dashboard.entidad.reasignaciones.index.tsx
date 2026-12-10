import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Pencil, RotateCcw, History, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";
import { formatFechaNumerica } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/reasignaciones/")({
  component: Page,
  head: () => ({ meta: [{ title: "Reasignaciones · Socio implementador · Monitoreo demo" }] }),
});

type EstadoReasignacion = Database["public"]["Enums"]["estado_reasignacion"];
type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

// Diccionario de DISPLAY para el estado técnico de la cabecera de reasignación.
// Solo mapea valor almacenado → etiqueta legible + estilo del Badge; nunca
// modifica el valor de BD. Está tipado con Record<EstadoReasignacion, …> sobre
// el enum generado por Supabase: si mañana crece `estado_reasignacion`, esto
// rompe en compilación en vez de caer a texto crudo en pantalla. El Badge solo
// expone 4 variantes, así que el matiz verde/ámbar se logra con `className`
// (display puro, sin tocar el componente compartido ni agregar librerías).
const ESTADO_REASIGNACION: Record<
  EstadoReasignacion,
  { label: string; variant: BadgeVariant; className?: string }
> = {
  borrador: { label: "Borrador", variant: "outline" },
  enviada: { label: "Enviada", variant: "secondary" },
  aprobada: {
    label: "Aprobada",
    variant: "outline",
    className: "border-transparent bg-emerald-600 text-white hover:bg-emerald-600/80",
  },
  observada: {
    label: "Observada",
    variant: "outline",
    className: "border-transparent bg-amber-500 text-white hover:bg-amber-500/80",
  },
  rechazada: { label: "Rechazada", variant: "destructive" },
  anulada: {
    label: "Solicitud anulada",
    variant: "outline",
    className: "border-transparent bg-muted text-muted-foreground hover:bg-muted/80",
  },
};

// Fallback defensivo: si llega un valor fuera del enum conocido, mostramos el
// valor crudo (nunca vacío) para no ocultar información.
function EstadoBadge({ estado }: { estado: string | null | undefined }) {
  const cfg = estado ? ESTADO_REASIGNACION[estado as EstadoReasignacion] : undefined;
  if (!cfg) {
    return <Badge variant="outline">{estado ?? "—"}</Badge>;
  }
  return (
    <Badge variant={cfg.variant} className={cfg.className}>
      {cfg.label}
    </Badge>
  );
}

function Page() {
  const { usuario } = useAuth();
  const entidadId = usuario?.entidad_id ?? null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [reabriendoId, setReabriendoId] = useState<string | null>(null);
  const [borrarId, setBorrarId] = useState<string | null>(null);
  const [borrando, setBorrando] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["entidad-reas", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reasignaciones")
        .select("id, num_solicitud, titulo, estado, fuente, justificacion, created_at")
        .eq("entidad_id", entidadId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  if (!entidadId) {
    return (
      <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>
    );
  }

  // Elimina un BORRADOR (cabecera). Las FKs de pasos/movimientos/snapshot son
  // ON DELETE CASCADE, así que no se borran hijos a mano. El triple filtro es
  // deliberado: estado='borrador' es guarda del lado del servidor y entidad_id
  // es el patrón de la casa porque la tabla no tiene RLS.
  const eliminarBorrador = async (id: string) => {
    setBorrando(true);
    try {
      const { data: borradas, error } = await supabase
        .from("reasignaciones")
        .delete()
        .eq("id", id)
        .eq("entidad_id", entidadId!)
        .eq("estado", "borrador")
        .select("id");
      if (error) {
        console.error(error);
        toast.error("Ocurrió un error al procesar la información.");
        return;
      }
      if (!borradas?.length) {
        toast.error("No se pudo eliminar: el borrador ya no está disponible.");
      } else {
        toast.success("Borrador eliminado");
      }
      setBorrarId(null);
      await qc.invalidateQueries({ queryKey: ["entidad-reas"] });
    } finally {
      setBorrando(false);
    }
  };

  const reabrir = async (id: string) => {
    setReabriendoId(id);
    try {
      const { error } = await supabase.rpc(
        "fn_reabrir_reasignacion" as never,
        { p_id: id } as never,
      );
      if (error) {
        console.error(error);
        toast.error("Ocurrió un error al procesar la información.");
        return;
      }
      await qc.invalidateQueries({ queryKey: ["entidad-reas"] });
      navigate({ to: "/dashboard/entidad/reasignaciones/nueva", search: { id } });
    } finally {
      setReabriendoId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Reasignaciones</h1>
        <Button variant="outline" asChild>
          <Link to="/dashboard/entidad/reasignaciones/historial">
            <History className="h-4 w-4" /> Historial
          </Link>
        </Button>
      </div>

      {/* Botón de creación por encima de la lista de reasignaciones creadas (LOTE E1 ítem 10). */}
      <div className="flex justify-end">
        <Button onClick={() => navigate({ to: "/dashboard/entidad/reasignaciones/nueva" })}>
          <Plus className="h-4 w-4" /> Crear reasignación
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
            Mis solicitudes
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : !data?.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Aún no hay solicitudes. Crea la primera con “Nueva solicitud”.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">N° / Título</th>
                  <th className="py-2 px-2">Fuente</th>
                  <th className="py-2 px-2">Estado</th>
                  <th className="py-2 px-2">Fecha</th>
                  <th className="py-2 px-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="py-3 px-2 cursor-pointer" onClick={() => setDetalleId(r.id)}>
                      <div className="font-medium">
                        {r.num_solicitud ? `#${r.num_solicitud}` : "—"} {r.titulo ?? ""}
                      </div>
                      <div className="text-xs text-muted-foreground line-clamp-1">
                        {r.justificacion}
                      </div>
                    </td>
                    <td className="py-3 px-2 cursor-pointer" onClick={() => setDetalleId(r.id)}>
                      {r.fuente}
                    </td>
                    <td className="py-3 px-2 cursor-pointer" onClick={() => setDetalleId(r.id)}>
                      <EstadoBadge estado={r.estado} />
                    </td>
                    <td
                      className="py-3 px-2 text-xs text-muted-foreground cursor-pointer"
                      onClick={() => setDetalleId(r.id)}
                    >
                      {formatFechaNumerica(r.created_at)}
                    </td>
                    <td className="py-3 px-2 text-right">
                      {r.estado === "borrador" && (
                        <div className="inline-flex items-center gap-2">
                          <Link to="/dashboard/entidad/reasignaciones/nueva" search={{ id: r.id }}>
                            <Button size="sm" variant="outline">
                              <Pencil className="h-3 w-3 mr-1" />
                              Editar
                            </Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setBorrarId(r.id)}
                          >
                            <Trash2 className="h-3 w-3 mr-1" />
                            Eliminar
                          </Button>
                        </div>
                      )}
                      {r.estado === "observada" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={reabriendoId === r.id}
                          onClick={() => reabrir(r.id)}
                        >
                          <RotateCcw className="h-3 w-3 mr-1" />
                          {reabriendoId === r.id ? "Reabriendo…" : "Reabrir para corregir"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <DetalleDialog id={detalleId} onClose={() => setDetalleId(null)} />

      <AlertDialog
        open={!!borrarId}
        onOpenChange={(o) => {
          if (!o && !borrando) setBorrarId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este borrador?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará el borrador y sus movimientos. Esta acción no se puede
              deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={borrando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={borrando}
              onClick={(e) => {
                e.preventDefault();
                if (borrarId) eliminarBorrador(borrarId);
              }}
            >
              {borrando ? "Eliminando…" : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DetalleDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ["reas-detalle", id],
    enabled: !!id,
    queryFn: async () => {
      const [cabRes, movRes] = await Promise.all([
        supabase.from("reasignaciones").select("*").eq("id", id!).maybeSingle(),
        supabase
          .from("reasignacion_movimiento")
          .select("id, recurso_ppto_id, monto_usd, justificacion")
          .eq("reasignacion_id", id!),
      ]);
      if (cabRes.error) throw cabRes.error;
      if (movRes.error) throw movRes.error;
      const movs = movRes.data ?? [];
      const ids = movs.map((m) => m.recurso_ppto_id);
      let lineas: Record<
        string,
        { actividad_codigo: string | null; recurso: string | null; desc_recurso: string | null }
      > = {};
      if (ids.length) {
        const { data: lin } = await supabase
          .from("v_linea_reasignacion")
          .select("recurso_ppto_id, actividad_codigo, recurso, desc_recurso")
          .in("recurso_ppto_id", ids);
        for (const l of lin ?? []) lineas[l.recurso_ppto_id as string] = l as never;
      }
      return { cab: cabRes.data, movs, lineas };
    },
  });

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Detalle de solicitud</DialogTitle>
        </DialogHeader>
        {!data ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-muted-foreground">N°:</span> {data.cab?.num_solicitud ?? "—"}
              </div>
              <div>
                <span className="text-muted-foreground">Estado:</span>{" "}
                <EstadoBadge estado={data.cab?.estado} />
              </div>
              <div>
                <span className="text-muted-foreground">Fuente:</span> {data.cab?.fuente}
              </div>
              <div>
                <span className="text-muted-foreground">Año:</span> {data.cab?.anio}
              </div>
              <div className="col-span-2">
                <span className="text-muted-foreground">Título:</span> {data.cab?.titulo ?? "—"}
              </div>
              <div className="col-span-2">
                <span className="text-muted-foreground">Justificación:</span>{" "}
                {data.cab?.justificacion}
              </div>
              {/* Comentario del SOLICITANTE (MEC-A-15). `comentarios` aún no
                  está en los tipos generados → cast local, mismo patrón de casa. */}
              {(data.cab as { comentarios?: string | null } | null)?.comentarios && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Comentarios del solicitante:</span>{" "}
                  {(data.cab as { comentarios?: string | null }).comentarios}
                </div>
              )}
              {/* Observaciones del APROBADOR (comentarios_decision). Etiqueta
                  desambiguada para no confundirla con el comentario del solicitante. */}
              {data.cab?.comentarios_decision && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Observaciones del aprobador:</span>{" "}
                  {data.cab.comentarios_decision}
                </div>
              )}
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground mb-2">
                Movimientos
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 px-2">Línea</th>
                    <th className="py-2 px-2 text-right">USD</th>
                  </tr>
                </thead>
                <tbody>
                  {data.movs.map((m) => {
                    const l = data.lineas[m.recurso_ppto_id];
                    return (
                      <tr key={m.id} className="border-b last:border-0">
                        <td className="py-2 px-2 text-xs">
                          {l?.actividad_codigo ?? "—"} ·{" "}
                          {l?.recurso ?? l?.desc_recurso ?? m.recurso_ppto_id}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {Number(m.monto_usd).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
