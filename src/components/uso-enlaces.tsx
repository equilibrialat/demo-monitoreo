import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatFechaHora, formatFechaNumerica } from "@/lib/fecha";
import {
  crearEnlacePublico,
  estadoEnlace,
  listarEnlacesPublicos,
  revocarEnlacePublico,
  urlEnlacePublico,
  type EnlacePublico,
  type EstadoEnlace,
} from "@/lib/uso-plataforma";

// Gestión de enlaces públicos de la vista de uso (solo admin): crear,
// copiar, ver accesos y revocar. Quien tenga el enlace ve, sin login, el uso
// por entidad (sin personas) en /uso/compartido/$token.

const VENCE_EN = [30, 90, 180] as const;

const COLOR_ESTADO: Record<EstadoEnlace, string> = {
  Activo: "bg-emerald-100 text-emerald-900 border-emerald-300",
  Vencido: "bg-muted text-muted-foreground",
  Revocado: "bg-red-100 text-red-900 border-red-300",
};

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success("Enlace copiado");
  } catch {
    toast.error("No se pudo copiar; selecciónalo y cópialo a mano.");
  }
}

export function BotonCompartirEnlace() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setAbierto(true)}
        className="print:hidden"
      >
        <Link2 className="h-4 w-4" /> Compartir enlace
      </Button>
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
          {abierto && <PanelEnlaces />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function PanelEnlaces() {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState("");
  const [dias, setDias] = useState<number>(90);
  const [creado, setCreado] = useState<EnlacePublico | null>(null);
  const [aRevocar, setARevocar] = useState<EnlacePublico | null>(null);

  const enlacesQ = useQuery({ queryKey: ["uso-enlaces"], queryFn: listarEnlacesPublicos });

  const crear = useMutation({
    mutationFn: () => crearEnlacePublico(nombre.trim(), dias),
    onSuccess: (e) => {
      setCreado(e);
      setNombre("");
      qc.invalidateQueries({ queryKey: ["uso-enlaces"] });
    },
    onError: (e: Error) => toast.error(`No se pudo crear el enlace: ${e.message}`),
  });

  const revocar = useMutation({
    mutationFn: (id: string) => revocarEnlacePublico(id),
    onSuccess: () => {
      toast.success("Enlace revocado");
      qc.invalidateQueries({ queryKey: ["uso-enlaces"] });
    },
    onError: (e: Error) => toast.error(`No se pudo revocar: ${e.message}`),
  });

  return (
    <div className="space-y-6">
      <SheetHeader>
        <SheetTitle>Compartir enlace</SheetTitle>
        <SheetDescription>
          Quien tenga el enlace ve, en vivo, el uso por entidad (sin nombres de personas). Revócalo
          cuando ya no se necesite.
        </SheetDescription>
      </SheetHeader>

      <form
        className="space-y-3 rounded-md border p-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (nombre.trim()) crear.mutate();
        }}
      >
        <div className="text-sm font-semibold">Crear enlace</div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex-1 min-w-56 space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Nombre (obligatorio)</span>
            <Input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder='Ej. "Para Dirección del programa"'
              maxLength={120}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Vence en</span>
            <Select value={String(dias)} onValueChange={(v) => setDias(Number(v))}>
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VENCE_EN.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {d} días
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <Button type="submit" disabled={!nombre.trim() || crear.isPending}>
            {crear.isPending ? "Creando…" : "Crear"}
          </Button>
        </div>

        {creado && (
          <div className="space-y-1 rounded-md bg-muted/40 p-3">
            <div className="text-xs text-muted-foreground">
              Enlace “{creado.nombre}”, vence el {formatFechaNumerica(creado.expira_en)}:
            </div>
            <div className="flex gap-2">
              <Input
                readOnly
                value={urlEnlacePublico(creado.token)}
                onFocus={(e) => e.currentTarget.select()}
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => copiar(urlEnlacePublico(creado.token))}
              >
                <Copy className="h-4 w-4" /> Copiar
              </Button>
            </div>
          </div>
        )}
      </form>

      <div className="space-y-2">
        <div className="text-sm font-semibold">Enlaces creados</div>
        <div className="rounded-md border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2 text-left">Nombre</th>
                <th className="p-2 text-left">Creado</th>
                <th className="p-2 text-left">Vence</th>
                <th className="p-2 text-right">Accesos</th>
                <th className="p-2 text-left">Último acceso</th>
                <th className="p-2 text-left">Estado</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {enlacesQ.isLoading && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-muted-foreground">
                    Cargando…
                  </td>
                </tr>
              )}
              {enlacesQ.error && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-destructive">
                    No se pudo cargar: {(enlacesQ.error as Error).message}
                  </td>
                </tr>
              )}
              {enlacesQ.data?.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-muted-foreground">
                    Todavía no hay enlaces.
                  </td>
                </tr>
              )}
              {enlacesQ.data?.map((e) => {
                const est = estadoEnlace(e);
                return (
                  <tr key={e.id} className="border-t align-top">
                    <td className="p-2 font-medium">{e.nombre}</td>
                    <td className="p-2 tabular-nums">{formatFechaNumerica(e.creado_en)}</td>
                    <td className="p-2 tabular-nums">{formatFechaNumerica(e.expira_en)}</td>
                    <td className="p-2 text-right tabular-nums">{e.accesos ?? 0}</td>
                    <td className="p-2 tabular-nums whitespace-nowrap">
                      {e.ultimo_acceso ? formatFechaHora(e.ultimo_acceso).replace(",", "") : "—"}
                    </td>
                    <td className="p-2">
                      <Badge variant="outline" className={COLOR_ESTADO[est]}>
                        {est}
                      </Badge>
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">
                      {est === "Activo" && (
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => copiar(urlEnlacePublico(e.token))}
                            aria-label={`Copiar enlace ${e.nombre}`}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setARevocar(e)}
                          >
                            Revocar
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <AlertDialog open={!!aRevocar} onOpenChange={(o) => !o && setARevocar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Revocar el enlace “{aRevocar?.nombre}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Quien lo tenga dejará de ver la vista de uso de inmediato. No se puede deshacer: si se
              necesita de nuevo, hay que crear otro enlace.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (aRevocar) revocar.mutate(aRevocar.id);
                setARevocar(null);
              }}
            >
              Revocar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
