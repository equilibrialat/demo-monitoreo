import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";
import { SupervisorIndicadoresResultadoPanel } from "@/components/indicadores-programa/supervisor-indicadores-resultado";

// B5-02 — gate de ruta por rol. Vive bajo el layout /dashboard/indicadores, que
// ya redirige a entidad_implementadora; este guard restringe además el acceso a
// los 2 perfiles supervisores habilitados por las policies supervisor_alta /
// supervisor_edita: asesora_politicas_publicas (Mec A) y coordinador_cadenas_valor
// (Mec B). El resto de roles internos (gestor, MEL, admin, dirección,
// administración, CORE) que antes llegaba por URL directa queda redirigido a su
// dashboard. Gate SOLO de frontend (visibilidad); la protección real de datos es
// RLS por el canal Lovable — este archivo no toca datos ni policies.
const PERFILES_SUPERVISOR = ["asesora_politicas_publicas", "coordinador_cadenas_valor"];

function ResultadoAdicionalesGuard() {
  const { usuario } = useAuth();
  if (usuario && !PERFILES_SUPERVISOR.includes(usuario.perfil)) {
    return <Navigate to={PERFIL_DASHBOARD[usuario.perfil]} replace />;
  }
  return <SupervisorIndicadoresResultadoPanel />;
}

// B1-03 — vive bajo el layout /dashboard/indicadores, que ya bloquea a
// entidad_implementadora. El alta la gatea la policy supervisor_alta_indicador_resultado
// (RLS) + el gate blando por perfil dentro del panel.
export const Route = createFileRoute("/_authenticated/dashboard/indicadores/resultado-adicionales")({
  component: ResultadoAdicionalesGuard,
  head: () => ({ meta: [{ title: "Indicadores de resultado (adicionales) · Monitoreo demo" }] }),
});
