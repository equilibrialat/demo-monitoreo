import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { ingresoDemo, type PerfilIngreso } from "@/lib/ingreso-demo.functions";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";
import { AuthStatus } from "@/components/auth-status";
import { ArrowRight, Building2, Eye, LineChart, Landmark, Loader2 } from "lucide-react";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "DEMO · Plataforma de monitoreo (datos ficticios)" },
      {
        name: "description",
        content:
          "Versión de demostración de una plataforma de planificación, seguimiento físico-financiero y reportería. Todos los datos son ficticios.",
      },
      { property: "og:title", content: "DEMO · Plataforma de monitoreo" },
      {
        property: "og:description",
        content:
          "Planificación, avance físico-financiero, reportes y alertas para las entidades del programa.",
      },
    ],
  }),
});

function Index() {
  const { session, usuario, loading, profileStatus, profileError } = useAuth();

  // Usuarios autenticados: redirigir a su dashboard.
  if (!loading && session && usuario) {
    return <Navigate to={PERFIL_DASHBOARD[usuario.perfil]} />;
  }
  if (!loading && session && !usuario) {
    return <AuthStatus status={profileStatus} error={profileError} />;
  }

  // Landing pública (no requiere sesión, no hace llamadas a BD).
  return <Landing />;
}

// Colores del sistema visual unificado (DEMO-41): petróleo, petróleo oscuro y
// azul tinta como acompañante. Se usan en clases arbitrarias de Tailwind.
const PETROLEO = "#005F5A";
const PETROLEO_OSCURO = "#022F2E";

function TriangleMark({ className = "", claro = false }: { className?: string; claro?: boolean }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden className={className}>
      <path d="M0 0 L0 28 L28 28 Z" fill={claro ? "#E6F2F1" : PETROLEO_OSCURO} />
      <path d="M0 0 L28 0 L28 28 Z" fill={claro ? "#2A9D8F" : PETROLEO} />
    </svg>
  );
}

