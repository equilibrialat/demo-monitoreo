import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  AlertCircle,
  Bell,
  ChevronRight,
  CheckCircle2,
  Eye,
  ArrowUpCircle,
  Clock,
  CalendarClock,
  Plus,
  Inbox,
  User,
  Settings,
  BellOff,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_ALERTAS_ROUTE, type PerfilUsuario } from "@/lib/perfiles";
import {
  evaluarAlertasAutomaticas,
  marcarSeguimiento,
  resolverAlerta,
  escalarADireccion,
  posponerAlerta,
  crearRecordatorioPersonal,
  crearAlertaDirigida,
  listarUsuariosAsignables,
  puedeCrearAlertaDirigida,
  ORIGEN_LABEL,
  type UsuarioAsignable,
  TIPOS_POR_PERFIL,
  TIPO_LABEL,
  SEVERIDAD_RANK,
  mecanismoFiltroPerfil,
  clasificarBandeja,
  GRUPO_LABEL,
  GRUPO_ORDER,
  type GrupoBandeja,
  type AlertaRow,
  type AlertaSeveridad,
  type AlertaEstado,
  type AlertaTipo,
  listarPreferenciasUsuario,
  upsertPreferencia,
  eliminarPreferencia,
  tiposSilenciadosActivos,
  type PreferenciaAlerta,
  type PreferenciaCanal,
} from "@/lib/alertas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { ExportButton } from "@/components/export-button";
import { todayStamp } from "@/lib/export";
import { diaDeTimestampUTC, fechaLimaDeTimestamp, finDeDiaLima, formatFechaCorta } from "@/lib/fecha";

const SEV_STYLE: Record<
  AlertaSeveridad,
  { bg: string; fg: string; label: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  critica: { bg: "bg-red-100", fg: "text-red-700", label: "Crítica", Icon: AlertTriangle },
  alta: { bg: "bg-orange-100", fg: "text-orange-700", label: "Alta", Icon: AlertCircle },
  media: { bg: "bg-amber-100", fg: "text-amber-700", label: "Media", Icon: Bell },
  baja: { bg: "bg-sky-100", fg: "text-sky-700", label: "Baja", Icon: Bell },
};

const ESTADO_LABEL: Record<AlertaEstado, string> = {
  activa: "Activa",
  en_seguimiento: "En seguimiento",
  resuelta: "Resuelta",
};


/**
 * Garantiza que evaluarAlertasAutomaticas() corre como máximo UNA vez por
 * sesión de navegador (no en cada montaje del hook). Esto evita disparar
 * decenas de queries cada vez que se monta el widget o se cambia de vista.
 *
 * TODO: cuando se implemente logout, resetear _evaluacionPromise = null
 * en el handler de cierre de sesión para que el siguiente login re-evalúe.
 */
let _evaluacionPromise: Promise<void> | null = null;
function triggerEvaluacionUnaVez(queryClient: ReturnType<typeof useQueryClient>) {
  if (_evaluacionPromise) return _evaluacionPromise;
  _evaluacionPromise = evaluarAlertasAutomaticas()
    .then((r) => {
      if (r.generadas > 0) {
        queryClient.invalidateQueries({ queryKey: ["alertas"] });
        queryClient.invalidateQueries({ queryKey: ["alertas-count"] });
      }
    })
    .catch(() => {
      // Si falla, permitir reintento en la próxima sesión (recarga).
      _evaluacionPromise = null;
    });
  return _evaluacionPromise;
}

