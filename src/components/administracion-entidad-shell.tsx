import { useState } from "react";
import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type SeccionKey =
  | "conciliacion"
  | "bancos"
  | "trimestral"
  | "remesas"
  | "presupuesto"
  | "planificacion"
  | "mensual"
  | "avance";

type Tab = { key: SeccionKey; label: string; to: string; soloMecB?: boolean };

// Pestañas primarias (siempre visibles), en el orden pedido. La landing es
// Conciliación, que se sirve en la ruta índice del drill-in.
const TABS_PRIMARIAS: Tab[] = [
  { key: "conciliacion", label: "Conciliación", to: "/dashboard/administracion/entidad/$entidadId" },
  { key: "bancos", label: "Bancos", to: "/dashboard/administracion/entidad/$entidadId/bancos" },
  {
    key: "trimestral",
    label: "Trimestral",
    to: "/dashboard/administracion/entidad/$entidadId/trimestral",
  },
  {
    key: "remesas",
    label: "Remesas",
    to: "/dashboard/administracion/entidad/$entidadId/remesas",
    soloMecB: true,
  },
  {
    key: "presupuesto",
    label: "Presupuesto",
    to: "/dashboard/administracion/entidad/$entidadId/presupuesto",
  },
];

// Pestañas secundarias, dentro del desplegable "Más" (colapsado por defecto).
const TABS_MAS: Tab[] = [
  {
    key: "planificacion",
    label: "Planificación",
    to: "/dashboard/administracion/entidad/$entidadId/planificacion",
  },
  {
    key: "mensual",
    label: "Mensual",
    to: "/dashboard/administracion/entidad/$entidadId/mensual",
  },
  {
    key: "avance",
    label: "Avance de ejecución",
    to: "/dashboard/administracion/entidad/$entidadId/avance",
  },
];

const CLAVES_MAS: SeccionKey[] = TABS_MAS.map((t) => t.key);

// La pestaña activa se deriva del último segmento de la URL; la conciliación es
// la ruta índice (landing).
function activeFromPath(pathname: string): SeccionKey {
  if (pathname.endsWith("/bancos")) return "bancos";
  if (pathname.endsWith("/trimestral")) return "trimestral";
  if (pathname.endsWith("/remesas")) return "remesas";
  if (pathname.endsWith("/presupuesto")) return "presupuesto";
  if (pathname.endsWith("/planificacion")) return "planificacion";
  if (pathname.endsWith("/mensual")) return "mensual";
  if (pathname.endsWith("/avance")) return "avance";
  return "conciliacion";
}

/**
 * Layout de SOLO LECTURA para que Administración (Persona C) entre al detalle
 * financiero de cualquier entidad. Renderiza el encabezado + pestañas y un
 * <Outlet/> donde se montan las sub-vistas, que reutilizan los componentes de
 * pantalla de la entidad parametrizados por entidad_id en modo lectura.
 *
 * La autorización real la da el RLS. Si el RLS no devuelve la entidad (o no
 * existe), se degrada con un estado vacío limpio: nunca se rompe la pantalla.
 * La pestaña Remesas solo aplica a Mecanismo B; Bancos y Conciliación aplican a
 * todas las entidades (las tablas se llavean por entidad_id, no son exclusivas
 * de Mec B).
 */
export function AdministracionEntidadShell({ entidadId }: { entidadId: string }) {
  const pathname = useLocation({ select: (l) => l.pathname });
  const active = activeFromPath(pathname);
  // "Más" colapsado por defecto; se abre si la pestaña activa vive dentro de él.
  const [masAbierto, setMasAbierto] = useState(CLAVES_MAS.includes(active));

  const entidadQ = useQuery({
    queryKey: ["admin-shell-entidad", entidadId],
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
  const esMecB = entidad?.mecanismo
    ? !String(entidad.mecanismo).toUpperCase().includes("A")
    : false;
  const mecLabel = entidad?.mecanismo
    ? String(entidad.mecanismo).toUpperCase().includes("A")
      ? "Mecanismo A"
      : "Mecanismo B"
    : null;

  const primarias = TABS_PRIMARIAS.filter((t) => !t.soloMecB || esMecB);

  if (entidadQ.isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Cargando entidad…</div>;
  }

  const tabClass = (activo: boolean) =>
    cn(
      "rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition",
      activo ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent",
    );

  return (
    <div className="space-y-4">
      {/* Volver + banner de solo lectura */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/dashboard/administracion/entidades"
          className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a Entidades
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <Eye className="h-3.5 w-3.5" />
          Modo lectura · Administración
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

      {/* Navegación entre sub-vistas: primarias + desplegable "Más" */}
      <div className="overflow-x-auto">
        <div className="flex w-max items-center gap-1 rounded-lg border border-border bg-card p-1">
          {primarias.map((t) => (
            <Link
              key={t.key}
              to={t.to}
              params={{ entidadId }}
              activeOptions={{ exact: t.key === "conciliacion" }}
              className={tabClass(active === t.key)}
            >
              {t.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setMasAbierto((v) => !v)}
            aria-expanded={masAbierto}
            className={tabClass(!masAbierto && CLAVES_MAS.includes(active))}
          >
            Más
            <ChevronDown
              className={cn(
                "ml-1 inline h-3.5 w-3.5 transition-transform",
                masAbierto ? "rotate-180" : "",
              )}
            />
          </button>
        </div>
      </div>

      {masAbierto && (
        <div className="overflow-x-auto">
          <div className="flex w-max items-center gap-1 rounded-lg border border-dashed border-border bg-card p-1">
            {TABS_MAS.map((t) => (
              <Link
                key={t.key}
                to={t.to}
                params={{ entidadId }}
                className={tabClass(active === t.key)}
              >
                {t.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Las sub-vistas se montan aquí */}
      <Outlet />
    </div>
  );
}
