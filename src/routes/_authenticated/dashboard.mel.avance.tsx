import { montoUSD } from "@/lib/moneda";
import { semaforoDesdePct, SEMAFORO_DOT, SEMAFORO_TEXT } from "@/lib/semaforo";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AvanceEntidad } from "@/components/avance-entidad";
import { fetchAllEntidades } from "@/lib/mel-shared";
import { pct, fmtPct } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function fmtUSD(n: number) {
  return montoUSD(n, 0);
}
type MecTot = { vig: number; ejec: number; comp: number; saldo: number };

export const Route = createFileRoute(
  "/_authenticated/dashboard/mel/avance",
)({
  component: Page,
  // ZOOM-53: permite llegar prefiltrado por mecanismo desde los KPIs del panel MEL.
  validateSearch: (search: Record<string, unknown>): { mec?: "A" | "B" } => {
    const m = search.mec;
    return m === "A" || m === "B" ? { mec: m } : {};
  },
  head: () => ({ meta: [{ title: "Avance de ejecución — Monitoreo · Monitoreo demo" }] }),
});

/**
 * ZOOM-52: alinear el menú del MEL al de la entidad — le faltaba el botón
 * "Avance de ejecución". Reutiliza el componente compartido `AvanceEntidad`
 * (mismo del CORE / coordinador de cadenas / entidad) con un selector de
 * iniciativa filtrable por mecanismo A/B: "entrar al detalle de cada
 * iniciativa". Solo lectura; la visibilidad la gobierna RLS.
 */
function Page() {
  const { mec: mecParam } = Route.useSearch();
  const [mec, setMec] = useState<"all" | "A" | "B">(mecParam ?? "all");
  const [entidadId, setEntidadId] = useState<string | null>(null);
  const { data: entidades = [] } = useQuery({
    queryKey: ["mel-avance-ents"],
    queryFn: fetchAllEntidades,
  });
  const lista = entidades.filter((e) => mec === "all" || e.mecanismo === mec);

  // ZOOM-68 (B10): consolidado de avance de ejecución por mecanismo (A/B/total) —
  // vigente / ejecutado / comprometido / saldo ACUMULADO desde v_avance_ejecucion.
  // El corte por periodo está ⛔ BD-2. El drill "hasta actividad" es el selector de
  // abajo (AvanceEntidad). Semántica financiera bloqueada (avance = ejec + comp).
  const { data: avanceRows = [] } = useQuery({
    queryKey: ["mel-avance-consolidado"],
    queryFn: async () => {
      const { data } = await supabase
        .from("v_avance_ejecucion" as never)
        .select("entidad_id, ppto_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd");
      return (data ?? []) as unknown as Array<{
        entidad_id: string | null;
        ppto_vigente_usd: number | null;
        ejecutado_usd: number | null;
        comprometido_usd: number | null;
        saldo_usd: number | null;
      }>;
    },
  });

  const resumen = useMemo(() => {
    const entMec = new Map(entidades.map((e) => [e.id, e.mecanismo]));
    const z = (): MecTot => ({ vig: 0, ejec: 0, comp: 0, saldo: 0 });
    const acc: Record<"A" | "B" | "total", MecTot> = { A: z(), B: z(), total: z() };
    for (const r of avanceRows) {
      const m = r.entidad_id ? entMec.get(r.entidad_id) : null;
      if (m !== "A" && m !== "B") continue;
      const add = (b: MecTot) => {
        b.vig += Number(r.ppto_vigente_usd ?? 0);
        b.ejec += Number(r.ejecutado_usd ?? 0);
        b.comp += Number(r.comprometido_usd ?? 0);
        b.saldo += Number(r.saldo_usd ?? 0);
      };
      add(acc[m]);
      add(acc.total);
    }
    return acc;
  }, [avanceRows, entidades]);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Avance de ejecución</h1>
          <p className="text-sm text-muted-foreground">
            Vista de solo lectura del avance de ejecución por iniciativa, con desglose por
            resultado → producto → actividad (expandir / agrupar). Filtrable por modalidad.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={mec} onValueChange={(v) => { setMec(v as "all" | "A" | "B"); setEntidadId(null); }}>
            <SelectTrigger className="w-36"><SelectValue placeholder="Mecanismo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las modalidades</SelectItem>
              <SelectItem value="A">Mecanismo A</SelectItem>
              <SelectItem value="B">Mecanismo B</SelectItem>
            </SelectContent>
          </Select>
          <div className="w-72">
            <Select value={entidadId ?? ""} onValueChange={(v) => setEntidadId(v || null)}>
              <SelectTrigger><SelectValue placeholder="Iniciativa y proyecto" /></SelectTrigger>
              <SelectContent>
                {lista.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nombre} · Mec. {e.mecanismo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {([["A", "Mecanismo A"], ["B", "Mecanismo B"], ["total", "Total programa"]] as const).map(([k, label]) => {
          const t = resumen[k];
          const avanceAcum = t.ejec + t.comp;
          // FE-D3: el % con color es ejecutado ÷ vigente (semáforo 45/65); el
          // % avance acumulado (incluye comprometido) va aparte, sin color.
          const pctVal = pct(t.ejec, t.vig);
          const pctAvance = pct(avanceAcum, t.vig);
          const semFin = semaforoDesdePct(pctVal, { hayAvance: t.vig > 0 });
          return (
            <Card key={k}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center justify-between">
                  <span>{label}</span>
                  <span className="flex items-center gap-1.5 tabular-nums" title="% ejecutado (ejecutado ÷ vigente)">
                    <span className={`h-2 w-2 rounded-full ${SEMAFORO_DOT[semFin]}`} />
                    <span className={SEMAFORO_TEXT[semFin]}>{pctVal != null ? `${fmtPct(pctVal)} ejecutado` : "—"}</span>
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm space-y-1">
                <div className="flex justify-between"><span className="text-muted-foreground">Vigente</span><span className="tabular-nums">{fmtUSD(t.vig)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Ejecutado</span><span className="tabular-nums">{fmtUSD(t.ejec)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Comprometido</span><span className="tabular-nums">{fmtUSD(t.comp)}</span></div>
                <div className="flex justify-between border-t pt-1 font-medium"><span>Avance acum.</span><span className="tabular-nums">{fmtUSD(avanceAcum)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">% avance acum. (referencial)</span><span className="tabular-nums">{pctAvance != null ? fmtPct(pctAvance) : "—"}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Saldo</span><span className="tabular-nums">{fmtUSD(t.saldo)}</span></div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground -mt-1">
        Consolidado acumulado (semántica bloqueada: avance = ejecutado + comprometido). El corte por periodo llega con BD-2.
        Selecciona una iniciativa abajo para entrar a su detalle hasta actividad.
      </p>

      {!entidadId ? (
        <div className="rounded-lg border border-dashed border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          Selecciona una iniciativa para ver su avance de ejecución.
        </div>
      ) : (
        <AvanceEntidad entidadId={entidadId} />
      )}
    </div>
  );
}
