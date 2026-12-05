/**
 * IND-11 — Revisión / no objeción de indicadores de programa (MEL).
 *
 * Bandeja donde MEL revisa las contribuciones que los roles responsables
 * enviaron (IND-06): puede dar NO OBJECIÓN (estado → 'aprobado') u OBSERVAR
 * (estado → 'observado' con un motivo). Opera sobre la tabla base
 * `contribucion_indicador_programa` (la RLS ya permite a MEL/admin actualizar).
 *
 * Requiere la columna `observacion_mel` (agregada por canal Lovable, IND-11).
 * El cast `as any` en la mutación es porque esa columna aún no está en types.ts.
 *
 * Los estados 'aprobado'/'observado' ya están en el CHECK de la tabla; acá se
 * escriben por primera vez desde el frontend (antes solo existía "Aprobar" en
 * el panel anual).
 */
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Check, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFechaNumerica } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/revision")({
  component: Page,
  head: () => ({ meta: [{ title: "Revisión de indicadores · Monitoreo demo" }] }),
});

type Estado = "enviado" | "observado" | "aprobado" | "borrador" | "en_revision";
type Fila = {
  id: string;
  indicador_codigo: string;
  entidad_id: string;
  tipo_periodo: "trimestral" | "semestral" | "anual";
  anio: number;
  numero_periodo: number | null;
  valor_numerico: number | null;
  descripcion_avance: string | null;
  estado: Estado;
  fecha_envio: string | null;
  observacion_mel: string | null;
  entidades: { nombre: string; mecanismo: "A" | "B" } | null;
};
type CatRow = { codigo: string; denominacion: string; unidad_medida: string | null };

const FILTROS = [
  { k: "enviado", label: "Pendientes" },
  { k: "observado", label: "Observados" },
  { k: "aprobado", label: "Aprobados" },
] as const;
type Filtro = (typeof FILTROS)[number]["k"];

const ESTADO_BADGE: Record<string, string> = {
  enviado: "bg-amber-100 text-amber-800",
  observado: "bg-red-100 text-red-800",
  aprobado: "bg-emerald-100 text-emerald-800",
  borrador: "bg-muted text-muted-foreground",
  en_revision: "bg-blue-100 text-blue-800",
};
const ESTADO_LABEL: Record<string, string> = {
  enviado: "Enviado",
  observado: "Observado",
  aprobado: "Aprobado",
  borrador: "Borrador",
  en_revision: "En revisión",
};

const nf = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });
const periodoLabel = (r: Fila) =>
  r.tipo_periodo === "anual"
    ? `Anual ${r.anio}`
    : `${r.tipo_periodo === "trimestral" ? "T" : "S"}${r.numero_periodo ?? "?"} ${r.anio}`;

function Page() {
  const { usuario } = useAuth();
  if (!usuario || (usuario.perfil !== "responsable_mel" && usuario.perfil !== "admin")) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        La revisión de indicadores de programa corresponde al equipo de MEL.
      </div>
    );
  }
  return <Revision userId={usuario.id} />;
}

