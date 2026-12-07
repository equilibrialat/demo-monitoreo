import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import {
  fetchTdrAprobadosSinContrato,
  fetchTdrObservados,
  fetchTdrPendientes,
  QK_TDR_CAMPANA,
} from "@/lib/tdr";

// ─────────────────────────────────────────────────────────────────────────────
// Sección "TDR" de la campana-hub. SOLO LECTURA: v_tdr_paso_pendiente para los
// tres perfiles que aprueban, y `tdr` (observados y aprobados sin convertir)
// para la entidad implementadora. Sin tabla nueva, sin RPC, sin correo: el ítem
// existe mientras la lectura lo reporte y desaparece cuando el flujo avanza.
// Mismo comportamiento derivado que las secciones de Reportes y Productos.
//
// El alcance de datos lo da la RLS. Para los perfiles que no aparecen acá las
// queries ni se disparan.
// ─────────────────────────────────────────────────────────────────────────────

// Ruta de TDR por perfil. Literales `as const` para que <Link to=...> las acepte
// como rutas conocidas del router (mismo patrón que RUTA_KANBAN).
const RUTA_TDR = {
  entidad_implementadora: "/dashboard/entidad/tdr",
  coordinador_regional: "/dashboard/coordinador-regional/tdr",
  coordinador_cadenas_valor: "/dashboard/coordinador-cadenas/tdr",
  direccion_general: "/dashboard/direccion/tdr",
  asesora_politicas_publicas: "/dashboard/asesora/tdr",
} as const;

type PerfilConTdr = keyof typeof RUTA_TDR;

function esPerfilConTdr(perfil: string): perfil is PerfilConTdr {
  return perfil in RUTA_TDR;
}

export type NotiTdr = {
  key: string;
  /** Línea principal: "TDR 7 observado", "Entidad A · TDR 7". */
  titulo: string;
  /** Línea secundaria ya resuelta, o null. */
  subtitulo: string | null;
  /** Cómo se pinta: rojo para lo observado, verde para lo aprobado. */
  tono: "default" | "danger" | "success";
  to: string;
};

export interface CampanaTdr {
  items: NotiTdr[];
  count: number;
  isLoading: boolean;
}

function fmtPEN(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(Number(n));
}

/** Deriva los ítems de la sección "TDR" según el perfil del usuario. Todo lo que
 *  entra acá es accionable: peldaños por aprobar, TDR observados que hay que
 *  corregir y TDR aprobados que todavía no se convirtieron en contrato. */
export function useCampanaTdr(): CampanaTdr {
  const { usuario } = useAuth();
  const perfil = usuario?.perfil ?? null;
  const entidadId = usuario?.entidad_id ?? null;

  const aplica = !!perfil && esPerfilConTdr(perfil);
  const esEntidad = perfil === "entidad_implementadora";
  const esRevisor = aplica && !esEntidad;

  const pendientesQ = useQuery({
    queryKey: [QK_TDR_CAMPANA, "pendientes", perfil],
    enabled: esRevisor,
    queryFn: () => fetchTdrPendientes(perfil!),
  });

  const observadosQ = useQuery({
    queryKey: [QK_TDR_CAMPANA, "observados", entidadId],
    enabled: esEntidad && !!entidadId,
    queryFn: () => fetchTdrObservados(entidadId!),
  });

  const sinContratoQ = useQuery({
    queryKey: [QK_TDR_CAMPANA, "aprobados-sin-contrato", entidadId],
    enabled: esEntidad && !!entidadId,
    queryFn: () => fetchTdrAprobadosSinContrato(entidadId!),
  });

  return useMemo<CampanaTdr>(() => {
    if (!aplica || !perfil) return { items: [], count: 0, isLoading: false };

    const to = RUTA_TDR[perfil as PerfilConTdr];

    if (esRevisor) {
      const items: NotiTdr[] = (pendientesQ.data ?? []).map((r) => ({
        key: `pend-${r.paso_id}`,
        titulo: `${r.entidad ?? "Entidad"} · TDR ${r.numero ?? "—"}`,
        subtitulo: `${fmtPEN(r.monto_total_soles)} · Tramo ${r.tramo ?? "—"}${
          r.es_estrategica ? " · estratégica" : ""
        }${r.autor_nombre ? ` · ${r.autor_nombre}` : ""}`,
        tono: "default",
        to,
      }));
      return { items, count: items.length, isLoading: pendientesQ.isLoading };
    }

    const observados: NotiTdr[] = (observadosQ.data ?? []).map((t) => ({
      key: `obs-${t.id}`,
      titulo: `TDR ${t.numero} observado`,
      subtitulo: t.comentarios_decision ?? "Corrige y reenvía a aprobación",
      tono: "danger",
      to,
    }));

    const sinConvertir: NotiTdr[] = (sinContratoQ.data ?? []).map((t) => ({
      key: `apr-${t.id}`,
      titulo: `TDR ${t.numero} aprobado: conviértelo a contrato`,
      subtitulo: fmtPEN(t.monto_aprobado_soles ?? t.monto_total_soles),
      tono: "success",
      to,
    }));

    const items = [...observados, ...sinConvertir];
    return {
      items,
      count: items.length,
      isLoading: observadosQ.isLoading || sinContratoQ.isLoading,
    };
  }, [
    aplica,
    perfil,
    esRevisor,
    pendientesQ.data,
    pendientesQ.isLoading,
    observadosQ.data,
    observadosQ.isLoading,
    sinContratoQ.data,
    sinContratoQ.isLoading,
  ]);
}
