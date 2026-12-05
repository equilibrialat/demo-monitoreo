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
import { toast } from "sonner";
import { ArrowLeft, ShieldCheck, MessageSquareWarning } from "lucide-react";
import { MensualView } from "@/routes/_authenticated/dashboard.entidad.mensual";
import {
  fetchPasosPendientes, visarPaso, observarPaso, fetchTraza, seccionLabel,
  type PasoPendiente,
} from "@/lib/no-objecion";
import { formatPeriodo } from "@/lib/reporte-shared";
import { formatFechaHora, formatFechaNumerica } from "@/lib/fecha";

const ACCION_LABEL: Record<string, string> = {
  enviado: "Enviado",
  visado: "No objeción",
  observado: "Observado / devuelto",
  aprobado: "Aprobado (no objeción final)",
};

const MESES: { value: string; label: string }[] = [
  { value: "01", label: "Enero" }, { value: "02", label: "Febrero" },
  { value: "03", label: "Marzo" }, { value: "04", label: "Abril" },
  { value: "05", label: "Mayo" }, { value: "06", label: "Junio" },
  { value: "07", label: "Julio" }, { value: "08", label: "Agosto" },
  { value: "09", label: "Septiembre" }, { value: "10", label: "Octubre" },
  { value: "11", label: "Noviembre" }, { value: "12", label: "Diciembre" },
];

/**
 * Bandeja de revisor del REPORTE MENSUAL sobre el motor de no-objeción (REC-02).
 * Lee v_reporte_paso_pendiente (un peldaño accionable por reporte para el perfil)
 * y actúa con fn_visar_reporte_paso / fn_observar_reporte_paso. El scope de
 * entidades lo acota la RLS de reporte_cabecera (puede_ver_entidad); el filtro por
 * perfil replica el patrón de la bandeja de reasignaciones.
 */
