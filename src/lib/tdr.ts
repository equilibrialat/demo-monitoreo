import { supabase } from "@/integrations/supabase/client";

// ─────────────────────────────────────────────────────────────────────────────
// Flujo de TDR (Términos de Referencia) — capa de datos.
//
// Las tablas, la vista y las RPC de este módulo (tdr, tdr_producto, tdr_paso,
// tdr_evento, v_tdr_paso_pendiente, fn_tdr_calcular_cadena_mec, fn_tdr_tramo,
// fn_tdr_enviar, fn_tdr_visar_paso, fn_tdr_observar_paso) se crearon en Lovable
// y NO están en los tipos generados de Supabase; se accede con cast (`as never`),
// igual que el tablero de productos (src/lib/contratos-kanban.ts) y el motor de
// no-objeción (src/lib/no-objecion.ts). `contrato.tdr_id` tampoco está en los
// tipos, así que la lectura de contratos por TDR también va casteada.
//
// Los tipos de abajo están escritos a mano y son el ÚNICO lugar donde vive la
// forma de esos objetos: si la base cambia, se cambia acá y nada más.
//
// Ninguna lectura filtra por usuario: el alcance lo da la RLS. En el cliente
// solo se aplican el filtro de entidad (pantalla de la entidad) y el de
// `perfil_requerido` (bandejas de aprobación).
//
// El flujo de TDR sirve a Mec A y Mec B. La ruta de aprobación depende del
// mecanismo de la entidad y la resuelve la base (fn_tdr_calcular_cadena_mec):
// Mec B pasa por CORE → cadenas → Dirección; Mec A por asesora → Dirección. Una
// entidad Mec A con CORE asignado sigue siendo Mec A para el TDR.
// ─────────────────────────────────────────────────────────────────────────────

export type EstadoTdr = "borrador" | "en_aprobacion" | "observado" | "aprobado";

/** Estado de un peldaño. `visado` es el valor que guarda la base para la
 *  aprobación de un paso intermedio; en pantalla se lee "Aprobado". */
export type EstadoPasoTdr = "pendiente" | "visado" | "observado";

export type AccionTdrEvento =
  | "enviado"
  | "reenviado"
  | "visado"
  | "aprobado"
  | "observado"
  | "estrategica_corregida"
  | "convertido";

/** Perfiles que pueden tener un peldaño de TDR. */
export type PerfilTdr =
  | "coordinador_regional"
  | "coordinador_cadenas_valor"
  | "asesora_politicas_publicas"
  | "direccion_general";

/** Mecanismo de la entidad dueña del TDR: decide la ruta de aprobación. */
export type MecanismoTdr = "A" | "B";

