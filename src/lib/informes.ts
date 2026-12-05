import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaNumerica } from "@/lib/fecha";
import type { PerfilUsuario } from "@/lib/perfiles";

// Pantalla "Informes" 1B. El front SOLO LEE las vistas de la base (P292 a P295):
// `v_informe_estado`, `v_informe_historial` y `v_informe_bandeja`. No están en
// los tipos generados de Supabase; se consultan con cast (`as never`), igual que
// el motor de no objeción (src/lib/no-objecion.ts). El alcance lo da la base
// (`puede_ver_entidad`); aquí no se recalcula ningún estado.

export type TipoInforme =
  | "mensual"
  | "trimestral"
  | "trimestral_financiero"
  | "semestral"
  | "anual";

export type EstadoInforme = "aprobado" | "enviado" | "observado" | "en_elaboracion" | "sin_avance";

export type Mecanismo = "A" | "B";

/** Fila de `v_informe_estado`: una por entidad × tipo × periodo. */
export type InformeEstado = {
  entidad_id: string;
  entidad: string;
  mecanismo: string | null;
  tipo_informe: TipoInforme;
  tipo_etiqueta: string;
  anio: number;
  periodo: string;
  periodo_num: number;
  periodo_etiqueta: string;
  periodo_iniciado: boolean | null;
  cabecera_id: string | null;
  estado_ruta: string | null;
  estado: EstadoInforme;
  con_quien_perfil: string | null;
  con_quien_codigo: string | null;
  con_quien_rol: string | null;
  fecha_ultimo_estado: string | null;
  dias: number | null;
  enviado_at: string | null;
  observacion_texto: string | null;
  observado_por_perfil: string | null;
  tiene_datos: boolean | null;
};

/** Orden de los grupos de columnas de la tabla y de las opciones del selector. */
export const TIPOS_INFORME: { valor: TipoInforme; etiqueta: string }[] = [
  { valor: "mensual", etiqueta: "Mensual" },
  { valor: "trimestral", etiqueta: "Trimestral técnico" },
  { valor: "trimestral_financiero", etiqueta: "Trimestral financiero" },
  { valor: "semestral", etiqueta: "Semestral" },
  { valor: "anual", etiqueta: "Anual" },
];

/** La plataforma muestra informes desde enero de 2026 (decisión del 3-dic-2026). */
export const ANIO_INICIAL_INFORMES = 2026;

/**
 * Umbral de alerta de "N días contigo" (se pinta en rojo cuando lo supera).
 * SIN DEFINIR por el Programa: 7 es el valor de ejemplo de la maqueta. Se cambia
 * solo aquí.
 */
export const UMBRAL_ALERTA_DIAS = 7;

/**
 * Recorte de mecanismo que pone la pantalla (la base deja ver A y B a todos los
 * perfiles internos; el CORE ya viene recortado por la base). Sin entrada en
 * este mapa: el perfil ve los dos mecanismos.
 */
export const MECANISMO_FIJO_POR_PERFIL: Partial<Record<PerfilUsuario, Mecanismo>> = {
  asesora_politicas_publicas: "A",
  coordinador_cadenas_valor: "B",
};

/**
 * Alcance de la pantalla "Informes" para un perfil: las filas que ya recortó la
 * base (`puede_ver_entidad`) más el recorte de mecanismo de
 * `MECANISMO_FIJO_POR_PERFIL`, que solo pone el front. Lo usan la tabla de
 * estado y la descarga en Excel: los dos ven exactamente lo mismo.
 */
export function filtrarAlcanceInformes<T extends { mecanismo: string | null }>(
  filas: T[],
  perfil: PerfilUsuario | null | undefined,
): T[] {
  const fijo = perfil ? MECANISMO_FIJO_POR_PERFIL[perfil] : undefined;
  return fijo ? filas.filter((f) => normalizarMecanismo(f.mecanismo) === fijo) : filas;
}

export function normalizarMecanismo(m: string | null | undefined): Mecanismo | null {
  const s = String(m ?? "")
    .trim()
    .toUpperCase();
  if (!s) return null;
  if (s.endsWith("B")) return "B";
  if (s.endsWith("A")) return "A";
  return null;
}

/** Clave estable de un informe (entidad × tipo × periodo). */
export function claveInforme(f: Pick<InformeEstado, "entidad_id" | "tipo_informe" | "periodo">) {
  return `${f.entidad_id}|${f.tipo_informe}|${f.periodo}`;
}

const ROLES_FEMENINOS = /^(asesora|entidad|direcci[oó]n)/i;

