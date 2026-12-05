import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FilePlus2 } from "lucide-react";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TdrForm } from "@/components/tdr-form";
import { formatFechaCorta } from "@/lib/fecha";
import { TdrHistorialTabla } from "@/components/tdr-historial";
import {
  estadoPasoTdrLabel,
  estadoTdrLabel,
  fetchContratosPorTdr,
  fetchObservadoresTdr,
  fetchTdrDetalle,
  fetchTdrEntidad,
  perfilTdrLabel,
  QK_TDR,
  QK_TDR_CONTRATOS,
  QK_TDR_DETALLE,
  QK_TDR_OBSERVADORES,
  type Tdr,
} from "@/lib/tdr";

// ─────────────────────────────────────────────────────────────────────────────
// TDR de la entidad implementadora. El flujo de TDR es SOLO Mecanismo B, con el
// mismo gate de tres estados que el tablero de productos
// (dashboard.entidad.kanban.tsx): cargando → spinner; B → pantalla; otro → aviso.
//
// Las acciones dependen del estado del TDR:
//   borrador / observado → editar (la RLS permite escribir solo en esos dos).
//   en_aprobacion        → ver en solo lectura, con la cadena y el peldaño actual.
//   aprobado             → ver en solo lectura (cadena e historial), y además
//                          convertir a contrato o, si ya se convirtió, el número
//                          del contrato que salió de él.
// El detalle de lectura es UNO SOLO para los dos estados que lo ofrecen: lo que
// cambia es el texto del encabezado, no la consulta ni el contenido.
// ─────────────────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/_authenticated/dashboard/entidad/tdr")({
  component: TdrEntidadPage,
  head: () => ({ meta: [{ title: "TDR — Entidad Implementadora · Monitoreo demo" }] }),
});

function fmtPEN(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(Number(n));
}


/** Badge del estado. Los valores técnicos no se tocan: se mapean a etiqueta. */
function EstadoBadge({ estado }: { estado: string }) {
  const label = estadoTdrLabel(estado);
  if (estado === "aprobado") {
    return <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">{label}</Badge>;
  }
  if (estado === "observado") {
    return <Badge className="bg-red-100 text-red-800 hover:bg-red-100">{label}</Badge>;
  }
  if (estado === "en_aprobacion") {
    return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">{label}</Badge>;
  }
  return <Badge variant="outline">{label}</Badge>;
}

// ── Detalle en solo lectura ──────────────────────────────────────────────────

/** Vista de lectura de un TDR: productos, cadena de pasos, en cuál va e
 *  historial de movimientos. El peldaño actual es el primero que sigue
 *  pendiente; en un TDR ya aprobado no queda ninguno y el resaltado no se
 *  pinta. Sirve igual para `en_aprobacion` y para `aprobado`: la consulta es la
 *  misma y `fetchTdrDetalle` ya trae los eventos.
 *
 *  `numContrato` es el número del contrato que salió de este TDR, si ya se
 *  convirtió. No sale de `fetchTdrDetalle` (no hay bandera en `tdr`): lo pasa la
 *  pantalla desde el mapa de `contrato` por `tdr_id` que ya tiene cargado. */
