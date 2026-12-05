import { supabase } from "@/integrations/supabase/client";
import { hoyLima } from "./fecha";

// ─────────────────────────────────────────────────────────────────────────────
// "Uso de la plataforma" (solo admin). Lee tres objetos que ya existen en BD:
//   · fn_uso_entidad(p_desde, p_hasta)  → una fila por entidad
//   · fn_uso_usuario(p_desde, p_hasta)  → una fila por usuario
//   · fn_uso_diario(p_desde, p_hasta)   → una fila por entidad y día con movimiento
//   · v_uso_evento                      → un movimiento por fila
// Los tres responden solo a admin (RLS + guard en las funciones). Ninguno está
// en types.ts todavía, de ahí los `as never`.
//
// Decisión de Luva (07/10/2026): en esta pantalla se cuentan DÍAS, nunca
// guardados. Las RPC siguen devolviendo `registros` por compatibilidad; los
// tipos de abajo lo omiten a propósito para que no se pueda mostrar.
// ─────────────────────────────────────────────────────────────────────────────

export type Mecanismo = "A" | "B";
export type EstadoUso = "verde" | "amarillo" | "rojo";

/** Lo que ve cualquiera de la vista por entidad, también la pública: sin
 *  conteo ni nombres de usuarios. */
export interface UsoEntidadBase {
  entidad_id: string;
  entidad: string;
  mecanismo: Mecanismo | null;
  dias_uso: number;
  en_que_trabajo: string | null;
  ultimo_movimiento: string | null;
  dias_sin_movimiento: number | null;
  estado: EstadoUso | null;
  dias_con_trabajo: number;
}

/** Fila de fn_uso_entidad (solo admin): la base más el conteo de usuarios. */
export interface UsoEntidadRow extends UsoEntidadBase {
  usuarios_total: number;
  usuarios_con_uso: number;
}

export interface UsoUsuarioRow {
  usuario_id: string;
  usuario: string | null;
  email: string | null;
  perfil: string | null;
  entidad_id: string | null;
  entidad: string | null;
  mecanismo: Mecanismo | null;
  dias_uso: number;
  en_que_trabajo: string | null;
  ultimo_movimiento: string | null;
  dias_sin_movimiento: number | null;
  dias_con_trabajo: number;
}

/** Una fila por entidad y día con movimiento; día sin fila = no entró. */
export interface UsoDiarioRow {
  entidad_id: string;
  entidad: string;
  mecanismo: Mecanismo | null;
  fecha: string;
  guardo: boolean;
  /** "Contratos · Financiero"; nulo si solo entró. */
  bloques: string | null;
}

export interface UsoEventoRow {
  evento_id: string;
  fecha_hora: string;
  fecha: string;
  usuario_id: string | null;
  usuario: string | null;
  email: string | null;
  perfil: string | null;
  entidad_id: string | null;
  entidad: string | null;
  mecanismo: Mecanismo | null;
  tabla: string | null;
  accion: string | null;
  bloque: string | null;
}

export interface Rango {
  desde: string;
  hasta: string;
}

export async function fetchUsoEntidad(r: Rango): Promise<UsoEntidadRow[]> {
  const { data, error } = await supabase.rpc(
    "fn_uso_entidad" as never,
    {
      p_desde: r.desde,
      p_hasta: r.hasta,
    } as never,
  );
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as UsoEntidadRow[];
}

export async function fetchUsoUsuario(r: Rango): Promise<UsoUsuarioRow[]> {
  const { data, error } = await supabase.rpc(
    "fn_uso_usuario" as never,
    {
      p_desde: r.desde,
      p_hasta: r.hasta,
    } as never,
  );
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as UsoUsuarioRow[];
}

export async function fetchUsoDiario(r: Rango): Promise<UsoDiarioRow[]> {
  const { data, error } = await supabase.rpc(
    "fn_uso_diario" as never,
    {
      p_desde: r.desde,
      p_hasta: r.hasta,
    } as never,
  );
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as UsoDiarioRow[];
}

const PAGINA = 1000;
const MAX_PAGINAS = 50;

/** Movimientos de una entidad en el rango. Pagina de a 1000 (tope de
 *  PostgREST) para que un trimestre muy activo no se corte en silencio. */
