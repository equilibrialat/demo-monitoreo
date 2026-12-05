import { useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Copy,
  Loader2,
  Lock,
  Plus,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { FechaDmaInput } from "@/components/fecha-dma-input";
import { useAuth } from "@/lib/auth-context";
import {
  fechaLimaDeTimestamp,
  finDeDiaLima,
  formatFechaHora,
  formatFechaNumerica,
  hoyLima,
} from "@/lib/fecha";
import {
  cerrarEncuesta,
  crearEncuesta,
  duplicarEncuesta,
  eliminarBorrador,
  ESTADO_ENCUESTA_LABEL,
  fetchDestinatariasExplicitas,
  fetchEncuesta,
  fetchEncuestas,
  fetchEntidadesOpciones,
  fetchPreguntas,
  fetchReporte,
  guardarBorrador,
  mecanismoLabel,
  mensajeError,
  publicarEncuesta,
  type Encuesta,
  type EncuestaEstado,
  type EncuestaTipoPregunta,
  type Mecanismo,
  type PreguntaInput,
} from "@/lib/encuestas";

// ─────────────────────────────────────────────────────────────────────────────
// Admin · Encuestas: lista y editor. En borrador se edita todo con
// insert/update/delete directo (RLS is_admin()); publicada o cerrada queda en
// solo lectura (candado de BD). Publicar, cerrar y duplicar son RPC.
// Contrato: docs/CONTRATO_BD_encuesta.md.
// ─────────────────────────────────────────────────────────────────────────────

const AVISO_PUBLICADA = "Publicada: no se puede editar, duplíquela.";

/** Inicio de día en Lima, como timestamptz. */
function inicioDeDiaLima(dia: string): string {
  return `${dia}T00:00:00-05:00`;
}

export function EstadoBadge({ estado }: { estado: EncuestaEstado }) {
  const cls =
    estado === "publicada"
      ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200"
      : estado === "cerrada"
        ? "border-border bg-muted text-muted-foreground"
        : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100";
  return (
    <Badge variant="outline" className={cls}>
      {ESTADO_ENCUESTA_LABEL[estado]}
    </Badge>
  );
}

function fechasTexto(e: Pick<Encuesta, "fecha_inicio" | "fecha_cierre">): string {
  const ini = e.fecha_inicio ? formatFechaNumerica(e.fecha_inicio) : "Al publicar";
  const fin = e.fecha_cierre ? formatFechaNumerica(e.fecha_cierre) : "sin cierre";
  return `${ini} → ${fin}`;
}

// ── Lista ───────────────────────────────────────────────────────────────────

export function ListaEncuestas() {
  const navigate = useNavigate();
  const encuestasQ = useQuery({ queryKey: ["encuestas"], queryFn: fetchEncuestas });
  const encuestas = encuestasQ.data ?? [];

  // Respondidas / destinatarias las calcula la BD (fn_encuesta_reporte, al
  // momento y sin entidades demo), una consulta por encuesta.
  const conteosQ = useQueries({
    queries: encuestas.map((e) => ({
      queryKey: ["encuesta-avance", e.id],
      queryFn: async () => {
        const filas = await fetchReporte(e.id, new Date().toISOString());
        return {
          destinatarias: filas.length,
          respondidas: filas.filter((f) => f.estado_respuesta === "respondida").length,
        };
      },
    })),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Encuestas</h1>
          <p className="text-sm text-muted-foreground">
            Encuestas a las entidades implementadoras. Al publicarse aparecen como ventana al entrar
            a la plataforma; basta una respuesta por entidad.
          </p>
        </div>
        <Button
          onClick={() => navigate({ to: "/dashboard/admin/encuestas", search: { id: "nueva" } })}
        >
          <Plus className="h-4 w-4" /> Nueva encuesta
        </Button>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2 text-left">Título</th>
                <th className="p-2 text-left">Estado</th>
                <th className="p-2 text-left">Mecanismo</th>
                <th className="p-2 text-left">Tipo</th>
                <th className="p-2 text-right">Respondidas / destinatarias</th>
                <th className="p-2 text-left">Vigencia</th>
                <th className="p-2 text-left">Publicada · cerrada</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {encuestasQ.isLoading && (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-muted-foreground">
                    Cargando…
                  </td>
                </tr>
              )}
              {encuestasQ.error && (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-destructive">
                    No se pudo cargar: {mensajeError(encuestasQ.error)}
                  </td>
                </tr>
              )}
              {!encuestasQ.isLoading && !encuestasQ.error && encuestas.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-4 text-center text-muted-foreground">
                    Todavía no hay encuestas.
                  </td>
                </tr>
              )}
              {encuestas.map((e, i) => {
                const c = conteosQ[i];
                return (
                  <tr key={e.id} className="border-t align-top">
                    <td className="p-2">
                      <Link
                        to="/dashboard/admin/encuestas"
                        search={{ id: e.id }}
                        className="font-medium hover:underline"
                      >
                        {e.titulo}
                      </Link>
                    </td>
                    <td className="p-2">
                      <EstadoBadge estado={e.estado} />
                    </td>
                    <td className="p-2">{mecanismoLabel(e.mecanismo)}</td>
                    <td className="p-2">{e.obligatoria ? "Obligatoria" : "Informativa"}</td>
                    <td className="p-2 text-right tabular-nums">
                      {c?.isLoading
                        ? "…"
                        : c?.data
                          ? `${c.data.respondidas} / ${c.data.destinatarias}`
                          : "—"}
                    </td>
                    <td className="p-2 whitespace-nowrap">{fechasTexto(e)}</td>
                    <td className="p-2 whitespace-nowrap text-xs">
                      <div>{e.publicada_at ? formatFechaHora(e.publicada_at) : "—"}</div>
                      {e.cerrada_at && (
                        <div className="text-muted-foreground">{formatFechaHora(e.cerrada_at)}</div>
                      )}
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">
                      {e.estado !== "borrador" && (
                        <Button asChild variant="outline" size="sm">
                          <Link
                            to="/dashboard/admin/encuestas"
                            search={{ id: e.id, vista: "reporte" }}
                          >
                            <BarChart3 className="h-3.5 w-3.5" /> Reporte
                          </Link>
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Editor ──────────────────────────────────────────────────────────────────

type OpcionDraft = { texto: string; comentario: boolean };
type PreguntaDraft = {
  key: string;
  texto: string;
  tipo: EncuestaTipoPregunta;
  opciones: OpcionDraft[];
  obligatoria: boolean;
};

type Borrador = {
  titulo: string;
  mensaje: string;
  obligatoria: boolean;
  mecanismo: Mecanismo | null;
  inicio: string; // 'YYYY-MM-DD' o ""
  cierre: string; // 'YYYY-MM-DD' o ""
  entidades: string[];
  preguntas: PreguntaDraft[];
};

let contador = 0;
const nuevaKey = () => `p${++contador}`;

function preguntaVacia(): PreguntaDraft {
  return {
    key: nuevaKey(),
    texto: "",
    tipo: "opcion_unica",
    opciones: [
      { texto: "Sí", comentario: false },
      { texto: "No", comentario: false },
    ],
    obligatoria: true,
  };
}

const BORRADOR_VACIO: Borrador = {
  titulo: "",
  mensaje: "",
  obligatoria: true,
  mecanismo: null,
  inicio: "",
  cierre: "",
  entidades: [],
  preguntas: [],
};

function validar(b: Borrador): string[] {
  const errores: string[] = [];
  if (!b.titulo.trim()) errores.push("Falta el título.");
  if (b.inicio && b.cierre && b.cierre < b.inicio)
    errores.push("La fecha de cierre no puede ser anterior a la de inicio.");
  b.preguntas.forEach((p, i) => {
    const n = i + 1;
    if (!p.texto.trim()) errores.push(`Pregunta ${n}: falta el texto.`);
    if (p.tipo === "opcion_unica") {
      const ops = p.opciones.map((o) => o.texto.trim());
      if (ops.some((o) => !o)) errores.push(`Pregunta ${n}: hay una opción vacía.`);
      if (ops.filter(Boolean).length < 2)
        errores.push(`Pregunta ${n}: una pregunta de opción única necesita al menos 2 opciones.`);
      if (new Set(ops).size !== ops.length) errores.push(`Pregunta ${n}: hay opciones repetidas.`);
    }
  });
  return errores;
}

function aInput(p: PreguntaDraft): PreguntaInput {
  const ops = p.opciones.map((o) => ({ ...o, texto: o.texto.trim() }));
  return {
    texto: p.texto.trim(),
    tipo: p.tipo,
    opciones: ops.map((o) => o.texto),
    opciones_con_comentario: ops.filter((o) => o.comentario).map((o) => o.texto),
    obligatoria: p.obligatoria,
  };
}

export function EditorEncuesta({ id }: { id: string }) {
  const nueva = id === "nueva";
  // Si una encuesta nueva se creó pero falló el resto del guardado, el
  // reintento reusa esa fila en vez de crear otra.
  const creadaId = useRef<string | null>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { session } = useAuth();

  const encuestaQ = useQuery({
    queryKey: ["encuesta", id],
    enabled: !nueva,
    queryFn: () => fetchEncuesta(id),
  });
  const preguntasQ = useQuery({
    queryKey: ["encuesta-preguntas", id],
    enabled: !nueva,
    queryFn: () => fetchPreguntas(id),
  });
  const destQ = useQuery({
    queryKey: ["encuesta-destinatarias", id],
    enabled: !nueva,
    queryFn: () => fetchDestinatariasExplicitas(id),
  });
  const entidadesQ = useQuery({
    queryKey: ["entidades-opciones"],
    queryFn: fetchEntidadesOpciones,
  });

  const encuesta = encuestaQ.data ?? null;
  const estado: EncuestaEstado = encuesta?.estado ?? "borrador";
  const soloLectura = estado !== "borrador";

  const [b, setB] = useState<Borrador | null>(nueva ? BORRADOR_VACIO : null);
  useEffect(() => {
    if (nueva || b || !encuesta || !preguntasQ.data || !destQ.data) return;
    setB({
      titulo: encuesta.titulo,
      mensaje: encuesta.mensaje ?? "",
      obligatoria: encuesta.obligatoria,
      mecanismo: encuesta.mecanismo,
      inicio: fechaLimaDeTimestamp(encuesta.fecha_inicio),
      cierre: fechaLimaDeTimestamp(encuesta.fecha_cierre),
      entidades: destQ.data,
      preguntas: preguntasQ.data.map((p) => ({
        key: nuevaKey(),
        texto: p.texto,
        tipo: p.tipo,
        opciones: (p.opciones ?? []).map((o) => ({
          texto: o,
          comentario: (p.opciones_con_comentario ?? []).includes(o),
        })),
        obligatoria: p.obligatoria,
      })),
    });
  }, [nueva, b, encuesta, preguntasQ.data, destQ.data]);

  const [fechaInvalida, setFechaInvalida] = useState({ inicio: false, cierre: false });
  const [ocupado, setOcupado] = useState<
    null | "guardar" | "publicar" | "cerrar" | "duplicar" | "eliminar"
  >(null);
  const [confirmar, setConfirmar] = useState<null | "publicar" | "cerrar" | "eliminar">(null);
  // Para confirmar la publicación: el borrador ya guardado y a cuántas
  // entidades va según la BD (fn_encuesta_reporte; reales y de prueba).
  const [destino, setDestino] = useState<{ encId: string; reales: number; prueba: number } | null>(
    null,
  );

  const errores = useMemo(() => (b ? validar(b) : []), [b]);
  const hayFechaInvalida = fechaInvalida.inicio || fechaInvalida.cierre;

  const entidadesMec = useMemo(
    () => (entidadesQ.data ?? []).filter((e) => !b?.mecanismo || e.mecanismo === b.mecanismo),
    [entidadesQ.data, b?.mecanismo],
  );

  const invalidar = (nuevoId?: string) => {
    void qc.invalidateQueries({ queryKey: ["encuestas"] });
    void qc.invalidateQueries({ queryKey: ["encuesta-avance"] });
    void qc.invalidateQueries({ queryKey: ["encuesta", nuevoId ?? id] });
    void qc.invalidateQueries({ queryKey: ["encuesta-preguntas", nuevoId ?? id] });
    void qc.invalidateQueries({ queryKey: ["encuesta-destinatarias", nuevoId ?? id] });
  };

  /** Guarda y devuelve el id (crea la fila si es nueva). */
  const guardar = async (): Promise<string> => {
    if (!b) throw new Error("Nada que guardar.");
    const cab = {
      titulo: b.titulo.trim(),
      mensaje: b.mensaje.trim() || null,
      obligatoria: b.obligatoria,
      mecanismo: b.mecanismo,
      fecha_inicio: b.inicio ? inicioDeDiaLima(b.inicio) : null,
      fecha_cierre: b.cierre ? finDeDiaLima(b.cierre) : null,
    };
    let encId = id;
    if (nueva) {
      creadaId.current ??= await crearEncuesta(cab, session?.user.id ?? null);
      encId = creadaId.current;
    }
    // Las destinatarias explícitas siempre del mecanismo elegido.
    const ids = new Set(entidadesMec.map((e) => e.id));
    await guardarBorrador(
      encId,
      cab,
      b.preguntas.map(aInput),
      b.entidades.filter((e) => ids.has(e)),
    );
    invalidar(encId);
    return encId;
  };

  const accion = async (tipo: "guardar" | "publicar" | "cerrar" | "duplicar" | "eliminar") => {
    setOcupado(tipo);
    try {
      if (tipo === "guardar") {
        const encId = await guardar();
        toast.success("Borrador guardado");
        if (nueva) navigate({ to: "/dashboard/admin/encuestas", search: { id: encId } });
      } else if (tipo === "publicar") {
        const encId = destino?.encId ?? (await guardar());
        setDestino(null);
        await publicarEncuesta(encId);
        invalidar(encId);
        toast.success("Encuesta publicada");
        if (nueva) navigate({ to: "/dashboard/admin/encuestas", search: { id: encId } });
      } else if (tipo === "cerrar") {
        await cerrarEncuesta(id);
        invalidar();
        toast.success("Encuesta cerrada");
      } else if (tipo === "duplicar") {
        const nuevoId = await duplicarEncuesta(id);
        void qc.invalidateQueries({ queryKey: ["encuestas"] });
        toast.success("Encuesta duplicada: queda en borrador");
        navigate({ to: "/dashboard/admin/encuestas", search: { id: nuevoId } });
      } else if (tipo === "eliminar") {
        await eliminarBorrador(id);
        void qc.invalidateQueries({ queryKey: ["encuestas"] });
        toast.success("Borrador eliminado");
        navigate({ to: "/dashboard/admin/encuestas", search: {} });
      }
    } catch (e) {
      toast.error(mensajeError(e));
    } finally {
      setOcupado(null);
    }
  };

  if (!nueva && (encuestaQ.isLoading || preguntasQ.isLoading || destQ.isLoading)) {
    return <p className="p-6 text-sm text-muted-foreground">Cargando…</p>;
  }
  const errorCarga = encuestaQ.error ?? preguntasQ.error ?? destQ.error;
  if (errorCarga) {
    return (
      <p className="p-6 text-sm text-destructive">No se pudo cargar: {mensajeError(errorCarga)}</p>
    );
  }
  if (!nueva && !encuesta) {
    return <p className="p-6 text-sm text-muted-foreground">La encuesta no existe.</p>;
  }
  if (!b) return <p className="p-6 text-sm text-muted-foreground">Cargando…</p>;

  const upd = (patch: Partial<Borrador>) => setB((x) => (x ? { ...x, ...patch } : x));
  const updP = (key: string, patch: Partial<PreguntaDraft>) =>
    upd({ preguntas: b.preguntas.map((p) => (p.key === key ? { ...p, ...patch } : p)) });
  const mover = (i: number, d: -1 | 1) => {
    const ps = [...b.preguntas];
    const j = i + d;
    if (j < 0 || j >= ps.length) return;
    [ps[i], ps[j]] = [ps[j], ps[i]];
    upd({ preguntas: ps });
  };

  /** Guarda el borrador y cuenta las destinatarias antes de abrir la
   *  confirmación: el número sale de la BD con lo que se va a publicar. */
  const prepararPublicar = async () => {
    setOcupado("publicar");
    try {
      const encId = await guardar();
      const ahora = new Date().toISOString();
      const [reales, todas] = await Promise.all([
        fetchReporte(encId, ahora, false),
        fetchReporte(encId, ahora, true),
      ]);
      setDestino({ encId, reales: reales.length, prueba: todas.length - reales.length });
      setConfirmar("publicar");
    } catch (e) {
      toast.error(mensajeError(e));
    } finally {
      setOcupado(null);
    }
  };

  const sinInicio = !b.inicio || b.inicio <= hoyLima();

  const bloqueado = soloLectura || !!ocupado;
  const puedeGuardar = !soloLectura && errores.length === 0 && !hayFechaInvalida;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link
            to="/dashboard/admin/encuestas"
            search={{}}
            className="text-xs text-muted-foreground hover:underline"
          >
            ← Encuestas
          </Link>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
            {nueva ? "Nueva encuesta" : b.titulo || "Encuesta"} <EstadoBadge estado={estado} />
          </h1>
          {encuesta?.origen_id && (
            <p className="text-xs text-muted-foreground">
              Duplicada de{" "}
              <Link
                to="/dashboard/admin/encuestas"
                search={{ id: encuesta.origen_id }}
                className="underline"
              >
                otra encuesta
              </Link>
              .
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!nueva && estado !== "borrador" && (
            <Button asChild variant="outline">
              <Link to="/dashboard/admin/encuestas" search={{ id, vista: "reporte" }}>
                <BarChart3 className="h-4 w-4" /> Reporte
              </Link>
            </Button>
          )}
          {!nueva && (
            <Button variant="outline" onClick={() => accion("duplicar")} disabled={!!ocupado}>
              {ocupado === "duplicar" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              Duplicar
            </Button>
          )}
          {estado === "publicada" && (
            <Button variant="outline" onClick={() => setConfirmar("cerrar")} disabled={!!ocupado}>
              <XCircle className="h-4 w-4" /> Cerrar
            </Button>
          )}
          {!soloLectura && !nueva && (
            <Button variant="outline" onClick={() => setConfirmar("eliminar")} disabled={!!ocupado}>
              <Trash2 className="h-4 w-4" /> Eliminar borrador
            </Button>
          )}
          {!soloLectura && (
            <>
              <Button
                variant="outline"
                onClick={() => accion("guardar")}
                disabled={!puedeGuardar || !!ocupado}
              >
                {ocupado === "guardar" && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar borrador
              </Button>
              <Button
                onClick={() => void prepararPublicar()}
                disabled={!puedeGuardar || b.preguntas.length === 0 || !!ocupado}
              >
                {ocupado === "publicar" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Publicar
              </Button>
            </>
          )}
        </div>
      </div>

      {soloLectura && (
        <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          <Lock className="h-4 w-4" /> {AVISO_PUBLICADA}
        </div>
      )}
      {!soloLectura && errores.length > 0 && (
        <ul className="list-disc space-y-0.5 rounded-md border border-destructive/40 bg-destructive/5 py-2 pl-8 pr-3 text-sm text-destructive">
          {errores.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Encuesta</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="enc-titulo">Título</Label>
            <Input
              id="enc-titulo"
              value={b.titulo}
              onChange={(e) => upd({ titulo: e.target.value })}
              disabled={bloqueado}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="enc-mensaje">Mensaje de entrada</Label>
            <Textarea
              id="enc-mensaje"
              value={b.mensaje}
              onChange={(e) => upd({ mensaje: e.target.value })}
              disabled={bloqueado}
              rows={3}
              placeholder="Texto que la entidad ve arriba de las preguntas"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label>Tipo</Label>
              <Select
                value={b.obligatoria ? "obligatoria" : "informativa"}
                onValueChange={(v) => upd({ obligatoria: v === "obligatoria" })}
                disabled={bloqueado}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="obligatoria">Obligatoria (bloquea hasta responder)</SelectItem>
                  <SelectItem value="informativa">Informativa (se puede cerrar)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Mecanismo</Label>
              <Select
                value={b.mecanismo ?? "ambos"}
                onValueChange={(v) => {
                  const mec = v === "ambos" ? null : (v as Mecanismo);
                  const permitidas = new Set(
                    (entidadesQ.data ?? [])
                      .filter((e) => !mec || e.mecanismo === mec)
                      .map((e) => e.id),
                  );
                  upd({ mecanismo: mec, entidades: b.entidades.filter((e) => permitidas.has(e)) });
                }}
                disabled={bloqueado}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ambos">Ambos</SelectItem>
                  <SelectItem value="A">Mec A</SelectItem>
                  <SelectItem value="B">Mec B</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="enc-inicio">Inicio (dd/mm/aaaa)</Label>
              {bloqueado ? (
                <p className="py-2 text-sm">
                  {encuesta?.fecha_inicio
                    ? formatFechaNumerica(encuesta.fecha_inicio)
                    : "Al publicar"}
                </p>
              ) : (
                <FechaDmaInput
                  id="enc-inicio"
                  value={b.inicio}
                  onChange={(v) => upd({ inicio: v })}
                  onInvalidoChange={(inv) => setFechaInvalida((f) => ({ ...f, inicio: inv }))}
                />
              )}
              {!bloqueado && (
                <p className="text-xs text-muted-foreground">Vacío: desde que se publica.</p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="enc-cierre">Cierre (dd/mm/aaaa)</Label>
              {bloqueado ? (
                <p className="py-2 text-sm">
                  {encuesta?.fecha_cierre
                    ? formatFechaNumerica(encuesta.fecha_cierre)
                    : "Sin cierre"}
                </p>
              ) : (
                <FechaDmaInput
                  id="enc-cierre"
                  value={b.cierre}
                  onChange={(v) => upd({ cierre: v })}
                  onInvalidoChange={(inv) => setFechaInvalida((f) => ({ ...f, cierre: inv }))}
                />
              )}
              {!bloqueado && (
                <p className="text-xs text-muted-foreground">
                  Vacío: sin cierre automático. Cierra al final del día.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Entidades específicas (opcional)</Label>
            <p className="text-xs text-muted-foreground">
              {b.entidades.length === 0
                ? `Sin selección: va a todas las entidades de ${b.mecanismo ? `Mec ${b.mecanismo}` : "ambos mecanismos"}.`
                : `Va solo a ${b.entidades.length} entidad${b.entidades.length === 1 ? "" : "es"}.`}
            </p>
            {entidadesQ.isLoading ? (
              <p className="text-sm text-muted-foreground">Cargando entidades…</p>
            ) : (
              <div className="grid max-h-56 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2 lg:grid-cols-3">
                {entidadesMec.map((e) => {
                  const marcada = b.entidades.includes(e.id);
                  return (
                    <label key={e.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={marcada}
                        disabled={bloqueado}
                        onCheckedChange={(c) =>
                          upd({
                            entidades: c
                              ? [...b.entidades, e.id]
                              : b.entidades.filter((x) => x !== e.id),
                          })
                        }
                      />
                      <span className="truncate">{e.nombre}</span>
                      <Badge variant="outline" className="ml-auto shrink-0">
                        {e.mecanismo}
                      </Badge>
                      {e.is_demo && (
                        <Badge variant="outline" className="shrink-0 text-muted-foreground">
                          demo
                        </Badge>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-base">Preguntas</CardTitle>
          {!bloqueado && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => upd({ preguntas: [...b.preguntas, preguntaVacia()] })}
            >
              <Plus className="h-3.5 w-3.5" /> Agregar pregunta
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {b.preguntas.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Sin preguntas. Una encuesta necesita al menos una para publicarse.
            </p>
          )}
          {b.preguntas.map((p, i) => (
            <EditorPregunta
              key={p.key}
              n={i + 1}
              p={p}
              total={b.preguntas.length}
              bloqueado={bloqueado}
              onCambio={(patch) => updP(p.key, patch)}
              onSubir={() => mover(i, -1)}
              onBajar={() => mover(i, 1)}
              onQuitar={() => upd({ preguntas: b.preguntas.filter((x) => x.key !== p.key) })}
            />
          ))}
        </CardContent>
      </Card>

      <AlertDialog
        open={!!confirmar}
        onOpenChange={(o) => {
          if (!o) {
            setConfirmar(null);
            setDestino(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmar === "publicar"
                ? "¿Publicar la encuesta?"
                : confirmar === "cerrar"
                  ? "¿Cerrar la encuesta?"
                  : "¿Eliminar el borrador?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmar === "publicar"
                ? `Una vez publicada no se podrá editar. Las entidades destinatarias la verán al entrar${b.obligatoria ? ", sin poder seguir hasta responder" : ""}.`
                : confirmar === "cerrar"
                  ? "Las entidades que no respondieron dejan de verla. Una encuesta cerrada no se reabre."
                  : "Se borran el borrador, sus preguntas y sus destinatarias."}
            </AlertDialogDescription>
            {confirmar === "publicar" && destino && (
              <div className="space-y-2 text-sm">
                <p>
                  Va dirigida a{" "}
                  <strong>
                    {destino.reales} entidad{destino.reales === 1 ? "" : "es"}
                  </strong>
                  {destino.prueba > 0 && ` (y ${destino.prueba} de prueba)`}.
                </p>
                {destino.reales + destino.prueba === 0 && (
                  <p className="text-destructive">
                    No hay ninguna entidad destinataria: revise el mecanismo y las entidades.
                  </p>
                )}
                {sinInicio && (
                  <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                    {b.inicio ? "La fecha de inicio ya llegó: " : "No tiene fecha de inicio: "}
                    el modal les aparecerá de inmediato, la próxima vez que entren o naveguen.
                  </p>
                )}
              </div>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const c = confirmar;
                setConfirmar(null);
                if (c) void accion(c);
              }}
            >
              {confirmar === "publicar"
                ? "Publicar"
                : confirmar === "cerrar"
                  ? "Cerrar encuesta"
                  : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EditorPregunta({
  n,
  p,
  total,
  bloqueado,
  onCambio,
  onSubir,
  onBajar,
  onQuitar,
}: {
  n: number;
  p: PreguntaDraft;
  total: number;
  bloqueado: boolean;
  onCambio: (patch: Partial<PreguntaDraft>) => void;
  onSubir: () => void;
  onBajar: () => void;
  onQuitar: () => void;
}) {
  const setOp = (i: number, patch: Partial<OpcionDraft>) =>
    onCambio({ opciones: p.opciones.map((o, j) => (j === i ? { ...o, ...patch } : o)) });

  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="flex items-start gap-2">
        <span className="pt-2 text-sm font-semibold tabular-nums">{n}.</span>
        <Textarea
          value={p.texto}
          onChange={(e) => onCambio({ texto: e.target.value })}
          disabled={bloqueado}
          rows={2}
          placeholder="Texto de la pregunta"
          aria-label={`Texto de la pregunta ${n}`}
        />
        {!bloqueado && (
          <div className="flex shrink-0 flex-col gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={onSubir}
              disabled={n === 1}
              aria-label="Subir"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onBajar}
              disabled={n === total}
              aria-label="Bajar"
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onQuitar} aria-label="Quitar pregunta">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 pl-5">
        <div className="flex items-center gap-2">
          <Label className="text-xs">Tipo</Label>
          <Select
            value={p.tipo}
            onValueChange={(v) => onCambio({ tipo: v as EncuestaTipoPregunta })}
            disabled={bloqueado}
          >
            <SelectTrigger className="h-8 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="opcion_unica">Opción única</SelectItem>
              <SelectItem value="texto">Texto libre</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <Switch
            checked={p.obligatoria}
            onCheckedChange={(c) => onCambio({ obligatoria: c })}
            disabled={bloqueado}
          />
          Obligatoria
        </label>
      </div>

      {p.tipo === "opcion_unica" && (
        <div className="space-y-1.5 pl-5">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
            <span>Opciones</span>
            <span>Exige comentario</span>
            <span />
            {p.opciones.map((o, i) => (
              <OpcionFila
                key={i}
                o={o}
                i={i}
                bloqueado={bloqueado}
                puedeQuitar={p.opciones.length > 2}
                onTexto={(t) => setOp(i, { texto: t })}
                onComentario={(c) => setOp(i, { comentario: c })}
                onQuitar={() => onCambio({ opciones: p.opciones.filter((_, j) => j !== i) })}
              />
            ))}
          </div>
          {!bloqueado && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                onCambio({ opciones: [...p.opciones, { texto: "", comentario: false }] })
              }
            >
              <Plus className="h-3.5 w-3.5" /> Agregar opción
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function OpcionFila({
  o,
  i,
  bloqueado,
  puedeQuitar,
  onTexto,
  onComentario,
  onQuitar,
}: {
  o: OpcionDraft;
  i: number;
  bloqueado: boolean;
  puedeQuitar: boolean;
  onTexto: (t: string) => void;
  onComentario: (c: boolean) => void;
  onQuitar: () => void;
}) {
  return (
    <>
      <Input
        value={o.texto}
        onChange={(e) => onTexto(e.target.value)}
        disabled={bloqueado}
        className="h-8 text-sm text-foreground"
        aria-label={`Opción ${i + 1}`}
      />
      <div className="flex justify-center">
        <Checkbox
          checked={o.comentario}
          onCheckedChange={(c) => onComentario(c === true)}
          disabled={bloqueado}
          aria-label={`La opción ${i + 1} exige comentario`}
        />
      </div>
      {bloqueado ? (
        <span />
      ) : (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onQuitar}
          disabled={!puedeQuitar}
          aria-label={`Quitar opción ${i + 1}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </>
  );
}
