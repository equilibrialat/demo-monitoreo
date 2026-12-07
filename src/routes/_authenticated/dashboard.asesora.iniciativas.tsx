import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fetchMecAEntidades } from "@/lib/mec-a-shared";
import { fetchAvanceFisicoEntidad, pctFisicoDe, hayAvanceFisico } from "@/lib/avance-fisico";
import { fetchFinancieroHoy, fmtPct1 } from "@/lib/avance-panel";
import { semaforoDesdePct, SEMAFORO_DOT, SEMAFORO_LABEL, SEMAFORO_TEXT, type SemaforoCanonico } from "@/lib/semaforo";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/iniciativas")({
  component: Page,
  head: () => ({ meta: [{ title: "Iniciativas — Monitoreo · Monitoreo demo" }] }),
});

/**
 * ZOOM-61 (B7) + ASESORA-16NOV filas 68, 83, 84: "Iniciativas" (antes
 * Planificaciones). Cada fila muestra nombre, fecha de inicio, fecha de fin y los
 * semáforos financiero y físico, y el botón Consultar. Se retiraron Presupuesto
 * total, SECO, CM y CNM.
 * Fechas de inicio y fin: van a salir de la carga del convenio (fila 81, tipo C,
 * fuera de este lote). Mientras tanto la columna queda en "—".
 */
function Celda({ pct, sem }: { pct: number | null; sem: SemaforoCanonico }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`h-2 w-2 shrink-0 rounded-full ${SEMAFORO_DOT[sem]}`} />
      <span className={`text-xs ${SEMAFORO_TEXT[sem]}`}>{pct !== null ? fmtPct1(pct) : SEMAFORO_LABEL[sem]}</span>
    </div>
  );
}

function Page() {
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const { data: filas = [] } = useQuery({
    queryKey: ["asesora-iniciativas"],
    queryFn: async () => {
      const ents = await fetchMecAEntidades();
      const ids = ents.map((e) => e.id);
      const [fis, fin] = await Promise.all([fetchAvanceFisicoEntidad(ids), fetchFinancieroHoy(ids, "SECO")]);
      return ents.map((e) => {
        const f = fis.get(e.id);
        const pctFis = pctFisicoDe(f);
        const pctFin = fin.get(e.id)?.pctEjecutadoAcum ?? null;
        return {
          id: e.id,
          nombre: e.nombre,
          pctFis,
          semFis: semaforoDesdePct(pctFis, { hayAvance: hayAvanceFisico(f) }),
          pctFin,
          semFin: semaforoDesdePct(pctFin, { hayAvance: pctFin !== null }),
        };
      });
    },
  });
  const ql = q.trim().toLowerCase();
  const lista = ql ? filas.filter((e) => e.nombre.toLowerCase().includes(ql)) : filas;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Iniciativas</h1>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
              Entidades del Mecanismo A · {lista.length}
            </CardTitle>
            <div className="relative w-full max-w-[260px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar entidad…"
                className="w-full rounded-md border border-input bg-background py-1.5 pl-8 pr-2 text-xs outline-none focus:border-ring"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Iniciativa</th>
                  <th className="py-2 px-2">Fecha de inicio</th>
                  <th className="py-2 px-2">Fecha de fin</th>
                  <th className="py-2 px-2">Semáforo financiero</th>
                  <th className="py-2 px-2">Semáforo físico</th>
                  <th className="py-2 px-2 text-right" />
                </tr>
              </thead>
              <tbody>
                {lista.map((e) => (
                  <tr key={e.id} className="border-b last:border-0">
                    <td className="py-3 px-2 font-medium">{e.nombre}</td>
                    <td className="py-3 px-2 text-xs text-muted-foreground">—</td>
                    <td className="py-3 px-2 text-xs text-muted-foreground">—</td>
                    <td className="py-3 px-2"><Celda pct={e.pctFin} sem={e.semFin} /></td>
                    <td className="py-3 px-2"><Celda pct={e.pctFis} sem={e.semFis} /></td>
                    <td className="py-3 px-2 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate({ to: "/dashboard/asesora/entidad/$entidadId", params: { entidadId: e.id } })}
                      >
                        Consultar
                      </Button>
                    </td>
                  </tr>
                ))}
                {!lista.length && (
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Sin iniciativas Mec A.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
