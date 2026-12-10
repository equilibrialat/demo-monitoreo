/**
 * DEMO-54 · Cómo funciona Indicadores (vista explicativa).
 *
 * Va antes de las demás pantallas de indicadores: explica que hay dos grupos
 * (indicadores del programa, que pasan por Configurar → Recoger → Consolidar →
 * Ver, y ejecución de las iniciativas, que se lee sola de los informes), quién
 * llena y quién revisa cada paso, qué es una trama y las palabras clave.
 * Ruta compartida por todos los perfiles; solo lectura.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ChipTipo, type TipoVista } from "@/components/indicadores-programa/chip-tipo";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/como-funciona")({
  component: Page,
  head: () => ({ meta: [{ title: "Cómo funciona Indicadores · Monitoreo demo" }] }),
});

type Tipo = TipoVista;

const PASOS: { n: number; titulo: string; que: string; llena: string; revisa: string; tipos: Tipo[]; url: string }[] = [
  {
    n: 1,
    titulo: "Configurar",
    que: "Defines qué se mide (ficha: unidad, meta, frecuencia) y qué entidades aportan a cada indicador.",
    llena: "Monitoreo",
    revisa: "No aplica",
    tipos: ["Fichas"],
    url: "/dashboard/mel/indicadores-programa/configurar",
  },
  {
    n: 2,
    titulo: "Recoger",
    que: "Llegan los aportes de cada entidad por período. Das la no objeción o devuelves con una observación. Aquí también cargas las tramas.",
    llena: "La entidad (reporte) o Monitoreo (trama)",
    revisa: "Monitoreo",
    tipos: ["Datos"],
    url: "/dashboard/mel/indicadores-programa/revision",
  },
  {
    n: 3,
    titulo: "Consolidar",
    que: "Ves de qué está hecha la suma y el período anterior. Cierras el valor del programa y escribes la lectura.",
    llena: "Monitoreo",
    revisa: "Nadie más: lo visible pasa al Donante",
    tipos: ["Datos"],
    url: "/dashboard/mel/indicadores-programa/consolidar",
  },
  {
    n: 4,
    titulo: "Ver",
    que: "Marco lógico, tablero de control y fortalecimiento de capacidades, en solo lectura.",
    llena: "Nadie, se lee",
    revisa: "Lo ven todos los perfiles; el Donante ve solo lo marcado",
    tipos: ["Fichas", "Gráficas"],
    url: "/dashboard/indicadores",
  },
];

const PALABRAS: [string, string][] = [
  ["Contribución", "Lo que aporta una entidad a un indicador en un período: un número y su sustento."],
  ["Trama", "Excel con formato fijo: una fila por persona, empresa u organización. Da el número y las gráficas."],
  ["No objeción", "Monitoreo acepta la contribución; recién entonces suma."],
  ["Observada", "Monitoreo la devuelve con un motivo escrito; se corrige y se reenvía."],
  ["Valor del programa", "La suma que Monitoreo cierra para el año, con su lectura."],
  ["Visible para el Donante", "Casilla que decide si ese valor aparece en la vista del Donante."],
];

function Page() {
  const { usuario } = useAuth();
  const esMonitoreo = usuario?.perfil === "responsable_mel" || usuario?.perfil === "admin";
  return (
    <div className="mx-auto max-w-6xl space-y-8 p-2 sm:p-4">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Indicadores · antes de empezar</p>
        <h1 className="text-3xl font-semibold text-[#022f2e]">Cómo funciona Indicadores</h1>
        <p className="max-w-3xl text-[15px] leading-relaxed text-muted-foreground">
          Esta sección reúne dos cosas distintas. Los <b className="text-foreground">indicadores del programa</b> pasan por cuatro
          pasos y Monitoreo los cierra. La <b className="text-foreground">ejecución de las iniciativas</b> no pasa por esos pasos,
          porque se arma sola con lo que las entidades ya reportan en sus informes.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5 rounded-xl border border-primary bg-marca-claro p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">Grupo 1</p>
          <h2 className="text-xl font-semibold text-[#022f2e]">Indicadores del programa</h2>
          <p className="text-sm leading-relaxed text-slate-800">
            Las fichas del marco lógico (impacto, resultado, producto). Cada entidad aporta su parte, Monitoreo revisa, suma y
            decide qué ve el Donante.
          </p>
        </div>
        <div className="space-y-1.5 rounded-xl border border-acompana bg-acompana-claro p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-acompana">Grupo 2</p>
          <h2 className="text-xl font-semibold text-[#0b2a45]">Ejecución de las iniciativas</h2>
          <p className="text-sm leading-relaxed text-slate-800">
            Indicadores propios de cada iniciativa y avance físico-financiero. Se leen de la planificación, el
            gasto y los reportes semestral y anual, así que no se llenan en esta sección.
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[#022f2e]">Grupo 1 · Cómo se obtiene el valor de un indicador, en cuatro pasos</h2>
        <div className="grid gap-3 lg:grid-cols-5">
          <div className="space-y-2 rounded-xl border border-dashed border-slate-400 bg-slate-50 p-4">
            <p className="text-xs font-bold uppercase text-slate-600">De dónde llega</p>
            <p className="text-sm leading-snug">
              <b>Reporte</b>
              <br />
              <span className="text-muted-foreground">Un número y su sustento por entidad y período.</span>
            </p>
            <p className="text-sm leading-snug">
              <b>Trama (Excel)</b>
              <br />
              <span className="text-muted-foreground">Una fila por persona o empresa. Da las gráficas.</span>
            </p>
          </div>
          {PASOS.map((p) => {
            const inner = (
              <>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    {p.n}
                  </span>
                  <b className="text-base">{p.titulo}</b>
                </div>
                <p className="text-[13px] leading-relaxed text-slate-700">{p.que}</p>
                <p className="text-xs text-muted-foreground">
                  <b>Llena:</b> {p.llena}
                  <br />
                  <b>Revisa:</b> {p.revisa}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {p.tipos.map((t) => (
                    <ChipTipo key={t} tipo={t} />
                  ))}
                </div>
              </>
            );
            return esMonitoreo || p.n === 4 ? (
              <Link key={p.n} to={p.url} className="space-y-2 rounded-xl border border-border p-4 transition-colors hover:border-primary/60 hover:bg-accent/40">
                {inner}
              </Link>
            ) : (
              <div key={p.n} className="space-y-2 rounded-xl border border-border p-4">
                {inner}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-border p-5">
          <h2 className="text-lg font-semibold text-[#022f2e]">¿Qué es una trama?</h2>
          <p className="text-sm leading-relaxed text-slate-700">
            Un Excel con formato fijo por indicador: una fila por persona, empresa u organización atendida. El número del
            indicador sale de contar o sumar sus filas, y sus columnas (sexo, edad, departamento, tipo de formación) dan las
            gráficas del tablero.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-lg border border-border text-xs">
              <thead>
                <tr className="bg-muted text-left text-slate-700">
                  {["COD_PROY", "GÉNERO", "NACIMIENTO", "DEPARTAMENTO", "TIPO DE ACCIÓN"].map((h) => (
                    <th key={h} scope="col" className="border-b border-border px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ["Valle Verde", "FEMENINO", "1992-05-14", "JUNÍN", "CAPACITACIÓN"],
                  ["Valle Verde", "MASCULINO", "1975-11-02", "JUNÍN", "ASISTENCIA TÉCNICA"],
                  ["Selva Alta", "FEMENINO", "1999-08-21", "SAN MARTÍN", "FORMACIÓN DE FORMADORES"],
                ].map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j} className="border-b border-border px-2 py-1.5 last:border-b-0">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Ejemplo ficticio. Sin trama hay número, pero no hay gráficas. En la demo hay tramas cargadas de R2.I5, R2.P3.I1 y
            R2.P5.I2.
          </p>
        </section>
        <section className="space-y-3 rounded-xl border border-border p-5">
          <h2 className="text-lg font-semibold text-[#0b2a45]">Grupo 2 · De dónde sale</h2>
          <Link to="/dashboard/indicadores/proyectos" className="block space-y-1 rounded-lg bg-slate-50 p-3 hover:bg-acompana-claro">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[15px]">Resultados de iniciativas y proyectos</b>
              <ChipTipo tipo="Datos" grupo="ejecucion" />
            </div>
            <p className="text-[13px] leading-relaxed text-slate-700">
              Indicadores propios de cada iniciativa: línea de base, meta y valor. Los reporta la entidad en su semestral y
              anual; Monitoreo da la no objeción ahí.
            </p>
          </Link>
          <Link to="/dashboard/indicadores/fisico-financiero" className="block space-y-1 rounded-lg bg-slate-50 p-3 hover:bg-acompana-claro">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[15px]">Progreso físico-financiero</b>
              <ChipTipo tipo="Gráficas" grupo="ejecucion" />
            </div>
            <p className="text-[13px] leading-relaxed text-slate-700">
              Actividades cumplidas y gasto (ejecutado + comprometido) contra el presupuesto vigente. Sale de la planificación,
              los contratos y los comprobantes; revisa Administración.
            </p>
          </Link>
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#022f2e]">Palabras que vas a ver</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PALABRAS.map(([t, d]) => (
            <div key={t} className="text-[13px] leading-relaxed text-slate-700">
              <dt className="inline font-semibold text-foreground">{t}. </dt>
              <dd className="inline">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="flex flex-wrap gap-3">
        <Link
          to={esMonitoreo ? "/dashboard/mel/indicadores-programa/configurar" : "/dashboard/indicadores"}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground"
        >
          {esMonitoreo ? "Empezar por el paso 1" : "Ir a los tableros"} <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
