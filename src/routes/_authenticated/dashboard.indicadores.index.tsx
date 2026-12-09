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
import { cn } from "@/lib/utils";
import { ChipTipo, type TipoVista } from "@/components/indicadores-programa/chip-tipo";
import { Network, LayoutDashboard, LineChart, Activity, GraduationCap, BookOpenText, ClipboardEdit, ArrowRight } from "lucide-react";

import { CicloIndicadores } from "@/components/indicadores-programa/ciclo-indicadores";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/")({
  component: Page,
  head: () => ({ meta: [{ title: "Tablero de Indicadores · Monitoreo demo" }] }),
});

type Tipo = TipoVista;
type Seccion = {
  titulo: string;
  descripcion: string;
  saleDe: string;
  tipo: Tipo;
  icon: React.ComponentType<{ className?: string }>;
  url: string;
  grupo: "programa" | "ejecucion" | "interno";
};

// DEMO-54: dos grupos que no se mezclan. Cada tarjeta dice qué muestra y de dónde sale.
const SECCIONES: Seccion[] = [
  {
    titulo: "Marco lógico y fichas",
    descripcion: "Impacto, resultados y productos con la ficha de cada indicador: qué mide, unidad, meta y quién aporta.",
    saleDe: "Paso 1 · Configurar",
    tipo: "Fichas",
    icon: Network,
    url: "/dashboard/indicadores/marco-logico",
    grupo: "programa",
  },
  {
    titulo: "Tablero de control",
    descripcion: "Un tablero por indicador: valor contra la meta y gráficas por sexo, edad, departamento y tipo.",
    saleDe: "Contribuciones con no objeción (el número) y tramas (las gráficas)",
    tipo: "Gráficas",
    icon: LayoutDashboard,
    url: "/dashboard/indicadores/tablero",
    grupo: "programa",
  },
  {
    titulo: "Fortalecimiento de capacidades",
    descripcion: "Personas formadas y certificadas y organizaciones acompañadas, por tipo de formación, sexo, edad y departamento.",
    saleDe: "Tramas de R2.I5, R2.P3.I1 y R2.P5.I2",
    tipo: "Gráficas",
    icon: GraduationCap,
    url: "/dashboard/indicadores/capacitacion",
    grupo: "programa",
  },
  {
    titulo: "Resultados de iniciativas y proyectos",
    descripcion: "Indicadores propios de cada iniciativa (Mec A) y proyecto (Mec B): línea de base, meta, valor y % de avance.",
    saleDe: "Reportes semestral y anual de la entidad, con no objeción de Monitoreo",
    tipo: "Datos",
    icon: LineChart,
    url: "/dashboard/indicadores/proyectos",
    grupo: "ejecucion",
  },
  {
    titulo: "Progreso físico-financiero",
    descripcion: "Actividades cumplidas y gasto (ejecutado + comprometido) contra el presupuesto vigente, por iniciativa y fuente.",
    saleDe: "Planificación, contratos y comprobantes de la entidad",
    tipo: "Gráficas",
    icon: Activity,
    url: "/dashboard/indicadores/fisico-financiero",
    grupo: "ejecucion",
  },
  {
    titulo: "Leyenda de reporte",
    descripcion: "Qué rol completa cada indicador de programa y con qué periodicidad, según las fichas técnicas.",
    saleDe: "Fichas del programa",
    tipo: "Fichas",
    icon: BookOpenText,
    url: "/dashboard/indicadores/leyenda",
    grupo: "interno",
  },
  {
    titulo: "Reportar indicadores",
    descripcion: "Registro de contribuciones por los roles responsables: valor por entidad y período, con envío a Monitoreo.",
    saleDe: "Lo escribe el rol responsable",
    tipo: "Datos",
    icon: ClipboardEdit,
    url: "/dashboard/indicadores/reportar",
    grupo: "interno",
  },
];

const GRUPOS = [
  { k: "programa", titulo: "Indicadores del programa", que: "Lo que pasó por Configurar, Recoger y Consolidar", color: "text-primary", borde: "border-t-primary" },
  { k: "ejecucion", titulo: "Ejecución de las iniciativas", que: "No pasa por los pasos: se lee de los informes de cada entidad", color: "text-acompana", borde: "border-t-acompana" },
  { k: "interno", titulo: "Herramientas internas", que: "Para los roles que reportan", color: "text-slate-700", borde: "border-t-slate-400" },
] as const;

function Page() {
  const { usuario } = useAuth();
  const esInterno = usuario != null && usuario.perfil !== "entidad_implementadora";
  // DEMO-44: Monitoreo configura y recoge en los pasos 1 y 2 del ciclo; aquí solo ve.
  const esMonitoreo = usuario?.perfil === "responsable_mel";
  const mostrarInterno = esInterno && !esMonitoreo;
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-2 sm:p-4">
      {esMonitoreo && <CicloIndicadores paso="ver" />}
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Tableros de indicadores</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Son dos grupos que no se mezclan. Cada tarjeta dice qué vas a ver (fichas, datos o gráficas) y de dónde sale.{" "}
          <Link to="/dashboard/indicadores/como-funciona" className="font-medium text-primary hover:underline">
            ¿Cómo funciona?
          </Link>
        </p>
      </header>

      {GRUPOS.filter((g) => g.k !== "interno" || mostrarInterno).map((g) => (
        <section key={g.k} className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className={cn("text-lg font-semibold", g.color)}>{g.titulo}</h2>
            <span className="text-sm text-muted-foreground">{g.que}</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SECCIONES.filter((s) => s.grupo === g.k).map((s) => {
              const Icon = s.icon;
              return (
                <Link key={s.titulo} to={s.url} className="group">
                  <Card className={cn("h-full border-t-4 transition-colors group-hover:bg-accent/40", g.borde)}>
                    <CardContent className="flex h-full flex-col gap-3 p-5">
                      <div className="flex items-center justify-between gap-2">
                        <div className={cn("flex h-10 w-10 items-center justify-center rounded-full", g.k === "ejecucion" ? "bg-acompana-claro" : "bg-primary/10")}>
                          <Icon className={cn("h-5 w-5", g.k === "ejecucion" ? "text-acompana" : "text-primary")} />
                        </div>
                        <ChipTipo tipo={s.tipo} grupo={g.k === "ejecucion" ? "ejecucion" : "programa"} />
                      </div>
                      <div className="flex-1 space-y-1">
                        <h3 className="font-medium leading-snug">{s.titulo}</h3>
                        <p className="text-xs leading-relaxed text-muted-foreground">{s.descripcion}</p>
                      </div>
                      <p className="flex items-start gap-1 text-xs text-slate-600">
                        <span className="font-semibold">Sale de:</span> {s.saleDe}
                        <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
