import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";
import { AuthStatus } from "@/components/auth-status";
import { ArrowRight, BarChart3, ClipboardCheck, Bell, Wallet } from "lucide-react";
import logosBanner from "@/assets/logos-helvetas-seco-secompetitivo.png.asset.json";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "SeCompetitivo Fase III — Plataforma de gestión" },
      {
        name: "description",
        content:
          "Plataforma de planificación, seguimiento físico-financiero y reportería del programa SeCompetitivo Fase III, financiado por Helvetas Perú.",
      },
      { property: "og:title", content: "SeCompetitivo Fase III" },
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

const PERU_RED = "#D91A21";

function TriangleMark({ className = "" }: { className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <div
        className="absolute inset-0 bg-slate-900"
        style={{ clipPath: "polygon(0 0, 0% 100%, 100% 100%)" }}
      />
      <div
        className="absolute inset-0 opacity-90"
        style={{
          clipPath: "polygon(100% 0, 0% 0, 100% 100%)",
          backgroundColor: PERU_RED,
        }}
      />
    </div>
  );
}

function Landing() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 font-sans antialiased">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-slate-100">
        <div className="mx-auto max-w-7xl px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <TriangleMark className="w-7 h-7" />
            <span className="text-base sm:text-lg font-extrabold tracking-tight uppercase">
              SeCompetitivo{" "}
              <span className="font-normal text-slate-400">III</span>
            </span>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 rounded-sm bg-slate-900 px-5 py-2 text-xs sm:text-sm font-semibold uppercase tracking-wider text-white hover:bg-[color:var(--peru-red)] transition-colors active:scale-[0.97]"
            style={{ ["--peru-red" as never]: PERU_RED }}
          >
            Ingresar <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="relative overflow-hidden">
          {/* Triángulo decorativo de fondo */}
          <div
            aria-hidden
            className="absolute top-0 right-0 -z-10 w-1/2 h-full opacity-[0.04] pointer-events-none"
          >
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="w-full h-full fill-slate-900"
            >
              <path d="M0,0 L100,0 L100,100 Z" />
            </svg>
          </div>

          <div className="mx-auto max-w-7xl px-6 pt-20 sm:pt-28 pb-20 animate-fade-in">
            <div className="max-w-3xl">
              <span
                className="inline-block px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white"
                style={{ backgroundColor: PERU_RED }}
              >
                Fase III
              </span>
              <h1 className="mt-6 text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.05] tracking-tight">
                Gestión estratégica para la{" "}
                <span style={{ color: PERU_RED }}>competitividad</span>{" "}
                nacional.
              </h1>
              <p className="mt-6 text-base sm:text-xl text-slate-600 leading-relaxed max-w-2xl">
                Plataforma integral de planificación, seguimiento físico y
                financiero, tesorería y reportería para las entidades del
                programa SeCompetitivo — con trazabilidad y validación por
                niveles.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-sm bg-slate-900 px-6 py-3 text-sm font-semibold uppercase tracking-wider text-white hover:bg-[color:var(--peru-red)] transition-colors active:scale-[0.97]"
                  style={{ ["--peru-red" as never]: PERU_RED }}
                >
                  Ingresar a la plataforma <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="mailto:luva@equilibria.lat"
                  className="inline-flex items-center rounded-sm border border-slate-200 px-6 py-3 text-sm font-semibold uppercase tracking-wider text-slate-700 hover:border-slate-900 hover:text-slate-900 transition-colors"
                >
                  ¿Necesitas ayuda?
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Capacidades */}
        <section className="bg-slate-50 border-y border-slate-100">
          <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-slate-400 mb-8">
              Capacidades clave
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              <Capability
                index="01"
                accent
                icon={<ClipboardCheck className="h-5 w-5" />}
                title="Planificación"
                desc="Resultados, productos, actividades y recursos con cuadre presupuestario."
              />
              <Capability
                index="02"
                icon={<BarChart3 className="h-5 w-5" />}
                title="Avance físico-financiero"
                desc="Semáforos por meta y ejecución, con reportes mensuales y trimestrales."
              />
              <Capability
                index="03"
                icon={<Wallet className="h-5 w-5" />}
                title="Tesorería y contratos"
                desc="Comprobantes, desembolsos, conciliación bancaria y contratos."
              />
              <Capability
                index="04"
                icon={<Bell className="h-5 w-5" />}
                title="Alertas y validación"
                desc="Centro de alertas configurable y flujo de aprobación por niveles."
              />
            </div>
          </div>
        </section>

        {/* Banda de financiadores */}
        <section className="border-b border-slate-100">
          <div className="mx-auto max-w-7xl px-6 py-12">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-slate-400 text-center mb-6">
              Con el respaldo de
            </p>
            <div className="flex justify-center">
              <img
                src={logosBanner.url}
                alt="SeCompetitivo · Embajada de Suiza en el Perú · SECO · Helvetas Perú"
                className="w-full max-w-4xl h-auto"
                loading="lazy"
              />
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-400">
        <div className="mx-auto max-w-7xl px-6 py-10 flex flex-col md:flex-row gap-6 md:items-center md:justify-between">
          <div className="flex flex-col gap-1 text-xs">
            <span className="uppercase tracking-[0.2em] text-slate-500">
              Diseñado e implementado por
            </span>
            <p>
              <a
                href="https://www.equilibria.lat"
                target="_blank"
                rel="noopener noreferrer"
                className="text-white font-bold tracking-tight uppercase hover:text-[color:var(--peru-red)] transition-colors"
                style={{ ["--peru-red" as never]: PERU_RED }}
              >
                Equilibria
              </a>{" "}
              <span className="text-slate-500">
                — aceleradora de impacto · para Helvetas Perú
              </span>
            </p>
            <span className="text-slate-600 mt-1">
              Todos los derechos reservados · 2026
            </span>
          </div>
          <div className="flex flex-col md:items-end gap-1 text-xs">
            <span className="uppercase tracking-[0.2em] text-slate-500">
              Soporte técnico
            </span>
            <a
              href="mailto:luva@equilibria.lat"
              className="text-white font-semibold hover:text-[color:var(--peru-red)] transition-colors"
              style={{ ["--peru-red" as never]: PERU_RED }}
            >
              luva@equilibria.lat
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Capability({
  index,
  icon,
  title,
  desc,
  accent = false,
}: {
  index: string;
  icon: React.ReactNode;
  title: string;
  desc: string;
  accent?: boolean;
}) {
  return (
    <div
      className="group bg-white p-7 border-t-4 shadow-sm hover:shadow-md transition-shadow"
      style={{ borderTopColor: accent ? PERU_RED : "#0f172a" }}
    >
      <div className="flex items-center justify-between mb-6">
        <div className="w-11 h-11 bg-slate-100 flex items-center justify-center text-slate-900">
          {icon}
        </div>
        <span className="text-xs font-bold text-slate-300 tracking-widest">
          {index}
        </span>
      </div>
      <h3 className="text-base font-bold uppercase tracking-tight text-slate-900 mb-2">
        {title}
      </h3>
      <p className="text-sm text-slate-500 leading-relaxed">{desc}</p>
    </div>
  );
}
