import { normalizarFinancieroEstado, type FinancieroEstado } from "@/components/financiero-trimestral-estado";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchCabecerasControl,
  fetchPasosActivos,
  type PasoPendiente,
  type ReporteCabecera,
} from "@/lib/no-objecion";
import { perfilPeldanoLabel } from "@/lib/reporte-shared";

// Tablero de envíos del trimestral para Dirección General (solo lectura).
//
// Por entidad y por ruta (técnico / financiero) dice en qué está el reporte del
// trimestre y cuánto contenido tiene cargado, para que Dirección sepa antes de
// entrar si hay algo que revisar. El estado formal sale del motor de no
// objeción (reporte_cabecera); "Elaborando" se deriva del contenido cuando no
// hay envío: una entidad puede tener todo su financiero registrado sin haber
// abierto la ruta de aprobación.
//
// Acceso: todas las tablas leídas filtran con puede_ver_entidad(), que da TRUE
// para direccion_general (verificado en BD, auditoría DG01 del 21-oct-2026).

export type EstadoEnvio = "sin_avance" | "elaborando" | "enviado" | "observado" | "aprobado";

export const ESTADO_ENVIO_ORDEN: EstadoEnvio[] = ["elaborando", "enviado", "observado", "aprobado", "sin_avance"];

export const ESTADO_ENVIO_LABEL: Record<EstadoEnvio, string> = {
  sin_avance: "Sin iniciar",
  elaborando: "En elaboración",
  enviado: "Enviado",
  observado: "Observado",
  aprobado: "Aprobado",
};

export const ESTADO_ENVIO_AYUDA: Record<EstadoEnvio, string> = {
  sin_avance: "No hay nada cargado en el trimestre",
  elaborando: "Hay contenido cargado, aún no se envía",
  enviado: "Enviado y en revisión en la cadena",
  observado: "Devuelto a la entidad para corregir",
  aprobado: "Aprobado y cerrado",
};

export type EnvioRuta = {
  estado: EstadoEnvio;
  /** Estado tal como está en el motor (null = sin cabecera). */
  motor: string | null;
  /** Peldaño que tiene el reporte ahora (solo enviado / en revisión). */
  enManos: string | null;
  enviadoAt: string | null;
  /** FE-D1: quién envió (autor de la cabecera). */
  autor: string | null;
  /** FE-D1: PDF firmado del financiero (de v_financiero_trimestral_estado). */
  pdf?: string | null;
};

export type EnvioEntidad = {
  entidadId: string;
  tec: EnvioRuta;
  fin: EnvioRuta;
  productosTec: number;
  compSeco: number;
  compCm: number;
  cnm: number;
};

const PAGINA = 1000; // tope de filas por respuesta de PostgREST
const MAX_PAGINAS = 50;

