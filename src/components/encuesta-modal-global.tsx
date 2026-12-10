import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CheckCircle2, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/auth-context";
import { sesionPorContrasena } from "@/lib/registrar-ingreso";
import {
  fetchEncuestaPendiente,
  mensajeError,
  responderEncuesta,
  type EncuestaPendiente,
  type EncuestaPreguntaPendiente,
} from "@/lib/encuestas";

// ─────────────────────────────────────────────────────────────────────────────
// Modal global de encuesta (solo perfil entidad_implementadora). Montado en el
// layout autenticado, por encima de todo.
//
// Consulta fn_encuesta_pendiente() al entrar, en cada cambio de ruta, al volver
// a la pestaña y cada 5 minutos (consulta liviana, sin realtime).
//   · obligatoria = true  → no se cierra (sin X, sin ESC, sin clic fuera) y
//     bloquea la plataforma hasta responder.
//   · informativa         → se puede cerrar; reaparece en la siguiente consulta.
// En "Ver como…" (magic link) se puede cerrar siempre y avisa que no se
// responda en nombre de la entidad.
// Los errores de fn_responder_encuesta se muestran tal cual.
// ─────────────────────────────────────────────────────────────────────────────

const CADA_5_MIN = 5 * 60_000;

/** Errores tras los cuales la encuesta ya no está pendiente para este usuario
 *  (otra persona de la entidad respondió, o se cerró/venció): se vuelve a
 *  consultar y el modal desaparece si ya no hay pendiente. */
const ERRORES_YA_NO_PENDIENTE = ["ya respondió", "no está abierta", "fuera de su periodo"];

