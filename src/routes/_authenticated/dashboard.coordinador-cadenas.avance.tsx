import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AvanceEntidad } from "@/components/avance-entidad";
import { fetchAllEntidades } from "@/lib/mel-shared";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute(
  "/_authenticated/dashboard/coordinador-cadenas/avance",
)({
  component: Page,
  head: () => ({ meta: [{ title: "Avance de ejecución — Coordinación de Cadenas · Monitoreo demo" }] }),
});

/**
 * ZOOM-50: portar al Coordinador de Cadenas (Mec B) la vista de avance de
 * ejecución + desglose con expandir/agrupar que ya tiene la entidad/CORE.
 * Cero diseño nuevo: reutiliza el componente compartido `AvanceEntidad`
 * (mismo que consume el coordinador regional) con un selector de iniciativa
 * del Mecanismo B. Solo lectura; la visibilidad la gobierna RLS.
 */
function Page() {
  const [entidadId, setEntidadId] = useState<string | null>(null);
  const { data: entidades = [] } = useQuery({
    queryKey: ["cc-avance-ents"],
    queryFn: fetchAllEntidades,
  });
  const mecB = entidades.filter((e) => e.mecanismo === "B");

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Avance de ejecución</h1>
          <p className="text-sm text-muted-foreground">
            Vista de solo lectura del avance de ejecución por iniciativa del Mecanismo B,
            con desglose por resultado → producto → actividad (expandir / agrupar).
          </p>
        </div>
        <div className="w-72">
          <Select value={entidadId ?? ""} onValueChange={(v) => setEntidadId(v || null)}>
            <SelectTrigger><SelectValue placeholder="Proyecto" /></SelectTrigger>
            <SelectContent>
              {mecB.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.nombre}{e.cadena_valor ? ` · ${e.cadena_valor}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!entidadId ? (
        <div className="rounded-lg border border-dashed border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          Selecciona una iniciativa del Mecanismo B para ver su avance de ejecución.
        </div>
      ) : (
        <AvanceEntidad entidadId={entidadId} />
      )}
    </div>
  );
}
