import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  component: DashboardIndex,
});

function DashboardIndex() {
  const { usuario } = useAuth();
  if (!usuario) return null;
  return <Navigate to={PERFIL_DASHBOARD[usuario.perfil]} />;
}