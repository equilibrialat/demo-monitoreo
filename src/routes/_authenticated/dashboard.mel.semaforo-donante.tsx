import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllEntidades } from "@/lib/mel-shared";
import { fetchAvanceFisicoEntidad, pctFisicoDe, hayAvanceFisico, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { pct, fmtPct, cn } from "@/lib/utils";
import { semaforoDesdePct, promedioPct, SEMAFORO_DOT, SEMAFORO_TEXT, SEMAFORO_LABEL, LEYENDA_SEMAFORO, type SemaforoCanonico } from "@/lib/semaforo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/dashboard/mel/semaforo-donante")({
  component: Page,
  head: () => ({ meta: [{ title: "Semáforo SECO · Monitoreo · Monitoreo demo" }] }),
});

/**
 * ZOOM-58 (B9): semáforo consolidado del MEL para SECO, con la estructura del
 * Semáforo de ejecución del cofinanciamiento del Donante. Entrega en DOS TIEMPOS:
 *  - AHORA: estructura (por mecanismo → resultado) + nivel FINANCIERO ACUMULADO
 *    del cofinanciamiento SECO (ppto vigente, avance acumulado = ejecutado +
 *    comprometido, saldo, %) desde v_avance_ejecucion (fuente=SECO), y nivel
 *    FÍSICO ACUMULADO por mecanismo (F1B-01): promedio entre entidades del
 *    pct_fisico de v_avance_fisico_entidad (tope 100 por actividad y en el promedio).
 *  - PENDIENTE: el desglose año vs fase / por trimestre (financiero) ⛔ BD-2, y el
 *    físico por resultado (mapa actividad→resultado con metas). Reglas de color
 *    del semáforo: rango único aprobado 45/65 (lib/semaforo, QW-01).
 * Semántica financiera BLOQUEADA: avance acumulado = ejecutado + comprometido;
 * saldo = vigente − avance. E0: sin ejecución = neutro, nunca rojo por ausencia.
 */

type AvRow = {
  entidad_id: string | null;
  resultado: string | null;
  resultado_desc: string | null;
  fuente: string | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
};

type ResAgg = { codigo: string; desc: string; ppto: number; ejec: number; comp: number; saldo: number };

function fmtUSD(n: number) {
  return montoUSD(n, 0);
}

function finSem(ejec: number, comp: number, ppto: number): { sem: SemaforoCanonico; pctVal: number | null } {
  const avance = ejec + comp;
  if (avance <= 0) return { sem: "sin_avance", pctVal: null };
  const pctVal = pct(avance, ppto);
  return { sem: semaforoDesdePct(pctVal, { hayAvance: true }), pctVal };
}