function TdrDetalleLectura({
  tdrId,
  numContrato,
}: {
  tdrId: string;
  numContrato?: string | null;
}) {
  const q = useQuery({
    queryKey: [QK_TDR_DETALLE, tdrId],
    queryFn: () => fetchTdrDetalle(tdrId),
  });

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Cargando TDR…</p>;
  if (q.isError) {
    return (
      <p className="text-sm text-destructive">
        No se pudo cargar el TDR. {(q.error as Error)?.message ?? ""}
      </p>
    );
  }
  const d = q.data;
  if (!d) return <p className="text-sm text-muted-foreground">El TDR ya no está disponible.</p>;

  const pasos = [...d.pasos].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const actual = pasos.find((p) => p.estado === "pendiente") ?? null;

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-sm">
        <div>
          <span className="text-muted-foreground">Monto total:</span>{" "}
          <span className="font-medium tabular-nums">{fmtPEN(d.tdr.monto_total_soles)}</span>
        </div>
        <div>
          <span className="text-muted-foreground">Consultoría estratégica:</span>{" "}
          {d.tdr.es_estrategica ? "Sí" : "No"}
        </div>
        <div>
          <span className="text-muted-foreground">Enviado:</span> {formatFechaCorta(d.tdr.enviado_at)}
        </div>
        {numContrato && (
          <div className="font-medium">Convertido en contrato {numContrato}</div>
        )}
        {d.tdr.url_documento && (
          <a
            href={d.tdr.url_documento}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            <ExternalLink className="h-3 w-3" /> Ver el documento TDR
          </a>
        )}
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Productos
        </div>
        {d.productos.length === 0 ? (
          <p className="text-xs text-muted-foreground">Sin productos registrados.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {d.productos.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span>Producto {p.num_producto}</span>
                <span className="tabular-nums">{fmtPEN(p.monto_soles)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Cadena de aprobación
        </div>
        {pasos.length === 0 ? (
          <p className="text-xs text-muted-foreground">La cadena todavía no está armada.</p>
        ) : (
          <ol className="space-y-1.5">
            {pasos.map((p) => {
              const esActual = actual?.id === p.id;
              return (
                <li
                  key={p.id}
                  className={`rounded-md border px-2.5 py-1.5 text-xs ${
                    esActual ? "border-amber-300 bg-amber-50" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">
                      {p.orden != null ? `${p.orden}. ` : ""}
                      {perfilTdrLabel(p.perfil_requerido)}
                    </span>
                    <span className="text-muted-foreground">
                      {estadoPasoTdrLabel(p.estado)}
                      {p.actor_nombre ? ` · ${p.actor_nombre}` : ""}
                    </span>
                  </div>
                  {esActual && (
                    <div className="text-[11px] text-amber-800">Aquí va el TDR ahora</div>
                  )}
                  {p.comentarios && (
                    <div className="mt-0.5 whitespace-pre-wrap text-[11px] text-muted-foreground">
                      {p.comentarios}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Historial
        </div>
        <TdrHistorialTabla eventos={d.eventos} />
      </div>
    </div>
  );
}

// ── Pantalla ─────────────────────────────────────────────────────────────────

// ML-02: exportada para "Ver como entidad". La entidad sale de useEntidadActiva();
// en modo lectura no se crea, edita, envía ni convierte nada, y "Ver" se ofrece
// en todos los estados.
export function TdrEntidadPage() {
  const { entidadId, soloLectura } = useEntidadActiva();

  const mecQ = useQuery({
    queryKey: ["entidad-mecanismo", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data } = await supabase
        .from("entidades")
        .select("mecanismo")
        .eq("id", entidadId!)
        .maybeSingle();
      return { mecanismo: (data?.mecanismo as "A" | "B") ?? null };
    },
  });

  // Tres estados: cargando -> spinner; A o B -> render; otro -> no disponible.
  // FE-C4 (P77): la entidad Mec A crea y envía TDR igual que Mec B (su cadena
  // la resuelve la base: asesora → Dirección por encima de S/ 30 000).
  if (mecQ.isPending || mecQ.data?.mecanismo == null) {
    return <div className="mx-auto max-w-6xl p-6 text-sm text-muted-foreground">Cargando…</div>;
  }

  if (mecQ.data.mecanismo !== "A" && mecQ.data.mecanismo !== "B") {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <Card>
          <CardHeader>
            <CardTitle>TDR</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Esta sección aplica a entidades de Mecanismo A y B.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <TdrEntidad entidadId={entidadId!} mecanismo={mecQ.data.mecanismo} soloLectura={soloLectura} />
  );
}

type DialogoForm = { tdrId: string | null };

function TdrEntidad({
  entidadId,
  mecanismo,
  soloLectura = false,
}: {
  entidadId: string;
  mecanismo: "A" | "B";
  soloLectura?: boolean;
}) {
  const [dlgForm, setDlgForm] = useState<DialogoForm | null>(null);
  const [dlgVer, setDlgVer] = useState<Tdr | null>(null);

  const listaQ = useQuery({
    queryKey: [QK_TDR, entidadId],
    queryFn: () => fetchTdrEntidad(entidadId),
  });

  // "Sin contrato" no es una bandera de `tdr`: se resuelve leyendo `contrato`
  // por tdr_id. El mismo mapa da el número del contrato ya convertido.
  const contratosQ = useQuery({
    queryKey: [QK_TDR_CONTRATOS, entidadId],
    queryFn: () => fetchContratosPorTdr(entidadId),
  });

  const filas = listaQ.data ?? [];

  // Fila 162: nombre de quien observó (en el TDR observado `aprobador_nombre`
  // llega vacío; el nombre está en `tdr_evento`).
  const idsObservados = filas.filter((t) => t.estado === "observado").map((t) => t.id).sort();
  const observadoresQ = useQuery({
    queryKey: [QK_TDR_OBSERVADORES, idsObservados],
    enabled: idsObservados.length > 0,
    queryFn: () => fetchObservadoresTdr(idsObservados),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">TDR</h1>
          <p className="text-sm text-muted-foreground">
            Términos de referencia de la entidad. Un contrato nuevo nace de un TDR aprobado.
          </p>
        </div>
        {!soloLectura && (
          <Button onClick={() => setDlgForm({ tdrId: null })}>
            <FilePlus2 className="h-4 w-4" /> Nuevo TDR
          </Button>
        )}
      </header>

      {listaQ.isError ? (
        <Card>
          <CardContent className="py-6 text-sm text-destructive">
            No se pudieron cargar los TDR. {(listaQ.error as Error)?.message ?? ""}
          </CardContent>
        </Card>
      ) : listaQ.isLoading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Cargando TDR…</p>
      ) : filas.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {soloLectura ? "La entidad todavía no tiene TDR registrados." : "Todavía no registraste ningún TDR."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filas.map((t) => {
            const contrato = contratosQ.data?.get(t.id) ?? null;
            const aprobado = t.estado === "aprobado";
            const editable = !soloLectura && (t.estado === "borrador" || t.estado === "observado");
            return (
              <Card key={t.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">TDR {t.numero}</span>
                      <EstadoBadge estado={String(t.estado)} />
                      <span className="text-sm tabular-nums">{fmtPEN(t.monto_total_soles)}</span>
                      {t.es_estrategica && <Badge variant="outline">Estratégica</Badge>}
                    </div>
                    {aprobado && (
                      <div className="text-xs text-muted-foreground">
                        Aprobado por {t.aprobador_nombre ?? "—"} el {formatFechaCorta(t.aprobado_at)}
                      </div>
                    )}
                    {t.estado === "observado" && t.comentarios_decision && (
                      <div className="whitespace-pre-wrap text-xs text-red-700">
                        <span className="font-medium">
                          Observado por{" "}
                          {t.aprobador_nombre ??
                            observadoresQ.data?.get(t.id) ??
                            "el revisor"}
                          :
                        </span>{" "}
                        {t.comentarios_decision}
                      </div>
                    )}
                    {t.url_documento && (
                      <a
                        href={t.url_documento}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" /> Ver el documento TDR
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {editable && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDlgForm({ tdrId: t.id })}
                      >
                        Editar
                      </Button>
                    )}
                    {/* El detalle de lectura se ofrece en los dos estados que
                        ya no admiten edición: el que está en la cadena y el que
                        terminó de recorrerla. En el aprobado convive con
                        "Convertir a contrato" / el número del contrato. */}
                    {(soloLectura || t.estado === "en_aprobacion" || aprobado) && (
                      <Button size="sm" variant="outline" onClick={() => setDlgVer(t)}>
                        Ver
                      </Button>
                    )}
                    {aprobado &&
                      (contrato ? (
                        <span className="text-xs text-muted-foreground">
                          Contrato {contrato.num_contrato ?? "—"}
                        </span>
                      ) : soloLectura ? (
                        <span className="text-xs text-muted-foreground">Sin contrato</span>
                      ) : (
                        // Navegación por enlace directo, como el resto de las
                        // pantallas de contratos. El parámetro `tdr` lo lee el
                        // formulario de contrato nuevo con su validateSearch.
                        <a href={`/dashboard/entidad/contratos-nuevo?tdr=${t.id}`}>
                          <Button size="sm">Convertir a contrato</Button>
                        </a>
                      ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Formulario (crear / editar) ───────────────────────────────────── */}
      <Dialog
        open={!!dlgForm}
        onOpenChange={(o) => {
          if (!o) setDlgForm(null);
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{dlgForm?.tdrId ? "Editar TDR" : "Nuevo TDR"}</DialogTitle>
            <DialogDescription>
              Puedes guardarlo como borrador y enviarlo a aprobación cuando esté listo.
            </DialogDescription>
          </DialogHeader>
          {dlgForm && !soloLectura && (
            <TdrForm
              entidadId={entidadId}
              mecanismo={mecanismo}
              tdrId={dlgForm.tdrId}
              onCerrar={() => setDlgForm(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* ── Detalle en solo lectura (en aprobación) ───────────────────────── */}
      <Dialog
        open={!!dlgVer}
        onOpenChange={(o) => {
          if (!o) setDlgVer(null);
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>TDR {dlgVer?.numero ?? ""}</DialogTitle>
            <DialogDescription>
              {dlgVer?.estado === "aprobado"
                ? "Aprobado: solo lectura."
                : dlgVer?.estado === "en_aprobacion"
                  ? "En aprobación: solo lectura hasta que lo aprueben u observen."
                  : "Solo lectura."}
            </DialogDescription>
          </DialogHeader>
          {dlgVer && (
            <TdrDetalleLectura
              tdrId={dlgVer.id}
              numContrato={contratosQ.data?.get(dlgVer.id)?.num_contrato ?? null}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
