import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, ChevronDown, ChevronRight, Eye } from "lucide-react";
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

export const Route = createFileRoute("/_authenticated/dashboard/direccion/entidad/$entidadId")({
  component: EntidadReadOnly,
  head: () => ({ meta: [{ title: "Entidad (lectura) · Monitoreo · Monitoreo demo" }] }),
});

function EntidadReadOnly() {
  const { entidadId } = Route.useParams();
  const [desgloseOpen, setDesgloseOpen] = useState(true);

  const fichaQ = useQuery({
    queryKey: ["dg-ro-ficha", entidadId],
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
    queryKey: ["dg-ro-ficha-fuente", entidadId],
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

  const entidadQ = useQuery({
    queryKey: ["dg-ro-entidad", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("nombre, mecanismo, cadena_valor, region")
        .eq("id", entidadId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const alertasQ = useQuery({
    queryKey: ["dg-ro-alertas-contrato", entidadId],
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
    queryKey: ["dg-ro-desglose", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_desglose_inicio")
        .select("nivel, resultado, resultado_desc, producto, producto_desc, planificado_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd")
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
  const entidad = entidadQ.data;
  const mecLabel = entidad?.mecanismo
    ? String(entidad.mecanismo).toUpperCase().includes("A") ? "Mecanismo A" : "Mecanismo B"
    : null;

  const resultadosAgrupados = useMemo(() => {
    const rows = resultadosQ.data ?? [];
    const map = new Map<string, {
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
    }>();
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
      if (a.estado_alerta === b.estado_alerta) return (a.dias_restantes ?? 0) - (b.dias_restantes ?? 0);
      return a.estado_alerta === "vencido" ? -1 : 1;
    });
    return arr;
  }, [alertasQ.data]);

  return (
    <>
      {/* Back + read-only banner */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/dashboard/direccion/entidades"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#e0dfd8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1a1a18] hover:bg-[#f5f5f2]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al directorio
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#e0dfd8] bg-[#f5f5f2] px-2.5 py-1 text-[11px] font-medium text-[#5f5e5a]">
          <Eye className="h-3.5 w-3.5" />
          Modo lectura · Dirección General
        </span>
      </div>

      <div className="mx-auto max-w-5xl space-y-6">
        {/* Identidad */}
        <div className="rounded-xl border border-[#e0dfd8] bg-white p-6">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-xl font-semibold text-[#1a1a18]">
              {entidad?.nombre ?? ficha?.entidad ?? (entidadQ.isLoading ? "Cargando…" : "Entidad")}
            </h1>
            {mecLabel && (
              <span className="inline-flex items-center rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                {mecLabel}
              </span>
            )}
          </div>
          {(entidad?.cadena_valor || entidad?.region) && (
            <p className="mt-1 text-sm text-[#5f5e5a]">
              {[entidad?.region, entidad?.cadena_valor].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        {/* Composición del presupuesto (dona) — read only */}
        <ComposicionPresupuesto
          entidadNombre={ficha?.entidad ?? entidad?.nombre ?? null}
          consolidado={ficha ?? null}
          porFuente={fichaFuenteQ.data ?? []}
          onIrAReasignacion={() => {}}
          readOnly
        />

        {/* Barra de avance global */}
        {ficha && (
          <div className="rounded-xl border border-[#e0dfd8] bg-white p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-[#1a1a18]">Avance global</span>
                <SemaforoBadge s={calcSemaforo(ficha.ejecutado_usd, ficha.planificado_vigente_usd)} />
              </div>
              <div className="text-sm tabular-nums text-[#1a1a18]">
                {fmtPct(ficha.ejecutado_usd, ficha.planificado_vigente_usd)}
                <span className="ml-2 text-xs text-[#5f5e5a]">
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

        {/* Desglose por resultado */}
        <div className="rounded-xl border border-[#e0dfd8] bg-white">
          <button
            type="button"
            onClick={() => setDesgloseOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#f5f5f2]"
            aria-expanded={desgloseOpen}
          >
            <span className="text-sm font-medium text-[#1a1a18]">Desglose por resultado</span>
            {desgloseOpen ? (
              <ChevronDown className="h-4 w-4 text-[#5f5e5a]" />
            ) : (
              <ChevronRight className="h-4 w-4 text-[#5f5e5a]" />
            )}
          </button>
          {desgloseOpen && (
            <div className="border-t border-[#e0dfd8]">
              {resultadosQ.isLoading ? (
                <div className="px-4 py-3 text-xs text-[#5f5e5a]">Cargando…</div>
              ) : resultadosAgrupados.length === 0 ? (
                <div className="px-4 py-3 text-xs text-[#5f5e5a]">Sin resultados.</div>
              ) : (
                <div className="divide-y divide-[#f0efe8]">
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
          <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-[#5f5e5a]">
            Alertas de contratos
          </div>
          {alertasQ.isLoading ? (
            <div className="rounded-md border border-[#e0dfd8] bg-white px-3 py-2 text-xs text-[#5f5e5a]">
              Cargando…
            </div>
          ) : alertasOrdenadas.length === 0 ? (
            <div className="rounded-md border border-[#e0dfd8] bg-white px-3 py-2 text-xs text-[#5f5e5a]">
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
                    {a.estado_alerta === "vencido"
                      ? "vencido"
                      : `vence en ${a.dias_restantes} días`}{" "}
                    ({formatFechaNumerica(a.fecha_vencimiento)})
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}