/** Hook compartido: evalúa + lee alertas filtradas por perfil. */
export function useAlertas(
  perfil: PerfilUsuario,
  opts?: {
    estado?: AlertaEstado | "todas";
    soloRelevantes?: boolean;
    /**
     * ML-01 · "Ver como entidad": alertas desde la perspectiva de esa entidad
     * (tipos de la entidad y entidad_id = X), sin las preferencias ni las
     * alertas dirigidas de quien mira, y sin evaluar alertas automáticas (eso
     * escribe).
     */
    lecturaEntidadId?: string;
  },
) {
  const queryClient = useQueryClient();
  const { usuario } = useAuth();
  const userId = usuario?.id;
  const lecturaEntidadId = opts?.lecturaEntidadId;
  useEffect(() => {
    // ML-01: en modo lectura no se evalúa (inserta alertas).
    if (lecturaEntidadId) return;
    // Evalúa alertas automáticas una sola vez por sesión de navegador.
    triggerEvaluacionUnaVez(queryClient);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: preferencias = [] } = useQuery({
    queryKey: ["alerta-preferencias", userId],
    queryFn: () => listarPreferenciasUsuario(userId!),
    enabled: !!userId && !lecturaEntidadId,
  });

  return useQuery({
    queryKey: [
      "alertas",
      perfil,
      opts?.estado,
      opts?.soloRelevantes,
      userId,
      preferencias.length,
      lecturaEntidadId ?? null,
    ],
    queryFn: async () => {
      let q = supabase
        .from("alertas")
        .select(
          "id, severidad, tipo, mecanismo, estado, origen, fecha_objetivo, fecha_generada, titulo, descripcion, entidad_id, snooze_hasta, destinatario_user_id",
        )
        .order("severidad", { ascending: true })
        .order("fecha_generada", { ascending: false });
      if (opts?.estado && opts.estado !== "todas") q = q.eq("estado", opts.estado);
      if (lecturaEntidadId) {
        // ML-01: perspectiva de la entidad, sin nada propio de quien mira.
        q = q.eq("entidad_id", lecturaEntidadId).in("tipo", TIPOS_POR_PERFIL[perfil]);
        const { data, error } = await q;
        if (error) throw error;
        const ahora = Date.now();
        return ((data ?? []) as unknown as AlertaRow[]).filter(
          (a) => !(a.snooze_hasta && new Date(a.snooze_hasta).getTime() > ahora),
        );
      }
      const mec = mecanismoFiltroPerfil(perfil);
      if (mec) q = q.or(`mecanismo.eq.${mec},mecanismo.is.null`);
      if (opts?.soloRelevantes !== false) {
        const tipos = TIPOS_POR_PERFIL[perfil];
        // Incluir además alertas dirigidas al usuario aunque su tipo no esté en el perfil.
        const tiposList = tipos.map((t) => `"${t}"`).join(",");
        if (userId) {
          q = q.or(`tipo.in.(${tiposList}),destinatario_user_id.eq.${userId}`);
        } else {
          q = q.in("tipo", tipos);
        }
      }
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data ?? []) as unknown as AlertaRow[];
      const ahora = Date.now();
      const silenciados = tiposSilenciadosActivos(preferencias);
      return rows.filter((a) => {
        // Filtrar pospuestas: snooze_hasta > now()
        if (a.snooze_hasta && new Date(a.snooze_hasta).getTime() > ahora) return false;
        // Filtrar tipos silenciados por el usuario (excepto las dirigidas explícitamente a él)
        if (silenciados.has(a.tipo) && a.destinatario_user_id !== userId) return false;
        return true;
      });
    },
    enabled: !!userId,
  });
}

