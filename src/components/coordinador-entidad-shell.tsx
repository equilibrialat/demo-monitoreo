import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type SeccionKey = "ficha" | "planificacion" | "presupuesto" | "avance" | "mensual" | "trimestral";

const TABS: { key: SeccionKey; label: string; to: string }[] = [
  { key: "ficha", label: "Ficha", to: "/dashboard/coordinador-regional/entidad/$entidadId" },
  {
    key: "planificacion",
    label: "Planificación",
    to: "/dashboard/coordinador-regional/entidad/$entidadId/planificacion",
  },
  {
    key: "presupuesto",
    label: "Presupuesto",
    to: "/dashboard/coordinador-regional/entidad/$entidadId/presupuesto",
  },
  {
    key: "avance",
    label: "Avance",
    to: "/dashboard/coordinador-regional/entidad/$entidadId/avance",
  },
  {
    key: "mensual",
    label: "Reporte mensual",
    to: "/dashboard/coordinador-regional/entidad/$entidadId/mensual",
  },
  {
    key: "trimestral",
    label: "Informe trimestral",
    to: "/dashboard/coordinador-regional/entidad/$entidadId/trimestral",
  },
];

// La pestaña activa se deriva del último segmento de la URL; la ficha es el índice.
function activeFromPath(pathname: string): SeccionKey {
  if (pathname.endsWith("/planificacion")) return "planificacion";
  if (pathname.endsWith("/presupuesto")) return "presupuesto";
  if (pathname.endsWith("/avance")) return "avance";
  if (pathname.endsWith("/mensual")) return "mensual";
  if (pathname.endsWith("/trimestral")) return "trimestral";
  return "ficha";
}

/**
 * Layout de solo-lectura para que el Coordinador Regional entre al detalle de una
 * entidad asignada (core_entidad). Renderiza el encabezado + pestañas y un <Outlet/>
 * donde se montan las sub-vistas. La autorización la da el RLS (puede_ver_entidad):
 * si no devuelve la entidad, se redirige al índice con un aviso. Las Mec A
 * asignadas a un CORE se ven igual, en lectura (decisión de Luva, 29-oct-2026).
 */
export function CoordinadorEntidadShell({ entidadId }: { entidadId: string }) {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (l) => l.pathname });
  const active = activeFromPath(pathname);

  const entidadQ = useQuery({
    queryKey: ["cr-shell-entidad", entidadId],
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
  // S2 · L4 (4-nov-2026): la entidad es accesible si la RLS la devolvió
  // (puede_ver_entidad → core_entidad). Ya no se compara la región: es solo
  // etiqueta y una entidad puede tener varias.
  const fueraDeRegion = !entidadQ.isLoading && !entidad;

  useEffect(() => {
    if (fueraDeRegion) {
      toast.error("Esa entidad no está asignada a tu coordinación.");
      navigate({ to: "/dashboard/coordinador-regional" });
    }
  }, [fueraDeRegion, navigate]);

  if (entidadQ.isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Cargando entidad…</div>;
  }
  if (fueraDeRegion) {
    return <div className="p-6 text-sm text-muted-foreground">Redirigiendo…</div>;
  }

  const mecLabel = entidad?.mecanismo
    ? String(entidad.mecanismo).toUpperCase().includes("A")
      ? "Mecanismo A"
      : "Mecanismo B"
    : null;

  return (
    <div className="space-y-4">
      {/* Volver + banner de solo lectura */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/dashboard/coordinador-regional"
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al panel
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <Eye className="h-3.5 w-3.5" />
          Modo lectura · Coordinación Regional
        </span>
      </div>

      {/* Identidad */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-lg font-semibold text-foreground">{entidad?.nombre ?? "Entidad"}</h1>
          {mecLabel && (
            <span className="inline-flex items-center rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
              {mecLabel}
            </span>
          )}
        </div>
        {(entidad?.cadena_valor || entidad?.region) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {[entidad?.region, entidad?.cadena_valor].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      {/* Navegación entre sub-vistas */}
      <div className="overflow-x-auto">
        <div className="flex w-max items-center gap-1 rounded-lg border border-border bg-card p-1">
          {TABS.map((t) => (
            <Link
              key={t.key}
              to={t.to}
              params={{ entidadId }}
              activeOptions={{ exact: t.key === "ficha" }}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition",
                active === t.key
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-accent",
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </div>

      {/* Las sub-vistas se montan aquí */}
      <Outlet />
    </div>
  );
}
