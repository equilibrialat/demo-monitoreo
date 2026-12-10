import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { BancosAuxiliar } from "@/components/bancos-auxiliar";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/bancos/auxiliar")({
  component: BancosAuxiliarEntidadPage,
  head: () => ({ meta: [{ title: "Auxiliar de Bancos · Socio implementador" }] }),
});

// ML-02: exportada para "Ver como entidad". La entidad sale de useEntidadActiva()
// y en modo lectura el auxiliar va con readOnly (sin apertura, filas ni edición;
// la descarga del reporte trimestral queda).
export function BancosAuxiliarEntidadPage() {
  const { entidadId, soloLectura } = useEntidadActiva();
  const [nombre, setNombre] = useState<string | null>(null);
  useEffect(() => {
    if (!entidadId) return;
    supabase.from("entidades").select("nombre").eq("id", entidadId).maybeSingle()
      .then(({ data }) => setNombre(data?.nombre ?? null));
  }, [entidadId]);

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
        <h1 className="text-xl font-semibold">Auxiliar de Bancos</h1>
        <p className="text-sm text-muted-foreground">Captura mensual de movimientos bancarios · Fuente SECO · Soles.</p>
      </div>
      <BancosAuxiliar entidadId={entidadId} entidadNombre={nombre} readOnly={soloLectura} />
    </div>
  );
}