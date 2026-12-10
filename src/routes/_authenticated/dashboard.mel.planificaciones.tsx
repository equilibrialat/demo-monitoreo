import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchAllEntidades } from "@/lib/mel-shared";
import { PlanificacionesResumenTabla } from "@/components/planificaciones-resumen-tabla";

export const Route = createFileRoute("/_authenticated/dashboard/mel/planificaciones")({
  component: Page,
  head: () => ({ meta: [{ title: "Planificaciones · Monitoreo" }] }),
});

function Page() {
  const navigate = useNavigate();
  const [mecFilter, setMecFilter] = useState<"all" | "A" | "B">("all");
  const [regionFilter, setRegionFilter] = useState<string>("__all");

  const { data: entidades = [] } = useQuery({ queryKey: ["mel-ents-pl"], queryFn: fetchAllEntidades });

  const regiones = useMemo(() => Array.from(new Set(entidades.map((e) => e.region).filter(Boolean))) as string[], [entidades]);

  const filteredEnts = useMemo(() => entidades.filter((e) =>
    (mecFilter === "all" || e.mecanismo === mecFilter) &&
    (regionFilter === "__all" || e.region === regionFilter)
  ), [entidades, mecFilter, regionFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Planificaciones</h1>
        <p className="text-sm text-muted-foreground">Consulta de solo lectura de la planificación operativa y financiera de cada entidad. Sirve de línea base para la validación de coherencia.</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
              Lista de planificaciones · {filteredEnts.length}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={mecFilter} onValueChange={(v) => setMecFilter(v as "all" | "A" | "B")}>
                <SelectTrigger className="w-36"><SelectValue placeholder="Mecanismo" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los mecanismos</SelectItem>
                  <SelectItem value="A">Mecanismo A</SelectItem>
                  <SelectItem value="B">Mecanismo B</SelectItem>
                </SelectContent>
              </Select>
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className="w-48"><SelectValue placeholder="Región" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">Todas las regiones</SelectItem>
                  {regiones.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <PlanificacionesResumenTabla
            entidades={filteredEnts}
            onConsultar={(e) =>
              navigate({ to: "/dashboard/mel/entidad/$entidadId", params: { entidadId: e.id } })
            }
            mostrarMecanismo={mecFilter === "all"}
            mecanismoLabel={mecFilter === "all" ? "Total" : `Mecanismo ${mecFilter}`}
          />
        </CardContent>
      </Card>
    </div>
  );
}