function Landing() {
  const { entrando, entrar } = useIngreso();

  return (
    <div className="portada-demo min-h-screen flex flex-col bg-white text-slate-900 font-sans antialiased">
      {/* En la portada, la franja de abajo reemplaza al aviso flotante global. */}
      <style>{`body:has(.portada-demo) .aviso-demo-global{display:none}`}</style>

      {/* Franja de demo */}
      <div
        role="status"
        className="flex flex-wrap items-center justify-center gap-2.5 px-6 py-2.5 text-center text-[13px]"
        style={{ backgroundColor: PETROLEO_OSCURO, color: "#E6F2F1" }}
      >
        <span className="rounded-full bg-[#E0A93B] px-2 py-0.5 text-[11px] font-bold tracking-[0.08em] text-[#022F2E]">
          DEMO
        </span>
        <span>Estás en una versión de demostración. Entidades, personas y montos son ficticios.</span>
      </div>

      {/* Encabezado */}
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <TriangleMark className="h-7 w-7" />
            <span className="text-[17px] font-extrabold tracking-tight">Plataforma de monitoreo</span>
            <span className="rounded-full bg-marca-claro px-2 py-0.5 text-xs font-semibold text-[#005F5A]">
              Demo
            </span>
          </div>
          {/* Ingreso con correo oculto en la portada: sigue disponible en /login (cuenta admin y uso futuro). */}
          <a href="#perfiles" className="text-sm font-semibold text-[#005F5A] hover:text-[#022F2E]">
            Elegir perfil ↓
          </a>
        </div>
      </header>

      <main className="flex-1">
        {/* Héroe */}
        <section className="bg-slate-100">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-12 px-6 pb-14 pt-16 sm:pt-20 animate-fade-in">
            <div className="min-w-0 flex-[1_1_480px]">
              <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-[#005F5A]">
                Demo interactiva · unos 5 minutos
              </p>
              <h1 className="mt-4 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[52px]">
                Prueba la plataforma de monitoreo de{" "}
                <span className="text-[#005F5A]">un programa de desarrollo</span>.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600 sm:text-[19px]">
                La demo tiene cuatro entidades ficticias que planifican, reportan y rinden cuentas
                entre julio y octubre de 2026. Elige un perfil y entra con un clic, sin usuario ni
                contraseña.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => entrar("socio")}
                  disabled={entrando !== null}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#005F5A] px-5 py-3.5 text-base font-bold text-white transition-colors hover:bg-[#022F2E] disabled:opacity-60"
                >
                  {entrando === "socio" ? (
                    <>
                      Entrando <Loader2 className="h-4 w-4 animate-spin" />
                    </>
                  ) : (
                    <>
                      Empieza como Socio implementador <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
                <a
                  href="#como-funciona"
                  className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-4 py-3.5 text-[15px] font-semibold text-slate-900 hover:border-slate-400"
                >
                  Cómo funciona la demo
                </a>
              </div>
              <dl className="mt-9 flex flex-wrap gap-7 text-sm text-slate-600">
                {[
                  ["4", "entidades con ritmos distintos"],
                  ["4", "meses de datos, de julio a octubre de 2026"],
                  ["4", "perfiles con recorrido guiado"],
                ].map(([cifra, texto]) => (
                  <div key={texto} className="flex flex-col-reverse">
                    <dt>{texto}</dt>
                    <dd className="text-[26px] font-extrabold text-slate-900">{cifra}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <VistaPrevia />
          </div>
        </section>

        {/* Perfiles */}
        <section id="perfiles" className="scroll-mt-4 pb-6 pt-16">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-[34px]">
              Elige con qué perfil entrar
            </h2>
            <p className="mt-2.5 max-w-3xl text-[17px] text-slate-600">
              Los cuatro perfiles trabajan sobre la misma información. Lo que envía el socio lo
              revisa Monitoreo, lo valida Administración y lo ve el Donante. Puedes cambiar de
              perfil cuando quieras.
            </p>
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PERFILES.map((p) => (
                <TarjetaPerfil key={p.id} perfil={p} entrando={entrando} onEntrar={entrar} />
              ))}
            </div>
          </div>
        </section>

        {/* Cómo funciona */}
        <section id="como-funciona" className="mx-auto w-full max-w-6xl scroll-mt-4 px-6 pb-16 pt-10">
          <div className="grid gap-7 rounded-xl bg-slate-100 p-8 md:grid-cols-3">
            {[
              [
                "Entras sin contraseña",
                "Con un clic en el perfil entras a la demo, y un recorrido guiado te muestra las pantallas principales.",
              ],
              [
                "Cambias de perfil cuando quieras",
                "Al cerrar sesión vuelves a esta página y puedes entrar con otro perfil para ver el mismo programa.",
              ],
              [
                "Puedes cambiar los datos",
                "Los datos son de práctica. Lo que cambies queda guardado en la demo y también lo verán otras personas que la visiten.",
              ],
            ].map(([titulo, texto]) => (
              <div key={titulo}>
                <h3 className="text-[15px] font-extrabold">{titulo}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{texto}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Pie */}
      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-6 py-6 text-[13px] text-slate-500">
          <span>
            Diseñado e implementado por{" "}
            <a
              href="https://www.equilibria.lat"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#005F5A] hover:text-[#022F2E]"
            >
              Equilibria
            </a>
          </span>
          <span>
            Soporte:{" "}
            <a href="mailto:luva@equilibria.lat" className="font-semibold text-[#005F5A] hover:text-[#022F2E]">
              luva@equilibria.lat
            </a>{" "}
            · Versión de demostración · 2026
          </span>
        </div>
      </footer>
    </div>
  );
}

/** Ilustración del panel (no son datos reales de la base). */
function VistaPrevia() {
  const filas: [string, number, string][] = [
    ["Entidad A", 64, "var(--semaforo-verde)"],
    ["Entidad B", 31, "var(--semaforo-rojo)"],
    ["Entidad C", 58, "var(--semaforo-verde)"],
    ["Entidad D", 81, "var(--semaforo-ambar)"],
  ];
  return (
    <div className="min-w-0 flex-[1_1_440px]" aria-hidden>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex gap-1.5 border-b border-slate-200 bg-slate-100 px-3.5 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
        </div>
        <div className="flex">
          <div className="hidden w-28 flex-col gap-2.5 px-3 py-4 sm:flex" style={{ backgroundColor: PETROLEO_OSCURO }}>
            {[70, 85, 60, 75, 55].map((w, i) => (
              <span
                key={i}
                className="h-2 rounded"
                style={{ width: `${w}%`, backgroundColor: i === 1 ? "#E6F2F1" : "#5E8F8C" }}
              />
            ))}
          </div>
          <div className="flex flex-1 flex-col gap-3.5 p-4">
            <div className="text-[13px] font-bold">Avance del programa · octubre 2026</div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                ["Avance físico", "62 %", "text-[#005F5A]"],
                ["Ejecución", "48 %", "text-acompana"],
                ["Alertas", "3", "text-[var(--semaforo-rojo)]"],
              ].map(([l, v, c]) => (
                <div key={l} className="rounded-lg border border-slate-200 p-2.5">
                  <div className="text-[11px] text-slate-600">{l}</div>
                  <div className={`text-xl font-extrabold ${c}`}>{v}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {filas.map(([n, pct, color]) => (
                <div key={n} className="flex items-center gap-2 text-[11px] text-slate-600">
                  <span className="w-20">{n}</span>
                  <span className="h-2 flex-1 rounded-full bg-slate-100">
                    <span className="block h-2 rounded-full bg-[#005F5A]" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-center text-xs text-slate-500">Así se ve por dentro (ilustración)</p>
    </div>
  );
}

type Perfil = {
  id: PerfilIngreso;
  paso: string;
  nombre: string;
  quien: string;
  eres: string;
  veras: string[];
  boton: string;
  Icono: typeof Building2;
  tinta: boolean;
};

const PERFILES: Perfil[] = [
  {
    id: "socio",
    paso: "1 · Envía",
    nombre: "Socio implementador",
    quien: "Entidad A · Modalidad Institucional",
    eres: "Eres quien ejecuta el proyecto en el territorio.",
    veras: ["Planificación y presupuesto", "Avance mensual y gastos", "Informe trimestral para enviar"],
    boton: "Entrar como Socio",
    Icono: Building2,
    tinta: false,
  },
  {
    id: "monitoreo",
    paso: "2 · Revisa",
    nombre: "Monitoreo",
    quien: "Equipo del programa",
    eres: "Acompañas a las cuatro entidades y das la no objeción.",
    veras: ["Tablero de las 4 entidades", "Revisión de informes", "Metas e indicadores"],
    boton: "Entrar como Monitoreo",
    Icono: LineChart,
    tinta: false,
  },
  {
    id: "administracion",
    paso: "3 · Valida",
    nombre: "Administración",
    quien: "Equipo del programa",
    eres: "Revisas que cada gasto esté bien rendido antes del desembolso.",
    veras: ["Ejecución financiera", "Contratos y TDR", "Remesas y desembolsos"],
    boton: "Entrar como Administración",
    Icono: Landmark,
    tinta: true,
  },
  {
    id: "donante",
    paso: "4 · Consulta",
    nombre: "Donante",
    quien: "Solo lectura",
    eres: "Financias el programa y revisas sus resultados.",
    veras: ["Avance del programa en cifras", "Informes ya revisados", "Sin formularios que llenar"],
    boton: "Entrar como Donante",
    Icono: Eye,
    tinta: true,
  },
];

function TarjetaPerfil({
  perfil,
  entrando,
  onEntrar,
}: {
  perfil: Perfil;
  entrando: PerfilIngreso | null;
  onEntrar: (p: PerfilIngreso) => void;
}) {
  const { id, paso, nombre, quien, eres, veras, boton, Icono, tinta } = perfil;
  const destacado = id === "socio";
  return (
    <div
      className={`relative flex flex-col gap-3.5 rounded-xl bg-white p-5 transition-colors ${
        destacado ? "border-2 border-[#005F5A]" : "border border-slate-200 hover:border-[#005F5A]"
      }`}
    >
      {destacado && (
        <span className="absolute -top-3 left-5 rounded-full bg-[#005F5A] px-2.5 py-1 text-[11px] font-bold tracking-[0.06em] text-white">
          EMPIEZA AQUÍ
        </span>
      )}
      <div className="flex items-center justify-between">
        <span
          className={`flex h-11 w-11 items-center justify-center rounded-lg ${
            tinta ? "bg-acompana-claro text-acompana" : "bg-marca-claro text-[#005F5A]"
          }`}
        >
          <Icono className="h-[22px] w-[22px]" />
        </span>
        <span className="text-xs font-bold uppercase text-slate-500">{paso}</span>
      </div>
      <div>
        <h3 className="text-xl font-extrabold">{nombre}</h3>
        <p className="mt-0.5 text-[13px] text-slate-600">{quien}</p>
      </div>
      <p className="text-[15px] leading-normal text-slate-700">{eres}</p>
      <ul className="list-disc pl-[18px] text-sm leading-7 text-slate-600">
        {veras.map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => onEntrar(id)}
        disabled={entrando !== null}
        aria-label={`${boton} (${quien})`}
        className={`mt-auto inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-3 text-sm font-bold transition-colors disabled:opacity-60 ${
          destacado
            ? "bg-[#005F5A] text-white hover:bg-[#022F2E]"
            : "border border-[#005F5A] bg-white text-[#005F5A] hover:bg-marca-claro"
        }`}
      >
        {entrando === id ? (
          <>
            Entrando <Loader2 className="h-4 w-4 animate-spin" />
          </>
        ) : (
          <>
            {boton} <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>
    </div>
  );
}

function useIngreso() {
  const [entrando, setEntrando] = useState<PerfilIngreso | null>(null);

  const entrar = async (perfil: PerfilIngreso) => {
    setEntrando(perfil);
    try {
      // Cierre local con tope: la sesión anterior no debe trabar el ingreso.
      await Promise.race([
        supabase.auth.signOut({ scope: "local" }).catch(() => undefined),
        new Promise((r) => setTimeout(r, 2_000)),
      ]);
      const tokens = await ingresoDemo({ data: { perfil } });
      const { error } = await supabase.auth.setSession(tokens);
      if (error) throw error;
      // La portada redirige sola al panel del perfil cuando hay sesión.
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo ingresar a la demo.");
      setEntrando(null);
    }
  };

  return { entrando, entrar };
}
