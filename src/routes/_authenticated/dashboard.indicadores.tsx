/**
 * REC-24 — Gate por rol del "Tablero de Indicadores".
 *
 * Layout padre de toda la sección `/dashboard/indicadores` (landing IND-01 y
 * subsecciones: marco lógico, tablero de control, proyectos, físico-financiero,
 * capacitación, leyenda, reportar). Es una vista del equipo interno
 * (monitoreo/MEL y demás roles); la entidad implementadora NO debe verla ni
 * entrar por URL directa. Al bloquear el layout, se cubre la landing y todas
 * las subrutas con un solo punto de control.
 *
 * Gate SOLO de frontend (visibilidad de navegación/ruta). La protección real
 * de datos de cada vista vive en RLS por el canal Lovable; este archivo no
 * toca datos ni políticas.
 */
import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores")({
  component: IndicadoresLayout,
});

function IndicadoresLayout() {
  const { usuario } = useAuth();
  if (usuario?.perfil === "entidad_implementadora") {
    return <Navigate to={PERFIL_DASHBOARD.entidad_implementadora} replace />;
  }
  return <Outlet />;
}
