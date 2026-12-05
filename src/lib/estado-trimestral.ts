import { supabase } from "@/integrations/supabase/client";

/**
 * SUP-EST-01 (9-nov-2026). Estado visible del trimestral técnico y financiero por
 * entidad, para los paneles de supervisión. Sale de `v_estado_reporte_trimestral`
 * (P101), no solo de `reporte_cabecera`: la cabecera recién existe al enviar, así
 * que una entidad que está trabajando sin enviar salía "No iniciado".
 *
 * Regla (la calcula la BD):
 *   cabecera enviada / en revisión / observada / aprobada -> ese estado
 *   sin cabecera enviada, pero con datos del trimestre    -> en_elaboracion
 *   nada                                                  -> sin_avance
 * `sin_datos`: enviado u observado sin ningún dato (viene null sin cabecera).
 *
 * Alcance: la vista ya filtra con puede_ver_entidad(); no se filtra en el cliente.
 */

export type EstadoTrimestral =
  | "sin_avance"
  | "en_elaboracion"
  | "enviado"
  | "en_revision"
  | "observado"
  | "aprobado";

const ESTADOS: EstadoTrimestral[] = ["sin_avance", "en_elaboracion", "enviado", "en_revision", "observado", "aprobado"];

function normalizar(e: string | null | undefined): EstadoTrimestral {
  return (ESTADOS as string[]).includes(e ?? "") ? (e as EstadoTrimestral) : "sin_avance";
}

export type FilaEstadoTrimestral = {
  tec: EstadoTrimestral;
  tecSinDatos: boolean;
  fin: EstadoTrimestral;
  finSinDatos: boolean;
  mesesConDatos: number;
  mesesEnviados: number;
};

export const FILA_VACIA: FilaEstadoTrimestral = {
  tec: "sin_avance",
  tecSinDatos: false,
  fin: "sin_avance",
  finSinDatos: false,
  mesesConDatos: 0,
  mesesEnviados: 0,
};

type Row = {
  entidad_id: string;
  tec_estado: string | null;
  tec_sin_datos: boolean | null;
  fin_estado: string | null;
  fin_sin_datos: boolean | null;
  mensual_meses_con_datos: number | null;
  mensual_meses_enviados: number | null;
};

/** Estado por entidad en un trimestre (YYYY-Qn). Llave: entidad_id. */
export async function fetchEstadoTrimestral(periodo: string): Promise<Map<string, FilaEstadoTrimestral>> {
  const { data, error } = await supabase
    .from("v_estado_reporte_trimestral" as never)
    .select(
      "entidad_id, tec_estado, tec_sin_datos, fin_estado, fin_sin_datos, mensual_meses_con_datos, mensual_meses_enviados",
    )
    .eq("periodo", periodo);
  if (error) throw error;
  const m = new Map<string, FilaEstadoTrimestral>();
  ((data ?? []) as unknown as Row[]).forEach((r) => {
    m.set(r.entidad_id, {
      tec: normalizar(r.tec_estado),
      tecSinDatos: r.tec_sin_datos === true,
      fin: normalizar(r.fin_estado),
      finSinDatos: r.fin_sin_datos === true,
      mesesConDatos: Number(r.mensual_meses_con_datos ?? 0),
      mesesEnviados: Number(r.mensual_meses_enviados ?? 0),
    });
  });
  return m;
}

export const ESTADO_TRIM_LABEL: Record<EstadoTrimestral, string> = {
  sin_avance: "Sin iniciar",
  en_elaboracion: "En elaboración",
  enviado: "Enviado",
  en_revision: "En revisión",
  observado: "Observado",
  aprobado: "Aprobado",
};

export function estadoTrimClasses(e: EstadoTrimestral) {
  switch (e) {
    case "aprobado":
      return "bg-emerald-100 text-emerald-800";
    case "enviado":
    case "en_revision":
      return "bg-sky-100 text-sky-800";
    case "observado":
      return "bg-red-100 text-red-800";
    case "en_elaboracion":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-muted text-muted-foreground";
  }
}

/** Ya salió de la entidad alguna vez (enviado, en revisión, observado o aprobado). */
export function trimFueEnviado(e: EstadoTrimestral): boolean {
  return e === "enviado" || e === "en_revision" || e === "observado" || e === "aprobado";
}

/** Pendientes primero: lo que no se envió, después lo devuelto, lo que está en la cadena y lo aprobado. */
export const ESTADO_TRIM_ORDEN: Record<EstadoTrimestral, number> = {
  sin_avance: 0,
  en_elaboracion: 1,
  observado: 2,
  enviado: 3,
  en_revision: 4,
  aprobado: 5,
};