function Revision({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>("enviado");
  const [observando, setObservando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  const { data: filas = [], isLoading } = useQuery({
    queryKey: ["mel-revision", filtro],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("contribucion_indicador_programa")
        .select(
          "id, indicador_codigo, entidad_id, tipo_periodo, anio, numero_periodo, valor_numerico, descripcion_avance, estado, fecha_envio, observacion_mel, entidades!inner(nombre, mecanismo)",
        )
        .eq("estado", filtro)
        .order("fecha_envio", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Fila[];
    },
  });

  const { data: catalogo = [] } = useQuery({
    queryKey: ["mel-revision-cat"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, denominacion, unidad_medida");
      if (error) throw error;
      return (data ?? []) as CatRow[];
    },
  });
  const catMap = useMemo(() => new Map(catalogo.map((c) => [c.codigo, c])), [catalogo]);

  const aprobar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("contribucion_indicador_programa")
        .update({
          estado: "aprobado",
          validado_por: userId,
          fecha_validacion: new Date().toISOString(),
          observacion_mel: null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mel-revision"] });
      toast.success("Contribución con no objeción.");
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo aprobar."),
  });

  const observar = useMutation({
    mutationFn: async ({ id, texto }: { id: string; texto: string }) => {
      if (!texto.trim()) throw new Error("Escribe el motivo de la observación.");
      const { error } = await (supabase as any)
        .from("contribucion_indicador_programa")
        .update({
          estado: "observado",
          observacion_mel: texto.trim(),
          validado_por: userId,
          fecha_validacion: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mel-revision"] });
      setObservando(null);
      setMotivo("");
      toast.success("Contribución devuelta con observación.");
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo observar."),
  });

  const trabajando = aprobar.isPending || observar.isPending;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-2 sm:p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Revisión de indicadores de programa</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Contribuciones enviadas por los roles responsables. Da la no objeción o devuélvelas con
            una observación para que se corrijan.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/mel">
            <ArrowLeft className="h-4 w-4" /> Panel de MEL
          </Link>
        </Button>
      </header>

      <div className="inline-flex overflow-hidden rounded-md border border-border">
        {FILTROS.map((f) => (
          <button
            key={f.k}
            type="button"
            onClick={() => setFiltro(f.k)}
            className={cn(
              "px-3 py-1.5 text-xs font-medium",
              filtro === f.k ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-muted",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Cargando…
        </div>
      ) : filas.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          {filtro === "enviado" ? "No hay contribuciones pendientes de revisión." : "Sin contribuciones en este estado."}
        </div>
      ) : (
        <div className="space-y-2">
          {filas.map((r) => {
            const cat = catMap.get(r.indicador_codigo);
            const abierto = observando === r.id;
            const accionable = r.estado === "enviado" || r.estado === "observado";
            return (
              <Card key={r.id}>
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{r.indicador_codigo}</span>
                        <Badge className={cn("text-[10px]", ESTADO_BADGE[r.estado])}>{ESTADO_LABEL[r.estado] ?? r.estado}</Badge>
                        <span className="text-xs text-muted-foreground">{periodoLabel(r)}</span>
                      </div>
                      <div className="font-medium leading-snug">{cat?.denominacion ?? r.indicador_codigo}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.entidades?.nombre ?? "—"} · Mec. {r.entidades?.mecanismo ?? "—"} · enviado {formatFechaNumerica(r.fecha_envio)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-semibold tabular-nums">
                        {r.valor_numerico != null ? nf.format(r.valor_numerico) : "—"}
                        {cat?.unidad_medida ? <span className="ml-1 text-xs font-normal text-muted-foreground">{cat.unidad_medida}</span> : null}
                      </div>
                    </div>
                  </div>

                  {r.descripcion_avance && (
                    <p className="mt-2 rounded bg-muted/40 p-2 text-xs text-muted-foreground">{r.descripcion_avance}</p>
                  )}
                  {r.estado === "observado" && r.observacion_mel && (
                    <p className="mt-2 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                      <span className="font-medium">Observación: </span>{r.observacion_mel}
                    </p>
                  )}

                  {accionable && (
                    <div className="mt-3">
                      {abierto ? (
                        <div className="space-y-2">
                          <Textarea
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            placeholder="Motivo de la observación (qué debe corregir el reportante)…"
                            rows={2}
                            className="text-sm"
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={trabajando || !motivo.trim()}
                              onClick={() => observar.mutate({ id: r.id, texto: motivo })}
                            >
                              Devolver con observación
                            </Button>
                            <Button size="sm" variant="outline" disabled={trabajando} onClick={() => { setObservando(null); setMotivo(""); }}>
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <Button size="sm" disabled={trabajando} onClick={() => aprobar.mutate(r.id)}>
                            <Check className="h-4 w-4" /> No objeción
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={trabajando}
                            onClick={() => { setObservando(r.id); setMotivo(r.observacion_mel ?? ""); }}
                          >
                            <Undo2 className="h-4 w-4" /> Observar
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
