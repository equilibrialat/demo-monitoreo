import { supabase } from "@/integrations/supabase/client";

// ─────────────────────────────────────────────────────────────────────────────
// Encuesta obligatoria configurable. Contrato: docs/CONTRATO_BD_encuesta.md
// (BD cerrada el 12/10/2026). Ninguno de estos objetos está en types.ts
// todavía, de ahí los `as never` y los tipos locales (sección 6 del contrato).
//
//   · Entidad: fn_encuesta_pendiente() y fn_responder_encuesta(...)
//   · Admin:   insert/update/delete directo en borrador (RLS is_admin()) y
//              fn_publicar / fn_cerrar / fn_duplicar / fn_encuesta_reporte /
//              fn_encuesta_conteos.
//
// Los candados viven en la BD; el front respeta los estados y muestra los
// errores tal cual (vienen en español).
// ─────────────────────────────────────────────────────────────────────────────

export type EncuestaEstado = "borrador" | "publicada" | "cerrada";
export type EncuestaTipoPregunta = "opcion_unica" | "texto";
export type Mecanismo = "A" | "B";

export interface EncuestaPreguntaPendiente {
  pregunta_id: string;
  orden: number;
  texto: string;
  tipo: EncuestaTipoPregunta;
  opciones: string[];
  opciones_con_comentario: string[];
  obligatoria: boolean;
}

export interface EncuestaPendiente {
  encuesta_id: string;
  titulo: string;
  mensaje: string | null;
  obligatoria: boolean;
  preguntas: EncuestaPreguntaPendiente[];
}

export interface RespuestaItemInput {
  pregunta_id: string;
  valor: string | null;
  comentario?: string | null;
}

export interface Encuesta {
  id: string;
  titulo: string;
  mensaje: string | null;
  estado: EncuestaEstado;
  obligatoria: boolean;
  mecanismo: Mecanismo | null;
  fecha_inicio: string | null;
  fecha_cierre: string | null;
  origen_id: string | null;
  publicada_at: string | null;
  cerrada_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EncuestaPregunta {
  id: string;
  encuesta_id: string;
  orden: number;
  texto: string;
  tipo: EncuestaTipoPregunta;
  opciones: string[];
  opciones_con_comentario: string[];
  obligatoria: boolean;
  created_at: string;
}

export interface SnapshotReporte {
  tipo: "mensual" | "trimestral" | "trimestral_financiero";
  periodo: string;
  estado: string;
  enviado_at: string | null;
}

export interface FilaReporteEncuesta {
  entidad_id: string;
  entidad: string;
  mecanismo: Mecanismo;
  estado_respuesta: "respondida" | "pendiente";
  usuario_email: string | null;
  respondida_at: string | null;
  respuestas:
    | { orden: number; pregunta: string; valor: string | null; comentario: string | null }[]
    | null;
  sistema_al_responder: { tomada_at: string; reportes: SnapshotReporte[] } | null;
}

export interface ConteoEncuesta {
  orden: number;
  pregunta: string;
  valor: string;
  n: number;
}

export const ESTADO_ENCUESTA_LABEL: Record<EncuestaEstado, string> = {
  borrador: "Borrador",
  publicada: "Publicada",
  cerrada: "Cerrada",
};

export function mecanismoLabel(m: Mecanismo | null): string {
  return m ? `Mec ${m}` : "Ambos";
}

/** Mensaje de un error de PostgREST/RPC tal cual lo levanta la BD. */
export function mensajeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e)
    return String((e as { message: unknown }).message);
  return "Error desconocido.";
}

// ── Entidad ─────────────────────────────────────────────────────────────────

/** RETURNS TABLE → array: vacío o una sola fila. */
export async function fetchEncuestaPendiente(): Promise<EncuestaPendiente | null> {
  const { data, error } = await supabase.rpc("fn_encuesta_pendiente" as never);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as unknown as EncuestaPendiente[];
  const e = filas[0];
  if (!e) return null;
  return { ...e, preguntas: e.preguntas ?? [] };
}

export async function responderEncuesta(
  encuestaId: string,
  respuestas: RespuestaItemInput[],
): Promise<string> {
  const { data, error } = await supabase.rpc(
    "fn_responder_encuesta" as never,
    { p_encuesta_id: encuestaId, p_respuestas: respuestas } as never,
  );
  if (error) throw new Error(error.message);
  return data as unknown as string;
}

