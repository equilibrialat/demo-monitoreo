import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { BannerPendientes, EnCamino, ResueltosPorMi } from "@/components/bandeja-complementos";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { ArrowLeft, ShieldCheck, MessageSquareWarning, FileSearch } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { TrimestralView } from "@/routes/_authenticated/dashboard.entidad.trimestral";
import {
  fetchPasosPendientesTipos, visarPaso, observarPaso, fetchTraza, fetchCabecera,
  seccionLabel,
  type PasoPendiente, type TipoReporte, type SeccionReporte,
} from "@/lib/no-objecion";
import { formatPeriodo } from "@/lib/reporte-shared";
import { formatFechaHora, formatFechaNumerica } from "@/lib/fecha";

const ACCION_LABEL: Record<string, string> = {
  enviado: "Enviado",
  visado: "No objeción",
  observado: "Observado / devuelto",
  aprobado: "Aprobado (no objeción final)",
};
// FE-B1: en la bandeja de Administración el trimestral financiero es una
// "Validación trimestral": el visto se llama "Validar" y el estado aprobado,
// "Validado". Solo cambia el rótulo; el valor en el motor es el mismo.
const ACCION_LABEL_VALIDACION: Record<string, string> = {
  ...ACCION_LABEL,
  visado: "Validado",
  aprobado: "Validado",
};

// Etiqueta de la ruta (técnico / financiero) según el tipo de reporte del paso.
function trackLabel(tipo: string): string {
  return tipo === "trimestral_financiero" ? "Financiero" : "Técnico";
}
// La otra ruta del mismo reporte (para mostrar su estado como contexto).
function otraRuta(tipo: string): TipoReporte {
  return tipo === "trimestral_financiero" ? "trimestral" : "trimestral_financiero";
}
// Pestaña que se abre en el detalle según la ruta que se revisa. El financiero
// abre en la pestaña "Financiero · gestión" (REC-06b: es donde Administración revisa y
// aterriza al observar); el técnico en su pestaña.
function tabDe(tipo: string): string {
  return tipo === "trimestral_financiero" ? "financiero" : "tecnico";
}
// REC-06: opciones de sección para OBSERVAR el financiero. La aprobación es por
// cabecera (sin sección); observar etiqueta qué parte se devuelve. Los valores
// existen en el enum de BD seccion_reporte ('financiera' | 'conciliacion'). El
// técnico no usa este selector: su sección es siempre 'tecnica'.
const SECCIONES_FIN: { value: SeccionReporte; label: string }[] = [
  { value: "financiera", label: "Informe financiero trimestral" },
  { value: "conciliacion", label: "Auxiliar de bancos y conciliación bancaria" },
];
// Estado legible de la OTRA ruta, para la nota de contexto del revisor.
function notaOtraRuta(estado: string | null | undefined): string {
  if (!estado || estado === "no_iniciado") return "aún no iniciado";
  if (estado === "en_progreso") return "en borrador, la entidad aún no lo envía";
  if (estado === "enviado" || estado === "en_revision") return "en revisión";
  if (estado === "observado") return "observado (devuelto a la entidad)";
  if (estado === "aprobado") return "aprobado";
  return estado;
}

const TRIMESTRES: { value: string; label: string }[] = [
  { value: "Q1", label: "Q1 (Ene–Mar)" },
  { value: "Q2", label: "Q2 (Abr–Jun)" },
  { value: "Q3", label: "Q3 (Jul–Sep)" },
  { value: "Q4", label: "Q4 (Oct–Dic)" },
];

