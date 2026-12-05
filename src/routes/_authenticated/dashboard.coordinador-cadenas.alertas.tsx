import { createFileRoute } from "@tanstack/react-router";
import { CentroAlertas } from "@/components/centro-alertas";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/_authenticated/dashboard/coordinador-cadenas/alertas")({
  // ZOOM-03: el globito del sidebar puede llegar con ?sev=rojas.
  validateSearch: (s: Record<string, unknown>): { sev?: "rojas" } =>
    s.sev === "rojas" ? { sev: "rojas" } : {},
  component: Page,
  head: () => ({ meta: [{ title: "Centro de alertas — Coordinador Cadenas" }] }),
});

function Page() {
  const { usuario } = useAuth();
  if (!usuario) return null;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Centro de alertas</h1>
        <p className="text-sm text-muted-foreground">Alertas operativas y financieras de las entidades Mec B.</p>
      </div>
      <CentroAlertas perfil={usuario.perfil} />
    </div>
  );
}