/** "con el Coordinador…", "con la Asesora…", "con Dirección General". */
export function conRol(rol: string | null | undefined): string {
  const r = (rol ?? "").trim();
  if (!r) return "";
  if (/^direcci[oó]n/i.test(r)) return r;
  return `${ROLES_FEMENINOS.test(r) ? "la" : "el"} ${r}`;
}

/** Línea de estado de la franja, con la fecha del último estado (dd/mm/aaaa). */
export function lineaEstado(f: InformeEstado): string {
  const fecha = f.fecha_ultimo_estado ? formatFechaNumerica(f.fecha_ultimo_estado, "") : "";
  switch (f.estado) {
    case "enviado":
      return [
        "Enviado",
        f.con_quien_rol ? `con ${conRol(f.con_quien_rol)}` : "",
        fecha ? `desde el ${fecha}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    case "aprobado":
      return `${fecha ? `Aprobado el ${fecha}` : "Aprobado"} · ruta cerrada`;
    case "observado":
      return `${fecha ? `Observado el ${fecha}` : "Observado"} · con la entidad implementadora, para corregir`;
    case "en_elaboracion":
      return [
        "En elaboración",
        "con la entidad implementadora",
        fecha ? `último cambio el ${fecha}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
    default:
      return "Sin iniciar";
  }
}

/** Título de un informe: `ENTIDAD · Tipo de informe y periodo · año`. */
export function tituloInforme(f: InformeEstado): string {
  const periodo = f.tipo_informe === "anual" ? "" : ` ${f.periodo_etiqueta}`;
  return `${f.entidad} · ${f.tipo_etiqueta}${periodo} · ${f.anio}`;
}

const PAGINA = 1000;

/** Estado de todos los informes de un año, de las entidades que el usuario puede ver. */
export async function fetchInformeEstado(anio: number): Promise<InformeEstado[]> {
  const filas: InformeEstado[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await supabase
      .from("v_informe_estado" as never)
      .select("*")
      .eq("anio", anio)
      .order("entidad", { ascending: true })
      .order("entidad_id", { ascending: true })
      .order("tipo_informe", { ascending: true })
      .order("periodo_num", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    const lote = (data ?? []) as unknown as InformeEstado[];
    filas.push(...lote);
    if (lote.length < PAGINA) break;
  }
  return filas;
}

/** Filas de un mes puntual (para el mes del Q siguiente en la descarga en Excel). */
export async function fetchInformeEstadoMensual(
  anio: number,
  mes: number,
): Promise<InformeEstado[]> {
  const { data, error } = await supabase
    .from("v_informe_estado" as never)
    .select("*")
    .eq("anio", anio)
    .eq("tipo_informe", "mensual")
    .eq("periodo_num", mes)
    .range(0, PAGINA - 1);
  if (error) throw error;
  return (data ?? []) as unknown as InformeEstado[];
}

export const INFORMES_KEY = "informes-1b";

/** Ruta de "Informes" compartida por los roles que no son el Responsable MEL. */
export const INFORMES_URL = "/dashboard/informes";

/** Rutas que montan la pantalla "Informes" (la de MEL y la compartida). */
export type RutaInformes = "/dashboard/mel/informes" | typeof INFORMES_URL;

/** Perfiles que entran a "Informes" por la ruta compartida, con su entrada de menú. */
export const PERFILES_INFORMES_COMPARTIDO: PerfilUsuario[] = [
  "direccion_general",
  "asesora_politicas_publicas",
  "coordinador_cadenas_valor",
  "coordinador_regional",
  "responsable_administracion",
];

/** El perfil tiene entrada "Informes" en su menú (y contador de informes en espera). */
export function tieneInformes(perfil: PerfilUsuario): boolean {
  return perfil === "responsable_mel" || PERFILES_INFORMES_COMPARTIDO.includes(perfil);
}

export function useInformeEstado(anio: number) {
  return useQuery({
    queryKey: [INFORMES_KEY, "estado", anio],
    queryFn: () => fetchInformeEstado(anio),
  });
}

/** Contador del menú: informes que esperan la decisión del usuario. */
export function useInformesEsperaCount(activo: boolean) {
  return useQuery({
    queryKey: [INFORMES_KEY, "espera-count"],
    enabled: activo,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("v_informe_bandeja" as never)
        .select("cabecera_id", { count: "exact", head: true })
        .eq("bandeja", "espera");
      if (error) throw error;
      return count ?? 0;
    },
  });
}

/** Fila de `v_informe_historial`: un nodo del historial de un informe. */
export type InformeHistorialNodo = {
  cabecera_id: string;
  secuencia: number;
  tipo_nodo: "evento" | "lo_tiene" | "por_llegar";
  version: number | null;
  orden_paso: number | null;
  perfil: string | null;
  rol: string | null;
  codigo: string | null;
  accion: "enviado" | "visado" | "aprobado" | "observado" | null;
  etiqueta_estado: string | null;
  funcion: string | null;
  actor_nombre: string | null;
  comentarios: string | null;
  fecha: string | null;
  dias: number | null;
};

/** Historial de un informe enviado alguna vez, en el orden de la vista (`secuencia`). */
export async function fetchInformeHistorial(cabeceraId: string): Promise<InformeHistorialNodo[]> {
  const { data, error } = await supabase
    .from("v_informe_historial" as never)
    .select("*")
    .eq("cabecera_id", cabeceraId)
    .order("secuencia", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as InformeHistorialNodo[];
}

/**
 * Eventos del historial de varios informes (para saber quién aprobó u observó en
 * la descarga en Excel). Por lotes de 50 cabeceras, paginado.
 */
export async function fetchEventosHistorial(
  cabeceraIds: string[],
): Promise<Map<string, InformeHistorialNodo[]>> {
  const porCabecera = new Map<string, InformeHistorialNodo[]>();
  const LOTE = 50;
  for (let i = 0; i < cabeceraIds.length; i += LOTE) {
    const ids = cabeceraIds.slice(i, i + LOTE);
    for (let desde = 0; ; desde += PAGINA) {
      const { data, error } = await supabase
        .from("v_informe_historial" as never)
        .select("cabecera_id, secuencia, tipo_nodo, version, accion, rol")
        .in("cabecera_id", ids)
        .eq("tipo_nodo", "evento")
        .order("cabecera_id", { ascending: true })
        .order("secuencia", { ascending: true })
        .range(desde, desde + PAGINA - 1);
      if (error) throw error;
      const lote = (data ?? []) as unknown as InformeHistorialNodo[];
      for (const n of lote) {
        const lista = porCabecera.get(n.cabecera_id) ?? [];
        lista.push(n);
        porCabecera.set(n.cabecera_id, lista);
      }
      if (lote.length < PAGINA) break;
    }
  }
  return porCabecera;
}

export function useInformeHistorial(cabeceraId: string | null | undefined) {
  return useQuery({
    queryKey: [INFORMES_KEY, "historial", cabeceraId],
    enabled: !!cabeceraId,
    queryFn: () => fetchInformeHistorial(cabeceraId!),
  });
}

/** Fila de `v_informe_bandeja`. Depende del usuario que consulta (perfil y alcance). */
export type InformeBandeja = {
  bandeja: "espera" | "resuelto" | "en_cadena";
  cabecera_id: string;
  entidad_id: string;
  entidad: string;
  mecanismo: string | null;
  tipo_informe: TipoInforme;
  tipo_etiqueta: string;
  anio: number;
  periodo: string;
  periodo_etiqueta: string;
  estado: EstadoInforme;
  con_quien_perfil: string | null;
  con_quien_codigo: string | null;
  con_quien_rol: string | null;
  fecha_ultimo_estado: string | null;
  dias: number | null;
  mi_funcion: string | null;
  previo_accion: string | null;
  previo_perfil: string | null;
  previo_rol: string | null;
  previo_fecha: string | null;
  reenviado_tras_mi_observacion: boolean | null;
  mi_accion: string | null;
  mi_fecha: string | null;
  mi_actor_nombre: string | null;
  mi_comentario: string | null;
};

export async function fetchInformeBandeja(): Promise<InformeBandeja[]> {
  const { data, error } = await supabase.from("v_informe_bandeja" as never).select("*");
  if (error) throw error;
  return (data ?? []) as unknown as InformeBandeja[];
}

export function useInformeBandeja() {
  return useQuery({
    queryKey: [INFORMES_KEY, "bandeja"],
    queryFn: fetchInformeBandeja,
  });
}

/**
 * Nombre de la función del perfil, en minúsculas, para los títulos de la bandeja
 * ("Esperan tu …"). El Coordinador de Cadenas de Valor da "aprobación" o
 * "aprobación final" según el informe: su título dice "aprobación" y cada fila
 * lleva la función que le toca (`mi_funcion` de la vista).
 */
export const FUNCION_POR_PERFIL: Partial<Record<PerfilUsuario, string>> = {
  responsable_mel: "validación",
  responsable_administracion: "validación",
  coordinador_regional: "aprobación",
  asesora_politicas_publicas: "aprobación",
  coordinador_cadenas_valor: "aprobación",
  direccion_general: "aprobación final",
};

/** Lo que hace falta para abrir o descargar un informe (lo traen las tres vistas). */
export type InformeRef = Pick<
  InformeEstado,
  "entidad_id" | "entidad" | "mecanismo" | "tipo_informe" | "periodo" | "anio"
>;

/** Nombre completo de cada rol, como lo pide el diseño. */
export const ROL_POR_PERFIL: Record<string, string> = {
  entidad_implementadora: "Entidad implementadora",
  coordinador_regional: "Coordinador Regional (CORE)",
  coordinador_cadenas_valor: "Coordinador de Cadenas de Valor",
  asesora_politicas_publicas: "Asesora de Políticas Públicas",
  responsable_administracion: "Responsable de Administración",
  responsable_mel: "Responsable MEL",
  direccion_general: "Dirección General",
};

/** Estado de un informe puntual (entidad × tipo × periodo), o null si la vista no lo trae. */
export function useInformeDe(
  entidadId: string,
  tipo: TipoInforme | null,
  periodo: string | null | undefined,
) {
  return useQuery({
    queryKey: [INFORMES_KEY, "estado-uno", entidadId, tipo, periodo],
    enabled: !!tipo && !!periodo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_informe_estado" as never)
        .select("*")
        .eq("entidad_id", entidadId)
        .eq("tipo_informe", tipo!)
        .eq("periodo", periodo!)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as unknown as InformeEstado | null;
    },
  });
}

/** Peldaño pendiente del perfil en un informe: lo que piden `fn_visar_reporte_paso`
 *  y `fn_observar_reporte_paso`. Sale de la vista existente del motor. */
export function usePasoPendiente(
  cabeceraId: string | null | undefined,
  perfil: string,
  activo: boolean,
) {
  return useQuery({
    queryKey: [INFORMES_KEY, "paso-pendiente", cabeceraId, perfil],
    enabled: activo && !!cabeceraId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_reporte_paso_pendiente" as never)
        .select("paso_id")
        .eq("cabecera_id", cabeceraId!)
        .eq("perfil_requerido", perfil)
        .maybeSingle();
      if (error) throw error;
      return ((data as unknown as { paso_id: string } | null)?.paso_id ?? null) as string | null;
    },
  });
}

