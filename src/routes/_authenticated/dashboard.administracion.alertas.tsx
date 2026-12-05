import { createFileRoute } from "@tanstack/react-router";
import { CentroAlertas } from "@/components/centro-alertas";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/alertas")({
  // ZOOM-03: el globito del sidebar puede llegar con ?sev=rojas.
  validateSearch: (s: Record<string, unknown>): { sev?: "rojas" } =>
    s.sev === "rojas" ? { sev: "rojas" } : {},
  component: Page,
  head: () => ({ meta: [{ title: "Centro de alertas — Administración" }] }),
});

function Page() {
  const { usuario } = useAuth();
  if (!usuario) return null;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Centro de alertas</h1>
        <p className="text-sm text-muted-foreground">Alertas financieras y contractuales de las entidades implementadoras.</p>
      </div>
      <CentroAlertas perfil={usuario.perfil} />
    </div>
  );
}