export function MensualBandejaRevisor({
  perfil,
  titulo,
  descripcion,
  aprobarLabel = "Dar no objeción",
  modoAsesora = false,
}: {
  perfil: string;
  titulo: string;
  descripcion?: string;
  aprobarLabel?: string;
  /** ASESORA-16NOV filas 86 a 97: bandeja de la asesora sin filtros ni columna de
   *  mecanismo, del envío más antiguo al más reciente, "Acción" / "Revisar", aviso
   *  en rojo, "En elaboración" y sin "Resueltos por ti". La ruta no cambia. */
  modoAsesora?: boolean;
}) {
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const [sel, setSel] = useState<PasoPendiente | null>(null);
  const [obs, setObs] = useState("");
  // Filtros de la bandeja (REC-02d): año / mes / entidad. Por defecto TODO en
  // "todos" => la bandeja muestra TODOS los pendientes; un filtro solo acota
  // cuando el usuario lo cambia (REC-02e: confirmado que no ocultan por defecto).
  const [fAnio, setFAnio] = useState("todos");
  const [fMes, setFMes] = useState("todos");
  const [fEntidad, setFEntidad] = useState("todos");

  const { data: pasos = [], isLoading } = useQuery({
    queryKey: ["mensual-bandeja", perfil],
    queryFn: () => fetchPasosPendientes("mensual", perfil),
  });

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

  // Opciones de filtro derivadas de los pendientes.
  const anios = Array.from(new Set(pasos.map((p) => p.periodo.slice(0, 4)))).sort((a, b) => b.localeCompare(a));
  // Desplegable de entidad: roster asignado ∪ entidades presentes en pendientes
  // (la unión evita perder una entidad si su nombre no coincidiera con el roster).
  const entidades = Array.from(
    new Set([...roster.map((e: { nombre: string }) => e.nombre), ...pasos.map((p) => p.entidad ?? "—")]),
  ).sort((a, b) => a.localeCompare(b));
  const filtrados = pasos
    .filter((p) => {
      const [y, m] = p.periodo.split("-");
      if (fAnio !== "todos" && y !== fAnio) return false;
      if (fMes !== "todos" && m !== fMes) return false;
      if (fEntidad !== "todos" && (p.entidad ?? "—") !== fEntidad) return false;
      return true;
    })
    // Fila 92: en la bandeja de la asesora, el envío más antiguo arriba.
    .sort((a, b) => (modoAsesora ? (a.enviado_at ?? "").localeCompare(b.enviado_at ?? "") : 0));

  // REC-25: etiqueta legible del período filtrado para el aviso de entidad sin
  // pendientes (null cuando no hay filtro de período => el aviso lo omite).
  const mesLabel = MESES.find((m) => m.value === fMes)?.label;
  const periodoLabel =
    fAnio !== "todos" && fMes !== "todos"
      ? `${mesLabel} de ${fAnio}`
      : fAnio !== "todos"
        ? fAnio
        : fMes !== "todos"
          ? mesLabel ?? null
          : null;

  const { data: traza = [] } = useQuery({
    queryKey: ["mensual-traza", sel?.cabecera_id],
    enabled: !!sel,
    queryFn: () => fetchTraza(sel!.cabecera_id),
  });

  function cerrar() {
    setSel(null);
    setObs("");
    qc.invalidateQueries({ queryKey: ["mensual-bandeja", perfil] });
  }

  const visar = useMutation({
    mutationFn: () => visarPaso(sel!.paso_id, null),
    onSuccess: () => {
      toast.success(sel!.es_paso_final ? "No objeción final: reporte aprobado" : "No objeción registrada");
      cerrar();
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "No se pudo registrar la no objeción"),
  });

  const observar = useMutation({
    mutationFn: () => observarPaso(sel!.paso_id, obs.trim()),
    onSuccess: () => {
      // El comentario queda persistido por el servidor en reporte_paso.comentarios y
      // reporte_cabecera.comentarios_decision (fn_observar_reporte_paso).
      toast.success("Observación enviada a la entidad");
      cerrar();
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "No se pudo observar el reporte"),
  });

  // ── Detalle de un reporte seleccionado ──────────────────────────────────────
  if (sel) {
    return (
      <div className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">{sel.entidad ?? "Entidad"}</h1>
            <p className="text-sm text-muted-foreground">
              Reporte mensual · {formatPeriodo("mensual", sel.periodo)}
              {sel.mecanismo ? ` · Mecanismo ${sel.mecanismo}` : ""}
              {sel.es_paso_final ? " · peldaño final" : ""}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => { setSel(null); setObs(""); }}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Volver a la bandeja
          </Button>
        </div>

        {/* Reporte de la entidad en solo lectura (contexto de la revisión). */}
        <div className="rounded-lg border">
          <MensualView entidadId={sel.entidad_id} canEdit={false} initialPeriodo={sel.periodo} />
        </div>

        {traza.length > 0 && (
          <Card>
            <CardHeader><CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Historial</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-1 text-xs">
                {traza.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{ACCION_LABEL[t.accion] ?? t.accion}</span>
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
          <CardHeader><CardTitle className="text-base">Decisión</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Comentario para devolver a la entidad (obligatorio al observar)…"
              rows={3}
            />
            <div className="flex flex-wrap justify-end gap-3">
              <Button
                variant="outline"
                disabled={observar.isPending || !obs.trim()}
                onClick={() => observar.mutate()}
              >
                <MessageSquareWarning className="h-4 w-4 mr-1" /> Observar y devolver
              </Button>
              <Button disabled={visar.isPending} onClick={() => visar.mutate()}>
                <ShieldCheck className="h-4 w-4 mr-1" /> {aprobarLabel}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── Bandeja ─────────────────────────────────────────────────────────────────
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{titulo}</h1>
        {descripcion && <p className="text-sm text-muted-foreground">{descripcion}</p>}
      </div>

      {!isLoading && (
        <BannerPendientes n={pasos.length} decision="no objeción" rojo={modoAsesora} sinAyuda={modoAsesora} />
      )}

      <Card className={pasos.length > 0 ? `border-2 ${modoAsesora ? "border-red-400" : "border-amber-400"}` : undefined}>
        <CardHeader className="gap-3">
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
            Pendientes de no objeción ({filtrados.length}{filtrados.length !== pasos.length ? ` de ${pasos.length}` : ""})
          </CardTitle>
          {/* Filtros: año / mes / entidad (la asesora no los tiene, fila 91). */}
          {!modoAsesora && (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={fAnio} onValueChange={setFAnio}>
              <SelectTrigger className="h-8 w-28 text-xs"><SelectValue placeholder="Año" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los años</SelectItem>
                {anios.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fMes} onValueChange={setFMes}>
              <SelectTrigger className="h-8 w-36 text-xs"><SelectValue placeholder="Mes" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los meses</SelectItem>
                {MESES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fEntidad} onValueChange={setFEntidad}>
              <SelectTrigger className="h-8 w-56 text-xs"><SelectValue placeholder="Entidad" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas las entidades</SelectItem>
                {entidades.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}
              </SelectContent>
            </Select>
            {(fAnio !== "todos" || fMes !== "todos" || fEntidad !== "todos") && (
              <Button variant="ghost" size="sm" className="h-8" onClick={() => { setFAnio("todos"); setFMes("todos"); setFEntidad("todos"); }}>
                Limpiar filtros
              </Button>
            )}
          </div>
          )}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : filtrados.length === 0 && fEntidad !== "todos" ? (
            // REC-25: entidad concreta seleccionada y sin pendientes → aviso honesto
            // (tono informativo, no error) con nombre de entidad + período.
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-foreground">Sin reportes pendientes para {fEntidad}</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                {fEntidad} no tiene reportes esperando tu no objeción{periodoLabel ? ` en ${periodoLabel}` : ""}. Normalmente esto significa que la entidad aún no ha enviado su reporte.
              </p>
            </div>
          ) : pasos.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No hay reportes esperando tu no objeción.</p>
          ) : filtrados.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Ningún reporte coincide con los filtros.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 px-2">Entidad</th>
                    <th className="py-2 px-2">Período</th>
                    {!modoAsesora && <th className="py-2 px-2">Mec</th>}
                    <th className="py-2 px-2">Autor</th>
                    <th className="py-2 px-2">Enviado</th>
                    <th className="py-2 px-2">{modoAsesora ? "Acción" : "Peldaño"}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((p) => (
                    <tr
                      key={p.paso_id}
                      onClick={() => { setSel(p); setObs(""); }}
                      className="border-b last:border-0 cursor-pointer hover:bg-muted/50"
                    >
                      <td className="py-3 px-2 font-medium">{p.entidad ?? "—"}</td>
                      <td className="py-3 px-2">{formatPeriodo("mensual", p.periodo)}</td>
                      {!modoAsesora && <td className="py-3 px-2"><Badge variant="outline">{p.mecanismo ?? "—"}</Badge></td>}
                      <td className="py-3 px-2 text-xs">{p.autor_nombre ?? "—"}</td>
                      <td className="py-3 px-2 text-xs text-muted-foreground">
                        {p.enviado_at ? formatFechaNumerica(p.enviado_at) : "—"}
                      </td>
                      <td className="py-3 px-2 text-xs">
                        {modoAsesora
                          ? <Badge variant="secondary">Revisar</Badge>
                          : p.es_paso_final
                            ? <Badge variant="secondary">final · aprueba</Badge>
                            : <Badge variant="outline">intermedio</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <EnCamino tipos={["mensual"]} perfil={perfil} titulo={modoAsesora ? "En elaboración" : undefined} />
        {!modoAsesora && <ResueltosPorMi tipos={["mensual"]} />}
      </div>
    </div>
  );
}