export function EncuestaModalGlobal() {
  const { usuario, session } = useAuth();
  const esEntidad = usuario?.perfil === "entidad_implementadora";
  const verComo = !!session && !sesionPorContrasena(session);
  const qc = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const queryKey = useMemo(() => ["encuesta-pendiente", usuario?.id], [usuario?.id]);
  const q = useQuery({
    queryKey,
    enabled: esEntidad,
    queryFn: fetchEncuestaPendiente,
    staleTime: 0,
    refetchInterval: CADA_5_MIN,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const { refetch } = q;

  // Cambio de ruta (la primera corrida la hace el propio useQuery).
  const [rutaInicial] = useState(pathname);
  useEffect(() => {
    if (esEntidad && pathname !== rutaInicial) void refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Volver a la pestaña.
  useEffect(() => {
    if (!esEntidad) return;
    const alVolver = () => {
      if (document.visibilityState === "visible") void refetch();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [esEntidad, refetch]);

  // Informativa descartada: vale hasta la siguiente consulta.
  const [descartada, setDescartada] = useState<string | null>(null);
  useEffect(() => {
    setDescartada(null);
  }, [q.dataUpdatedAt]);

  // Tras responder, el agradecimiento se queda en pantalla aunque la
  // consulta ya devuelva vacío.
  const [agradecida, setAgradecida] = useState<string | null>(null);

  if (!esEntidad) return null;
  const encuesta = q.data ?? null;

  if (agradecida) {
    return <Agradecimiento titulo={agradecida} onCerrar={() => setAgradecida(null)} />;
  }
  if (!encuesta || descartada === encuesta.encuesta_id) return null;

  return (
    <ModalEncuesta
      key={encuesta.encuesta_id}
      encuesta={encuesta}
      cerrable={!encuesta.obligatoria || verComo}
      verComo={verComo}
      onDescartar={() => setDescartada(encuesta.encuesta_id)}
      onRespondida={() => {
        setAgradecida(encuesta.titulo);
        qc.setQueryData(queryKey, null);
        void refetch();
      }}
      onYaNoPendiente={() => void refetch()}
    />
  );
}

type Respuestas = Record<string, { valor: string; comentario: string }>;

function ModalEncuesta({
  encuesta,
  cerrable,
  verComo,
  onDescartar,
  onRespondida,
  onYaNoPendiente,
}: {
  encuesta: EncuestaPendiente;
  cerrable: boolean;
  verComo: boolean;
  onDescartar: () => void;
  onRespondida: () => void;
  onYaNoPendiente: () => void;
}) {
  const [resp, setResp] = useState<Respuestas>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (id: string, campo: "valor" | "comentario", v: string) =>
    setResp((r) => ({
      ...r,
      [id]: { valor: r[id]?.valor ?? "", comentario: r[id]?.comentario ?? "", [campo]: v },
    }));

  const enviar = async () => {
    setEnviando(true);
    setError(null);
    try {
      await responderEncuesta(
        encuesta.encuesta_id,
        encuesta.preguntas.map((p) => {
          const r = resp[p.pregunta_id];
          const valor = r?.valor.trim() ? r.valor : null;
          const conComentario = !!valor && p.opciones_con_comentario.includes(valor);
          return {
            pregunta_id: p.pregunta_id,
            valor,
            comentario: conComentario ? r?.comentario.trim() || null : null,
          };
        }),
      );
      onRespondida();
    } catch (e) {
      const msg = mensajeError(e);
      setError(msg);
      if (ERRORES_YA_NO_PENDIENTE.some((t) => msg.includes(t))) {
        toast.info(msg);
        onYaNoPendiente();
      }
    } finally {
      setEnviando(false);
    }
  };

  const bloquear = (e: Event) => {
    if (!cerrable) e.preventDefault();
  };

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(o) => {
        if (!o && cerrable) onDescartar();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/70" />
        <DialogPrimitive.Content
          onEscapeKeyDown={bloquear}
          onPointerDownOutside={bloquear}
          onInteractOutside={bloquear}
          className="fixed left-1/2 top-1/2 z-[101] flex max-h-[92vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border bg-background shadow-lg"
        >
          <div className="border-b p-5 pr-12">
            <DialogPrimitive.Title className="text-lg font-semibold leading-tight">
              {encuesta.titulo}
            </DialogPrimitive.Title>
            {encuesta.mensaje ? (
              <DialogPrimitive.Description className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
                {encuesta.mensaje}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">
                Encuesta de la plataforma
              </DialogPrimitive.Description>
            )}
            {encuesta.obligatoria && !verComo && (
              <p className="mt-2 text-xs font-medium text-foreground">
                Esta encuesta es obligatoria. Respóndela para seguir usando la plataforma. Basta una
                respuesta por entidad.
              </p>
            )}
            {verComo && (
              <p className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                Estás en «Ver como…». Puedes cerrar este aviso, pero no respondas en nombre de la entidad.
              </p>
            )}
            {cerrable && (
              <DialogPrimitive.Close
                className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </DialogPrimitive.Close>
            )}
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {encuesta.preguntas.map((p, i) => (
              <Pregunta
                key={p.pregunta_id}
                n={i + 1}
                p={p}
                valor={resp[p.pregunta_id]?.valor ?? ""}
                comentario={resp[p.pregunta_id]?.comentario ?? ""}
                onValor={(v) => set(p.pregunta_id, "valor", v)}
                onComentario={(v) => set(p.pregunta_id, "comentario", v)}
                disabled={enviando}
              />
            ))}
          </div>

          <div className="space-y-3 border-t p-4">
            {error && (
              <p
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              {cerrable && (
                <Button type="button" variant="outline" onClick={onDescartar} disabled={enviando}>
                  Responder después
                </Button>
              )}
              <Button type="button" onClick={enviar} disabled={enviando || verComo}>
                {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
                Enviar respuestas
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Pregunta({
  n,
  p,
  valor,
  comentario,
  onValor,
  onComentario,
  disabled,
}: {
  n: number;
  p: EncuestaPreguntaPendiente;
  valor: string;
  comentario: string;
  onValor: (v: string) => void;
  onComentario: (v: string) => void;
  disabled: boolean;
}) {
  const idBase = `enc-${p.pregunta_id}`;
  const pideComentario = !!valor && p.opciones_con_comentario.includes(valor);
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        {n}. {p.texto}
        {p.obligatoria ? (
          <span className="text-destructive" aria-label="obligatoria">
            {" "}
            *
          </span>
        ) : (
          <span className="font-normal text-muted-foreground"> (opcional)</span>
        )}
      </legend>
      {p.tipo === "opcion_unica" ? (
        <RadioGroup value={valor} onValueChange={onValor} disabled={disabled} className="gap-1.5">
          {p.opciones.map((op, i) => (
            <div key={op} className="flex items-center gap-2">
              <RadioGroupItem id={`${idBase}-${i}`} value={op} />
              <Label htmlFor={`${idBase}-${i}`} className="cursor-pointer font-normal">
                {op}
              </Label>
            </div>
          ))}
        </RadioGroup>
      ) : (
        <Textarea
          id={`${idBase}-texto`}
          value={valor}
          onChange={(e) => onValor(e.target.value)}
          disabled={disabled}
          rows={3}
          aria-label={p.texto}
        />
      )}
      {pideComentario && (
        <div className="space-y-1 pl-6">
          <Label htmlFor={`${idBase}-com`} className="text-xs">
            Comentario <span className="text-destructive">*</span>
          </Label>
          <Textarea
            id={`${idBase}-com`}
            value={comentario}
            onChange={(e) => onComentario(e.target.value)}
            disabled={disabled}
            rows={2}
            placeholder={`Cuéntenos por qué respondió «${valor}»`}
          />
        </div>
      )}
    </fieldset>
  );
}

function Agradecimiento({ titulo, onCerrar }: { titulo: string; onCerrar: () => void }) {
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    const t = window.setTimeout(() => cerrar.current(), 3500);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && onCerrar()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/70" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-[101] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-6 text-center shadow-lg">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <DialogPrimitive.Title className="mt-3 text-lg font-semibold">
            ¡Gracias por responder!
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">
            Recibimos las respuestas de su entidad a «{titulo}».
          </DialogPrimitive.Description>
          <Button className="mt-4" onClick={onCerrar}>
            Continuar
          </Button>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