function Page() {
  const { data: entidades = [] } = useQuery({ queryKey: ["seco-ents"], queryFn: fetchAllEntidades });
  const entMec = useMemo(() => {
    const m = new Map<string, "A" | "B">();
    for (const e of entidades) if (e.mecanismo === "A" || e.mecanismo === "B") m.set(e.id, e.mecanismo);
    return m;
  }, [entidades]);
  const entIds = useMemo(() => entidades.map((e) => e.id), [entidades]);

  const { data: avance = [], isLoading } = useQuery({
    queryKey: ["seco-avance"],
    queryFn: async () => {
      const { data } = await supabase
        .from("v_avance_ejecucion" as never)
        .select("entidad_id, resultado, resultado_desc, fuente, ppto_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd");
      return ((data ?? []) as unknown as AvRow[]).filter((r) => (r.fuente ?? "").toUpperCase() === "SECO");
    },
  });

  const { data: fisico } = useQuery({
    queryKey: ["seco-fisico", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: () => fetchAvanceFisicoEntidad(entIds),
  });

  // F1B-01: promedio por mecanismo sobre el % acumulado de cada entidad.
  const fisicoPorMec = useMemo(() => {
    const pcts: Record<"A" | "B", Array<number | null>> = { A: [], B: [] };
    const has: Record<"A" | "B", boolean> = { A: false, B: false };
    for (const [eid, row] of fisico ?? []) {
      const mec = entMec.get(eid);
      if (!mec) continue;
      pcts[mec].push(pctFisicoDe(row));
      if (hayAvanceFisico(row)) has[mec] = true;
    }
    return {
      A: { pct: promedioPct(pcts.A), has: has.A },
      B: { pct: promedioPct(pcts.B), has: has.B },
    };
  }, [fisico, entMec]);

  const porMec = useMemo(() => {
    const out: Record<"A" | "B", { total: { ppto: number; ejec: number; comp: number; saldo: number }; res: Map<string, ResAgg> }> = {
      A: { total: { ppto: 0, ejec: 0, comp: 0, saldo: 0 }, res: new Map() },
      B: { total: { ppto: 0, ejec: 0, comp: 0, saldo: 0 }, res: new Map() },
    };
    for (const r of avance) {
      const mec = r.entidad_id ? entMec.get(r.entidad_id) : undefined;
      if (!mec) continue;
      const cod = r.resultado ?? "—";
      const cur = out[mec].res.get(cod) ?? { codigo: cod, desc: r.resultado_desc ?? cod, ppto: 0, ejec: 0, comp: 0, saldo: 0 };
      cur.ppto += Number(r.ppto_vigente_usd ?? 0);
      cur.ejec += Number(r.ejecutado_usd ?? 0);
      cur.comp += Number(r.comprometido_usd ?? 0);
      cur.saldo += Number(r.saldo_usd ?? 0);
      out[mec].res.set(cod, cur);
      out[mec].total.ppto += Number(r.ppto_vigente_usd ?? 0);
      out[mec].total.ejec += Number(r.ejecutado_usd ?? 0);
      out[mec].total.comp += Number(r.comprometido_usd ?? 0);
      out[mec].total.saldo += Number(r.saldo_usd ?? 0);
    }
    return out;
  }, [avance, entMec]);

  return (
    <div className="p-6 space-y-4">
      <header>
        <h1 className="text-2xl font-bold">Semáforo SECO</h1>
        <p className="text-sm text-muted-foreground">
          Ejecución consolidada del cofinanciamiento SECO por mecanismo y resultado: nivel financiero acumulado
          (ejecutado + comprometido frente al vigente) y físico acumulado (promedio entre entidades). {NOTA_ACUMULADO_FISICO} El desglose financiero por año y trimestre
          todavía no está disponible. Semáforo: rojo {LEYENDA_SEMAFORO.rojo}, amarillo {LEYENDA_SEMAFORO.amarillo}, verde{" "}
          {LEYENDA_SEMAFORO.verde}; gris sin avance.
        </p>
      </header>

      {(["A", "B"] as const).map((mec) => {
        const data = porMec[mec];
        const reslist = Array.from(data.res.values()).sort((a, b) => a.codigo.localeCompare(b.codigo));
        const fis = fisicoPorMec[mec];
        const pctFis = fis.pct;
        const semFis = semaforoDesdePct(pctFis, { hayAvance: fis.has });
        const totFin = finSem(data.total.ejec, data.total.comp, data.total.ppto);
        return (
          <Card key={mec}>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Badge variant="outline">Mecanismo {mec}</Badge>
                  <span className="text-muted-foreground">cofinanciamiento SECO</span>
                </CardTitle>
                <div className="flex items-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn("inline-block h-2.5 w-2.5 rounded-full", SEMAFORO_DOT[semFis])} />
                    Físico acum.: <span className={SEMAFORO_TEXT[semFis]}>{pctFis != null ? fmtPct(pctFis) : SEMAFORO_LABEL[semFis]}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn("inline-block h-2.5 w-2.5 rounded-full", SEMAFORO_DOT[totFin.sem])} />
                    Financiero acum.: <span className={SEMAFORO_TEXT[totFin.sem]}>{totFin.pctVal != null ? fmtPct(totFin.pctVal) : SEMAFORO_LABEL[totFin.sem]}</span>
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {reslist.length === 0 ? (
                <div className="rounded-md border border-dashed bg-muted/30 p-6 text-center text-sm text-muted-foreground">
                  Sin ejecución SECO registrada aún para el Mecanismo {mec}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground border-b">
                      <tr>
                        <th className="py-2 pr-2">Resultado</th>
                        <th className="py-2 px-2 text-right">Ppto vigente</th>
                        <th className="py-2 px-2 text-right">Ejecutado</th>
                        <th className="py-2 px-2 text-right">Comprometido</th>
                        <th className="py-2 px-2 text-right">Avance acum.</th>
                        <th className="py-2 px-2 text-right">Saldo</th>
                        <th className="py-2 px-2 text-right">%</th>
                        <th className="py-2 pl-2">Semáforo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reslist.map((r) => {
                        const avanceAcum = r.ejec + r.comp;
                        const s = finSem(r.ejec, r.comp, r.ppto);
                        return (
                          <tr key={r.codigo} className="border-b last:border-0 align-top">
                            <td className="py-2 pr-2"><span className="font-mono text-xs text-muted-foreground mr-1">{r.codigo}</span>{r.desc}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(r.ppto)}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(r.ejec)}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(r.comp)}</td>
                            <td className="py-2 px-2 text-right tabular-nums font-medium">{fmtUSD(avanceAcum)}</td>
                            <td className="py-2 px-2 text-right tabular-nums">{fmtUSD(r.saldo)}</td>
                            <td className={cn("py-2 px-2 text-right tabular-nums", SEMAFORO_TEXT[s.sem])}>{s.pctVal != null ? fmtPct(s.pctVal) : "—"}</td>
                            <td className="py-2 pl-2">
                              <span className="inline-flex items-center gap-1.5 text-xs">
                                <span className={cn("inline-block h-2.5 w-2.5 rounded-full", SEMAFORO_DOT[s.sem])} />
                                {SEMAFORO_LABEL[s.sem]}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {!isLoading && avance.length === 0 && (
        <div className="rounded-md border border-dashed bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          Aún no hay ejecución de cofinanciamiento SECO registrada. El semáforo se activará cuando las entidades reporten.
        </div>
      )}
    </div>
  );
}
