import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

/**
 * Nota 12 (prueba 8-nov): ficha de SOLO LECTURA de una entidad Mec B para el
 * coordinador de cadenas, con las mismas pestañas que la asesora (ficha,
 * planificación, presupuesto, avance, mensual y trimestral). La autorización real
 * la da la RLS (puede_ver_entidad); acá solo se valida que sea Mec B. Sin el guard
 * de región del CORE: cadenas supervisa todas las entidades Mec B.
 */

type SeccionKey = "ficha" | "planificacion" | "presupuesto" | "avance" | "mensual" | "trimestral";

const TABS: { key: SeccionKey; label: string; to: string }[] = [
  { key: "ficha", label: "Ficha", to: "/dashboard/coordinador-cadenas/entidad/$entidadId" },
  { key: "planificacion", label: "Planificación", to: "/dashboard/coordinador-cadenas/entidad/$entidadId/planificacion" },
  { key: "presupuesto", label: "Presupuesto", to: "/dashboard/coordinador-cadenas/entidad/$entidadId/presupuesto" },
  // C2 (prueba 8-nov): la asesora ve el avance, el mensual y el trimestral completos, como el CORE.
  { key: "avance", label: "Avance", to: "/dashboard/coordinador-cadenas/entidad/$entidadId/avance" },
  { key: "mensual", label: "Mensual", to: "/dashboard/coordinador-cadenas/entidad/$entidadId/mensual" },
  { key: "trimestral", label: "Trimestral", to: "/dashboard/coordinador-cadenas/entidad/$entidadId/trimestral" },
];

function activeFromPath(pathname: string): SeccionKey {
  if (pathname.endsWith("/planificacion")) return "planificacion";
  if (pathname.endsWith("/presupuesto")) return "presupuesto";
  if (pathname.endsWith("/avance")) return "avance";
  if (pathname.endsWith("/mensual")) return "mensual";
  if (pathname.endsWith("/trimestral")) return "trimestral";
  return "ficha";
}

export function CadenasEntidadShell({ entidadId }: { entidadId: string }) {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (l) => l.pathname });
  const active = activeFromPath(pathname);

  const entidadQ = useQuery({
    queryKey: ["cadenas-shell-entidad", entidadId],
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
  // Solo Mecanismo B y solo si el RLS la devolvió.
  const fueraDeAlcance =
    !entidadQ.isLoading && (!entidad || String(entidad.mecanismo ?? "").toUpperCase() !== "B");

  useEffect(() => {
    if (fueraDeAlcance) {
      toast.error("Esa entidad no corresponde al Mecanismo B.");
      navigate({ to: "/dashboard/coordinador-cadenas" });
    }
  }, [fueraDeAlcance, navigate]);

  if (entidadQ.isLoading) return <div className="p-6 text-sm text-muted-foreground">Cargando entidad…</div>;
  if (fueraDeAlcance) return <div className="p-6 text-sm text-muted-foreground">Redirigiendo…</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/dashboard/coordinador-cadenas"
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al panel
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <Eye className="h-3.5 w-3.5" />
          Modo lectura · Coordinación de cadenas de valor
        </span>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-lg font-semibold text-foreground">{entidad?.nombre ?? "Entidad"}</h1>
          <span className="inline-flex items-center rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
            Mecanismo B
          </span>
        </div>
        {(entidad?.cadena_valor || entidad?.region) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {[entidad?.region, entidad?.cadena_valor].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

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
