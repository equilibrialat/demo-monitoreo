import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { ingresoDemo, type PerfilIngreso } from "@/lib/ingreso-demo.functions";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";
import { AuthStatus } from "@/components/auth-status";
import { ArrowRight, BarChart3, ClipboardCheck, Bell, Wallet, Building2, LineChart, Landmark, HandCoins, Loader2 } from "lucide-react";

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

const PERU_RED = "#0f766e";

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
              Plataforma de monitoreo{" "}
              <span className="font-normal text-slate-400">demo</span>
            </span>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 rounded-sm bg-slate-900 px-5 py-2 text-xs sm:text-sm font-semibold uppercase tracking-wider text-white hover:bg-[color:var(--peru-red)] transition-colors active:scale-[0.97]"
            style={{ ["--peru-red" as never]: PERU_RED }}
          >
            Ingresar con correo <ArrowRight className="h-4 w-4" />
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
                Demo · datos ficticios
              </span>
              <h1 className="mt-6 text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-[1.05] tracking-tight">
                Monitoreo, evaluación y aprendizaje{" "}
                <span style={{ color: PERU_RED }}>en un solo lugar</span>.
              </h1>
              <p className="mt-6 text-base sm:text-xl text-slate-600 leading-relaxed max-w-2xl">
                Plataforma integral de planificación, seguimiento físico y
                financiero, tesorería y reportería para las entidades del
                programa, con trazabilidad y validación por niveles. Esta es una
                versión de demostración: entidades, personas y montos son ficticios.
              </p>
              <p className="mt-8 text-sm font-semibold uppercase tracking-wider text-slate-500">
                Elige un perfil y entra directo, sin contraseña
              </p>
            </div>
            <IngresoPorPerfil />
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
                — aceleradora de impacto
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

const PERFILES: {
  id: PerfilIngreso;
  nombre: string;
  quien: string;
  ve: string;
  Icono: typeof Building2;
}[] = [
  {
    id: "socio",
    nombre: "Socio implementador",
    quien: "Entidad A · Modalidad Institucional",
    ve: "Planifica, registra su avance y gastos, y envía sus informes.",
    Icono: Building2,
  },
  {
    id: "monitoreo",
    nombre: "Monitoreo",
    quien: "Usuario de Monitoreo",
    ve: "Sigue a las cuatro entidades, revisa informes y da la no objeción.",
    Icono: LineChart,
  },
  {
    id: "administracion",
    nombre: "Administración",
    quien: "Usuario de Administración",
    ve: "Valida la parte financiera, los desembolsos y los contratos.",
    Icono: Landmark,
  },
  {
    id: "donante",
    nombre: "Donante",
    quien: "Usuario Donante · solo lectura",
    ve: "Ve el avance del programa y los informes ya revisados.",
    Icono: HandCoins,
  },
];

function IngresoPorPerfil() {
  const [entrando, setEntrando] = useState<PerfilIngreso | null>(null);

  const entrar = async (perfil: PerfilIngreso) => {
    setEntrando(perfil);
    try {
      await supabase.auth.signOut();
      const tokens = await ingresoDemo({ data: { perfil } });
      const { error } = await supabase.auth.setSession(tokens);
      if (error) throw error;
      // La portada redirige sola al panel del perfil cuando hay sesión.
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo ingresar a la demo.");
      setEntrando(null);
    }
  };

  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {PERFILES.map(({ id, nombre, quien, ve, Icono }) => (
        <button
          key={id}
          type="button"
          onClick={() => entrar(id)}
          disabled={entrando !== null}
          className="group text-left rounded-sm border border-slate-200 bg-white p-5 hover:border-slate-900 hover:shadow-sm transition-all disabled:opacity-60 active:scale-[0.99]"
        >
          <div className="flex items-center gap-2">
            <Icono className="h-5 w-5" style={{ color: PERU_RED }} />
            <span className="text-base font-extrabold tracking-tight">{nombre}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">{quien}</p>
          <p className="mt-3 text-sm text-slate-600 leading-relaxed">{ve}</p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-900 group-hover:text-[color:var(--peru-red)]" style={{ ["--peru-red" as never]: PERU_RED }}>
            {entrando === id ? (
              <>
                Entrando <Loader2 className="h-4 w-4 animate-spin" />
              </>
            ) : (
              <>
                Entrar <ArrowRight className="h-4 w-4" />
              </>
            )}
          </span>
        </button>
      ))}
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
