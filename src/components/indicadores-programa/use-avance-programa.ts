import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fmtValorIndicador } from "@/lib/indicadores-dashboards";

export type TipoPeriodo = "trimestral" | "semestral" | "anual";
export type EstadoContrib = "borrador" | "enviado" | "en_revision" | "observado" | "aprobado";

export type AvanceContrib = {
  indicador_codigo: string;
  entidad_id: string;
  valor_numerico: number | null;
  descripcion_avance: string | null;
  estado: EstadoContrib;
  fecha_envio: string | null;
};

// Estados que cuentan como "reportado" (avance oficialmente cargado).
export const SUBMITTED = ["enviado", "en_revision", "aprobado"] as const;

export function esReportado(estado: EstadoContrib | "pendiente") {
  return (SUBMITTED as readonly string[]).includes(estado);
}

export function avanceKey(indicadorCodigo: string, entidadId: string) {
  return `${indicadorCodigo}::${entidadId}`;
}

export function estadoLabel(e: EstadoContrib | "pendiente") {
  return e === "pendiente"
    ? "Pendiente"
    : e === "borrador"
      ? "Borrador"
      : e === "enviado"
        ? "Enviado"
        : e === "en_revision"
          ? "En revisión"
          : e === "observado"
            ? "Observado"
            : "Aprobado";
}

export function estadoClass(e: EstadoContrib | "pendiente") {
  if (e === "aprobado" || e === "en_revision" || e === "enviado")
    return "border-emerald-500/40 text-emerald-700";
  if (e === "observado") return "border-amber-500/40 text-amber-700";
  if (e === "borrador") return "border-muted-foreground/30 text-muted-foreground";
  return "border-red-500/40 text-red-700";
}

/**
 * Lectura única del avance reportado de indicadores de programa (Universo 1).
 * Fuente compartida entre la vista del coordinador/asesora y la vista de solo
 * lectura de la entidad: evita duplicar la lógica de avance.
 *
 * Devuelve `contribByKey`, un Map con clave `indicador_codigo::entidad_id`.
 */
export function useAvancePrograma(params: {
  tipo_periodo: TipoPeriodo;
  anio: number;
  numeroForDb: number | null;
  codigos: string[];
  entidadIds: string[];
}) {
  const { tipo_periodo, anio, numeroForDb, codigos, entidadIds } = params;

  const query = useQuery({
    queryKey: ["ipg-avance", tipo_periodo, anio, numeroForDb, codigos, entidadIds],
    enabled: codigos.length > 0 && entidadIds.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("contribucion_indicador_programa")
        .select(
          "indicador_codigo, entidad_id, valor_numerico, descripcion_avance, estado, fecha_envio",
        )
        .eq("tipo_periodo", tipo_periodo)
        .eq("anio", anio)
        .in("indicador_codigo", codigos)
        .in("entidad_id", entidadIds);
      q = numeroForDb === null ? q.is("numero_periodo", null) : q.eq("numero_periodo", numeroForDb);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as AvanceContrib[];
    },
  });

  const contribs = useMemo(() => query.data ?? [], [query.data]);

  const contribByKey = useMemo(() => {
    const m = new Map<string, AvanceContrib>();
    for (const c of contribs) m.set(avanceKey(c.indicador_codigo, c.entidad_id), c);
    return m;
  }, [contribs]);

  return { contribs, contribByKey, isLoading: query.isLoading, error: query.error };
}

// ── ZOOM-05: logro del indicador (alcanzado / en retraso) ──────────────────
// Solo es calculable a nivel de indicador CONSOLIDADO: consolidado_mel.valor_consolidado
// vs meta del programa (meta_numerica del catálogo). NO existe meta por entidad, así que el
// seguimiento por-entidad no habla de logro: usa reporteLabel (estado de reporte).
// Umbral provisional (alcanzado = valor >= meta); sin proratear por periodo (P1/MEC-A-20).
export type LogroIndicador = "alcanzado" | "en_retraso" | "sin_dato";

/** Texto único para un indicador sin meta numérica cargada (meta_numerica NULL). */
export const META_POR_DEFINIR = "Meta por definir";

/**
 * IND-MEL-01: la meta del cálculo es `indicadores_programa_catalogo.meta_numerica`
 * (la edita MEL en la Leyenda de reporte). `meta_programa` es solo el texto
 * descriptivo de la ficha: no se parsea. NULL (o 0, que no sirve de divisor)
 * = sin meta: "Meta por definir" y sin %.
 */
export function parseMeta(metaNumerica: number | null | undefined): number | null {
  if (metaNumerica == null) return null;
  const n = Number(metaNumerica);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

/**
 * IND-MEL-01b: texto de la celda "Programado" / "Meta": la meta numérica (con
 * "S/" delante si la unidad de medida está en soles) o "Meta por definir".
 */
export function metaProgramadaLabel(
  metaNumerica: number | null | undefined,
  unidadMedida: string | null | undefined,
): string {
  const n = parseMeta(metaNumerica);
  return n != null ? fmtValorIndicador(n, unidadMedida) : META_POR_DEFINIR;
}

export function logroIndicador(consolidado: number | null, metaNum: number | null): LogroIndicador {
  if (consolidado == null || metaNum == null) return "sin_dato";
  return consolidado >= metaNum ? "alcanzado" : "en_retraso";
}

export function logroLabel(l: LogroIndicador) {
  return l === "alcanzado" ? "Alcanzado" : l === "en_retraso" ? "En retraso" : "Sin dato";
}

export function logroBadgeClass(l: LogroIndicador) {
  if (l === "alcanzado") return "bg-emerald-100 text-emerald-800";
  if (l === "en_retraso") return "bg-amber-100 text-amber-800";
  return "bg-muted text-muted-foreground";
}

export function logroDotClass(l: LogroIndicador) {
  if (l === "alcanzado") return "bg-emerald-500";
  if (l === "en_retraso") return "bg-amber-500";
  return "bg-muted-foreground/40";
}

// ── ZOOM-05: estado de reporte por entidad (Reportado / Pendiente / Observado) ──
// Reemplaza la etiqueta de flujo ("Enviado/Aprobado") en las vistas de SEGUIMIENTO
// por-entidad, donde no hay meta y no corresponde hablar de logro. El valor crudo de
// `estado` se conserva para la lógica (p. ej. habilitar acciones); esto es solo la etiqueta.
export type ReporteEstado = "reportado" | "pendiente" | "observado";

export function reporteEstado(e: EstadoContrib | "pendiente"): ReporteEstado {
  if (e === "observado") return "observado";
  return esReportado(e) ? "reportado" : "pendiente";
}

export function reporteLabel(e: EstadoContrib | "pendiente") {
  const r = reporteEstado(e);
  return r === "reportado" ? "Reportado" : r === "observado" ? "Observado" : "Pendiente";
}

export function reporteClass(e: EstadoContrib | "pendiente") {
  const r = reporteEstado(e);
  if (r === "reportado") return "border-emerald-500/40 text-emerald-700";
  if (r === "observado") return "border-amber-500/40 text-amber-700";
  return "border-muted-foreground/30 text-muted-foreground";
}