/** Fila de `tdr`. */
export type Tdr = {
  id: string;
  entidad_id: string;
  numero: number;
  url_documento: string | null;
  actividad_id: string | null;
  varias_actividades: boolean;
  monto_total_soles: number | null;
  es_estrategica: boolean;
  estado: EstadoTdr | string;
  autor_id: string | null;
  autor_nombre: string | null;
  enviado_at: string | null;
  aprobado_at: string | null;
  aprobador_id: string | null;
  aprobador_nombre: string | null;
  comentarios_decision: string | null;
  tramo_aprobado: number | null;
  monto_aprobado_soles: number | null;
  is_demo: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

/** Fila de `tdr_producto`. */
export type TdrProducto = {
  id: string;
  tdr_id: string;
  num_producto: number;
  monto_soles: number;
  actividad_id: string | null;
  created_at: string | null;
};

/** Fila de `tdr_paso`. */
export type TdrPaso = {
  id: string;
  tdr_id: string | null;
  orden: number | null;
  perfil_requerido: string | null;
  es_paso_final: boolean | null;
  estado: EstadoPasoTdr | string | null;
  actor_id: string | null;
  actor_nombre: string | null;
  comentarios: string | null;
  fecha_decision: string | null;
  created_at: string | null;
};

/** Fila de `tdr_evento`. */
export type TdrEvento = {
  id: string;
  tdr_id: string | null;
  orden_paso: number | null;
  perfil: string | null;
  accion: AccionTdrEvento | string;
  actor_id: string | null;
  actor_nombre: string | null;
  comentarios: string | null;
  is_demo: boolean | null;
  created_at: string | null;
};

/** Fila de `v_tdr_paso_pendiente`: un peldaño accionable por perfil. */
export type TdrPasoPendiente = {
  paso_id: string;
  cabecera_id: string;
  /** Siempre 'tdr' en esta vista. */
  tipo_reporte: string;
  /** "TDR n". */
  periodo: string;
  orden: number | null;
  perfil_requerido: string;
  es_paso_final: boolean | null;
  entidad_id: string;
  entidad: string | null;
  mecanismo: string | null;
  estado: string | null;
  enviado_at: string | null;
  autor_nombre: string | null;
  tdr_id: string;
  numero: number | null;
  monto_total_soles: number | null;
  es_estrategica: boolean | null;
  tramo: number | null;
  url_documento: string | null;
};

/** Fila que devuelve `fn_tdr_calcular_cadena_mec`. */
export type CadenaPasoTdr = {
  orden: number;
  perfil_requerido: string;
  es_paso_final: boolean;
  tramo: number;
};

/** Detalle completo de un TDR: cabecera, productos, cadena de pasos e historial. */
export type TdrDetalle = {
  tdr: Tdr;
  productos: TdrProducto[];
  pasos: TdrPaso[];
  eventos: TdrEvento[];
};

/** Lo que interesa de `contrato` para saber si un TDR ya se convirtió. */
export type ContratoDeTdr = {
  id: string;
  num_contrato: string | null;
  tdr_id: string | null;
};

// ── Diccionarios de UI ───────────────────────────────────────────────────────
// Los valores técnicos de la base no se tocan: acá solo se mapean a etiqueta
// legible, misma convención que los estados de reasignación y reporte.

export const ESTADO_TDR_LABEL: Record<EstadoTdr, string> = {
  borrador: "Borrador",
  en_aprobacion: "En aprobación",
  observado: "Observado",
  aprobado: "Aprobado",
};

/** Etiqueta del estado del TDR. Fallback al valor crudo: si la base incorpora un
 *  estado nuevo, la UI lo muestra tal cual en vez de dejar un hueco. */
export function estadoTdrLabel(estado: string | null | undefined): string {
  if (!estado) return "—";
  return ESTADO_TDR_LABEL[estado as EstadoTdr] ?? estado;
}

/** Etiquetas de perfil de la cadena. Sin nombres de personas: el peldaño es del
 *  cargo, no de quien lo ocupa. */
export const PERFIL_TDR_LABEL: Record<PerfilTdr, string> = {
  coordinador_regional: "Coordinador regional (CORE)",
  coordinador_cadenas_valor: "Coordinación de cadenas de valor",
  asesora_politicas_publicas: "Asesora de políticas públicas",
  direccion_general: "Dirección general",
};

export function perfilTdrLabel(perfil: string | null | undefined): string {
  if (!perfil) return "—";
  return PERFIL_TDR_LABEL[perfil as PerfilTdr] ?? perfil;
}

/** Estado de un peldaño en palabras de pantalla: la base guarda `visado` para la
 *  aprobación intermedia, la pantalla dice "Aprobado". */
export const ESTADO_PASO_TDR_LABEL: Record<EstadoPasoTdr, string> = {
  pendiente: "Pendiente",
  visado: "Aprobado",
  observado: "Observado",
};

export function estadoPasoTdrLabel(estado: string | null | undefined): string {
  if (!estado) return "—";
  return ESTADO_PASO_TDR_LABEL[estado as EstadoPasoTdr] ?? estado;
}

/** Acciones del historial. `visado` se lee "Aprobó" por la misma razón. */
export const ACCION_TDR_LABEL: Record<AccionTdrEvento, string> = {
  enviado: "Enviado a aprobación",
  reenviado: "Reenviado a aprobación",
  visado: "Aprobado",
  aprobado: "Aprobado (cierre de la cadena)",
  observado: "Observado",
  estrategica_corregida: "Corrección de consultoría estratégica",
  convertido: "Convertido a contrato",
};

export function accionTdrLabel(accion: string | null | undefined): string {
  if (!accion) return "—";
  return ACCION_TDR_LABEL[accion as AccionTdrEvento] ?? accion;
}

// ── Lecturas ─────────────────────────────────────────────────────────────────

/** TDR de una entidad, del más nuevo al más viejo. */
export async function fetchTdrEntidad(entidadId: string): Promise<Tdr[]> {
  const { data, error } = await supabase
    .from("tdr" as never)
    .select("*")
    .eq("entidad_id", entidadId)
    .order("numero", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Tdr[];
}

/** Un TDR con sus productos, su cadena de pasos y su historial. */
export async function fetchTdrDetalle(tdrId: string): Promise<TdrDetalle | null> {
  const { data: cab, error: errCab } = await supabase
    .from("tdr" as never)
    .select("*")
    .eq("id", tdrId)
    .maybeSingle();
  if (errCab) throw errCab;
  if (!cab) return null;

  const [prodRes, pasoRes, evtRes] = await Promise.all([
    supabase
      .from("tdr_producto" as never)
      .select("*")
      .eq("tdr_id", tdrId)
      .order("num_producto"),
    supabase
      .from("tdr_paso" as never)
      .select("*")
      .eq("tdr_id", tdrId)
      .order("orden"),
    supabase
      .from("tdr_evento" as never)
      .select("*")
      .eq("tdr_id", tdrId)
      .order("created_at"),
  ]);
  if (prodRes.error) throw prodRes.error;
  if (pasoRes.error) throw pasoRes.error;
  if (evtRes.error) throw evtRes.error;

  return {
    tdr: cab as unknown as Tdr,
    productos: (prodRes.data ?? []) as unknown as TdrProducto[],
    pasos: (pasoRes.data ?? []) as unknown as TdrPaso[],
    eventos: (evtRes.data ?? []) as unknown as TdrEvento[],
  };
}

/** Productos de un TDR. Lectura suelta para el prellenado del contrato, que no
 *  necesita pasos ni historial. */
export async function fetchTdrProductos(tdrId: string): Promise<TdrProducto[]> {
  const { data, error } = await supabase
    .from("tdr_producto" as never)
    .select("*")
    .eq("tdr_id", tdrId)
    .order("num_producto");
  if (error) throw error;
  return (data ?? []) as unknown as TdrProducto[];
}

/** Bandeja: peldaños accionables de un perfil. El alcance de entidades lo acota
 *  la RLS; acá solo se filtra el perfil del peldaño. */
export async function fetchTdrPendientes(perfil: string): Promise<TdrPasoPendiente[]> {
  const { data, error } = await supabase
    .from("v_tdr_paso_pendiente" as never)
    .select("*")
    .eq("perfil_requerido", perfil)
    .order("enviado_at");
  if (error) throw error;
  return (data ?? []) as unknown as TdrPasoPendiente[];
}

/** TDR observados de una entidad: lo que la entidad tiene que corregir. */
export async function fetchTdrObservados(entidadId: string): Promise<Tdr[]> {
  const { data, error } = await supabase
    .from("tdr" as never)
    .select("*")
    .eq("entidad_id", entidadId)
    .eq("estado", "observado")
    .order("numero", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Tdr[];
}

/** Fila 162: quién observó cada TDR, indexado por `tdr_id`. En un TDR
 *  observado `tdr.aprobador_nombre` llega vacío; el nombre está en el último
 *  evento `observado` de `tdr_evento` (lectura bajo la misma RLS). */
export async function fetchObservadoresTdr(tdrIds: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  if (tdrIds.length === 0) return m;
  const { data, error } = await supabase
    .from("tdr_evento" as never)
    .select("tdr_id, actor_nombre, created_at")
    .in("tdr_id", tdrIds)
    .eq("accion", "observado")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const filas = (data ?? []) as unknown as Pick<TdrEvento, "tdr_id" | "actor_nombre">[];
  for (const e of filas) {
    if (e.tdr_id && e.actor_nombre && !m.has(e.tdr_id)) m.set(e.tdr_id, e.actor_nombre);
  }
  return m;
}

/** Nombre de quien observó, desde los eventos ya cargados de un TDR. */
export function observadorDesdeEventos(eventos: TdrEvento[]): string | null {
  const obs = eventos
    .filter((e) => e.accion === "observado" && e.actor_nombre)
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
  return obs[0]?.actor_nombre ?? null;
}

/** Contratos de la entidad que nacieron de un TDR, indexados por `tdr_id`.
 *  `contrato.tdr_id` es único (un contrato por TDR), así que el mapa es 1 a 1. */
export async function fetchContratosPorTdr(entidadId: string): Promise<Map<string, ContratoDeTdr>> {
  const { data, error } = await supabase
    .from("contrato" as never)
    .select("id, num_contrato, tdr_id")
    .eq("entidad_id", entidadId);
  if (error) throw error;
  const m = new Map<string, ContratoDeTdr>();
  for (const r of (data ?? []) as unknown as ContratoDeTdr[]) {
    if (r.tdr_id) m.set(r.tdr_id, r);
  }
  return m;
}

/** Correlativo (`tdr.numero`) de un conjunto de TDR, indexado por id. Lo usa el
 *  tablero de contratos para decir "Desde TDR n" sin sacar la lectura de `tdr`
 *  de este módulo.
 *
 *  Va como lectura suelta y NO como recurso anidado de `contrato`: `contrato.tdr_id`
 *  no está en los tipos generados y la relación `contrato → tdr` no se creó por
 *  este canal, así que pedirla embebida arriesgaría un 400 que tumbaría todo el
 *  tablero. Aparte, si la RLS no deja leer `tdr` para el rol que mira, esta
 *  lectura falla sola: el tablero sigue cargando y la etiqueta cae a "Desde TDR"
 *  sin número, en vez de quedar vacía. */
export async function fetchTdrNumeros(tdrIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (tdrIds.length === 0) return m;
  const { data, error } = await supabase
    .from("tdr" as never)
    .select("id, numero")
    .in("id", tdrIds);
  if (error) throw error;
  for (const r of (data ?? []) as unknown as Array<{ id: string; numero: number | null }>) {
    if (r.numero != null) m.set(r.id, Number(r.numero));
  }
  return m;
}

/** TDR aprobados de la entidad que todavía no tienen contrato. "Sin contrato" se
 *  resuelve leyendo `contrato` por `tdr_id`: no hay bandera en `tdr` que lo diga. */
export async function fetchTdrAprobadosSinContrato(entidadId: string): Promise<Tdr[]> {
  const [{ data, error }, porTdr] = await Promise.all([
    supabase
      .from("tdr" as never)
      .select("*")
      .eq("entidad_id", entidadId)
      .eq("estado", "aprobado")
      .order("numero", { ascending: false }),
    fetchContratosPorTdr(entidadId),
  ]);
  if (error) throw error;
  return ((data ?? []) as unknown as Tdr[]).filter((t) => !porTdr.has(t.id));
}

// ── Llamadas al servidor ─────────────────────────────────────────────────────
// Todos los errores suben intactos para que el toast muestre el mensaje del
// servidor tal cual: las reglas (cadena, montos, estados, perfiles) las valida él.

/** Cadena de aprobación que le tocaría a un monto y una marca de estratégica,
 *  según el mecanismo de la entidad. Cualquiera puede llamarla: alimenta la
 *  línea viva del formulario. La regla (incluido que en Mec A la marca de
 *  estratégica no cambia la ruta) vive en la base, no acá. */
export async function calcularCadenaTdr(
  mecanismo: MecanismoTdr,
  monto: number,
  estrategica: boolean,
): Promise<CadenaPasoTdr[]> {
  const { data, error } = await supabase.rpc(
    "fn_tdr_calcular_cadena_mec" as never,
    {
      p_mecanismo: mecanismo,
      p_monto: monto,
      p_estrategica: estrategica,
    } as never,
  );
  if (error) throw error;
  return (data ?? []) as unknown as CadenaPasoTdr[];
}

/** Tramo (1, 2 o 3) de un monto con su marca de estratégica. */
export async function tramoTdr(monto: number, estrategica: boolean): Promise<number | null> {
  const { data, error } = await supabase.rpc(
    "fn_tdr_tramo" as never,
    {
      p_monto: monto,
      p_estrategica: estrategica,
    } as never,
  );
  if (error) throw error;
  return (data as unknown as number | null) ?? null;
}

/** Enviar a aprobación. El servidor valida, arma la cadena y la congela. Sirve
 *  también para reenviar un TDR observado. El estado NO se manda nunca: lo mueve
 *  esta función y nada más. */
export async function enviarTdr(tdrId: string) {
  const { data, error } = await supabase.rpc(
    "fn_tdr_enviar" as never,
    {
      p_tdr_id: tdrId,
    } as never,
  );
  if (error) throw error;
  return data;
}

/** Aprobar el peldaño pendiente. `esEstrategica` SOLO lo manda el coordinador
 *  regional (si la cambia, el servidor recalcula la ruta); los demás perfiles
 *  mandan null. */
export async function visarPasoTdr(
  pasoId: string,
  comentarios: string | null,
  esEstrategica: boolean | null,
) {
  const { data, error } = await supabase.rpc(
    "fn_tdr_visar_paso" as never,
    {
      p_paso_id: pasoId,
      p_comentarios: comentarios,
      p_es_estrategica: esEstrategica,
    } as never,
  );
  if (error) throw error;
  return data;
}

/** Observar = devolver a la entidad. El comentario es obligatorio. */
export async function observarPasoTdr(pasoId: string, comentarios: string) {
  const { data, error } = await supabase.rpc(
    "fn_tdr_observar_paso" as never,
    {
      p_paso_id: pasoId,
      p_comentarios: comentarios,
    } as never,
  );
  if (error) throw error;
  return data;
}

/** Texto de un error para el toast. El error de Supabase (PostgREST / RPC) no
 *  siempre llega como `instanceof Error`: según la versión del cliente es un
 *  objeto plano `{ message, details, hint, code }`. Se lee `message` (y
 *  `details` si viene) en los dos casos, para que el motivo que da la base
 *  llegue a la pantalla; `generico` queda solo para cuando no hay mensaje. */
export function mensajeErrorTdr(e: unknown, generico: string): string {
  if (typeof e === "string" && e.trim() !== "") return e;
  if (!e || typeof e !== "object") return generico;
  const { message, details } = e as { message?: unknown; details?: unknown };
  const msg = typeof message === "string" ? message.trim() : "";
  const det = typeof details === "string" ? details.trim() : "";
  if (msg === "") return det || generico;
  return det !== "" && det !== msg ? `${msg} (${det})` : msg;
}

// ── Guardado del borrador ────────────────────────────────────────────────────

/** Campos del formulario. Nada más que esto viaja en el insert: `numero`,
 *  `estado` y el autor los pone un disparador de la base. */
export type BorradorTdr = {
  url_documento: string | null;
  actividad_id: string | null;
  varias_actividades: boolean;
  monto_total_soles: number | null;
  es_estrategica: boolean;
};

/** Crea el TDR. Manda SOLO `entidad_id` y los campos del formulario. */
export async function crearTdr(entidadId: string, b: BorradorTdr): Promise<Tdr> {
  const { data, error } = await supabase
    .from("tdr" as never)
    .insert({ entidad_id: entidadId, ...b } as never)
    .select("*")
    .single();
  if (error) throw error;
  return data as unknown as Tdr;
}

/** Edita el TDR. La entidad edita directo por RLS mientras el estado sea
 *  borrador u observado; el estado no se toca acá. */
export async function actualizarTdr(tdrId: string, b: BorradorTdr): Promise<Tdr> {
  const { data, error } = await supabase
    .from("tdr" as never)
    .update(b as never)
    .eq("id", tdrId)
    .select("*")
    .single();
  if (error) throw error;
  return data as unknown as Tdr;
}

/** Una línea de producto del formulario. `id` presente = fila que ya existe. */
export type ProductoBorrador = {
  id?: string;
  num_producto: number;
  monto_soles: number;
  actividad_id: string | null;
};

/** Fila de producto tal como quedó en la base después de guardar. */
export type ProductoGuardado = { id: string; num_producto: number };

/** Guarda los productos del TDR: actualiza los que ya existían, inserta los
 *  nuevos y borra los que el usuario quitó. Si la RLS niega el delete el error
 *  sube tal cual: no se lo rodea marcándolos ni dejándolos colgados.
 *
 *  Devuelve las filas resultantes con su `id`. El formulario las necesita para
 *  marcar sus líneas como ya guardadas: si después falla el envío y el usuario
 *  reintenta, esas líneas deben actualizarse, no volver a insertarse (chocarían
 *  con el único de `tdr_id` + `num_producto`). */
export async function guardarProductosTdr(
  tdrId: string,
  filas: ProductoBorrador[],
  idsPrevios: string[],
): Promise<ProductoGuardado[]> {
  const quedan = new Set(filas.map((f) => f.id).filter((id): id is string => !!id));
  const aBorrar = idsPrevios.filter((id) => !quedan.has(id));
  const guardados: ProductoGuardado[] = [];

  if (aBorrar.length > 0) {
    const { error } = await supabase
      .from("tdr_producto" as never)
      .delete()
      .in("id", aBorrar);
    if (error) throw error;
  }

  const existentes = filas.filter((f) => !!f.id);
  if (existentes.length > 0) {
    const { data, error } = await supabase
      .from("tdr_producto" as never)
      .upsert(
        existentes.map((f) => ({
          id: f.id,
          tdr_id: tdrId,
          num_producto: f.num_producto,
          monto_soles: f.monto_soles,
          actividad_id: f.actividad_id,
        })) as never,
      )
      .select("id, num_producto");
    if (error) throw error;
    guardados.push(...((data ?? []) as unknown as ProductoGuardado[]));
  }

  const nuevos = filas.filter((f) => !f.id);
  if (nuevos.length > 0) {
    const { data, error } = await supabase
      .from("tdr_producto" as never)
      .insert(
        nuevos.map((f) => ({
          tdr_id: tdrId,
          num_producto: f.num_producto,
          monto_soles: f.monto_soles,
          actividad_id: f.actividad_id,
        })) as never,
      )
      .select("id, num_producto");
    if (error) throw error;
    guardados.push(...((data ?? []) as unknown as ProductoGuardado[]));
  }

  return guardados;
}

// ── Claves de query compartidas ──────────────────────────────────────────────
// Un solo lugar para que la invalidación de la pantalla de la entidad, las
// bandejas, el detalle y la campana no se desincronice entre componentes.

export const QK_TDR = "tdr-entidad";
export const QK_TDR_DETALLE = "tdr-detalle";
export const QK_TDR_PENDIENTES = "tdr-pendientes";
export const QK_TDR_CAMPANA = "tdr-campana";
export const QK_TDR_CADENA = "tdr-cadena";
export const QK_TDR_CONTRATOS = "tdr-contratos";
export const QK_TDR_NUMEROS = "tdr-numeros";
export const QK_TDR_OBSERVADORES = "tdr-observadores";
