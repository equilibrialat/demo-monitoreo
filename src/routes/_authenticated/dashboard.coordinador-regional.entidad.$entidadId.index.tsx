import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  ComposicionPresupuesto,
  ResultadoCard,
  SemaforoBadge,
  StackedBar,
  LeyendaBarra,
  calcSemaforo,
  fmtPct,
  fmtUSD,
} from "./dashboard.entidad.index";
import { formatFechaNumerica } from "@/lib/fecha";

export const Route = createFileRoute(
  "/_authenticated/dashboard/coordinador-regional/entidad/$entidadId/",
)({
  component: FichaIndex,
  head: () => ({ meta: [{ title: "Entidad (lectura) — Coordinación Regional · Monitoreo demo" }] }),
});

function FichaIndex() {
  const { entidadId } = Route.useParams();
  return <FichaBody entidadId={entidadId} />;
}

export function FichaBody({ entidadId }: { entidadId: string }) {
  const [desgloseOpen, setDesgloseOpen] = useState(true);

  const fichaQ = useQuery({
    queryKey: ["cr-ro-ficha", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_fichas_inicio")
        .select("*")
        .eq("entidad_id", entidadId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const fichaFuenteQ = useQuery({
    queryKey: ["cr-ro-ficha-fuente", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_fichas_inicio_fuente")
        .select("fuente, planificado_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return (data ?? []) as Array<{
        fuente: string | null;
        planificado_vigente_usd: number | null;
        ejecutado_usd: number | null;
        comprometido_usd: number | null;
        saldo_usd: number | null;
      }>;
    },
  });

  const alertasQ = useQuery({
    queryKey: ["cr-ro-alertas-contrato", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_alertas_contrato_inicio")
        .select("*")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return data ?? [];
    },
  });

  const resultadosQ = useQuery({
    queryKey: ["cr-ro-desglose", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_desglose_inicio")
        .select(
          "nivel, resultado, resultado_desc, producto, producto_desc, planificado_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd",
        )
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return (data ?? []) as Array<{
        nivel: string | null;
        resultado: string | null;
        resultado_desc: string | null;
        producto: string | null;
        producto_desc: string | null;
        planificado_vigente_usd: number | null;
        ejecutado_usd: number | null;
        comprometido_usd: number | null;
        saldo_usd: number | null;
      }>;
    },
  });

  const ficha = fichaQ.data;

  const resultadosAgrupados = useMemo(() => {
    const rows = resultadosQ.data ?? [];
    const map = new Map<
      string,
      {
        resultado: string;
        resultado_desc: string | null;
        ppto_vigente_usd: number | null;
        ejecutado_usd: number | null;
        comprometido_usd: number | null;
        saldo_usd: number | null;
        productos: Array<{
          producto: string | null;
          producto_desc: string | null;
          ppto_vigente_usd: number | null;
          ejecutado_usd: number | null;
          comprometido_usd: number | null;
          saldo_usd: number | null;
        }>;
      }
    >();
    for (const r of rows) {
      const key = r.resultado ?? "—";
      if (!map.has(key)) {
        map.set(key, {
          resultado: key,
          resultado_desc: r.resultado_desc ?? null,
          ppto_vigente_usd: null,
          ejecutado_usd: null,
          comprometido_usd: null,
          saldo_usd: null,
          productos: [],
        });
      }
      const g = map.get(key)!;
      if (r.nivel === "resultado") {
        g.resultado_desc = r.resultado_desc ?? g.resultado_desc;
        g.ppto_vigente_usd = r.planificado_vigente_usd;
        g.ejecutado_usd = r.ejecutado_usd;
        g.comprometido_usd = r.comprometido_usd;
        g.saldo_usd = r.saldo_usd;
      } else if (r.nivel === "producto") {
        g.productos.push({
          producto: r.producto,
          producto_desc: r.producto_desc,
          ppto_vigente_usd: r.planificado_vigente_usd,
          ejecutado_usd: r.ejecutado_usd,
          comprometido_usd: r.comprometido_usd,
          saldo_usd: r.saldo_usd,
        });
      }
    }
    const out = Array.from(map.values()).sort((a, b) =>
      a.resultado.localeCompare(b.resultado, "es", { numeric: true }),
    );
    for (const g of out) {
      g.productos.sort((a, b) =>
        (a.producto ?? "").localeCompare(b.producto ?? "", "es", { numeric: true }),
      );
    }
    return out;
  }, [resultadosQ.data]);

  type AlertaContrato = {
    num_contrato: string | null;
    proveedor_nombre: string | null;
    estado_alerta: string | null;
    dias_restantes: number | null;
    fecha_vencimiento: string | null;
  };

  const alertasOrdenadas = useMemo(() => {
    const arr = [...((alertasQ.data ?? []) as unknown as AlertaContrato[])];
    arr.sort((a, b) => {
      if (a.estado_alerta === b.estado_alerta)
        return (a.dias_restantes ?? 0) - (b.dias_restantes ?? 0);
      return a.estado_alerta === "vencido" ? -1 : 1;
    });
    return arr;
  }, [alertasQ.data]);

  return (
    <div className="space-y-6">
      {/* Composición del presupuesto (dona) — solo lectura */}
      <ComposicionPresupuesto
        entidadNombre={ficha?.entidad ?? null}
        consolidado={ficha ?? null}
        porFuente={fichaFuenteQ.data ?? []}
        onIrAReasignacion={() => {}}
        readOnly
      />

      {/* Barra de avance global */}
      {ficha && (
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">Avance global</span>
              <SemaforoBadge s={calcSemaforo(ficha.ejecutado_usd, ficha.planificado_vigente_usd)} />
            </div>
            <div className="text-sm tabular-nums text-foreground">
              {fmtPct(ficha.ejecutado_usd, ficha.planificado_vigente_usd)}
              <span className="ml-2 text-xs text-muted-foreground">
                de {fmtUSD(ficha.planificado_vigente_usd)}
              </span>
            </div>
          </div>
          <StackedBar
            ejecutado={ficha.ejecutado_usd}
            comprometido={ficha.comprometido_usd}
            planificado={ficha.planificado_vigente_usd}
            semaforo={calcSemaforo(ficha.ejecutado_usd, ficha.planificado_vigente_usd)}
            height="h-3"
          />
          <div className="mt-2">
            <LeyendaBarra />
          </div>
        </div>
      )}

      {/* Clasificaciones por resultado intermedio (semáforos) */}
      <div className="rounded-xl border border-border bg-card">
        <button
          type="button"
          onClick={() => setDesgloseOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-accent/40"
          aria-expanded={desgloseOpen}
        >
          <span className="text-sm font-medium text-foreground">Clasificación por resultado</span>
          {desgloseOpen ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          )}
        </button>
        {desgloseOpen && (
          <div className="border-t border-border">
            {resultadosQ.isLoading ? (
              <div className="px-4 py-3 text-xs text-muted-foreground">Cargando…</div>
            ) : resultadosAgrupados.length === 0 ? (
              <div className="px-4 py-3 text-xs text-muted-foreground">Sin resultados.</div>
            ) : (
              <div className="divide-y divide-border">
                {resultadosAgrupados.map((g) => (
                  <ResultadoCard key={g.resultado} grupo={g} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Alertas de contratos */}
      <div>
        <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Alertas de contratos
        </div>
        {alertasQ.isLoading ? (
          <div className="rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
            Cargando…
          </div>
        ) : alertasOrdenadas.length === 0 ? (
          <div className="rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
            Sin contratos por vencer.
          </div>
        ) : (
          <div className="space-y-2">
            {alertasOrdenadas.map((a, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  Contrato <strong>{a.num_contrato}</strong> ({a.proveedor_nombre}) —{" "}
                  {a.estado_alerta === "vencido" ? "vencido" : `vence en ${a.dias_restantes} días`}{" "}
                  (
                  {formatFechaNumerica(a.fecha_vencimiento)}
                  )
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