// ── Admin: lectura ──────────────────────────────────────────────────────────

const COLS_ENCUESTA =
  "id, titulo, mensaje, estado, obligatoria, mecanismo, fecha_inicio, fecha_cierre, origen_id, publicada_at, cerrada_at, created_by, created_at, updated_at";
const COLS_PREGUNTA =
  "id, encuesta_id, orden, texto, tipo, opciones, opciones_con_comentario, obligatoria, created_at";

export async function fetchEncuestas(): Promise<Encuesta[]> {
  const { data, error } = await supabase
    .from("encuesta" as never)
    .select(COLS_ENCUESTA)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as Encuesta[];
}

export async function fetchEncuesta(id: string): Promise<Encuesta | null> {
  const { data, error } = await supabase
    .from("encuesta" as never)
    .select(COLS_ENCUESTA)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? null) as unknown as Encuesta | null;
}

export async function fetchPreguntas(encuestaId: string): Promise<EncuestaPregunta[]> {
  const { data, error } = await supabase
    .from("encuesta_pregunta" as never)
    .select(COLS_PREGUNTA)
    .eq("encuesta_id", encuestaId)
    .order("orden", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as EncuestaPregunta[];
}

export async function fetchDestinatariasExplicitas(encuestaId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("encuesta_entidad" as never)
    .select("entidad_id")
    .eq("encuesta_id", encuestaId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as { entidad_id: string }[]).map((r) => r.entidad_id);
}

export interface EntidadOpcion {
  id: string;
  nombre: string;
  mecanismo: Mecanismo;
  is_demo: boolean;
}

export async function fetchEntidadesOpciones(): Promise<EntidadOpcion[]> {
  const { data, error } = await supabase
    .from("entidades")
    .select("id, nombre, mecanismo, is_demo")
    .order("nombre", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as EntidadOpcion[];
}

/** Destinatarias que cuenta la BD (fn_encuesta_reporte): una fila por
 *  entidad destinataria, con su estado al corte. Sin entidades demo salvo
 *  `incluirDemo`. */
export async function fetchReporte(
  encuestaId: string,
  corte: string,
  incluirDemo = false,
): Promise<FilaReporteEncuesta[]> {
  const { data, error } = await supabase.rpc(
    "fn_encuesta_reporte" as never,
    { p_encuesta_id: encuestaId, p_corte: corte, p_incluir_demo: incluirDemo } as never,
  );
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as FilaReporteEncuesta[];
}

export async function fetchConteos(
  encuestaId: string,
  corte: string,
  incluirDemo = false,
): Promise<ConteoEncuesta[]> {
  const { data, error } = await supabase.rpc(
    "fn_encuesta_conteos" as never,
    { p_encuesta_id: encuestaId, p_corte: corte, p_incluir_demo: incluirDemo } as never,
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as ConteoEncuesta[]).map((c) => ({ ...c, n: Number(c.n) }));
}

// ── Admin: escritura ────────────────────────────────────────────────────────

export type EncuestaCabeceraInput = Pick<
  Encuesta,
  "titulo" | "mensaje" | "obligatoria" | "mecanismo" | "fecha_inicio" | "fecha_cierre"
>;

export interface PreguntaInput {
  texto: string;
  tipo: EncuestaTipoPregunta;
  opciones: string[];
  opciones_con_comentario: string[];
  obligatoria: boolean;
}

export async function crearEncuesta(
  cab: EncuestaCabeceraInput,
  userId: string | null,
): Promise<string> {
  const { data, error } = await supabase
    .from("encuesta" as never)
    .insert({ ...cab, created_by: userId } as never)
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return (data as unknown as { id: string }).id;
}

/**
 * Guarda un borrador completo: cabecera, preguntas y destinatarias.
 * Preguntas y destinatarias se reemplazan (borrar e insertar), que es la
 * forma que el contrato sugiere para no chocar con UNIQUE (encuesta_id, orden)
 * al reordenar. Ninguna respuesta apunta a preguntas de un borrador (solo se
 * responde una publicada), así que el reemplazo no pierde nada.
 */
export async function guardarBorrador(
  encuestaId: string,
  cab: EncuestaCabeceraInput,
  preguntas: PreguntaInput[],
  entidades: string[],
): Promise<void> {
  const up = await supabase
    .from("encuesta" as never)
    .update({ ...cab, updated_at: new Date().toISOString() } as never)
    .eq("id", encuestaId);
  if (up.error) throw new Error(up.error.message);

  const delP = await supabase
    .from("encuesta_pregunta" as never)
    .delete()
    .eq("encuesta_id", encuestaId);
  if (delP.error) throw new Error(delP.error.message);
  if (preguntas.length) {
    const insP = await supabase.from("encuesta_pregunta" as never).insert(
      preguntas.map((p, i) => ({
        encuesta_id: encuestaId,
        orden: i + 1,
        texto: p.texto,
        tipo: p.tipo,
        opciones: p.tipo === "texto" ? [] : p.opciones,
        opciones_con_comentario: p.tipo === "texto" ? [] : p.opciones_con_comentario,
        obligatoria: p.obligatoria,
      })) as never,
    );
    if (insP.error) throw new Error(insP.error.message);
  }

  const delE = await supabase
    .from("encuesta_entidad" as never)
    .delete()
    .eq("encuesta_id", encuestaId);
  if (delE.error) throw new Error(delE.error.message);
  if (entidades.length) {
    const insE = await supabase
      .from("encuesta_entidad" as never)
      .insert(entidades.map((entidad_id) => ({ encuesta_id: encuestaId, entidad_id })) as never);
    if (insE.error) throw new Error(insE.error.message);
  }
}

/** Solo en borrador (candado de BD). Preguntas y destinatarias caen en cascada. */
export async function eliminarBorrador(encuestaId: string): Promise<void> {
  const { error } = await supabase
    .from("encuesta" as never)
    .delete()
    .eq("id", encuestaId);
  if (error) throw new Error(error.message);
}

export async function publicarEncuesta(encuestaId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "fn_publicar_encuesta" as never,
    { p_encuesta_id: encuestaId } as never,
  );
  if (error) throw new Error(error.message);
}

export async function cerrarEncuesta(encuestaId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "fn_cerrar_encuesta" as never,
    { p_encuesta_id: encuestaId } as never,
  );
  if (error) throw new Error(error.message);
}

