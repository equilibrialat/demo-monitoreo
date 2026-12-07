import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import {
  fetchPasosPendientesTipos,
  fetchReportesObservados,
  fetchReportesAprobadosRecientes,
  fetchUltimasObservaciones,
  seccionLabel,
  type TipoReporte,
} from "@/lib/no-objecion";
import { formatPeriodo, perfilPeldanoLabel, type NivelReporte } from "@/lib/reporte-shared";

// ─────────────────────────────────────────────────────────────────────────────
// REC-05 · Derivación de la sección "Reportes" de la campana-hub.
// SOLO LECTURA del motor de no-objeción (reporte_cabecera / v_reporte_paso_pendiente
// / v_reporte_traza). Sin tabla nueva, sin RPC, sin correo. El comportamiento es un
// contador derivado en vivo: el ítem existe mientras el motor lo reporte y desaparece
// solo al actuar (visar / reenviar cambia el estado del motor). No hay "leído"
// persistido; el aviso informativo de "aprobado" se auto-expira con una ventana.
// ─────────────────────────────────────────────────────────────────────────────

/** Ventana temporal del aviso informativo de "reporte aprobado" (días sobre
 *  fecha_decision). Ajustable en un solo lugar. */
export const VENTANA_APROBADO_DIAS = 14;

const ALL_TIPOS: TipoReporte[] = ["mensual", "trimestral", "trimestral_financiero"];

/** Etiqueta legible del tipo de reporte del motor. */
export const TIPO_REPORTE_LABEL: Record<TipoReporte, string> = {
  mensual: "Reporte mensual",
  trimestral: "Trimestral técnico",
  trimestral_financiero: "Trimestral financiero",
  semestral: "Reporte semestral",
  anual: "Informe anual",
};

/** Nivel para formatPeriodo según el tipo del motor (ambos trimestrales usan el
 *  mismo formato de período "YYYY-Qn"). */
function nivelDeTipo(tipo: TipoReporte): NivelReporte {
  if (tipo === "semestral" || tipo === "anual") return tipo;
  return tipo === "mensual" ? "mensual" : "trimestral";
}

/** Clave de ruta ('mensual' | 'trimestral') según el tipo del motor. */
type RutaKey = "mensual" | "trimestral";
function rutaKeyDeTipo(tipo: TipoReporte): RutaKey {
  return tipo === "mensual" ? "mensual" : "trimestral";
}

// Rutas de la BANDEJA de cada perfil revisor (una por tipo). Literales `as const`
// para que <Link to=...> las acepte como rutas conocidas del router.
const RUTA_REVISOR = {
  asesora_politicas_publicas: {
    mensual: "/dashboard/asesora/mensual",
    trimestral: "/dashboard/asesora/trimestral",
  },
  coordinador_regional: {
    mensual: "/dashboard/coordinador-regional/mensual",
    trimestral: "/dashboard/coordinador-regional/trimestral",
  },
  coordinador_cadenas_valor: {
    mensual: "/dashboard/coordinador-cadenas/mensual",
    trimestral: "/dashboard/coordinador-cadenas/trimestral",
  },
  // Administración (Administración) solo revisa el trimestral financiero.
  responsable_administracion: {
    trimestral: "/dashboard/administracion/trimestral",
  },
} as const;

// Rutas de la ENTIDAD para corregir / ver su reporte (el período lo resuelve el
// banner interno de la pantalla).
const RUTA_ENTIDAD = {
  mensual: "/dashboard/entidad/mensual",
  trimestral: "/dashboard/entidad/trimestral",
} as const;

type RevisorPerfil = keyof typeof RUTA_REVISOR;
function esRevisorPerfil(perfil: string): perfil is RevisorPerfil {
  return perfil in RUTA_REVISOR;
}

function rutaRevisor(perfil: RevisorPerfil, tipo: TipoReporte): string | null {
  const m = RUTA_REVISOR[perfil] as Partial<Record<RutaKey, string>>;
  return m[rutaKeyDeTipo(tipo)] ?? null;
}

export type NotiRevision = {
  key: string;
  entidad: string;
  tipoLabel: string;
  periodoLabel: string;
  to: string;
};

export type NotiObservado = {
  key: string;
  tipoLabel: string;
  periodoLabel: string;
  rolObservador: string;
  /** Sección legible de la observación (Financiera / Conciliación / Técnica) o null. */
  seccion: string | null;
  to: string;
};

export type NotiAprobado = {
  key: string;
  tipoLabel: string;
  periodoLabel: string;
  to: string;
};

export interface CampanaReportes {
  revision: NotiRevision[];
  observados: NotiObservado[];
  aprobados: NotiAprobado[];
  /** Pendientes de acción (revisión + observados). Los aprobados NO cuentan. */
  countAccionable: number;
  isLoading: boolean;
}

