import { Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

/**
 * ZOOM-61 / ZOOM-62: entrada de SOLO LECTURA para que el MEL entre a la
 * planificación real de una entidad (marco lógico R→P→A con presupuesto VIGENTE
 * y fuentes SECO/CM/CNM), reusando el mismo componente que Administración. Es un
 * visor directo: el MEL ve el plan tal cual lo cargó la entidad, sin flujo de
 * solicitud/aprobación.
 *
 * Funciona igual para entidades Mecanismo A y B (no se filtra ni hardcodea por
 * mecanismo): la entrada es por entidad_id; el mecanismo solo rotula. A
 * diferencia del shell financiero de Administración, aquí solo se expone la
 * pestaña Planificación. La autorización real la da el RLS; si no devuelve la
 * entidad, se degrada a un estado vacío limpio sin romper la pantalla.
 */

type SeccionKey = "planificacion";

const TABS: { key: SeccionKey; label: string; to: string }[] = [
  { key: "planificacion", label: "Planificación", to: "/dashboard/mel/entidad/$entidadId" },
];

export function MelEntidadShell({ entidadId }: { entidadId: string }) {
  // La pestaña activa es siempre Planificación (única sección del visor MEL).
  const active: SeccionKey = "planificacion";

  const entidadQ = useQuery({
    queryKey: ["mel-shell-entidad", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, region, cadena_valor, mecanismo")
        .eq("id", entidadId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const entidad = entidadQ.data;
  const mecLabel = entidad?.mecanismo
    ? String(entidad.mecanismo).toUpperCase().includes("A")
      ? "Mecanismo A"
      : "Mecanismo B"
    : null;

  if (entidadQ.isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Cargando entidad…</div>;
  }

  return (
    <div className="space-y-4">
      {/* Volver + banner de solo lectura */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/dashboard/mel/planificaciones"
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a Planificaciones
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <Eye className="h-3.5 w-3.5" />
          Modo lectura · MEL
        </span>
      </div>

      {/* Identidad */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-2xl font-bold text-foreground">{entidad?.nombre ?? "Entidad"}</h1>
          {mecLabel && (
            <span className="inline-flex items-center rounded-md bg-acompana-claro px-2 py-0.5 text-[11px] font-medium text-acompana">
              {mecLabel}
            </span>
          )}
        </div>
        {(entidad?.cadena_valor || entidad?.region) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {[entidad?.region, entidad?.cadena_valor].filter(Boolean).join(" · ")}
          </p>
        )}
        {!entidad && (
          <p className="mt-1 text-sm text-muted-foreground">Sin datos visibles para este rol.</p>
        )}
      </div>

      {/* Navegación: solo la pestaña Planificación */}
      <div className="overflow-x-auto">
        <div className="flex w-max items-center gap-1 rounded-lg border border-border bg-card p-1">
          {TABS.map((t) => (
            <Link
              key={t.key}
              to={t.to}
              params={{ entidadId }}
              activeOptions={{ exact: true }}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition",
                active === t.key ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent",
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </div>

      {/* La sub-vista de Planificación se monta aquí */}
      <Outlet />
    </div>
  );
}