export async function duplicarEncuesta(encuestaId: string): Promise<string> {
  const { data, error } = await supabase.rpc(
    "fn_duplicar_encuesta" as never,
    { p_encuesta_id: encuestaId } as never,
  );
  if (error) throw new Error(error.message);
  return data as unknown as string;
}

// ── "Plataforma al responder" ───────────────────────────────────────────────

const ESTADOS_ENVIADO = new Set(["enviado", "en_revision", "aprobado"]);

export const ESTADO_REPORTE_LABEL: Record<string, string> = {
  no_iniciado: "No iniciado",
  en_progreso: "En progreso",
  enviado: "Enviado",
  en_revision: "En revisión",
  observado: "Devuelto",
  aprobado: "Aprobado",
};

export function estadoReporteLabel(e: string | null | undefined): string {
  if (!e) return "—";
  return ESTADO_REPORTE_LABEL[e] ?? e;
}

export interface ResumenPlataforma {
  mensualesEnviados: number;
  ultimoTrimTecnico: SnapshotReporte | null;
  ultimoTrimFinanciero: SnapshotReporte | null;
}

function ultimoDeTipo(reportes: SnapshotReporte[], tipo: SnapshotReporte["tipo"]) {
  let ult: SnapshotReporte | null = null;
  for (const r of reportes)
    if (r.tipo === tipo && (!ult || (r.periodo ?? "") > (ult.periodo ?? ""))) ult = r;
  return ult;
}

/** Mensuales en enviado/en_revision/aprobado y estado del último trimestral
 *  técnico y financiero (mayor `periodo` de cada tipo). */
export function resumenPlataforma(
  s: FilaReporteEncuesta["sistema_al_responder"],
): ResumenPlataforma | null {
  if (!s) return null;
  const reportes = s.reportes ?? [];
  return {
    mensualesEnviados: reportes.filter((r) => r.tipo === "mensual" && ESTADOS_ENVIADO.has(r.estado))
      .length,
    ultimoTrimTecnico: ultimoDeTipo(reportes, "trimestral"),
    ultimoTrimFinanciero: ultimoDeTipo(reportes, "trimestral_financiero"),
  };
}

export function textoTrimestral(r: SnapshotReporte | null): string {
  if (!r) return "Sin reporte";
  return `${r.periodo}: ${estadoReporteLabel(r.estado)}`;
}