/** Lee todas las páginas de una consulta (sin esto, más de 1000 filas se cortan en silencio). */
async function todasLasPaginas<T>(
  armar: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let p = 0; p < MAX_PAGINAS; p++) {
    const { data, error } = await armar(p * PAGINA, p * PAGINA + PAGINA - 1);
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

export function estadoDesdeMotor(motor: string | null, tieneContenido: boolean): EstadoEnvio {
  switch (motor) {
    case "aprobado":
      return "aprobado";
    case "observado":
      return "observado";
    case "enviado":
    case "en_revision":
      return "enviado";
    default:
      return tieneContenido ? "elaborando" : "sin_avance";
  }
}

function ruta(cab: ReporteCabecera | undefined, paso: PasoPendiente | undefined, tieneContenido: boolean): EnvioRuta {
  const motor = cab?.estado ?? null;
  const estado = estadoDesdeMotor(motor, tieneContenido);
  return {
    estado,
    motor,
    enManos: estado === "enviado" && paso ? perfilPeldanoLabel(paso.perfil_requerido) : null,
    enviadoAt: cab?.enviado_at ?? null,
    autor: cab?.autor_nombre ?? null,
  };
}

export async function fetchEnviosTrimestre(entIds: string[], periodo: string): Promise<Map<string, EnvioEntidad>> {
  const tipos = ["trimestral", "trimestral_financiero"] as const;
  const ents = new Set(entIds);

  const [cabeceras, pasos, resultados, productos, actividades, comprobantes, cnm, tecnico] = await Promise.all([
    fetchCabecerasControl([...tipos], periodo),
    fetchPasosActivos([...tipos], periodo),
    todasLasPaginas<{ id: string; entidad_id: string }>((a, b) =>
      supabase.from("resultados").select("id, entidad_id").order("id").range(a, b),
    ),
    todasLasPaginas<{ id: string; resultado_id: string }>((a, b) =>
      supabase.from("productos").select("id, resultado_id").order("id").range(a, b),
    ),
    todasLasPaginas<{ id: string; producto_id: string }>((a, b) =>
      supabase.from("actividades").select("id, producto_id").order("id").range(a, b),
    ),
    todasLasPaginas<{ actividad_id: string | null; fuente: string | null }>((a, b) =>
      supabase.from("comprobantes").select("actividad_id, fuente").eq("periodo", periodo).order("id").range(a, b),
    ),
    todasLasPaginas<{ entidad_id: string }>((a, b) =>
      supabase.from("valorizaciones_cnm").select("entidad_id").eq("periodo", periodo).order("id").range(a, b),
    ),
    todasLasPaginas<{ producto_id: string }>((a, b) =>
      supabase.from("avance_trimestral_producto").select("producto_id").eq("periodo", periodo).order("producto_id").range(a, b),
    ),
  ]);

  // FE-D1 (P71): el estado del financiero sale de v_financiero_trimestral_estado.
  // Si la vista no responde, se usa la cabecera del motor como antes.
  const finVista = new Map<string, FinancieroEstado>();
  try {
    const { data, error } = await supabase
      .from("v_financiero_trimestral_estado" as never)
      .select("*")
      .eq("periodo", periodo);
    if (error) throw error;
    for (const r of (data ?? []) as Record<string, unknown>[]) {
      const f = normalizarFinancieroEstado(r);
      if (f.entidadId) finVista.set(f.entidadId, f);
    }
  } catch {
    /* sin vista: cabecera del motor */
  }

  // Cadena actividad → producto → resultado → entidad (los comprobantes no llevan entidad).
  const entDeResultado = new Map(resultados.map((r) => [r.id, r.entidad_id]));
  const entDeProducto = new Map<string, string>();
  productos.forEach((p) => {
    const e = entDeResultado.get(p.resultado_id);
    if (e) entDeProducto.set(p.id, e);
  });
  const entDeActividad = new Map<string, string>();
  actividades.forEach((a) => {
    const e = entDeProducto.get(a.producto_id);
    if (e) entDeActividad.set(a.id, e);
  });

  const conteo = new Map<string, { productos: Set<string>; seco: number; cm: number; cnm: number }>();
  const de = (e: string) => {
    let c = conteo.get(e);
    if (!c) {
      c = { productos: new Set(), seco: 0, cm: 0, cnm: 0 };
      conteo.set(e, c);
    }
    return c;
  };
  comprobantes.forEach((c) => {
    const e = c.actividad_id ? entDeActividad.get(c.actividad_id) : undefined;
    if (!e) return;
    // Los comprobantes con fuente CNM son de la carga histórica; el CNM del
    // trimestre vive en valorizaciones_cnm.
    if ((c.fuente ?? "SECO") === "SECO") de(e).seco++;
    else if (c.fuente === "CM") de(e).cm++;
  });
  cnm.forEach((v) => de(v.entidad_id).cnm++);
  tecnico.forEach((t) => {
    const e = entDeProducto.get(t.producto_id);
    if (e) de(e).productos.add(t.producto_id);
  });

  const cab = new Map<string, ReporteCabecera>();
  cabeceras.forEach((c) => cab.set(`${c.entidad_id}|${c.tipo_reporte}`, c));
  const paso = new Map<string, PasoPendiente>();
  pasos.forEach((p) => paso.set(`${p.entidad_id}|${p.tipo_reporte}`, p));

  const out = new Map<string, EnvioEntidad>();
  ents.forEach((e) => {
    const c = conteo.get(e);
    const productosTec = c?.productos.size ?? 0;
    const compSeco = c?.seco ?? 0;
    const compCm = c?.cm ?? 0;
    const nCnm = c?.cnm ?? 0;
    out.set(e, {
      entidadId: e,
      tec: ruta(cab.get(`${e}|trimestral`), paso.get(`${e}|trimestral`), productosTec > 0),
      fin: (() => {
        const base = ruta(
          cab.get(`${e}|trimestral_financiero`),
          paso.get(`${e}|trimestral_financiero`),
          compSeco + compCm + nCnm > 0,
        );
        const v = finVista.get(e);
        if (!v) return base;
        const motor = v.validado ? "aprobado" : v.estado;
        return {
          ...base,
          motor,
          estado: estadoDesdeMotor(motor, compSeco + compCm + nCnm > 0),
          pdf: v.pdf,
        };
      })(),
      productosTec,
      compSeco,
      compCm,
      cnm: nCnm,
    });
  });
  return out;
}
