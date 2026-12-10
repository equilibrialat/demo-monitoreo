import { createFileRoute } from "@tanstack/react-router";
import { CentroAlertas } from "@/components/centro-alertas";
import { useAuth } from "@/lib/auth-context";
import { useEntidadActiva } from "@/lib/ver-como-entidad";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/alertas")({
  component: AlertasEntidad,
  head: () => ({ meta: [{ title: "Centro de alertas · Socio implementador" }] }),
});

// ML-01: exportada para "Ver como entidad". En modo lectura se ve con la
// perspectiva de la entidad elegida (perfil de entidad, su entidad_id) y sin
// acciones; fuera de ese modo, exactamente como antes.
export function AlertasEntidad() {
  const { usuario } = useAuth();
  const { entidadId, soloLectura } = useEntidadActiva();
  if (!usuario) return null;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Centro de alertas</h1>
        <p className="text-sm text-muted-foreground">
          {soloLectura
            ? "Alertas generadas automáticamente sobre esta entidad."
            : "Alertas generadas automáticamente sobre tu entidad."}
        </p>
      </div>
      {soloLectura && entidadId ? (
        <CentroAlertas perfil="entidad_implementadora" lecturaEntidadId={entidadId} />
      ) : (
        <CentroAlertas perfil={usuario.perfil} />
      )}
    </div>
  );
}
