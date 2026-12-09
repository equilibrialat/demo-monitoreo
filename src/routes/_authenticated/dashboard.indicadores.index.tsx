/**
 * IND-01 — Tablero de Indicadores del Programa: home de la sección.
 *
 * Ruta COMPARTIDA por todos los perfiles (como dashboard.aprobacion.*):
 * réplica de la portada del tablero Power BI del equipo MEL. Secciones:
 * ML (IND-01), proyectos (IND-02), tablero de control (IND-04) y leyenda
 * de reporte (IND-05, solo perfiles internos).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Network, LayoutDashboard, LineChart, Activity, GraduationCap, BookOpenText, ClipboardEdit, ArrowRight } from "lucide-react";

import { CicloIndicadores } from "@/components/indicadores-programa/ciclo-indicadores";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/")({
  component: Page,
  head: () => ({ meta: [{ title: "Tablero de Indicadores · Monitoreo demo" }] }),
});

type Seccion = {
  titulo: string;
  descripcion: string;
  icon: React.ComponentType<{ className?: string }>;
  url?: string;
  soloInternos?: boolean;
};

const SECCIONES: Seccion[] = [
  {
    titulo: "ML e Indicadores del Programa",
    descripcion:
      "Marco lógico del programa: impacto, resultados y productos, con el catálogo de indicadores y sus fichas técnicas descargables.",
    icon: Network,
    url: "/dashboard/indicadores/marco-logico",
  },
  {
    titulo: "Tablero de Control",
    descripcion:
      "Dashboards de avance de los indicadores del marco lógico (impacto, resultado y producto) con sus desagregaciones.",
    icon: LayoutDashboard,
    url: "/dashboard/indicadores/tablero", // IND-04
  },
  {
    titulo: "Resultados de Iniciativas y Proyectos",
    descripcion:
      "Resultados de los indicadores propios de cada iniciativa (Mecanismo A) y proyecto (Mecanismo B): valor, meta y % de avance.",
    icon: LineChart,
    url: "/dashboard/indicadores/proyectos", // IND-02
  },
  {
    titulo: "Progreso Físico-Financiero",
    descripcion:
      "Avance físico (actividades por estado) y financiero (ejecución sobre presupuesto vigente) del Programa, por iniciativa (Mec A) y proyecto (Mec B), con detalle y toggles de fuente.",
    icon: Activity,
    url: "/dashboard/indicadores/fisico-financiero", // IND-07
  },
  {
    titulo: "Fortalecimiento de Capacidades",
    descripcion:
      "Acciones formativas, mejora de capacidades y certificación de competencias: personas por tipo de formación, género, rango etario y certificación por departamento.",
    icon: GraduationCap,
    url: "/dashboard/indicadores/capacitacion", // IND-08
  },
  {
    titulo: "Leyenda de reporte",
    descripcion:
      "Qué rol completa cada indicador de programa y con qué periodicidad, según las fichas técnicas. Editable por MEL.",
    icon: BookOpenText,
    url: "/dashboard/indicadores/leyenda", // IND-05
    soloInternos: true,
  },
  {
    titulo: "Reportar indicadores",
    descripcion:
      "Registro de contribuciones por los roles responsables (Leyenda de reporte): valor por entidad y período, con envío a MEL.",
    icon: ClipboardEdit,
    url: "/dashboard/indicadores/reportar", // IND-06
    soloInternos: true,
  },
];

function Page() {
  const { usuario } = useAuth();
  const esInterno = usuario != null && usuario.perfil !== "entidad_implementadora";
  // DEMO-44: Monitoreo configura y recoge en los pasos 1 y 2 del ciclo; aquí solo ve.
  const esMonitoreo = usuario?.perfil === "responsable_mel";
  const secciones = SECCIONES.filter((s) => !s.soloInternos || (esInterno && !esMonitoreo));
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-2 sm:p-4">
      {esMonitoreo && <CicloIndicadores paso="ver" />}
      <header className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold">Tablero de Indicadores del Programa Monitoreo demo</h1>
        <p className="mx-auto max-w-3xl text-sm text-muted-foreground">
          Herramienta de gestión estratégica para monitorear el avance en el cumplimiento de los
          indicadores del marco lógico del Programa, así como las metas físicas y financieras de los
          proyectos e iniciativas que lo conforman.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {secciones.map((s) => {
          const Icon = s.icon;
          const inner = (
            <CardContent className="flex h-full flex-col gap-3 p-5">
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10">
                  <Icon className="h-5 w-5 text-primary" />
                </div>
                {s.url ? (
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <Badge variant="outline" className="text-[10px]">
                    Próximamente
                  </Badge>
                )}
              </div>
              <div className="space-y-1">
                <h2 className="font-medium leading-snug">{s.titulo}</h2>
                <p className="text-xs leading-relaxed text-muted-foreground">{s.descripcion}</p>
              </div>
            </CardContent>
          );
          return s.url ? (
            <Link key={s.titulo} to={s.url} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/50 group-hover:bg-accent/40">
                {inner}
              </Card>
            </Link>
          ) : (
            <Card key={s.titulo} className="h-full opacity-70">
              {inner}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
