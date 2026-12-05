import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BancosAuxiliar } from "@/components/bancos-auxiliar";

export const Route = createFileRoute(
  "/_authenticated/dashboard/administracion/entidad/$entidadId/bancos",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Libro bancos (lectura) — Administración · Monitoreo demo" }],
  }),
});

function Page() {
  const { entidadId } = Route.useParams();
  const nombreQ = useQuery({
    queryKey: ["admin-bancos-entidad-nombre", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("nombre")
        .eq("id", entidadId)
        .maybeSingle();
      if (error) throw error;
      return data?.nombre ?? null;
    },
  });
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Auxiliar de Bancos</h1>
        <p className="text-sm text-muted-foreground">
          Movimientos bancarios (Anexo 9.4) · Fuente SECO · Soles. Consulta de solo lectura.
        </p>
      </div>
      <BancosAuxiliar entidadId={entidadId} entidadNombre={nombreQ.data} readOnly />
    </div>
  );
}
