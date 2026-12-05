import { createFileRoute } from "@tanstack/react-router";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { AvanceEntidad } from "@/components/avance-entidad";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/avance")({
  component: AvanceEntidadPage,
  head: () => ({ meta: [{ title: "Avance — Entidad Implementadora · Monitoreo demo" }] }),
});

// ML-02: exportada para "Ver como entidad" (AvanceEntidad no escribe nada).
export function AvanceEntidadPage() {
  const { entidadId } = useEntidadActiva();
  return (
    <div className="w-full">
      <AvanceEntidad entidadId={entidadId} />
    </div>
  );
}