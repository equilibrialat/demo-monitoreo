import { createFileRoute } from "@tanstack/react-router";
import { BancosConciliacion } from "@/components/bancos-conciliacion";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId/",
)({
  component: Page,
  head: () => ({ meta: [{ title: "Conciliación (lectura) — Administración · Monitoreo demo" }] }),
});

// Pestaña de aterrizaje del drill-in: conciliación bancaria en solo lectura
// (documento distinto del auxiliar de bancos). Reusa el componente de la entidad.
function Page() {
  const { entidadId } = Route.useParams();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Conciliación bancaria</h1>
        <p className="text-sm text-muted-foreground">
          Cuadre mensual contra el estado de cuenta (Anexo 9.5) · Fuente SECO · Soles. Consulta de
          solo lectura.
        </p>
      </div>
      <BancosConciliacion entidadId={entidadId} readOnly />
    </div>
  );
}