/** Deriva los ítems de la sección "Reportes" según el perfil del usuario logueado. */
export function useCampanaReportes(): CampanaReportes {
  const { usuario } = useAuth();
  const perfil = usuario?.perfil ?? null;
  const entidadId = usuario?.entidad_id ?? null;
  const esRevisor = !!perfil && esRevisorPerfil(perfil);
  const esEntidad = perfil === "entidad_implementadora";

  // Revisor: peldaños accionables sobre los 3 tipos. La RLS acota las entidades.
  const revisionQ = useQuery({
    queryKey: ["campana-reportes-revision", perfil],
    queryFn: () => fetchPasosPendientesTipos(ALL_TIPOS, perfil!),
    enabled: esRevisor,
  });

  // Entidad: reportes observados (pendientes de corregir) en cualquier período.
  const observadosQ = useQuery({
    queryKey: ["campana-reportes-observados", entidadId],
    queryFn: async () => {
      const porTipo = await Promise.all(
        ALL_TIPOS.map((t) => fetchReportesObservados(entidadId!, t)),
      );
      return porTipo.flat();
    },
    enabled: esEntidad && !!entidadId,
  });
  const observadosCab = observadosQ.data ?? [];
  const cabIds = observadosCab.map((c) => c.id).sort();

  // Quién observó (rol) de cada cabecera observada: última observación por cabecera.
  const trazaQ = useQuery({
    queryKey: ["campana-reportes-traza", cabIds.join(",")],
    queryFn: () => fetchUltimasObservaciones(cabIds),
    enabled: esEntidad && cabIds.length > 0,
  });

  // Entidad: aprobados recientes (informativo, ventana temporal).
  const aprobadosQ = useQuery({
    queryKey: ["campana-reportes-aprobados", entidadId],
    queryFn: () => {
      const desde = new Date(
        Date.now() - VENTANA_APROBADO_DIAS * 86_400_000,
      ).toISOString();
      return fetchReportesAprobadosRecientes(entidadId!, ALL_TIPOS, desde);
    },
    enabled: esEntidad && !!entidadId,
  });

  return useMemo<CampanaReportes>(() => {
    const revision: NotiRevision[] = esRevisor
      ? (revisionQ.data ?? []).flatMap((p) => {
          const to = rutaRevisor(perfil as RevisorPerfil, p.tipo_reporte);
          if (!to) return [];
          return [
            {
              key: p.paso_id,
              entidad: p.entidad ?? "—",
              tipoLabel: TIPO_REPORTE_LABEL[p.tipo_reporte],
              periodoLabel: formatPeriodo(nivelDeTipo(p.tipo_reporte), p.periodo),
              to,
            },
          ];
        })
      : [];

    // Última observación (rol + sección) por cabecera.
    const rolPorCab = new Map<string, string>();
    const seccionPorCab = new Map<string, string | null>();
    for (const ev of trazaQ.data ?? []) {
      if (ev.cabecera_id && !rolPorCab.has(ev.cabecera_id)) {
        rolPorCab.set(ev.cabecera_id, perfilPeldanoLabel(ev.perfil));
        seccionPorCab.set(ev.cabecera_id, seccionLabel(ev.seccion));
      }
    }

    const observados: NotiObservado[] = esEntidad
      ? observadosCab.map((c) => ({
          key: c.id,
          tipoLabel: TIPO_REPORTE_LABEL[c.tipo_reporte],
          periodoLabel: formatPeriodo(nivelDeTipo(c.tipo_reporte), c.periodo),
          rolObservador: rolPorCab.get(c.id) ?? "un revisor",
          seccion: seccionPorCab.get(c.id) ?? null,
          to: RUTA_ENTIDAD[rutaKeyDeTipo(c.tipo_reporte)],
        }))
      : [];

    const aprobados: NotiAprobado[] = esEntidad
      ? (aprobadosQ.data ?? []).map((c) => ({
          key: c.id,
          tipoLabel: TIPO_REPORTE_LABEL[c.tipo_reporte],
          periodoLabel: formatPeriodo(nivelDeTipo(c.tipo_reporte), c.periodo),
          to: RUTA_ENTIDAD[rutaKeyDeTipo(c.tipo_reporte)],
        }))
      : [];

    return {
      revision,
      observados,
      aprobados,
      countAccionable: revision.length + observados.length,
      isLoading:
        (esRevisor && revisionQ.isLoading) ||
        (esEntidad && (observadosQ.isLoading || aprobadosQ.isLoading)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    perfil,
    esRevisor,
    esEntidad,
    revisionQ.data,
    revisionQ.isLoading,
    observadosQ.data,
    observadosQ.isLoading,
    trazaQ.data,
    aprobadosQ.data,
    aprobadosQ.isLoading,
  ]);
}
