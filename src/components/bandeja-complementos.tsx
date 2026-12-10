import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock3 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatFechaNumerica } from "@/lib/fecha";
import type { PasoPendiente, ReporteEvento, TipoReporte } from "@/lib/no-objecion";

/**
 * Prueba en incógnito 8-nov (notas 24, 26 y 27) — piezas comunes de las bandejas
 * del motor (mensual, trimestral, semestral y anual):
 *
 *  · BannerPendientes: título de acción que resalta lo que hay que hacer
 *    ("Tienes N reportes por revisar") por encima de las tablas de consulta.
 *  · EnCamino: lo enviado que todavía está en un peldaño anterior al tuyo
 *    (p. ej. cadenas ve lo que espera al CORE). Solo lectura.
 *  · ResueltosPorMi: historial de lo que ya resolviste, para que no desaparezca
 *    de la bandeja después de dar la no objeción.
 *
 * Todo sale de vistas del motor que ya existen (v_reporte_paso_pendiente y
 * v_reporte_traza); el alcance lo da la RLS.
 */

const TIPO_LABEL: Record<string, string> = {
  mensual: "Mensual",
  trimestral: "Trimestral técnico",
  trimestral_financiero: "Trimestral financiero",
  semestral: "Semestral",
  anual: "Anual",
};

const PERFIL_LABEL: Record<string, string> = {
  coordinador_regional: "Monitoreo",
  coordinador_cadenas_valor: "Monitoreo",
  asesora_politicas_publicas: "Monitoreo",
  responsable_mel: "Monitoreo",
  direccion_general: "Monitoreo",
  responsable_administracion: "Administración",
};

const ACCION_LABEL: Record<string, string> = {
  visado: "Diste la no objeción",
  aprobado: "Diste la no objeción final (aprobado)",
  observado: "Observaste",
};

export function BannerPendientes({
  n,
  decision,
  rojo = false,
  sinAyuda = false,
}: {
  n: number;
  decision: string;
  /** ASESORA-16NOV fila 89: aviso en rojo en vez de amarillo. */
  rojo?: boolean;
  /** ASESORA-16NOV fila 88: sin "Elige uno de la lista…". */
  sinAyuda?: boolean;
}) {
  if (n === 0) {
    return (
      <div className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
        No tienes reportes esperando tu {decision}.
      </div>
    );
  }
  return (
    <div
      className={
        rojo
          ? "rounded-lg border-2 border-red-400 bg-red-50 px-3 py-2 text-red-950 dark:border-red-500 dark:bg-red-950/40 dark:text-red-100"
          : "rounded-lg border-2 border-amber-400 bg-amber-50 px-3 py-2 text-amber-950 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-100"
      }
    >
      <div className="text-base font-semibold">
        Tienes {n} {n === 1 ? "reporte" : "reportes"} por revisar
      </div>
      {!sinAyuda && <div className="text-xs">Elige uno de la lista para ver el reporte y registrar tu {decision}.</div>}
    </div>
  );
}

export function EnCamino({
  tipos,
  perfil,
  titulo = "En camino",
}: {
  tipos: TipoReporte[];
  perfil: string;
  /** ASESORA-16NOV fila 96: la asesora lo ve como "En elaboración". */
  titulo?: string;
}) {
  const q = useQuery({
    queryKey: ["bandeja-en-camino", tipos.join(","), perfil],
    queryFn: async (): Promise<PasoPendiente[]> => {
      const { data, error } = await supabase
        .from("v_reporte_paso_pendiente" as never)
        .select("*")
        .in("tipo_reporte", tipos as unknown as string[])
        .neq("perfil_requerido", perfil);
      if (error) throw error;
      return (data ?? []) as unknown as PasoPendiente[];
    },
    retry: false,
  });
  const filas = q.data ?? [];
  if (q.isLoading || q.isError || filas.length === 0) return null;
  return (
    <div className="space-y-1.5 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <Clock3 className="h-3.5 w-3.5" /> {titulo} ({filas.length})
      </div>
      <p className="text-[11px] text-muted-foreground">Enviados que todavía están en otro paso de revisión. Solo lectura.</p>
      <ul className="space-y-1 text-xs">
        {filas.map((p) => (
          <li key={p.paso_id} className="rounded border border-border/60 px-2 py-1">
            <div className="font-medium">{p.entidad ?? "—"}</div>
            <div className="text-muted-foreground">
              {TIPO_LABEL[p.tipo_reporte] ?? p.tipo_reporte} {p.periodo} · en {PERFIL_LABEL[p.perfil_requerido] ?? p.perfil_requerido}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ResueltosPorMi({ tipos }: { tipos: TipoReporte[] }) {
  const { usuario } = useAuth();
  const q = useQuery({
    queryKey: ["bandeja-resueltos", tipos.join(","), usuario?.id],
    enabled: !!usuario?.id,
    queryFn: async (): Promise<ReporteEvento[]> => {
      const { data, error } = await supabase
        .from("v_reporte_traza" as never)
        .select("*")
        .in("tipo_reporte", tipos as unknown as string[])
        .eq("actor_id", usuario!.id)
        .in("accion", ["visado", "aprobado", "observado"])
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as ReporteEvento[];
    },
    retry: false,
  });
  const filas = (q.data ?? []) as (ReporteEvento & { entidad?: string | null; tipo_reporte?: string | null; periodo?: string | null })[];
  return (
    <div className="space-y-1.5 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <CheckCircle2 className="h-3.5 w-3.5" /> Resueltos por ti ({filas.length})
      </div>
      {filas.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">Todavía no resolviste reportes de este tipo.</p>
      ) : (
        <ul className="space-y-1 text-xs">
          {filas.map((e) => (
            <li key={e.id} className="rounded border border-border/60 px-2 py-1">
              <div className="font-medium">{e.entidad ?? "—"}</div>
              <div className="text-muted-foreground">
                {TIPO_LABEL[e.tipo_reporte ?? ""] ?? e.tipo_reporte} {e.periodo} · {ACCION_LABEL[e.accion ?? ""] ?? e.accion}
                {e.created_at ? ` · ${formatFechaNumerica(e.created_at)}` : ""}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