/**
 * Bandeja de revisor del REPORTE TRIMESTRAL TÉCNICO sobre el motor de no-objeción
 * (REC-03, Hito 1). Espeja la bandeja del mensual: lee v_reporte_paso_pendiente
 * (un peldaño accionable por reporte para el perfil) y actúa con
 * fn_visar_reporte_paso / fn_observar_reporte_paso. El scope de entidades lo acota
 * la RLS de reporte_cabecera (puede_ver_entidad).
 *
 * Nota: el trimestral TÉCNICO es independiente del FINANCIERO (tipo aparte, Hito 2).
 * La observación técnica se ancla a la sección 'tecnica' (el motor exige sección en
 * el trimestral). El detalle muestra el reporte COMPLETO en solo lectura, así el
 * revisor técnico también ve la parte financiera (solo como referencia, no la
 * aprueba: eso es del financiero).
 */
export function TrimestralBandejaRevisor({
  perfil,
  titulo,
  descripcion,
  aprobarLabel = "Dar no objeción",
  tipos = ["trimestral"],
  modoValidacion = false,
}: {
  perfil: string;
  titulo: string;
  descripcion: string;
  aprobarLabel?: string;
  // Tipos de reporte que revisa este perfil. Los revisores técnicos ven ambos
  // (técnico + financiero); Administración solo el financiero.
  tipos?: TipoReporte[];
  /** FE-B1: rótulos de "Validación trimestral" (Administración). */
  modoValidacion?: boolean;
}) {
  const accionLabel = modoValidacion ? ACCION_LABEL_VALIDACION : ACCION_LABEL;
  const decision = modoValidacion ? "validación" : "no objeción";
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const [sel, setSel] = useState<PasoPendiente | null>(null);
  const [obs, setObs] = useState("");
  // REC-06: sección elegida al observar el financiero (Financiera / Conciliación).
  // Se reinicia a 'financiera' al abrir cada reporte.
  const [seccionFin, setSeccionFin] = useState<SeccionReporte>("financiera");
  const [fAnio, setFAnio] = useState("todos");
  const [fTrim, setFTrim] = useState("todos");
  const [fEntidad, setFEntidad] = useState("todos");

  const { data: pasos = [], isLoading } = useQuery({
    queryKey: ["trimestral-bandeja", perfil, tipos.join(",")],
    queryFn: () => fetchPasosPendientesTipos(tipos, perfil),
  });
  const multiTrack = tipos.length > 1;

  // REC-25: roster de entidades asignadas al usuario (mismo surface que el Inicio
  // del CORE, REC-22b: la RLS de `entidades`/puede_ver_entidad devuelve solo las
  // que tiene a cargo). Puebla el desplegable para poder seleccionar una entidad
  // aunque no tenga pendientes; el gate de alcance lo sigue aplicando la RLS.
  const { data: roster = [] } = useQuery({
    queryKey: ["bandeja-roster-entidades", usuario?.id],
    enabled: !!usuario?.id,
    queryFn: async () => {
      const { data, error } = await supabase.from("entidades").select("id, nombre").order("nombre");
      if (error) throw error;
      return data ?? [];
    },
  });

  const anios = Array.from(new Set(pasos.map((p) => p.periodo.slice(0, 4)))).sort((a, b) => b.localeCompare(a));
  // Desplegable de entidad: roster asignado ∪ entidades presentes en pendientes
  // (la unión evita perder una entidad si su nombre no coincidiera con el roster).
  const entidades = Array.from(
    new Set([...roster.map((e: { nombre: string }) => e.nombre), ...pasos.map((p) => p.entidad ?? "—")]),
  ).sort((a, b) => a.localeCompare(b));
  const filtrados = pasos.filter((p) => {
    const [y, q] = p.periodo.split("-");
    if (fAnio !== "todos" && y !== fAnio) return false;
    if (fTrim !== "todos" && q !== fTrim) return false;
    if (fEntidad !== "todos" && (p.entidad ?? "—") !== fEntidad) return false;
    return true;
  });

  // REC-25: etiqueta legible del período filtrado para el aviso de entidad sin
  // pendientes (null cuando no hay filtro de período => el aviso lo omite).
  const periodoLabel =
    fAnio !== "todos" && fTrim !== "todos"
      ? `${fAnio}-${fTrim}`
      : fAnio !== "todos"
        ? fAnio
        : fTrim !== "todos"
          ? fTrim
          : null;

  const { data: traza = [] } = useQuery({
    queryKey: ["trimestral-traza", sel?.cabecera_id],
    enabled: !!sel,
    queryFn: () => fetchTraza(sel!.cabecera_id),
  });

  // Estado de la OTRA ruta del mismo reporte/entidad/período (contexto para el
  // revisor: p. ej. "el técnico aún no fue enviado"). Solo informativo.
  const otherTipo: TipoReporte = sel ? otraRuta(sel.tipo_reporte) : "trimestral";
  const { data: otherCab } = useQuery({
    queryKey: ["tri-other-cab", sel?.cabecera_id, otherTipo],
    enabled: !!sel,
    queryFn: () => fetchCabecera(sel!.entidad_id, otherTipo, sel!.periodo),
  });

  function cerrar() {
    setSel(null);
    setObs("");
    qc.invalidateQueries({ queryKey: ["trimestral-bandeja", perfil] });
  }

  const visar = useMutation({
    mutationFn: () => visarPaso(sel!.paso_id, null),
    onSuccess: () => {
      toast.success(
        modoValidacion
          ? "Reporte validado"
          : sel!.es_paso_final ? "No objeción final: reporte aprobado" : "No objeción registrada",
      );
      cerrar();
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "No se pudo registrar la no objeción"),
  });

  const observar = useMutation({
    // Sección de la observación: el financiero la elige Administración (Financiera /
    // Conciliación); el técnico va siempre en 'tecnica'. En ambos casos es un solo
    // bloque de comentario y devolver desbloquea el reporte completo de esa ruta.
    mutationFn: () =>
      observarPaso(
        sel!.paso_id,
        obs.trim(),
        sel!.tipo_reporte === "trimestral_financiero" ? seccionFin : "tecnica",
      ),
    onSuccess: () => {
      toast.success("Observación enviada a la entidad");
      cerrar();
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "No se pudo observar el reporte"),
  });

  // ── Detalle del reporte seleccionado (panel derecho de la cinta) ─────────────
  const detalle = sel ? (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">{sel.entidad ?? "Entidad"}</h1>
            <p className="text-sm text-muted-foreground">
              Informe trimestral · <span className="font-medium">{trackLabel(sel.tipo_reporte)}</span> · {formatPeriodo("trimestral", sel.periodo)}
              {sel.mecanismo ? ` · Mecanismo ${sel.mecanismo}` : ""}
              {sel.es_paso_final ? " · paso final" : ""}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { setSel(null); setObs(""); }}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Cerrar reporte
          </Button>
        </div>

        {/* Rótulo INEQUÍVOCO de la ruta que se revisa + estado de la otra ruta,
            para que la decisión no se cruce con un borrador de la otra. */}
        <div className="rounded-md border-l-4 border-primary bg-primary/5 px-4 py-2 text-sm">
          <span className="font-semibold">Estás revisando: {trackLabel(sel.tipo_reporte).toUpperCase()}.</span>{" "}
          Tu {decision} (o devolución) aplica <span className="font-medium">solo a esta ruta</span>.
          <span className="block text-xs text-muted-foreground mt-0.5">
            El informe {trackLabel(otherTipo)} de este trimestre está: <span className="font-medium">{notaOtraRuta(otherCab?.estado)}</span>. Se revisa por separado.
          </span>
        </div>

        {/* REC-06b: enlace a la conciliación bancaria / auxiliar
            de la entidad, en solo lectura. Solo aplica a Mec B (Mec A no tiene
            conciliación). Se abre en la MISMA pestaña: abrir pestaña nueva
            rehidrata la sesión y produce el flash de login. Solo Administración
            tiene esas rutas; los revisores intermedios del financiero no las ven. */}
        {perfil === "responsable_administracion" && sel.tipo_reporte === "trimestral_financiero" && sel.mecanismo === "B" && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-4 py-2 text-sm">
            <FileSearch className="h-4 w-4 text-muted-foreground" />
            <span>Conciliación bancaria y auxiliar de bancos de esta entidad:</span>
            <Link
              to="/dashboard/administracion/entidad/$entidadId"
              params={{ entidadId: sel.entidad_id }}
              className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline"
            >
              Abrir conciliación
            </Link>
          </div>
        )}

        {/* Reporte de la entidad en solo lectura, abierto en la pestaña de la ruta
            que se revisa (el resto queda visible como referencia). */}
        <div className="rounded-lg border p-2">
          <TrimestralView entidadId={sel.entidad_id} canEdit={false} initialPeriodo={sel.periodo} initialTab={tabDe(sel.tipo_reporte)} />
        </div>

        {traza.length > 0 && (
          <Card>
            <CardHeader><CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Historial</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-1 text-xs">
                {traza.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{accionLabel[t.accion] ?? t.accion}</span>
                    {seccionLabel(t.seccion) && (
                      <Badge variant="outline" className="text-[10px]">{seccionLabel(t.seccion)}</Badge>
                    )}
                    <span className="text-muted-foreground">{t.actor_nombre ?? "—"}</span>
                    <span className="text-muted-foreground">{formatFechaHora(t.created_at)}</span>
                    {t.comentarios && <span className="w-full whitespace-pre-wrap text-muted-foreground">“{t.comentarios}”</span>}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader><CardTitle className="text-base">Decisión — {trackLabel(sel.tipo_reporte)}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {/* REC-06: al observar el financiero, Administración etiqueta la sección
                (Financiera / Conciliación). La aprobación es por cabecera y no lleva
                sección. En el técnico no hay selector (sección fija 'tecnica'). */}
            {sel.tipo_reporte === "trimestral_financiero" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Sección observada (al devolver)
                </label>
                <Select value={seccionFin} onValueChange={(v) => setSeccionFin(v as SeccionReporte)}>
                  <SelectTrigger className="w-full sm:w-64"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SECCIONES_FIN.map((s) => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Etiqueta la observación. Devolver bloquea el informe financiero completo y lo regresa a la entidad.
                </p>
              </div>
            )}
            <Textarea
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Comentario para devolver a la entidad (obligatorio al observar)…"
              rows={3}
            />
            <div className="flex flex-wrap justify-end gap-3">
              {/* REC-06b: "Observar" no se renombra (otros roles lo usan); se le
                  agrega un tooltip explicativo del significado de la acción. */}
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      disabled={observar.isPending || !obs.trim()}
                      onClick={() => observar.mutate()}
                    >
                      <MessageSquareWarning className="h-4 w-4 mr-1" /> Observar y devolver · {trackLabel(sel.tipo_reporte)}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    Observar significa devolver el informe a la entidad con observaciones para que lo corrija y lo reenvíe.
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <Button disabled={visar.isPending} onClick={() => visar.mutate()}>
                <ShieldCheck className="h-4 w-4 mr-1" /> {aprobarLabel}{modoValidacion ? "" : ` · ${trackLabel(sel.tipo_reporte)}`}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
  ) : null;

  // ── Bandeja: cinta vertical de proyectos + reporte a la derecha ──────────────
  // REC-21b: la lista de proyectos pendientes deja de ser una tabla a lo ancho
  // (que reemplazaba la vista al elegir uno) y pasa a una CINTA VERTICAL lateral;
  // el reporte seleccionado ocupa el resto a la derecha. En pantallas chicas se
  // apila (cinta arriba, reporte abajo). Solo layout: mismo set de pasos, mismo
  // filtrado y misma selección resaltada; no cambia datos ni la lógica de filtro.
  return (
    <div className="p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{titulo}</h1>
        <p className="text-sm text-muted-foreground">{descripcion}</p>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* Cinta vertical lateral de proyectos */}
        <aside className="w-full space-y-3 lg:w-80 lg:shrink-0 lg:sticky lg:top-4">
          {!isLoading && <BannerPendientes n={pasos.length} decision={decision} />}
          <div className="space-y-2 rounded-lg border bg-card p-3">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Pendientes de {decision} ({filtrados.length}{filtrados.length !== pasos.length ? ` de ${pasos.length}` : ""})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={fAnio} onValueChange={setFAnio}>
                <SelectTrigger className="h-8 w-28 text-xs"><SelectValue placeholder="Año" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los años</SelectItem>
                  {anios.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={fTrim} onValueChange={setFTrim}>
                <SelectTrigger className="h-8 w-40 text-xs"><SelectValue placeholder="Trimestre" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los trimestres</SelectItem>
                  {TRIMESTRES.map((q) => <SelectItem key={q.value} value={q.value}>{q.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={fEntidad} onValueChange={setFEntidad}>
                <SelectTrigger className="h-8 w-56 text-xs"><SelectValue placeholder="Entidad" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todas las entidades</SelectItem>
                  {entidades.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                </SelectContent>
              </Select>
              {(fAnio !== "todos" || fTrim !== "todos" || fEntidad !== "todos") && (
                <Button variant="ghost" size="sm" className="h-8" onClick={() => { setFAnio("todos"); setFTrim("todos"); setFEntidad("todos"); }}>
                  Limpiar filtros
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2 lg:max-h-[calc(100vh-16rem)] lg:overflow-y-auto lg:pr-1">
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Cargando…</p>
            ) : filtrados.length === 0 && fEntidad !== "todos" ? (
              // REC-25: entidad concreta seleccionada y sin pendientes → aviso honesto
              // (tono informativo, no error) con nombre de entidad + período.
              <div className="rounded-lg border border-dashed py-8 px-3 text-center">
                <p className="text-sm font-medium text-foreground">Sin reportes pendientes para {fEntidad}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {fEntidad} no tiene reportes esperando tu {decision}{periodoLabel ? ` en ${periodoLabel}` : ""}. Normalmente esto significa que la entidad aún no ha enviado su reporte.
                </p>
              </div>
            ) : pasos.length === 0 ? (
              <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">No hay reportes esperando tu {decision}.</p>
            ) : filtrados.length === 0 ? (
              <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Ningún reporte coincide con los filtros.</p>
            ) : (
              filtrados.map((p) => {
                const activo = sel?.paso_id === p.paso_id;
                return (
                  <button
                    key={p.paso_id}
                    type="button"
                    onClick={() => { setSel(p); setObs(""); setSeccionFin("financiera"); }}
                    className={`w-full rounded-lg border border-l-4 px-3 py-2.5 text-left transition ${activo ? "border-primary border-l-primary bg-primary/5 ring-1 ring-primary" : "border-border border-l-amber-400 bg-amber-50/40 hover:bg-amber-50 dark:bg-amber-950/20"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium leading-tight">{p.entidad ?? "—"}</span>
                      {p.es_paso_final
                        ? <Badge variant="secondary" className="shrink-0 text-[10px]">final</Badge>
                        : <Badge variant="outline" className="shrink-0 text-[10px]">intermedio</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      {multiTrack && (
                        <Badge variant={p.tipo_reporte === "trimestral_financiero" ? "default" : "outline"} className="text-[10px]">
                          {trackLabel(p.tipo_reporte)}
                        </Badge>
                      )}
                      <span>{formatPeriodo("trimestral", p.periodo)}</span>
                      <span>· Mec {p.mecanismo ?? "—"}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {p.autor_nombre ?? "—"}{p.enviado_at ? ` · ${formatFechaNumerica(p.enviado_at)}` : ""}
                    </div>
                  </button>
                );
              })
            )}
          </div>
          <EnCamino tipos={tipos} perfil={perfil} />
          <ResueltosPorMi tipos={tipos} />
        </aside>

        {/* Reporte del proyecto seleccionado — ocupa el resto */}
        <section className="min-w-0 flex-1">
          {detalle ?? (
            <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
              Selecciona un proyecto de la lista para ver su reporte y registrar la {decision}.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
