import { supabase } from "@/integrations/supabase/client";
import { emitirAlerta, type AlertaSeveridad } from "@/lib/alertas";

export type EstadoReporte =
  | "no_iniciado"
  | "en_progreso"
  | "enviado"
  | "en_revision"
  | "observado"
  | "aprobado";

export const ESTADO_LABEL: Record<EstadoReporte, string> = {
  no_iniciado: "Sin iniciar",
  en_progreso: "En elaboración",
  enviado: "Enviado",
  en_revision: "En revisión",
  observado: "Observado",
  aprobado: "Aprobado",
};

export function estadoClasses(e: EstadoReporte) {
  switch (e) {
    case "aprobado":
      return "bg-emerald-100 text-emerald-800";
    case "enviado":
    case "en_revision":
      return "bg-sky-100 text-sky-800";
    case "observado":
      return "bg-red-100 text-red-800";
    case "en_progreso":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-muted text-muted-foreground";
  }
}

/** REC-04: rol del peldaño del motor de no-objeción → etiqueta legible para el
 *  MEL. Mapeo de UI; no cambia el valor almacenado en el motor. Los perfiles son
 *  los que montan las bandejas de revisor (mensual/trimestral técnico/financiero). */
export const PERFIL_PELDANO_LABEL: Record<string, string> = {
  asesora_politicas_publicas: "Monitoreo",
  coordinador_regional: "Monitoreo",
  coordinador_cadenas_valor: "Monitoreo",
  responsable_administracion: "Administración",
  // FE-C3: peldaños de las cadenas semestral y anual (P75).
  responsable_mel: "Monitoreo",
  direccion_general: "Monitoreo",
};

export function perfilPeldanoLabel(perfil: string | null | undefined): string {
  if (!perfil) return "—";
  return PERFIL_PELDANO_LABEL[perfil] ?? perfil;
}

/** Estado agregado: el "peor" estado presente gana. */
export function aggregateEstado(rows: { estado: EstadoReporte }[]): EstadoReporte {
  if (rows.length === 0) return "no_iniciado";
  const order: EstadoReporte[] = [
    "observado",
    "no_iniciado",
    "en_progreso",
    "enviado",
    "en_revision",
    "aprobado",
  ];
  const present = new Set(rows.map((r) => r.estado));
  for (const e of order) if (present.has(e)) return e;
  return "no_iniciado";
}

export type NivelReporte = "mensual" | "trimestral" | "semestral" | "anual";

const NIVEL_LABEL: Record<NivelReporte, string> = {
  mensual: "mensual",
  trimestral: "trimestral",
  semestral: "semestral",
  anual: "anual",
};

export function formatPeriodo(nivel: NivelReporte, periodo: string): string {
  if (nivel === "mensual") {
    const [y, m] = periodo.split("-").map(Number);
    if (!y || !m) return periodo;
    return new Date(y, m - 1, 1).toLocaleDateString("es-PE", {
      month: "long",
      year: "numeric",
    });
  }
  if (nivel === "trimestral") {
    const [y, q] = periodo.split("-Q");
    const labels = ["1er", "2do", "3er", "4to"];
    return `${labels[Number(q) - 1] ?? q} trimestre ${y}`;
  }
  if (nivel === "semestral") {
    const [y, s] = periodo.split("-S");
    return `${s === "1" ? "1er" : "2do"} semestre ${y}`;
  }
  return `Año ${periodo}`;
}

/** Emite la alerta de "reporte enviado" hacia el coordinador correspondiente. */
export async function emitReporteAlerta(args: {
  nivel: NivelReporte;
  entidadId: string;
  periodo: string;
  cantidadActividades: number;
}) {
  const { nivel, entidadId, periodo, cantidadActividades } = args;
  const { data: ent } = await supabase
    .from("entidades")
    .select("nombre, mecanismo")
    .eq("id", entidadId)
    .maybeSingle();
  const severidad: AlertaSeveridad = nivel === "anual" ? "alta" : "media";
  return emitirAlerta({
    clave: `reporte_enviado:${nivel}:${entidadId}:${periodo}`,
    entidad_id: entidadId,
    tipo: "reporte_enviado",
    severidad,
    mecanismo: (ent?.mecanismo ?? null) as "A" | "B" | null,
    titulo: `Reporte ${NIVEL_LABEL[nivel]} recibido · ${ent?.nombre ?? ""}`,
    descripcion: `La entidad envió el reporte ${NIVEL_LABEL[nivel]} de ${formatPeriodo(
      nivel,
      periodo,
    )} con ${cantidadActividades} actividades. Pendiente de validación.`,
    datos_contexto: { entidad_id: entidadId, periodo, nivel },
  });
}