/** Widget compacto: top-3 alertas relevantes. Para mostrar en el Inicio. */
export function AlertasResumenWidget({ perfil }: { perfil: PerfilUsuario }) {
  const { data: alertas = [], isLoading } = useAlertas(perfil, { estado: "activa" });
  const top = useMemo(
    () =>
      [...alertas]
        .sort((a, b) => SEVERIDAD_RANK[a.severidad] - SEVERIDAD_RANK[b.severidad])
        .slice(0, 3),
    [alertas],
  );
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600" /> Alertas activas
          {alertas.length > 0 && <Badge variant="secondary">{alertas.length}</Badge>}
        </CardTitle>
        <Link
          to={PERFIL_ALERTAS_ROUTE[perfil]}
          className="text-xs text-primary inline-flex items-center gap-1 hover:underline"
        >
          Ver todas <ChevronRight className="h-3 w-3" />
        </Link>
      </CardHeader>
      <CardContent className="pt-0">
        {isLoading ? (
          <p className="text-xs text-muted-foreground">Evaluando alertas…</p>
        ) : top.length === 0 ? (
          <p className="text-xs text-muted-foreground">Sin alertas activas para tu perfil.</p>
        ) : (
          <ul className="divide-y">
            {top.map((a) => {
              const s = SEV_STYLE[a.severidad];
              const Icon = s.Icon;
              return (
                <li key={a.id} className="py-2 flex items-start gap-2">
                  <div className={`mt-0.5 rounded p-1 ${s.bg}`}>
                    <Icon className={`h-3.5 w-3.5 ${s.fg}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate">{a.titulo}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {TIPO_LABEL[a.tipo] ?? a.tipo} · {formatFechaCorta(a.fecha_generada)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** Centro de Alertas completo con filtros y acciones. */
export function CentroAlertas({
  perfil,
  lecturaEntidadId,
}: {
  perfil: PerfilUsuario;
  /** ML-01 · "Ver como entidad": solo lectura, perspectiva de esa entidad. */
  lecturaEntidadId?: string;
}) {
  const soloLectura = !!lecturaEntidadId;
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const [estado, setEstado] = useState<AlertaEstado | "todas">("activa");
  const [tipo, setTipo] = useState<AlertaTipo | "todos">("todos");
  const [severidad, setSeveridad] = useState<AlertaSeveridad | "todas" | "rojas">("todas");
  const [vista, setVista] = useState<"bandeja" | "lista">("bandeja");
  // ZOOM-14: filtros por entidad/iniciativa y por rango de fecha de generación.
  const [fEntidad, setFEntidad] = useState<string>("todas");
  const [fDesde, setFDesde] = useState("");
  const [fHasta, setFHasta] = useState("");
  // ZOOM-03: el globito del sidebar enlaza con ?sev=rojas para abrir el centro
  // filtrado a las alertas rojas (crítica + alta). Se lee post-hidratación.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("sev") === "rojas") {
      setSeveridad("rojas");
    }
  }, []);
  const [alcance, setAlcance] = useState<"todas" | "para_mi">("todas");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const { data: alertas = [], isLoading } = useAlertas(perfil, { estado, lecturaEntidadId });

  // Entidad implementadora: la vista queda clavada a su propia entidad. No se le
  // ofrece el selector de entidad ni la opción "todas"; el resto de perfiles
  // (monitoreo) conservan el selector tal cual. La RLS ya restringe a nivel dato.
  const esEntidad = perfil === "entidad_implementadora";
  const entidadEfectiva = lecturaEntidadId
    ? lecturaEntidadId
    : esEntidad
      ? (usuario?.entidad_id ?? "todas")
      : fEntidad;

  const [entidadesMap, setEntidadesMap] = useState<Record<string, string>>({});
  useEffect(() => {
    supabase
      .from("entidades")
      .select("id, nombre")
      .then(({ data }) => {
        const m: Record<string, string> = {};
        (data ?? []).forEach((e: any) => (m[e.id] = e.nombre));
        setEntidadesMap(m);
      });
  }, []);

  const filtered = useMemo(() => {
    return alertas.filter((a) => {
      if (tipo !== "todos" && a.tipo !== tipo) return false;
      if (severidad === "rojas") {
        if (a.severidad !== "critica" && a.severidad !== "alta") return false;
      } else if (severidad !== "todas" && a.severidad !== severidad) return false;
      if (alcance === "para_mi" && a.destinatario_user_id !== usuario?.id) return false;
      // ZOOM-14: entidad + rango de fechas (sobre fecha_generada, comparación por día).
      if (entidadEfectiva !== "todas" && a.entidad_id !== entidadEfectiva) return false;
      const dia = (a.fecha_generada ?? "").slice(0, 10);
      if (fDesde && dia < fDesde) return false;
      if (fHasta && dia > fHasta) return false;
      return true;
    });
  }, [alertas, tipo, severidad, alcance, usuario?.id, entidadEfectiva, fDesde, fHasta]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["alertas"] });

  const onSeguimiento = async (id: string) => {
    const { error } = await marcarSeguimiento(id);
    if (error) {
      console.error(error);
      toast.error("Ocurrió un error al procesar la información.");
    } else {
      toast.success("Marcada en seguimiento");
      refresh();
    }
  };
  const onResolver = async (id: string) => {
    if (!usuario) return;
    const { error } = await resolverAlerta(id, usuario.id);
    if (error) {
      console.error(error);
      toast.error("Ocurrió un error al procesar la información.");
    } else {
      toast.success("Alerta resuelta");
      refresh();
    }
  };
  const onEscalar = async (id: string) => {
    const { error } = await escalarADireccion(id);
    if (error) {
      console.error(error);
      toast.error("Ocurrió un error al procesar la información.");
    } else {
      toast.success("Escalada a Dirección");
      refresh();
    }
  };
  const onPosponer = async (id: string, dias: number) => {
    const hasta = new Date();
    hasta.setDate(hasta.getDate() + dias);
    hasta.setHours(9, 0, 0, 0);
    const { error } = await posponerAlerta(id, hasta);
    if (error) {
      console.error(error);
      toast.error("Ocurrió un error al procesar la información.");
    } else {
      toast.success(`Pospuesta ${dias} día${dias === 1 ? "" : "s"}`);
      refresh();
    }
  };

  const tiposPerfil = TIPOS_POR_PERFIL[perfil];

  // Agrupar por bandeja (fecha objetivo)
  const grupos = useMemo(() => {
    const m = new Map<GrupoBandeja, AlertaRow[]>();
    for (const a of filtered) {
      const g = clasificarBandeja(a);
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(a);
    }
    return m;
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border bg-muted/50 p-0.5">
          <button
            type="button"
            onClick={() => setVista("bandeja")}
            className={`px-2.5 py-1 text-xs rounded ${vista === "bandeja" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >
            <CalendarClock className="h-3.5 w-3.5 inline mr-1" /> Por fecha
          </button>
          <button
            type="button"
            onClick={() => setVista("lista")}
            className={`px-2.5 py-1 text-xs rounded ${vista === "lista" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >
            Lista
          </button>
        </div>
        {/* ML-01: "Para mí" es de quien mira; no aplica en modo lectura. */}
        {!soloLectura && (
        <div className="inline-flex rounded-md border bg-muted/50 p-0.5">
          <button
            type="button"
            onClick={() => setAlcance("todas")}
            className={`px-2.5 py-1 text-xs rounded ${alcance === "todas" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >
            <Inbox className="h-3.5 w-3.5 inline mr-1" /> Todas
          </button>
          <button
            type="button"
            onClick={() => setAlcance("para_mi")}
            className={`px-2.5 py-1 text-xs rounded ${alcance === "para_mi" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
          >
            <User className="h-3.5 w-3.5 inline mr-1" /> Para mí
          </button>
        </div>
        )}
        <Select value={estado} onValueChange={(v) => setEstado(v as AlertaEstado | "todas")}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            <SelectItem value="activa">Activas</SelectItem>
            <SelectItem value="en_seguimiento">En seguimiento</SelectItem>
            <SelectItem value="resuelta">Resueltas</SelectItem>
          </SelectContent>
        </Select>
        <Select value={tipo} onValueChange={(v) => setTipo(v as AlertaTipo | "todos")}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los tipos</SelectItem>
            {tiposPerfil.map((t) => (
              <SelectItem key={t} value={t}>
                {TIPO_LABEL[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={severidad}
          onValueChange={(v) => setSeveridad(v as AlertaSeveridad | "todas" | "rojas")}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Severidad" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas</SelectItem>
            <SelectItem value="rojas">Rojas (crítica + alta)</SelectItem>
            <SelectItem value="critica">Crítica</SelectItem>
            <SelectItem value="alta">Alta</SelectItem>
            <SelectItem value="media">Media</SelectItem>
            <SelectItem value="baja">Baja</SelectItem>
          </SelectContent>
        </Select>
        {/* ZOOM-14: filtro por iniciativa/entidad y por fecha. Oculto para la
            entidad implementadora: su vista queda clavada a su propia entidad. */}
        {!esEntidad && (
          <Select value={fEntidad} onValueChange={setFEntidad}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Entidad / iniciativa" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas las entidades</SelectItem>
              {Object.entries(entidadesMap)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([id, nombre]) => (
                  <SelectItem key={id} value={id}>{nombre}</SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
        <Input
          type="date"
          value={fDesde}
          onChange={(e) => setFDesde(e.target.value)}
          className="w-[150px]"
          title="Desde (fecha de generación)"
        />
        <Input
          type="date"
          value={fHasta}
          onChange={(e) => setFHasta(e.target.value)}
          className="w-[150px]"
          title="Hasta (fecha de generación)"
        />
        <div className="ml-auto text-xs text-muted-foreground">
          {filtered.length} alerta{filtered.length === 1 ? "" : "s"}
        </div>
        {/* ML-01: en modo lectura no se crean alertas ni se cambian preferencias. */}
        {!soloLectura && (
          <>
            <Button size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Nueva alerta
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPrefsOpen(true)}
              title="Preferencias de alertas"
            >
              <Settings className="h-3.5 w-3.5" /> Preferencias
            </Button>
          </>
        )}
        <ExportButton
          kind="excel"
          label="Exportar alertas"
          filename={`alertas_${todayStamp()}`}
          build={() => [
            {
              name: "Alertas",
              columns: [
                { header: "Fecha", key: "fecha", width: 14 },
                { header: "Tipo", key: "tipo", width: 26 },
                { header: "Entidad", key: "entidad", width: 32 },
                { header: "Mecanismo", key: "mec", width: 12 },
                { header: "Severidad", key: "sev", width: 12 },
                { header: "Título", key: "titulo", width: 50 },
                { header: "Estado", key: "estado", width: 16 },
              ],
              rows: filtered.map((a) => ({
                fecha: formatFechaCorta(a.fecha_generada),
                tipo: TIPO_LABEL[a.tipo] ?? a.tipo,
                entidad: a.entidad_id ? (entidadesMap[a.entidad_id] ?? "") : "—",
                mec: a.mecanismo ?? "",
                sev: SEV_STYLE[a.severidad].label,
                titulo: a.titulo,
                estado: ESTADO_LABEL[a.estado],
              })),
            },
          ]}
        />
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Evaluando alertas…</p>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No hay alertas con los filtros seleccionados.
          </CardContent>
        </Card>
      ) : vista === "bandeja" ? (
        <div className="space-y-6">
          {GRUPO_ORDER.filter((g) => (grupos.get(g)?.length ?? 0) > 0).map((g) => {
            const items = grupos.get(g)!;
            const isUrgente = g === "vencidas" || g === "hoy";
            return (
              <section key={g}>
                <div className="flex items-center gap-2 mb-2">
                  <h3 className={`text-sm font-semibold ${isUrgente ? "text-red-700" : ""}`}>
                    {GRUPO_LABEL[g]}
                  </h3>
                  <Badge variant={isUrgente ? "destructive" : "secondary"}>{items.length}</Badge>
                </div>
                <div className="space-y-2">
                  {items.map((a) => (
                    <AlertaCard
                      key={a.id}
                      a={a}
                      entidadesMap={entidadesMap}
                      onSeguimiento={onSeguimiento}
                      onResolver={onResolver}
                      onEscalar={onEscalar}
                      onPosponer={onPosponer}
                      soloLectura={soloLectura}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((a) => (
            <AlertaCard
              key={a.id}
              a={a}
              entidadesMap={entidadesMap}
              onSeguimiento={onSeguimiento}
              onResolver={onResolver}
              onEscalar={onEscalar}
              onPosponer={onPosponer}
              soloLectura={soloLectura}
            />
          ))}
        </div>
      )}

      {!soloLectura && (
      <>
      <NuevaAlertaDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        perfil={perfil}
        onCreated={() => {
          setDialogOpen(false);
          refresh();
        }}
      />

      <PreferenciasAlertasDialog open={prefsOpen} onOpenChange={setPrefsOpen} perfil={perfil} />
      </>
      )}
    </div>
  );
}

function AlertaCard({
  a,
  entidadesMap,
  onSeguimiento,
  onResolver,
  onEscalar,
  onPosponer,
  soloLectura = false,
}: {
  a: AlertaRow;
  entidadesMap: Record<string, string>;
  onSeguimiento: (id: string) => void;
  onResolver: (id: string) => void;
  onEscalar: (id: string) => void;
  onPosponer: (id: string, dias: number) => void;
  /** ML-01: sin acciones (seguimiento, resolver, posponer, escalar). */
  soloLectura?: boolean;
}) {
  const s = SEV_STYLE[a.severidad];
  const Icon = s.Icon;
  return (
    <Card>
      <CardContent className="p-4 flex items-start gap-3">
        <div className={`rounded-md p-2 ${s.bg}`}>
          <Icon className={`h-4 w-4 ${s.fg}`} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Badge variant="outline" className={`${s.bg} ${s.fg} border-transparent`}>
              {s.label}
            </Badge>
            <Badge variant="secondary">{TIPO_LABEL[a.tipo] ?? a.tipo}</Badge>
            {a.mecanismo && <Badge variant="outline">Mec. {a.mecanismo}</Badge>}
            <Badge variant={a.estado === "resuelta" ? "secondary" : "outline"}>
              {ESTADO_LABEL[a.estado]}
            </Badge>
            {a.origen && a.origen !== "sistema" && (
              <Badge variant="outline" className="border-primary/40 text-primary">
                {ORIGEN_LABEL[a.origen]}
              </Badge>
            )}
            {a.fecha_objetivo && (
              <Badge variant="outline" className="gap-1">
                <CalendarClock className="h-3 w-3" /> {formatFechaCorta(diaDeTimestampUTC(a.fecha_objetivo))}
              </Badge>
            )}
            <span className="text-[11px] text-muted-foreground ml-auto">
              {formatFechaCorta(a.fecha_generada)}
            </span>
          </div>
          <div className="text-sm font-medium">{a.titulo}</div>
          {a.descripcion && (
            <div className="text-xs text-muted-foreground mt-1 whitespace-pre-line">
              {a.descripcion}
            </div>
          )}
          {a.entidad_id && entidadesMap[a.entidad_id] && (
            <div className="text-[11px] text-muted-foreground mt-1">
              Entidad: {entidadesMap[a.entidad_id]}
            </div>
          )}
          {a.estado !== "resuelta" && !soloLectura && (
            <div className="flex flex-wrap gap-2 mt-3">
              {a.estado === "activa" && (
                <Button size="sm" variant="outline" onClick={() => onSeguimiento(a.id)}>
                  <Eye className="h-3.5 w-3.5" /> En seguimiento
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => onResolver(a.id)}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Resolver
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onPosponer(a.id, 1)}
                title="Posponer 1 día"
              >
                <Clock className="h-3.5 w-3.5" /> +1d
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onPosponer(a.id, 7)}
                title="Posponer 1 semana"
              >
                <Clock className="h-3.5 w-3.5" /> +7d
              </Button>
              {a.severidad !== "critica" && (
                <Button size="sm" variant="outline" onClick={() => onEscalar(a.id)}>
                  <ArrowUpCircle className="h-3.5 w-3.5" /> Escalar
                </Button>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** Hook ligero para el badge del sidebar (conteo de activas). */
export function useAlertasCount(perfil: PerfilUsuario) {
  return useQuery({
    queryKey: ["alertas-count", perfil],
    queryFn: async () => {
      const mec = mecanismoFiltroPerfil(perfil);
      const tipos = TIPOS_POR_PERFIL[perfil];
      let q = supabase
        .from("alertas")
        .select("id", { count: "exact", head: true })
        .eq("estado", "activa")
        .in("tipo", tipos);
      if (mec) q = q.or(`mecanismo.eq.${mec},mecanismo.is.null`);
      const { count } = await q;
      return count ?? 0;
    },
    refetchInterval: 180_000,
  });
}

// =========================================================================
// Dialog: Nueva alerta (recordatorio personal o alerta dirigida por gestor)
// =========================================================================

function NuevaAlertaDialog({
  open,
  onOpenChange,
  perfil,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  perfil: PerfilUsuario;
  onCreated: () => void;
}) {
  const { usuario } = useAuth();
  const esGestor = puedeCrearAlertaDirigida(perfil);
  const [modo, setModo] = useState<"personal" | "dirigida">(esGestor ? "dirigida" : "personal");
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [severidad, setSeveridad] = useState<AlertaSeveridad>("media");
  const [fechaObjetivo, setFechaObjetivo] = useState("");
  const [destinatario, setDestinatario] = useState<string>("");
  const [tipoDirigida, setTipoDirigida] = useState<AlertaTipo>("observacion_reporte");
  const [saving, setSaving] = useState(false);

  const { data: usuarios = [] } = useQuery({
    queryKey: ["usuarios-asignables"],
    queryFn: () => listarUsuariosAsignables(),
    enabled: open && esGestor && modo === "dirigida",
  });

  useEffect(() => {
    if (open) {
      setTitulo("");
      setDescripcion("");
      setSeveridad("media");
      setFechaObjetivo("");
      setDestinatario("");
      setTipoDirigida("observacion_reporte");
      setModo(esGestor ? "dirigida" : "personal");
    }
  }, [open, esGestor]);

  const handleSubmit = async () => {
    if (!usuario) return;
    if (!titulo.trim()) {
      toast.error("El título es obligatorio");
      return;
    }
    setSaving(true);
    try {
      if (modo === "personal") {
        const { error } = await crearRecordatorioPersonal({
          user_id: usuario.id,
          entidad_id: usuario.entidad_id,
          titulo: titulo.trim(),
          descripcion: descripcion.trim(),
          severidad,
          fecha_objetivo: fechaObjetivo || null,
        });
        if (error) throw error;
        toast.success("Recordatorio personal creado");
      } else {
        if (!destinatario) {
          toast.error("Selecciona un destinatario");
          setSaving(false);
          return;
        }
        const dest = usuarios.find((u) => u.id === destinatario);
        const { error } = await crearAlertaDirigida({
          creada_por: usuario.id,
          destinatario_user_id: destinatario,
          entidad_id: dest?.entidad_id ?? null,
          tipo: tipoDirigida,
          severidad,
          mecanismo: mecanismoFiltroPerfil(perfil),
          titulo: titulo.trim(),
          descripcion: descripcion.trim(),
          fecha_objetivo: fechaObjetivo || null,
        });
        if (error) throw error;
        toast.success("Alerta dirigida creada");
      }
      onCreated();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nueva alerta</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {esGestor && (
            <div className="inline-flex rounded-md border bg-muted/50 p-0.5">
              <button
                type="button"
                onClick={() => setModo("dirigida")}
                className={`px-3 py-1 text-xs rounded ${modo === "dirigida" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
              >
                Dirigida a otro usuario
              </button>
              <button
                type="button"
                onClick={() => setModo("personal")}
                className={`px-3 py-1 text-xs rounded ${modo === "personal" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
              >
                Recordatorio personal
              </button>
            </div>
          )}

          {modo === "dirigida" && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">Destinatario</Label>
                <Select value={destinatario} onValueChange={setDestinatario}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona un usuario" />
                  </SelectTrigger>
                  <SelectContent>
                    {usuarios
                      .filter((u) => u.id !== usuario?.id)
                      .map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.nombre} <span className="text-muted-foreground">· {u.perfil}</span>
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tipo</Label>
                <Select
                  value={tipoDirigida}
                  onValueChange={(v) => setTipoDirigida(v as AlertaTipo)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TIPO_LABEL) as AlertaTipo[]).map((t) => (
                      <SelectItem key={t} value={t}>
                        {TIPO_LABEL[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          <div className="space-y-1">
            <Label className="text-xs">Título</Label>
            <Input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Resumen breve"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Descripción</Label>
            <Textarea
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              rows={3}
              placeholder="Contexto, acción esperada…"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Severidad</Label>
              <Select value={severidad} onValueChange={(v) => setSeveridad(v as AlertaSeveridad)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="critica">Crítica</SelectItem>
                  <SelectItem value="alta">Alta</SelectItem>
                  <SelectItem value="media">Media</SelectItem>
                  <SelectItem value="baja">Baja</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Fecha objetivo</Label>
              <Input
                type="date"
                value={fechaObjetivo}
                onChange={(e) => setFechaObjetivo(e.target.value)}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? "Guardando…" : "Crear alerta"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// =========================================================================
// Dialog: Preferencias de alerta (silencio, canal, anticipación) por tipo
// =========================================================================

function PreferenciasAlertasDialog({
  open,
  onOpenChange,
  perfil,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  perfil: PerfilUsuario;
}) {
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const userId = usuario?.id;
  const tipos = TIPOS_POR_PERFIL[perfil];

  const { data: prefs = [], isLoading } = useQuery({
    queryKey: ["alerta-preferencias", userId],
    queryFn: () => listarPreferenciasUsuario(userId!),
    enabled: !!userId && open,
  });

  // estado local editable, indexado por tipo
  type Draft = {
    silenciar: boolean;
    silenciada_hasta: string; // yyyy-mm-dd o ""
    silencio_motivo: string;
    canal: PreferenciaCanal;
    anticipacion_dias: string; // input number como string
  };
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const init: Record<string, Draft> = {};
    for (const t of tipos) {
      const p = prefs.find((x) => x.tipo === t);
      init[t] = {
        silenciar: !!(p?.silenciada_hasta && new Date(p.silenciada_hasta).getTime() > Date.now()),
        // timestamptz guardado como fin del día en Lima: el día se lee en Lima.
        // `.slice(0, 10)` recortaba el día UTC (04:59Z del día siguiente).
        silenciada_hasta: fechaLimaDeTimestamp(p?.silenciada_hasta),
        silencio_motivo: p?.silencio_motivo ?? "",
        canal: (p?.canal as PreferenciaCanal) ?? "in_app",
        anticipacion_dias: p?.anticipacion_dias != null ? String(p.anticipacion_dias) : "",
      };
    }
    setDraft(init);
  }, [open, prefs, tipos]);

  const update = (tipo: AlertaTipo, patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, [tipo]: { ...d[tipo], ...patch } }));
  };

  const onGuardar = async (tipo: AlertaTipo) => {
    if (!userId) return;
    const d = draft[tipo];
    if (!d) return;
    setSaving(tipo);
    try {
      const silenciada_hasta =
        d.silenciar && d.silenciada_hasta
          ? finDeDiaLima(d.silenciada_hasta)
          : null;
      const { error } = await upsertPreferencia({
        user_id: userId,
        tipo,
        silenciada_hasta,
        silencio_motivo: d.silenciar ? d.silencio_motivo.trim() || null : null,
        canal: d.canal,
        anticipacion_dias: d.anticipacion_dias ? Number(d.anticipacion_dias) : null,
      });
      if (error) throw error;
      toast.success(`Preferencia guardada: ${TIPO_LABEL[tipo]}`);
      queryClient.invalidateQueries({ queryKey: ["alerta-preferencias", userId] });
      queryClient.invalidateQueries({ queryKey: ["alertas"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(null);
    }
  };

  const onReset = async (tipo: AlertaTipo) => {
    if (!userId) return;
    setSaving(tipo);
    try {
      const { error } = await eliminarPreferencia(userId, tipo);
      if (error) throw error;
      toast.success(`Preferencia restablecida: ${TIPO_LABEL[tipo]}`);
      queryClient.invalidateQueries({ queryKey: ["alerta-preferencias", userId] });
      queryClient.invalidateQueries({ queryKey: ["alertas"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-4 w-4" /> Preferencias de alertas
          </DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Silencia tipos de alerta hasta una fecha o ajusta cuántos días antes quieres ser avisado.
          Las notificaciones se muestran únicamente dentro de la app (no se envían correos
          electrónicos).
        </p>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando preferencias…</p>
        ) : (
          <div className="space-y-3">
            {tipos.map((t) => {
              const d = draft[t];
              if (!d) return null;
              return (
                <Card key={t}>
                  <CardContent className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium">{TIPO_LABEL[t]}</div>
                      {d.silenciar && (
                        <Badge
                          variant="outline"
                          className="gap-1 text-amber-700 border-amber-300 bg-amber-50"
                        >
                          <BellOff className="h-3 w-3" /> Silenciada
                        </Badge>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Silenciar hasta</Label>
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={d.silenciar}
                            onChange={(e) => update(t, { silenciar: e.target.checked })}
                            className="h-3.5 w-3.5"
                          />
                          <Input
                            type="date"
                            value={d.silenciada_hasta}
                            onChange={(e) =>
                              update(t, {
                                silenciada_hasta: e.target.value,
                                silenciar: !!e.target.value,
                              })
                            }
                            className="h-8"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Motivo del silencio (opcional)</Label>
                        <Input
                          value={d.silencio_motivo}
                          onChange={(e) => update(t, { silencio_motivo: e.target.value })}
                          placeholder="Vacaciones, en revisión…"
                          disabled={!d.silenciar}
                          className="h-8"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Anticipación (días)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={d.anticipacion_dias}
                          onChange={(e) => update(t, { anticipacion_dias: e.target.value })}
                          placeholder="Por defecto"
                          className="h-8"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onReset(t)}
                        disabled={saving === t}
                      >
                        Restablecer
                      </Button>
                      <Button size="sm" onClick={() => onGuardar(t)} disabled={saving === t}>
                        {saving === t ? "Guardando…" : "Guardar"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
