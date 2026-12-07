import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ExternalLink, MessageSquareWarning, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { formatFechaHora } from "@/lib/fecha";
import { TdrHistorialTabla } from "@/components/tdr-historial";
import {
  estadoPasoTdrLabel,
  fetchTdrDetalle,
  fetchTdrPendientes,
  observarPasoTdr,
  perfilTdrLabel,
  QK_TDR,
  QK_TDR_CAMPANA,
  QK_TDR_DETALLE,
  QK_TDR_PENDIENTES,
  visarPasoTdr,
  type TdrPasoPendiente,
} from "@/lib/tdr";

// ─────────────────────────────────────────────────────────────────────────────
// Bandeja de aprobación de TDR — pantalla compartida por los tres perfiles que
// aprueban, diferenciada solo por el prop `perfil`:
//   coordinador_regional       → además puede corregir la marca de estratégica.
//   coordinador_cadenas_valor  → aprueba u observa.
//   direccion_general          → aprueba u observa (peldaño final de la cadena).
//
// Lee v_tdr_paso_pendiente filtrando por `perfil_requerido` y actúa con
// fn_tdr_visar_paso / fn_tdr_observar_paso. El alcance de entidades NO lo decide
// este componente: lo da la RLS, igual que en las bandejas de reportes.
//
// Vocabulario: la pantalla dice "aprobar" y "aprobado"; la base guarda `visado`
// en los peldaños intermedios. El mapeo vive en src/lib/tdr.ts.
// ─────────────────────────────────────────────────────────────────────────────

function fmtPEN(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(Number(n));
}


/** Etiquetas de las actividades que menciona el TDR (cabecera y productos). Es
 *  solo rótulo: si la lectura falla o la RLS no la alcanza, el detalle sigue
 *  funcionando y la actividad se muestra como "—" en vez de romper la pantalla. */
function useActividadesLabels(ids: string[]) {
  const clave = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ["tdr-actividades-label", clave],
    enabled: clave.length > 0,
    queryFn: async (): Promise<Map<string, string>> => {
      const { data, error } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion")
        .in("id", clave);
      if (error) return new Map();
      const m = new Map<string, string>();
      for (const a of data ?? []) {
        m.set(a.id, `${a.codigo} — ${a.descripcion}`);
      }
      return m;
    },
  });
}