/** Pestañas del informe abierto: las mismas que tiene la Asesora en Iniciativas. */
export type SeccionEntidad =
  | "ficha"
  | "planificacion"
  | "presupuesto"
  | "avance"
  | "mensual"
  | "trimestral"
  | "semestral"
  | "anual";

export const SECCIONES_ENTIDAD: { valor: SeccionEntidad; etiqueta: string }[] = [
  { valor: "ficha", etiqueta: "Resumen ejecutivo" },
  { valor: "planificacion", etiqueta: "Planificación física y financiera" },
  { valor: "presupuesto", etiqueta: "Ejecución presupuestal por actividad" },
  { valor: "avance", etiqueta: "Avance de ejecución" },
  { valor: "mensual", etiqueta: "Reporte mensual" },
  { valor: "trimestral", etiqueta: "Informe trimestral" },
  { valor: "semestral", etiqueta: "Informe semestral" },
  { valor: "anual", etiqueta: "Informe anual" },
];

export type BusquedaInformeAbierto = {
  seccion?: SeccionEntidad;
  /** Solo en "Informe trimestral": técnico (por defecto) o financiero. */
  tipo?: "trimestral" | "trimestral_financiero";
  periodo?: string;
};

export function validarBusquedaInformeAbierto(s: Record<string, unknown>): BusquedaInformeAbierto {
  const seccion = SECCIONES_ENTIDAD.find((x) => x.valor === s.seccion)?.valor;
  return {
    seccion,
    tipo:
      s.tipo === "trimestral_financiero"
        ? "trimestral_financiero"
        : s.tipo === "trimestral"
          ? "trimestral"
          : undefined,
    periodo:
      typeof s.periodo === "string" && s.periodo
        ? s.periodo
        : typeof s.periodo === "number"
          ? String(s.periodo)
          : undefined,
  };
}

/** Búsqueda con la que se abre un informe desde la tabla, la franja o las listas. */
export function busquedaParaAbrir(r: InformeRef): BusquedaInformeAbierto {
  const esTrimestral =
    r.tipo_informe === "trimestral" || r.tipo_informe === "trimestral_financiero";
  return {
    seccion: esTrimestral ? "trimestral" : (r.tipo_informe as SeccionEntidad),
    tipo: esTrimestral ? (r.tipo_informe as "trimestral" | "trimestral_financiero") : undefined,
    periodo: r.periodo,
  };
}
