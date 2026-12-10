import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { BancosConciliacion } from "@/components/bancos-conciliacion";
import { BancosPendientesCierre } from "@/components/bancos-pendientes-cierre";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/bancos/conciliacion")({
  component: BancosConciliacionEntidadPage,
  head: () => ({ meta: [{ title: "Conciliación Bancaria · Socio implementador" }] }),
});

// ML-02: exportada para "Ver como entidad". En modo lectura la conciliación va
// con readOnly y los pendientes al cierre con bloqueado (sin cabecera, partidas,
// marcar conciliado, agregar/editar/eliminar ni plantilla/importar Excel).
export function BancosConciliacionEntidadPage() {
  const { entidadId, soloLectura } = useEntidadActiva();
  const mecQ = useQuery({
    queryKey: ["entidad-mec", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades").select("mecanismo").eq("id", entidadId!).maybeSingle();
      if (error) throw error;
      return (data?.mecanismo as "A" | "B") ?? null;
    },
  });

  if (!entidadId) return <p className="text-sm text-muted-foreground">Tu usuario no está asociado a una entidad.</p>;
  // Tres estados: cargando -> spinner; B -> render; otro -> no disponible.
  if (mecQ.isPending || mecQ.data == null) {
    return <p className="text-sm text-muted-foreground">Cargando…</p>;
  }
  if (mecQ.data !== "B") {
    return <p className="text-sm text-muted-foreground">Esta sección aplica únicamente a entidades de Mecanismo B.</p>;
  }
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Conciliación Bancaria</h1>
        <p className="text-sm text-muted-foreground">Cuadre mensual contra el estado de cuenta · Fuente SECO · Soles.</p>
      </div>
      <BancosConciliacion entidadId={entidadId} readOnly={soloLectura} />
      {/* FE-B9 (P81): pendientes al cierre y saldo a rendir. */}
      <BancosPendientesCierre entidadId={entidadId} bloqueado={soloLectura} />
    </div>
  );
}