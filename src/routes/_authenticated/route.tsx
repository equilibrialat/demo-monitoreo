import { createFileRoute, Navigate, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD, PERFIL_LABEL, RUTAS_RETIRADAS } from "@/lib/perfiles";
import { supabase } from "@/integrations/supabase/client";
import { SidebarProvider, SidebarTrigger, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { DireccionGeneralLayout } from "@/components/dg-layout";
import { SecoLayout } from "@/components/seco-layout";
import { IdiomaProvider } from "@/i18n/seco";
import { LogOut } from "lucide-react";
import { BackButton } from "@/components/back-button";
import { CampanaHub } from "@/components/campana-hub";
import { AuthStatus } from "@/components/auth-status";
import { registrarIngresoDelDia } from "@/lib/registrar-ingreso";
import { EncuestaModalGlobal } from "@/components/encuesta-modal-global";
import { entidadIdDeRutaLectura } from "@/lib/ver-como-entidad";
import { DemoRecorrido } from "@/components/demo-recorrido";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { session, usuario, loading, profileStatus, profileError, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const [entidadNombre, setEntidadNombre] = useState<string | null>(null);
  const [entidadMecanismo, setEntidadMecanismo] = useState<"A" | "B" | null>(null);

  useEffect(() => {
    if (!usuario?.entidad_id) {
      setEntidadNombre(null);
      setEntidadMecanismo(null);
      return;
    }
    supabase
      .from("entidades")
      .select("nombre, mecanismo")
      .eq("id", usuario.entidad_id)
      .maybeSingle()
      .then(({ data }) => {
        setEntidadNombre(data?.nombre ?? null);
        setEntidadMecanismo((data?.mecanismo as "A" | "B") ?? null);
      });
  }, [usuario?.entidad_id]);

  // INGRESO: una vez por usuario y día (Lima), con sesión válida y perfil cargado.
  // Fuera de "Ver como…" (magic link): ver lib/registrar-ingreso.
  const ingresoUserId = usuario ? session?.user.id : undefined;
  useEffect(() => {
    if (ingresoUserId && session) void registrarIngresoDelDia(session);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ingresoUserId]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-sm text-muted-foreground">Cargando…</p>
      </div>
    );
  }

  if (!session) return <Navigate to="/login" />;
  if (!usuario) {
    return <AuthStatus status={profileStatus} error={profileError} />;
  }

  // DEMO: las pantallas de los perfiles retirados (CORE, cadenas, asesora,
  // gestor, dirección) ya no se muestran: quien llegue a una vuelve a su inicio.
  if (
    usuario.perfil !== "admin" &&
    RUTAS_RETIRADAS.some((r) => pathname === r || pathname.startsWith(r + "/"))
  ) {
    return <Navigate to={PERFIL_DASHBOARD[usuario.perfil]} />;
  }

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  // Dirección General usa su propio layout custom (sidebar navy + topbar).
  // ML-01: dentro de "Ver como entidad", Dirección usa el layout estándar para
  // que el sidebar sea el menú real de la entidad.
  if (usuario.perfil === "direccion_general" && !entidadIdDeRutaLectura(pathname)) {
    return (
      <>
        <DireccionGeneralLayout />
        <DemoRecorrido />
      </>
    );
  }

  // Donante (usuario_seco): layout propio de solo lectura (sin sidebar de edición ni acceso
  // a pantallas de otros roles). Reusa el lenguaje visual de Dirección.
  if (usuario.perfil === "usuario_seco") {
    return (
      <IdiomaProvider>
        <SecoLayout />
        <DemoRecorrido />
      </IdiomaProvider>
    );
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar usuario={usuario} entidadNombre={entidadNombre} entidadMecanismo={entidadMecanismo} />
        <SidebarInset className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-background px-3 sm:px-4">
            <div className="flex items-center gap-2">
              <SidebarTrigger
                className="h-10 w-10 text-foreground border border-input bg-background hover:bg-accent rounded-md md:h-9 md:w-9"
                aria-label="Abrir menú"
              />
              <BackButton />
            </div>
            <div className="flex items-center gap-3 text-sm">
              <div className="hidden sm:block text-right">
                <div className="font-medium text-foreground">{usuario.nombre ?? usuario.email}</div>
                <div className="text-xs text-muted-foreground">{PERFIL_LABEL[usuario.perfil]}</div>
              </div>
              <CampanaHub />
              <button
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
                aria-label="Cerrar sesión"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cerrar sesión</span>
              </button>
            </div>
          </header>
          <main className="min-w-0 flex-1 overflow-auto bg-background p-3 sm:p-6">
            <Outlet />
          </main>
        </SidebarInset>
      </div>
      {/* Encuesta pendiente: solo entidad_implementadora (el componente decide). */}
      <EncuestaModalGlobal />
      <DemoRecorrido />
    </SidebarProvider>
  );
}