export function TdrBandeja({
  perfil,
  titulo = "Aprobación de TDR",
  descripcion = "Términos de referencia que esperan tu aprobación.",
}: {
  perfil: string;
  titulo?: string;
  descripcion?: string;
}) {
  const qc = useQueryClient();
  const [sel, setSel] = useState<TdrPasoPendiente | null>(null);
  const [comentario, setComentario] = useState("");
  // Marca de estratégica que verá el servidor. Se prellena con el valor del TDR
  // al abrir el detalle; solo el coordinador regional la manda.
  const [esEstrategica, setEsEstrategica] = useState(false);

  // DEMO: Monitoreo es el único peldaño del TDR y puede corregir la marca.
  const esCore = perfil === "coordinador_regional" || perfil === "responsable_mel";

  const listaQ = useQuery({
    queryKey: [QK_TDR_PENDIENTES, perfil],
    queryFn: () => fetchTdrPendientes(perfil),
  });

  const detalleQ = useQuery({
    queryKey: [QK_TDR_DETALLE, sel?.tdr_id ?? null],
    enabled: !!sel,
    queryFn: () => fetchTdrDetalle(sel!.tdr_id),
  });

  const actsQ = useActividadesLabels([
    ...(detalleQ.data?.tdr.actividad_id ? [detalleQ.data.tdr.actividad_id] : []),
    ...(detalleQ.data?.productos ?? [])
      .map((p) => p.actividad_id)
      .filter((id): id is string => !!id),
  ]);

  function abrir(fila: TdrPasoPendiente) {
    setSel(fila);
    setComentario("");
    setEsEstrategica(!!fila.es_estrategica);
  }

  function cerrar() {
    setSel(null);
    setComentario("");
    setEsEstrategica(false);
  }

  // Invalidación compartida: bandeja, campana y detalle. Se dispara en onSuccess
  // Y en onError a propósito — si otro revisor ya movió el peldaño, el error
  // llega y la bandeja tiene que releer en vez de dejar el ítem muerto en
  // pantalla (mismo criterio que el tablero de productos).
  const invalidar = () => {
    qc.invalidateQueries({ queryKey: [QK_TDR_PENDIENTES] });
    qc.invalidateQueries({ queryKey: [QK_TDR_CAMPANA] });
    qc.invalidateQueries({ queryKey: [QK_TDR_DETALLE] });
    qc.invalidateQueries({ queryKey: [QK_TDR] });
  };

  const mutAprobar = useMutation({
    mutationFn: async () => {
      if (!sel) throw new Error("No hay TDR seleccionado.");
      // p_es_estrategica SOLO lo manda el coordinador regional; los demás null.
      await visarPasoTdr(sel.paso_id, comentario.trim() || null, esCore ? esEstrategica : null);
    },
    onSuccess: () => {
      toast.success("TDR aprobado");
      cerrar();
      invalidar();
    },
    onError: (e: unknown) => {
      // El mensaje del servidor se muestra tal cual: las reglas las valida él.
      toast.error(e instanceof Error ? e.message : "No se pudo aprobar el TDR");
      invalidar();
    },
  });

  const mutObservar = useMutation({
    mutationFn: async () => {
      if (!sel) throw new Error("No hay TDR seleccionado.");
      await observarPasoTdr(sel.paso_id, comentario.trim());
    },
    onSuccess: () => {
      toast.success("TDR observado y devuelto a la entidad");
      cerrar();
      invalidar();
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "No se pudo observar el TDR");
      invalidar();
    },
  });

  const trabajando = mutAprobar.isPending || mutObservar.isPending;

  // ── Detalle de un TDR ─────────────────────────────────────────────────────
  if (sel) {
    const d = detalleQ.data;
    const pasos = [...(d?.pasos ?? [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    const actual = pasos.find((p) => p.estado === "pendiente") ?? null;
    const labelActividad = (id: string | null | undefined) =>
      (id ? actsQ.data?.get(id) : null) ?? "—";

    return (
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">
              TDR {sel.numero ?? ""} · {sel.entidad ?? "Entidad"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {fmtPEN(sel.monto_total_soles)} · Enviado por{" "}
              {sel.autor_nombre ?? "—"} el {formatFechaHora(sel.enviado_at)}
            </p>
          </div>
          <Button variant="outline" onClick={cerrar}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Volver a la bandeja
          </Button>
        </div>

        {detalleQ.isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando el TDR…</p>
        ) : detalleQ.isError ? (
          <p className="text-sm text-destructive">
            No se pudo cargar el TDR. {(detalleQ.error as Error)?.message ?? ""}
          </p>
        ) : !d ? (
          <p className="text-sm text-muted-foreground">El TDR ya no está disponible.</p>
        ) : (
          <>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">El TDR</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {d.tdr.url_documento ? (
                  <a
                    href={d.tdr.url_documento}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Ver el documento TDR
                  </a>
                ) : (
                  <p className="text-muted-foreground">Sin enlace al documento.</p>
                )}
                <div>
                  <span className="text-muted-foreground">Actividad:</span>{" "}
                  {d.tdr.varias_actividades
                    ? "Varias actividades (ver cada producto)"
                    : labelActividad(d.tdr.actividad_id)}
                </div>
                <div>
                  <span className="text-muted-foreground">Consultoría estratégica:</span>{" "}
                  {d.tdr.es_estrategica ? "Sí" : "No"}
                </div>

                <div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Productos
                  </div>
                  {d.productos.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Sin productos registrados.</p>
                  ) : (
                    <ul className="space-y-1">
                      {d.productos.map((p) => (
                        <li key={p.id} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                          <span className="font-medium">Producto {p.num_producto}</span>
                          <span className="tabular-nums">{fmtPEN(p.monto_soles)}</span>
                          {d.tdr.varias_actividades && (
                            <span className="text-xs text-muted-foreground">
                              {labelActividad(p.actividad_id)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
                  Cadena de aprobación
                </CardTitle>
              </CardHeader>
              <CardContent>
                {pasos.length === 0 ? (
                  <p className="text-xs text-muted-foreground">La cadena no está armada.</p>
                ) : (
                  <ol className="space-y-1.5">
                    {pasos.map((p) => (
                      <li
                        key={p.id}
                        className={`rounded-md border px-2.5 py-1.5 text-xs ${
                          actual?.id === p.id ? "border-amber-300 bg-amber-50" : ""
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-foreground">
                            {p.orden != null ? `${p.orden}. ` : ""}
                            {perfilTdrLabel(p.perfil_requerido)}
                            {p.es_paso_final ? " · peldaño final" : ""}
                          </span>
                          <span className="text-muted-foreground">
                            {estadoPasoTdrLabel(p.estado)}
                            {p.actor_nombre ? ` · ${p.actor_nombre}` : ""}
                            {p.fecha_decision ? ` · ${formatFechaHora(p.fecha_decision)}` : ""}
                          </span>
                        </div>
                        {p.comentarios && (
                          <div className="mt-0.5 whitespace-pre-wrap text-[11px] text-muted-foreground">
                            “{p.comentarios}”
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
                  Historial
                </CardTitle>
              </CardHeader>
              <CardContent>
                <TdrHistorialTabla eventos={d.eventos} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Decisión</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {esCore && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-md border bg-muted/30 p-3">
                    <Checkbox
                      className="mt-0.5"
                      checked={esEstrategica}
                      onCheckedChange={(v) => setEsEstrategica(v === true)}
                    />
                    <span className="text-xs">
                      <span className="font-medium text-foreground">Consultoría estratégica</span>
                      <span className="mt-0.5 block text-muted-foreground">
                        Si la cambias, la ruta de aprobación se recalcula.
                      </span>
                    </span>
                  </label>
                )}

                <div>
                  <label
                    htmlFor="tdr-comentario"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Comentario (obligatorio para observar, opcional para aprobar)
                  </label>
                  <Textarea
                    id="tdr-comentario"
                    rows={4}
                    value={comentario}
                    onChange={(ev) => setComentario(ev.target.value)}
                    placeholder="Qué debe corregir la entidad, o una nota de la aprobación"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-3">
                  <Button
                    variant="destructive"
                    disabled={comentario.trim().length === 0 || trabajando}
                    onClick={() => mutObservar.mutate()}
                  >
                    <MessageSquareWarning className="mr-1 h-4 w-4" />
                    {mutObservar.isPending ? "Observando…" : "Observar"}
                  </Button>
                  <Button disabled={trabajando} onClick={() => mutAprobar.mutate()}>
                    <ShieldCheck className="mr-1 h-4 w-4" />
                    {mutAprobar.isPending ? "Aprobando…" : "Aprobar"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    );
  }

  // ── Bandeja ───────────────────────────────────────────────────────────────
  const filas = listaQ.data ?? [];

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">{titulo}</h1>
        <p className="text-sm text-muted-foreground">{descripcion}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
            Pendientes{filas.length > 0 ? ` · ${filas.length}` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {listaQ.isError ? (
            <p className="text-sm text-destructive">
              No se pudo cargar la bandeja. {(listaQ.error as Error)?.message ?? ""}
            </p>
          ) : listaQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando pendientes…</p>
          ) : filas.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No tienes TDR por aprobar.
            </p>
          ) : (
            <div className="space-y-2">
              {filas.map((f) => (
                <button
                  key={f.paso_id}
                  type="button"
                  onClick={() => abrir(f)}
                  className="w-full rounded-md border p-3 text-left hover:bg-muted/60"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{f.entidad ?? "Entidad"}</span>
                    <span className="text-sm">TDR {f.numero ?? "—"}</span>
                    <span className="text-sm tabular-nums">{fmtPEN(f.monto_total_soles)}</span>
                    {f.es_estrategica && (
                      <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                        Estratégica
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    Enviado por {f.autor_nombre ?? "—"} el {formatFechaHora(f.enviado_at)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
