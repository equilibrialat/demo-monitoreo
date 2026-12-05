import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

/**
 * ZOOM-61 (B7): drill de SOLO LECTURA para que la Asesora de Políticas Públicas
 * entre a la planificación real de una entidad del Mecanismo A (ficha con vigente/
 * SECO/contrapartidas, planificación y presupuesto). La autorización real la da el
 * RLS (puede_ver_entidad); acá se agrega una defensa de cliente: si la entidad no es
 * de Mecanismo A (o el RLS no la devuelve), se redirige al panel con un aviso.
 * El historial de reasignaciones se consulta desde el menú Reasignaciones de la
 * asesora (/dashboard/aprobacion/reasignaciones), que ya tiene el detalle maduro.
 */

type SeccionKey =
  | "ficha"
  | "planificacion"
  | "presupuesto"
  | "avance"
  | "mensual"
  | "trimestral"
  | "semestral"
  | "anual";

// ASESORA-16NOV fila 80: etiquetas nuevas de las pestañas y dos pestañas más
// (Informe semestral e Informe anual, en solo lectura). Las rutas no cambian.
const TABS: { key: SeccionKey; label: string; to: string }[] = [
  { key: "ficha", label: "Resumen ejecutivo", to: "/dashboard/asesora/entidad/$entidadId" },
  { key: "planificacion", label: "Planificación física y financiera", to: "/dashboard/asesora/entidad/$entidadId/planificacion" },
  { key: "presupuesto", label: "Ejecución presupuestal por actividad", to: "/dashboard/asesora/entidad/$entidadId/presupuesto" },
  // C2 (prueba 8-nov): la asesora ve el avance, el mensual y el trimestral completos, como el CORE.
  { key: "avance", label: "Avance de ejecución", to: "/dashboard/asesora/entidad/$entidadId/avance" },
  { key: "mensual", label: "Reporte mensual", to: "/dashboard/asesora/entidad/$entidadId/mensual" },
  { key: "trimestral", label: "Informe trimestral", to: "/dashboard/asesora/entidad/$entidadId/trimestral" },
  { key: "semestral", label: "Informe semestral", to: "/dashboard/asesora/entidad/$entidadId/semestral" },
  { key: "anual", label: "Informe anual", to: "/dashboard/asesora/entidad/$entidadId/anual" },
];

function activeFromPath(pathname: string): SeccionKey {
  if (pathname.endsWith("/planificacion")) return "planificacion";
  if (pathname.endsWith("/presupuesto")) return "presupuesto";
  if (pathname.endsWith("/avance")) return "avance";
  if (pathname.endsWith("/mensual")) return "mensual";
  if (pathname.endsWith("/trimestral")) return "trimestral";
  if (pathname.endsWith("/semestral")) return "semestral";
  if (pathname.endsWith("/anual")) return "anual";
  return "ficha";
}

export function AsesoraEntidadShell({ entidadId }: { entidadId: string }) {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (l) => l.pathname });
  const active = activeFromPath(pathname);

  const entidadQ = useQuery({
    queryKey: ["asesora-shell-entidad", entidadId],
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
  // Solo Mecanismo A y solo si el RLS la devolvió.
  const fueraDeAlcance =
    !entidadQ.isLoading && (!entidad || String(entidad.mecanismo ?? "").toUpperCase() !== "A");

  useEffect(() => {
    if (fueraDeAlcance) {
      toast.error("Esa entidad no corresponde al Mecanismo A.");
      navigate({ to: "/dashboard/asesora" });
    }
  }, [fueraDeAlcance, navigate]);

  if (entidadQ.isLoading) return <div className="p-6 text-sm text-muted-foreground">Cargando entidad…</div>;
  if (fueraDeAlcance) return <div className="p-6 text-sm text-muted-foreground">Redirigiendo…</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        {/* ASESORA-16NOV fila 68: el detalle de cada iniciativa cuelga de "Iniciativas". */}
        <Link
          to="/dashboard/asesora/iniciativas"
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a Iniciativas
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <Eye className="h-3.5 w-3.5" />
          Modo lectura · Asesora de Políticas Públicas
        </span>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-lg font-semibold text-foreground">{entidad?.nombre ?? "Entidad"}</h1>
          <span className="inline-flex items-center rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
            Mecanismo A
          </span>
        </div>
        {(entidad?.cadena_valor || entidad?.region) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {[entidad?.region, entidad?.cadena_valor].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      <div className="overflow-x-auto print:hidden">
        <div className="flex w-max items-center gap-1 rounded-lg border border-border bg-card p-1">
          {TABS.map((t) => (
            <Link
              key={t.key}
              to={t.to}
              params={{ entidadId }}
              activeOptions={{ exact: t.key === "ficha" }}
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

      <Outlet />
    </div>
  );
}