export async function fetchUsoEventosEntidad(entidadId: string, r: Rango): Promise<UsoEventoRow[]> {
  const out: UsoEventoRow[] = [];
  for (let p = 0; p < MAX_PAGINAS; p++) {
    const { data, error } = await supabase
      .from("v_uso_evento" as never)
      .select(
        "evento_id, fecha_hora, fecha, usuario_id, usuario, email, perfil, tabla, accion, bloque",
      )
      .eq("entidad_id", entidadId)
      .gte("fecha", r.desde)
      .lte("fecha", r.hasta)
      .order("fecha_hora", { ascending: true })
      .range(p * PAGINA, p * PAGINA + PAGINA - 1);
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as unknown as UsoEventoRow[];
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

// ── Rangos ──────────────────────────────────────────────────────────────────

export type AtajoRango = "capacitaciones" | "mes" | "personalizado";

/** Inicio de las capacitaciones a las entidades: rango por defecto. */
export const INICIO_CAPACITACIONES = "2026-09-19";

/** Inicio de la bitácora (trazabilidad_actividad): antes no hay datos. */
export const INICIO_BITACORA = "2026-06-22";

/** "capacitaciones": del 19/09/2026 a hoy. "mes": del 1 del mes en curso a
 *  hoy. Siempre en hora de Lima. */
export function rangoAtajo(atajo: Exclude<AtajoRango, "personalizado">): Rango {
  const hoy = hoyLima();
  if (atajo === "capacitaciones") return { desde: INICIO_CAPACITACIONES, hasta: hoy };
  return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
}

/** Cada día 'YYYY-MM-DD' del rango, ambos extremos incluidos. Aritmética en
 *  UTC sobre fechas solo-día: sin zona que corra el día. */
export function diasDelRango(r: Rango): string[] {
  const out: string[] = [];
  const [y1, m1, d1] = r.desde.split("-").map(Number);
  const [y2, m2, d2] = r.hasta.split("-").map(Number);
  const fin = Date.UTC(y2, m2 - 1, d2);
  for (let t = Date.UTC(y1, m1 - 1, d1); t <= fin && out.length < 3700; t += 86400000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/** 0 = domingo … 6 = sábado, del día de calendario 'YYYY-MM-DD'. */
export function diaSemana(dia: string): number {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Regla de Estado: verde hasta 7 días, amarillo de 8 a 14, rojo más de 14 o
 *  nunca. Las entidades la traen de la BD; para personas se aplica aquí. */
export function estadoPorDias(dias: number | null, ultimo: string | null): EstadoUso {
  if (!ultimo || dias == null) return "rojo";
  if (dias <= 7) return "verde";
  if (dias <= 14) return "amarillo";
  return "rojo";
}

// ── "En qué trabajó" ────────────────────────────────────────────────────────

export interface ChipBloque {
  bloque: string;
  n: number;
}

/** "Mensual 12 · Financiero 70" → [{Mensual,12},{Financiero,70}]. Devuelve null
 *  si el texto no tiene esa forma ("Sin actividad", "Solo entró, sin
 *  registros"…): esos textos se muestran tal cual. */
export function partirEnQueTrabajo(txt: string | null | undefined): ChipBloque[] | null {
  const t = (txt ?? "").trim();
  if (!t) return null;
  const chips: ChipBloque[] = [];
  for (const parte of t.split("·")) {
    const m = /^(.*\S)\s+(\d+)$/.exec(parte.trim());
    if (!m) return null;
    chips.push({ bloque: m[1], n: Number(m[2]) });
  }
  return chips;
}

const QUE_GUARDO: Record<string, string> = {
  Mensual: "avances mensuales",
  "Trimestral técnico": "el informe trimestral técnico",
  Financiero: "información financiera",
  Contratos: "contratos",
  Reasignaciones: "reasignaciones",
  "Remesas y bancos": "remesas y bancos",
  Otros: "otros datos",
};

/** Etiqueta del chip con la unidad explícita: "Mensual · 4 días". */
export function etiquetaChipDias(c: ChipBloque): string {
  return `${c.bloque} · ${c.n} ${c.n === 1 ? "día" : "días"}`;
}

/** "Mensual 5" → "Guardó avances mensuales en 5 días distintos". */
export function textoChipDias(c: ChipBloque): string {
  if (c.bloque === "Ingreso") return c.n === 1 ? "Entró 1 día" : `Entró en ${c.n} días distintos`;
  const que = QUE_GUARDO[c.bloque] ?? `algo en ${c.bloque}`;
  return c.n === 1 ? `Guardó ${que} en 1 día` : `Guardó ${que} en ${c.n} días distintos`;
}

// ── Detalle de movimientos ──────────────────────────────────────────────────

/** Acción técnica → verbo legible. El valor almacenado no cambia. */
export function accionLegible(accion: string | null | undefined, bloque?: string | null): string {
  const a = (accion ?? "").toUpperCase();
  if (a === "INGRESO" || bloque === "Ingreso") return "Ingresó";
  const fallo = a.endsWith("_FAILED");
  const base = fallo ? a.slice(0, -"_FAILED".length) : a;
  const verbo =
    base === "INSERT"
      ? "Registró"
      : base === "UPDATE" || base === "UPSERT"
        ? "Editó"
        : base === "DELETE"
          ? "Borró"
          : base === "SELECT"
            ? "Consultó"
            : accion || "—";
  return fallo ? `${verbo} (no se guardó)` : verbo;
}

const TABLA_LEGIBLE: Record<string, string> = {
  sesion: "Sesión",
  actividades: "Actividades",
  actividad_metas_anuales: "Metas anuales de actividad",
  alertas: "Alertas",
  auxiliar_bancos: "Auxiliar de bancos",
  auxiliar_bancos_apertura: "Apertura del auxiliar de bancos",
  avance_cabecera: "Reporte mensual (cabecera)",
  avance_cobertura: "Cobertura del avance",
  avance_evidencia: "Evidencias del avance",
  avance_indicador: "Indicadores del avance",
  avance_operativo: "Avance operativo",
  avance_trimestral_producto: "Productos del trimestre",
  cobertura_trimestral: "Cobertura trimestral",
  comprobante_imputacion: "Imputación de comprobantes",
  comprobantes: "Comprobantes",
  conciliacion_bancaria: "Conciliación bancaria",
  conciliacion_partida: "Partidas de conciliación",
  contrato: "Contratos",
  contrato_producto: "Productos de contrato",
  contratos: "Contratos",
  contribucion_indicador_detalle: "Contribución a indicadores (detalle)",
  contribucion_indicador_programa: "Contribución a indicadores del programa",
  desembolsos: "Desembolsos / remesas",
  ejec_anual: "Ejecución anual",
  ejec_trimestral: "Ejecución trimestral",
  ejecucion: "Ejecución",
  gastos_admin: "Gastos administrativos",
  informe_anual: "Informe anual",
  innovacion_trimestral: "Innovación trimestral",
  observaciones: "Observaciones",
  observaciones_avance: "Observaciones del avance",
  ppto_trimestral: "Presupuesto trimestral",
  producto_conocimiento: "Productos de conocimiento",
  productos: "Productos",
  reasignacion_movimiento: "Movimientos de reasignación",
  reasignacion_paso: "Visado de reasignación",
  reasignaciones: "Reasignaciones",
  recursos_ppto: "Recursos del presupuesto",
  reporte_cabecera: "Reporte (cabecera)",
  reporte_evento: "Eventos del reporte",
  reporte_paso: "Visado del reporte",
  socios: "Socios",
  valorizaciones_cnm: "Valorizaciones CNM",
};

export function tablaLegible(tabla: string | null | undefined): string {
  if (!tabla) return "—";
  const t = TABLA_LEGIBLE[tabla];
  if (t) return t;
  const s = tabla.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const TZ_LIMA = "America/Lima";

/** "14:30" en hora de Lima. */
export function horaLima(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: TZ_LIMA,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

export interface DiaUsuario {
  clave: string;
  fecha: string;
  usuario: string;
  primera: string;
  ultima: string;
  chips: ChipBloque[];
  eventos: UsoEventoRow[];
}

/** Agrupa movimientos por día y usuario. Más reciente primero; dentro del
 *  grupo, los eventos quedan en orden cronológico. */
export function agruparPorDia(eventos: UsoEventoRow[]): DiaUsuario[] {
  const grupos = new Map<string, DiaUsuario>();
  for (const e of eventos) {
    const clave = `${e.fecha}|${e.usuario_id ?? e.email ?? "?"}`;
    let g = grupos.get(clave);
    if (!g) {
      g = {
        clave,
        fecha: e.fecha,
        usuario: e.usuario || e.email || "—",
        primera: e.fecha_hora,
        ultima: e.fecha_hora,
        chips: [],
        eventos: [],
      };
      grupos.set(clave, g);
    }
    g.eventos.push(e);
    if (e.fecha_hora < g.primera) g.primera = e.fecha_hora;
    if (e.fecha_hora > g.ultima) g.ultima = e.fecha_hora;
  }
  for (const g of grupos.values()) {
    const cuenta = new Map<string, number>();
    for (const e of g.eventos) {
      const b = e.bloque || "Otros";
      cuenta.set(b, (cuenta.get(b) ?? 0) + 1);
    }
    g.chips = [...cuenta.entries()].map(([bloque, n]) => ({ bloque, n }));
    g.eventos.sort((a, b) => (a.fecha_hora < b.fecha_hora ? -1 : 1));
  }
  return [...grupos.values()].sort((a, b) =>
    a.fecha !== b.fecha ? (a.fecha < b.fecha ? 1 : -1) : a.usuario.localeCompare(b.usuario),
  );
}

// ── Enlace público de la vista de uso ───────────────────────────────────────
// Tabla uso_enlace_publico (solo admin por RLS). La BD genera el token (64
// hex); crear = insert {nombre, expira_en}; revocar = revocado_en. No está en
// types.ts todavía, de ahí los `as never`.

export interface EnlacePublico {
  id: string;
  token: string;
  nombre: string;
  creado_por: string | null;
  creado_en: string;
  expira_en: string;
  revocado_en: string | null;
  accesos: number;
  ultimo_acceso: string | null;
}

export type EstadoEnlace = "Activo" | "Vencido" | "Revocado";

export function estadoEnlace(e: EnlacePublico, ahora = Date.now()): EstadoEnlace {
  if (e.revocado_en) return "Revocado";
  if (new Date(e.expira_en).getTime() <= ahora) return "Vencido";
  return "Activo";
}

/** {origen}/uso/compartido/{token} */
export function urlEnlacePublico(token: string): string {
  return `${window.location.origin}/uso/compartido/${token}`;
}

export async function listarEnlacesPublicos(): Promise<EnlacePublico[]> {
  const { data, error } = await supabase
    .from("uso_enlace_publico" as never)
    .select(
      "id, token, nombre, creado_por, creado_en, expira_en, revocado_en, accesos, ultimo_acceso",
    )
    .order("creado_en", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as EnlacePublico[];
}

export async function crearEnlacePublico(nombre: string, dias: number): Promise<EnlacePublico> {
  const expira_en = new Date(Date.now() + dias * 86400000).toISOString();
  const { data, error } = await supabase
    .from("uso_enlace_publico" as never)
    .insert({ nombre, expira_en } as never)
    .select(
      "id, token, nombre, creado_por, creado_en, expira_en, revocado_en, accesos, ultimo_acceso",
    )
    .single();
  if (error) throw new Error(error.message);
  return data as unknown as EnlacePublico;
}

export async function revocarEnlacePublico(id: string): Promise<void> {
  const { error } = await supabase
    .from("uso_enlace_publico" as never)
    .update({ revocado_en: new Date().toISOString() } as never)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// ── Vista pública (sin login) ───────────────────────────────────────────────
// RPC que anon puede ejecutar: validan la clave y el rango. Solo entidades:
// ni nombres ni conteo de usuarios. Los errores se reducen a dos mensajes
// conocidos o uno genérico, sin detalle técnico para quien mira el enlace.

export const MSG_ENLACE_INVALIDO = "Enlace no válido o vencido";
export const MSG_RANGO_NO_PERMITIDO = "Rango de fechas no permitido";
/** Largo máximo del rango que aceptan las RPC públicas. */
export const MAX_DIAS_PUBLICO = 366;

/** El token lo genera la BD: 64 caracteres hexadecimales. */
export function tokenConForma(token: string): boolean {
  return /^[0-9a-f]{64}$/i.test(token);
}

function errorPublico(e: { message?: string } | null): Error {
  const m = e?.message ?? "";
  if (m.includes(MSG_ENLACE_INVALIDO)) return new Error(MSG_ENLACE_INVALIDO);
  if (m.includes(MSG_RANGO_NO_PERMITIDO)) return new Error(MSG_RANGO_NO_PERMITIDO);
  return new Error("No se pudieron cargar los datos. Intenta recargar la página.");
}

export async function fetchUsoPublicoEntidad(token: string, r: Rango): Promise<UsoEntidadBase[]> {
  const { data, error } = await supabase.rpc(
    "fn_uso_publico_entidad" as never,
    {
      p_token: token,
      p_desde: r.desde,
      p_hasta: r.hasta,
    } as never,
  );
  if (error) throw errorPublico(error);
  return (data ?? []) as unknown as UsoEntidadBase[];
}

export async function fetchUsoPublicoDiario(token: string, r: Rango): Promise<UsoDiarioRow[]> {
  const { data, error } = await supabase.rpc(
    "fn_uso_publico_diario" as never,
    {
      p_token: token,
      p_desde: r.desde,
      p_hasta: r.hasta,
    } as never,
  );
  if (error) throw errorPublico(error);
  return (data ?? []) as unknown as UsoDiarioRow[];
}
