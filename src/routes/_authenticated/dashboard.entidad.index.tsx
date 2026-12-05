import { montoUSD } from "@/lib/moneda";
import { AvanceTrimestralBarras } from "@/components/avance-trimestral-barras";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Search } from "lucide-react";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { MontoComprometido, COLOR_COMPROMETIDO } from "@/components/monto-comprometido";
import { formatFechaNumerica } from "@/lib/fecha";
import { colorAvanceRatio, LEYENDA_SEMAFORO, LEYENDA_TITULO_FINANCIERO, LEYENDA_TITULO_FISICO } from "@/lib/semaforo";
import { AvisoExcedenteFinanciero } from "@/components/aviso-excedente-financiero";
import { excedenteUsd } from "@/lib/excedente-financiero";
import {
  claveProducto,
  fisicoMostrable,
  useAvanceFisicoTarjetas,
  type AvanceFisicoTarjetaRow,
} from "@/lib/avance-fisico-tarjetas";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/")({
  component: InicioEntidad,
  head: () => ({ meta: [{ title: "Inicio — Entidad Implementadora · Monitoreo demo" }] }),
});

export function fmtUSD(n: number | null | undefined) {
  const v = Number(n ?? 0);
  return montoUSD(v, 0);
}

type Semaforo = "verde" | "amarillo" | "rojo" | "sin_ppto";

export function calcSemaforo(ejecutado: number | null | undefined, planificado: number | null | undefined): Semaforo {
  const p = Number(planificado ?? 0);
  const e = Number(ejecutado ?? 0);
  if (p <= 0) return "sin_ppto";
  return colorAvanceRatio(e / p) ?? "sin_ppto";
}

export function fmtPct(ejecutado: number | null | undefined, planificado: number | null | undefined): string {
  const p = Number(planificado ?? 0);
  if (p <= 0) return "—";
  // F1B-07: % financiero mostrado con tope de 100 (los montos no se tocan).
  const pct = Math.min((Number(ejecutado ?? 0) / p) * 100, 100);
  return `${pct.toFixed(1)}%`;
}

type SemaforoRaw = "verde" | "amarillo" | "rojo" | "sin_meta" | null;
type FisicoCard = { pct_fisico: number | null; semaforo_fisico: SemaforoRaw };

function mapSemFisico(s: SemaforoRaw): "verde" | "ambar" | "rojo" | "gris" {
  if (s === "verde") return "verde";
  if (s === "amarillo") return "ambar";
  if (s === "rojo") return "rojo";
  return "gris";
}

const SEMTONE: Record<string, string> = {
  verde: "#16a34a",
  ambar: "#d97706",
  rojo: "#dc2626",
  gris: "#9ca3af",
};

function SemDot({ tone }: { tone: string }) {
  return (
    <span
      className="inline-block h-2.5 w-2.5 rounded-full"
      style={{ backgroundColor: SEMTONE[tone] ?? SEMTONE.gris }}
    />
  );
}

function fmtPctValue(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `${Number(n).toFixed(1)}%`;
}


const SEM_BADGE: Record<Semaforo, string> = {
  verde: "bg-emerald-100 text-emerald-800 border-emerald-200",
  amarillo: "bg-amber-100 text-amber-800 border-amber-200",
  rojo: "bg-red-100 text-red-800 border-red-200",
  sin_ppto: "bg-muted text-muted-foreground border-border",
};

const SEM_LABEL: Record<Semaforo, string> = {
  verde: "En meta",
  amarillo: "Atención",
  rojo: "Riesgo",
  sin_ppto: "Sin presupuesto",
};

const SEM_EJEC: Record<Semaforo, string> = {
  verde: "bg-emerald-500",
  amarillo: "bg-amber-500",
  rojo: "bg-red-500",
  sin_ppto: "bg-muted-foreground/30",
};

const SEM_COMP: Record<Semaforo, string> = {
  // tono más claro + patrón rayado para diferenciar
  verde: "bg-emerald-300/70 bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(255,255,255,0.4)_4px,rgba(255,255,255,0.4)_8px)]",
  amarillo: "bg-amber-300/70 bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(255,255,255,0.4)_4px,rgba(255,255,255,0.4)_8px)]",
  rojo: "bg-red-300/70 bg-[repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(255,255,255,0.4)_4px,rgba(255,255,255,0.4)_8px)]",
  sin_ppto: "bg-muted-foreground/20",
};

export function SemaforoBadge({ s }: { s: Semaforo }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${SEM_BADGE[s]}`}>
      {SEM_LABEL[s]}
    </span>
  );
}

export function StackedBar({
  ejecutado,
  comprometido,
  planificado,
  semaforo,
  height = "h-3",
}: {
  ejecutado: number | null | undefined;
  comprometido: number | null | undefined;
  planificado: number | null | undefined;
  semaforo: Semaforo;
  height?: string;
}) {
  const p = Number(planificado ?? 0);
  if (p <= 0) {
    return <div className={`w-full rounded-full bg-muted ${height}`} aria-label="sin presupuesto" />;
  }
  const e = Math.max(0, Number(ejecutado ?? 0));
  const c = Math.max(0, Number(comprometido ?? 0));
  const ePct = Math.min(100, (e / p) * 100);
  const cPct = Math.min(100 - ePct, (c / p) * 100);
  return (
    <div className={`relative w-full overflow-hidden rounded-full bg-muted ${height}`}>
      <div className={`absolute left-0 top-0 h-full ${SEM_EJEC[semaforo]}`} style={{ width: `${ePct}%` }} />
      {cPct > 0 && (
        <div
          className={`absolute top-0 h-full ${SEM_COMP[semaforo]}`}
          style={{ left: `${ePct}%`, width: `${cPct}%` }}
        />
      )}
    </div>
  );
}

export function LeyendaBarra() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm bg-foreground/70" />
        Ejecutado
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm bg-foreground/30 bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(255,255,255,0.5)_3px,rgba(255,255,255,0.5)_6px)]" />
        Comprometido
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-sm border border-border bg-muted" />
        Saldo real
      </span>
    </div>
  );
}

export function LeyendaSemaforo() {
  // QW-01e: leyenda estándar (misma redacción en todas las pantallas).
  const items: Array<{ s: Semaforo; hint: string }> = [
    { s: "rojo", hint: `Rojo: ${LEYENDA_SEMAFORO.rojo}` },
    { s: "amarillo", hint: `Amarillo: ${LEYENDA_SEMAFORO.amarillo}` },
    { s: "verde", hint: `Verde: ${LEYENDA_SEMAFORO.verde}` },
    { s: "sin_ppto", hint: "Gris: sin presupuesto / sin meta" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
      <span className="font-medium uppercase tracking-wider text-[10px]">Semáforo</span>
      <span className="w-full text-[10px]">
        {LEYENDA_TITULO_FINANCIERO} · {LEYENDA_TITULO_FISICO}
      </span>
      {items.map(({ s, hint }) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <SemaforoBadge s={s} />
          <span>{hint}</span>
        </span>
      ))}
    </div>
  );
}

function norm(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

type SeccionItem = { etiqueta: string; ruta: string; sinonimos: string[]; mecB?: boolean };

const SECCIONES: SeccionItem[] = [
  { etiqueta: "Inicio", ruta: "/dashboard/entidad", sinonimos: ["inicio", "home"] },
  { etiqueta: "Planificación", ruta: "/dashboard/entidad/planificacion", sinonimos: ["planificacion", "plan", "presupuesto"] },
  { etiqueta: "Crear reasignación", ruta: "/dashboard/entidad/reasignaciones/nueva", sinonimos: ["reasignacion", "reasignar", "nueva reasignacion", "transferencia"] },
  { etiqueta: "Historial de reasignaciones", ruta: "/dashboard/entidad/reasignaciones/historial", sinonimos: ["reasignaciones", "historial reasignaciones", "reasignaciones creadas"] },
  { etiqueta: "Avance de ejecución", ruta: "/dashboard/entidad/avance", sinonimos: ["avance", "ejecucion", "semaforo", "avance fisico", "avance financiero"] },
  { etiqueta: "Reporte mensual", ruta: "/dashboard/entidad/mensual", sinonimos: ["mensual", "reporte mensual"] },
  { etiqueta: "Informe trimestral", ruta: "/dashboard/entidad/trimestral", sinonimos: ["trimestral", "trimestre", "informe trimestral"] },
  { etiqueta: "Contratos", ruta: "/dashboard/entidad/contratos", sinonimos: ["contrato", "contratos", "contratacion", "proveedor"] },
  { etiqueta: "Registrar contrato", ruta: "/dashboard/entidad/contratos-nuevo", sinonimos: ["registrar contrato", "nuevo contrato", "crear contrato"] },
  { etiqueta: "Auxiliar de Bancos", ruta: "/dashboard/entidad/bancos/auxiliar", sinonimos: ["banco", "bancos", "auxiliar bancario"], mecB: true },
  { etiqueta: "Conciliación Bancaria", ruta: "/dashboard/entidad/bancos/conciliacion", sinonimos: ["conciliacion", "conciliacion bancaria"], mecB: true },
  { etiqueta: "Importar auxiliar de bancos", ruta: "/dashboard/entidad/bancos/importar", sinonimos: ["importar bancos", "importar auxiliar", "excel bancos", "auxiliar excel"], mecB: true },
  { etiqueta: "Remesas", ruta: "/dashboard/entidad/remesas", sinonimos: ["remesa", "remesas", "desembolso"], mecB: true },
  { etiqueta: "Estado de desembolsos", ruta: "/dashboard/entidad/saldo-remesas", sinonimos: ["saldo", "saldo de remesas", "saldo y remesas", "desembolsos"], mecB: true },
  { etiqueta: "Reporte semestral", ruta: "/dashboard/entidad/semestral", sinonimos: ["semestral", "semestre"] },
  { etiqueta: "Reporte anual", ruta: "/dashboard/entidad/anual", sinonimos: ["anual", "balance anual"] },
  { etiqueta: "Indicadores de Programa", ruta: "/dashboard/entidad/indicadores-programa", sinonimos: ["indicador", "indicadores", "programa"] },
  { etiqueta: "Alertas", ruta: "/dashboard/entidad/alertas", sinonimos: ["alerta", "alertas"] },
];

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// LOTE E1 ítem 6: el buscador de Inicio queda desmontado del render (código conservado).
const MOSTRAR_BUSCADOR = false;

// ML-01: exportada para "Ver como entidad". La entidad sale de useEntidadActiva():
// la del usuario conectado, o la elegida en modo lectura.
export function InicioEntidad() {
  const { entidadId, soloLectura, base } = useEntidadActiva();
  const navigate = useNavigate();

  const fichaQ = useQuery({
    queryKey: ["v_fichas_inicio", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_fichas_inicio")
        .select("*")
        .eq("entidad_id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });

  const fichaFuenteQ = useQuery({
    queryKey: ["v_fichas_inicio_fuente", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_fichas_inicio_fuente")
        .select("fuente, planificado_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      return (data ?? []) as Array<{
        fuente: string | null;
        planificado_vigente_usd: number | null;
        ejecutado_usd: number | null;
        comprometido_usd: number | null;
        saldo_usd: number | null;
      }>;
    },
    staleTime: 5 * 60_000,
  });

  const entidadQ = useQuery({
    queryKey: ["entidad-inicio", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("mecanismo, cadena_valor, region")
        .eq("id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    staleTime: 10 * 60_000,
  });

  const alertasQ = useQuery({
    queryKey: ["v_alertas_contrato_inicio", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_alertas_contrato_inicio")
        .select("*")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      return data ?? [];
    },
  });

  const resultadosQ = useQuery({
    queryKey: ["v_desglose_inicio", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_desglose_inicio")
        .select("nivel, resultado, resultado_desc, producto, producto_desc, planificado_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd")
        .eq("entidad_id", entidadId!);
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
    staleTime: 5 * 60_000,
  });

  // Segunda vuelta (10-nov-2026): el físico por resultado y producto se lee de
  // v_avance_fisico_tarjetas (corte acumulado, anidado), la misma fuente y regla
  // de las tarjetas de Avance de ejecución. Nada se calcula aquí.
  const { indice: fisicoIdx } = useAvanceFisicoTarjetas(entidadId, "ACUMULADO");

  const [desgloseOpen, setDesgloseOpen] = useState(true);

  const [texto, setTexto] = useState("");
  const q = useDebounced(texto, 250);

  const buscarQ = useQuery({
    queryKey: ["fn_buscar_inicio", entidadId, q],
    enabled: !!entidadId && q.trim().length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("fn_buscar_inicio", {
        p_entidad_id: entidadId!,
        p_texto: q.trim(),
      });
      if (error) throw error;
      return (data ?? []) as Array<{ tipo: string; titulo: string; subtitulo: string; ruta: string }>;
    },
  });

  const ficha = fichaQ.data;
  const entidad = entidadQ.data;
  const mecLabel = entidad?.mecanismo
    ? String(entidad.mecanismo).toUpperCase().includes("A") ? "Mecanismo A" : "Mecanismo B"
    : null;
  const isMecB = !!entidad?.mecanismo && String(entidad.mecanismo).toUpperCase().includes("B");

  const seccionesMatch = useMemo(() => {
    const t = norm(q.trim());
    if (!t) return [] as SeccionItem[];
    return SECCIONES.filter((s) => {
      if (s.mecB && !isMecB) return false;
      if (norm(s.etiqueta).includes(t)) return true;
      return s.sinonimos.some((sin) => norm(sin).includes(t));
    });
  }, [q, isMecB]);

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

  // Claves: código de resultado ('R1') y claveProducto(resultado, producto).
  const { fisicoPorResultado, fisicoPorProducto } = useMemo(() => {
    const aCard = (m: Map<string, AvanceFisicoTarjetaRow>) => {
      const out = new Map<string, FisicoCard>();
      for (const [k, fila] of m) {
        const { pct, color } = fisicoMostrable(fila);
        out.set(k, { pct_fisico: pct, semaforo_fisico: color });
      }
      return out;
    };
    return {
      fisicoPorResultado: aCard(fisicoIdx.porResultadoCodigo),
      fisicoPorProducto: aCard(fisicoIdx.porProductoCodigo),
    };
  }, [fisicoIdx]);

  const alertasOrdenadas = useMemo(() => {
    const arr = [...(alertasQ.data ?? [])];
    arr.sort((a, b) => {
      if (a.estado_alerta === b.estado_alerta) return (a.dias_restantes ?? 0) - (b.dias_restantes ?? 0);
      return a.estado_alerta === "vencido" ? -1 : 1;
    });
    return arr;
  }, [alertasQ.data]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* Identidad */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-xl font-semibold text-foreground">
            {ficha?.entidad ?? (fichaQ.isLoading ? "Cargando…" : "Entidad")}
          </h1>
          {mecLabel && (
            <span className="inline-flex items-center rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
              {mecLabel}
            </span>
          )}
        </div>
        {(entidad?.cadena_valor || entidad?.region) && (
          <p className="mt-1 text-sm text-muted-foreground">
            {[entidad?.region, entidad?.cadena_valor].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      {/* Buscador — LOTE E1 ítem 6: desmontado de la vista de Inicio. Código conservado (no eliminar). */}
      {MOSTRAR_BUSCADOR && (
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar una sección, un contrato, un resultado..."
            className="h-10 w-full rounded-md border border-input bg-transparent pl-9 pr-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        {q.trim().length > 0 && (
          <div className="mt-3 space-y-3">
            {/* Ir a la sección */}
            <div>
              <div className="px-1 pb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Ir a la sección
              </div>
              <div className="divide-y divide-border rounded-md border border-border">
                {seccionesMatch.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">Sin secciones.</div>
                ) : (
                  seccionesMatch.map((s) => (
                    <button
                      key={s.ruta}
                      onClick={() => navigate({ to: s.ruta })}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-accent"
                    >
                      <div className="truncate text-sm text-foreground">{s.etiqueta}</div>
                      <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                        sección
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Contenido */}
            <div>
              <div className="px-1 pb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Contenido
              </div>
              <div className="divide-y divide-border rounded-md border border-border">
                {buscarQ.isLoading ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">Buscando…</div>
                ) : (buscarQ.data ?? []).length === 0 ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">Sin resultados.</div>
                ) : (
                  buscarQ.data!.map((r, i) => (
                    <button
                      key={i}
                      onClick={() => navigate({ to: r.ruta })}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-accent"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm text-foreground">{r.titulo}</div>
                        {r.subtitulo && (
                          <div className="truncate text-xs text-muted-foreground">{r.subtitulo}</div>
                        )}
                      </div>
                      <span className="shrink-0 rounded bg-muted px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                        {r.tipo}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {/* ASESORA-16NOV filas 66 y 69: acumulado físico y financiero por trimestre, encima del pie (Mec A y Mec B). */}
      {entidadId && <AvanceTrimestralBarras entidadId={entidadId} />}

      {/* Composición del presupuesto (dona) */}
      <ComposicionPresupuesto
        entidadNombre={ficha?.entidad ?? null}
        consolidado={ficha ?? null}
        porFuente={fichaFuenteQ.data ?? []}
        onIrAReasignacion={() => navigate({ to: "/dashboard/entidad/reasignaciones/nueva" })}
        // ML-02: en modo lectura sin el enlace a crear reasignación.
        readOnly={soloLectura}
      />

      {/* Barra de avance global */}
      {ficha && (
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">Avance global</span>
              <SemaforoBadge s={calcSemaforo(ficha.ejecutado_usd, ficha.planificado_vigente_usd)} />
            </div>
            <div className="text-base font-medium tabular-nums text-foreground">
              {fmtPct(ficha.ejecutado_usd, ficha.planificado_vigente_usd)}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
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
      <div id="desglose-resultado" className="rounded-xl border border-border bg-card scroll-mt-20">
        <button
          type="button"
          onClick={() => setDesgloseOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-accent/40"
          aria-expanded={desgloseOpen}
        >
          <span className="text-sm font-medium text-foreground">Desglose por resultado</span>
          {desgloseOpen ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          )}
        </button>
        {desgloseOpen && (
          <div className="border-t border-border">
            <div className="border-b border-border px-4 py-2.5">
              <LeyendaSemaforo />
            </div>
            {resultadosQ.isLoading ? (
              <div className="px-4 py-3 text-xs text-muted-foreground">Cargando…</div>
            ) : resultadosAgrupados.length === 0 ? (
              <div className="px-4 py-3 text-xs text-muted-foreground">Sin resultados.</div>
            ) : (
              <div className="divide-y divide-border">
                {resultadosAgrupados.map((g) => (
                  <ResultadoCard
                    key={g.resultado}
                    grupo={g}
                    fisicoResultado={fisicoPorResultado.get(g.resultado.trim())}
                    fisicoPorProducto={fisicoPorProducto}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Alertas de contratos */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Alertas de contratos
          </div>
          {/* ML-02: en modo lectura va a la ruta de lectura de contratos (base). */}
          <button
            type="button"
            onClick={() => navigate({ to: `${base}/contratos` })}
            className="inline-flex items-center rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent"
          >
            Ver contratos
          </button>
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
  );
}

type FichaMontos = {
  planificado_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
  ultimo_movimiento?: string | null;
};

type FuenteFila = FichaMontos & { fuente: string | null };

const COLOR_EJEC = "#4F9D69";
// Único origen del amarillo del comprometido, compartido con la figura
// `MontoComprometido` para que dona y figura no puedan divergir.
const COLOR_COMP = COLOR_COMPROMETIDO;
const COLOR_SALDO = "#3B82C4";

function fmtPctNum(n: number, total: number): string {
  if (total <= 0) return "—";
  // F1B-07: tope de 100 en el %.
  return `${Math.min((n / total) * 100, 100).toFixed(1)}%`;
}

function saldoCopy(fuente: string): { nombre: string; descripcion: string; lectura: ReactNode; mostrarReasignar: boolean } {
  if (fuente === "SECO" || fuente === "Todas") {
    return {
      nombre: fuente === "SECO" ? "Saldo disponible" : "Saldo por ejecutar",
      descripcion: "Saldo real = vigente − ejecutado − comprometido. Lo que aún puede ejecutarse o reasignarse.",
      lectura: (
        <>
          Si el periodo avanza y el saldo no baja, revise el{" "}
          <a href="#desglose-resultado" className="font-medium text-foreground underline underline-offset-2">avance por resultado ↓</a>
          {" "}y evalúe una <span data-link="reasignar" className="font-medium text-foreground underline underline-offset-2 cursor-pointer">reasignación →</span>.
        </>
      ),
      mostrarReasignar: true,
    };
  }
  if (fuente === "CM" || fuente === "CNM") {
    return {
      nombre: "Por aportar / ejecutar",
      descripcion: "Aporte de contrapartida del socio aún no materializado. No es reasignable por la entidad.",
      lectura: null,
      mostrarReasignar: false,
    };
  }
  // fallback (nunca se alcanza con las opciones actuales)
  return {
    nombre: "Saldo",
    descripcion: "",
    lectura: null,
    mostrarReasignar: false,
  };
}

export function ComposicionPresupuesto({
  entidadNombre,
  consolidado,
  porFuente,
  onIrAReasignacion,
  readOnly = false,
}: {
  entidadNombre: string | null;
  consolidado: FichaMontos | null;
  porFuente: FuenteFila[];
  onIrAReasignacion: () => void;
  readOnly?: boolean;
}) {
  const fuentesPresentes = useMemo(() => {
    const orden = ["SECO", "CM", "CNM"];
    const set = new Set(
      porFuente
        .map((f) => (f.fuente ?? "").toUpperCase())
        .filter((f) => f.length > 0),
    );
    return orden.filter((f) => set.has(f));
  }, [porFuente]);

  const opciones = useMemo(() => {
    const base = ["Todas", ...fuentesPresentes];
    // Si hay solo una fuente, no mostrar "Todas"
    return fuentesPresentes.length <= 1 ? fuentesPresentes : base;
  }, [fuentesPresentes]);

  const [seleccion, setSeleccion] = useState<string>(() => (opciones[0] ?? "Todas"));

  useEffect(() => {
    if (opciones.length > 0 && !opciones.includes(seleccion)) {
      setSeleccion(opciones[0]);
    }
  }, [opciones, seleccion]);

  const datos: FichaMontos | null = useMemo(() => {
    if (seleccion === "Todas") return consolidado;
    const f = porFuente.find((x) => (x.fuente ?? "").toUpperCase() === seleccion);
    return f ?? null;
  }, [seleccion, consolidado, porFuente]);

  const planificado = Math.max(0, Number(datos?.planificado_vigente_usd ?? 0));
  const ejecutado = Math.max(0, Number(datos?.ejecutado_usd ?? 0));
  const comprometido = Math.max(0, Number(datos?.comprometido_usd ?? 0));
  const saldo = Math.max(0, Number(datos?.saldo_usd ?? 0));

  // F1B-07: lo que pasa del vigente, por fuente: sobregiro en SECO, aporte
  // adicional en CM/CNM. Con "Todas" se listan las fuentes que pasan.
  const excedentes = useMemo(
    () =>
      porFuente
        .map((f) => ({
          fuente: (f.fuente ?? "").toUpperCase(),
          monto: excedenteUsd(
            Number(f.ejecutado_usd ?? 0) + Number(f.comprometido_usd ?? 0),
            f.planificado_vigente_usd,
          ),
        }))
        .filter((x) => x.monto > 0 && (seleccion === "Todas" || x.fuente === seleccion)),
    [porFuente, seleccion],
  );

  const copyBase = saldoCopy(seleccion);
  const copy = readOnly ? { ...copyBase, lectura: null, mostrarReasignar: false } : copyBase;

  const segmentos = useMemo(() => {
    const arr: Array<{ key: "ejec" | "comp" | "saldo"; name: string; value: number; color: string; descripcion: string }> = [];
    arr.push({
      key: "ejec",
      name: "Ejecutado",
      value: ejecutado,
      color: COLOR_EJEC,
      descripcion: "Ya gastado y rendido con comprobantes. Es tu avance real.",
    });
    if (comprometido > 0) {
      arr.push({
        key: "comp",
        name: "Comprometido",
        value: comprometido,
        color: COLOR_COMP,
        descripcion: "Reservado en contratos firmados, todavía sin ejecutar. Considérelo ocupado.",
      });
    }
    arr.push({
      key: "saldo",
      name: copy.nombre,
      value: saldo,
      color: COLOR_SALDO,
      descripcion: copy.descripcion,
    });
    return arr;
  }, [ejecutado, comprometido, saldo, copy.nombre, copy.descripcion]);

  const subtitulo = `${entidadNombre ?? "Entidad"} · ${seleccion === "Todas" ? "Todas las fuentes" : seleccion}`;
  const ultimoMovimientoISO = consolidado?.ultimo_movimiento ?? null;
  const ultimoMovimientoLabel = useMemo(
    () => formatFechaNumerica(ultimoMovimientoISO, "") || null,
    [ultimoMovimientoISO],
  );

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-center">
        <h2 className="text-base font-semibold text-foreground">¿De qué se compone tu presupuesto?</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {subtitulo}
          {ultimoMovimientoLabel && (
            <> · Último movimiento registrado: {ultimoMovimientoLabel}</>
          )}
        </p>
      </div>

      {/* Selector de fuente */}
      {opciones.length > 0 && (
        <div className="mt-4 flex flex-wrap justify-center gap-1.5">
          {opciones.map((op) => {
            const activo = op === seleccion;
            const deshabilitado = opciones.length === 1;
            return (
              <button
                key={op}
                type="button"
                onClick={() => !deshabilitado && setSeleccion(op)}
                disabled={deshabilitado}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  activo
                    ? "border-foreground/30 bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground hover:bg-accent"
                } ${deshabilitado ? "cursor-default opacity-80" : ""}`}
              >
                {op === "Todas" ? "Total" : op}
              </button>
            );
          })}
        </div>
      )}

      {/* Dona + Leyenda */}
      {planificado <= 0 ? (
        <div className="mt-6 rounded-md border border-dashed border-border bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
          Sin presupuesto en esta fuente.
        </div>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-[260px_1fr] md:items-center">
          {/* Dona + figura del comprometido */}
          <div className="mx-auto md:mx-0">
            <div className="relative mx-auto h-[220px] w-[220px] md:mx-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={segmentos}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={70}
                    outerRadius={100}
                    paddingAngle={1}
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {segmentos.map((s) => (
                      <Cell key={s.key} fill={s.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground leading-tight">
                  Presupuesto<br />Planificado
                </span>
                <span className="mt-0.5 text-2xl font-semibold tabular-nums text-foreground">{fmtUSD(planificado)}</span>
              </div>
            </div>

            {/* A7: el comprometido ampliado. Sigue apareciendo además como
                segmento de la dona; esto no la modifica. */}
            <MontoComprometido monto={comprometido} className="mt-3 w-[220px] mx-auto md:mx-0" />
          </div>

          {/* Leyenda */}
          <div className="space-y-2.5">
            {segmentos.map((s) => (
              <div key={s.key} className="flex items-start gap-3">
                <span className="mt-1.5 inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: s.color }} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-medium text-foreground">{s.name}</span>
                    <span className="text-base tabular-nums text-foreground">{fmtUSD(s.value)}</span>
                    <span className="text-xs text-muted-foreground">({fmtPctNum(s.value, planificado)})</span>
                  </div>
                  <div className="text-xs text-muted-foreground">{s.descripcion}</div>
                </div>
              </div>
            ))}

            {excedentes.length > 0 && (
              <div className="space-y-0.5">
                {excedentes.map((x) => (
                  <AvisoExcedenteFinanciero key={x.fuente} fuente={x.fuente} monto={x.monto} conFuente={seleccion === "Todas"} />
                ))}
              </div>
            )}

            {/* Lectura accionable sobre el saldo */}
            {copy.lectura && (
              <div
                className="mt-3 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
                onClick={(e) => {
                  const t = e.target as HTMLElement;
                  if (t.closest('[data-link="reasignar"]') && copy.mostrarReasignar) {
                    onIrAReasignacion();
                  }
                }}
              >
                Queda <span className="font-medium text-foreground">{fmtPctNum(saldo, planificado)}</span> sin ejecutar
                {" "}(<span className="font-medium text-foreground">{fmtUSD(saldo)}</span>). {copy.lectura}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ResultadoCard({
  grupo,
  fisicoResultado,
  fisicoPorProducto = new Map(),
}: {
  grupo: {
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
  };
  /** Físico del resultado (v_avance_fisico_tarjetas, acumulado). Sin dato: "—". */
  fisicoResultado?: FisicoCard;
  /** Físico por producto; clave = claveProducto(código de resultado, código de producto). */
  fisicoPorProducto?: Map<string, FisicoCard>;
}) {
  const [open, setOpen] = useState(false);
  const hasProductos = grupo.productos.length > 0;
  const sem = calcSemaforo(grupo.ejecutado_usd, grupo.ppto_vigente_usd);
  const pct = fmtPct(grupo.ejecutado_usd, grupo.ppto_vigente_usd);
  const esTransversal = grupo.resultado === "R0";
  return (
    <div className="px-4 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => hasProductos && setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-start gap-1.5 text-left"
          disabled={!hasProductos}
        >
          {hasProductos ? (
            open ? (
              <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )
          ) : (
            <span className="mt-0.5 inline-block h-3.5 w-3.5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold text-foreground">{grupo.resultado}</span>
              {esTransversal && (
                <span
                  className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-700"
                  title="Bolsa financiera transversal. No tiene meta física ni semáforo técnico."
                >
                  Transversal · Gastos operativos
                </span>
              )}
              <SemaforoBadge s={sem} />
              <span className="text-xs text-muted-foreground">de {fmtUSD(grupo.ppto_vigente_usd)}</span>
            </div>
            {grupo.resultado_desc && (
              <div className="line-clamp-2 text-xs text-muted-foreground" title={grupo.resultado_desc}>{grupo.resultado_desc}</div>
            )}
          </div>
        </button>
        <div className="shrink-0 text-right">
          <div className="text-base font-medium tabular-nums text-foreground">{pct}</div>
          {!esTransversal && (
            <div className="mt-0.5 flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
              <span>Avance físico</span>
              <span className="tabular-nums text-foreground">{fmtPctValue(fisicoResultado?.pct_fisico)}</span>
              <SemDot tone={mapSemFisico(fisicoResultado?.semaforo_fisico ?? null)} />
            </div>
          )}
        </div>
      </div>

      <div className="mt-2">
        <StackedBar
          ejecutado={grupo.ejecutado_usd}
          comprometido={grupo.comprometido_usd}
          planificado={grupo.ppto_vigente_usd}
          semaforo={sem}
          height="h-2.5"
        />
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        <div>
          <div className="text-xs text-muted-foreground">Ejecutado</div>
          <div className="text-sm font-medium tabular-nums text-foreground">{fmtUSD(grupo.ejecutado_usd)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Comprometido</div>
          <div className="text-sm font-medium tabular-nums text-foreground">{fmtUSD(grupo.comprometido_usd)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Saldo real</div>
          <div className="text-sm font-medium tabular-nums text-foreground">{fmtUSD(grupo.saldo_usd)}</div>
        </div>
      </div>

      {open && hasProductos && (
        <div className="mt-3 space-y-2 border-l border-border pl-3">
          {grupo.productos.map((p, i) => {
            const psem = calcSemaforo(p.ejecutado_usd, p.ppto_vigente_usd);
            const ppct = fmtPct(p.ejecutado_usd, p.ppto_vigente_usd);
            const fphys = fisicoPorProducto.get(claveProducto(grupo.resultado, p.producto)) ?? null;
            const fisPct = fmtPctValue(fphys?.pct_fisico);
            const fisSem = fphys?.semaforo_fisico ?? null;
            const pTransversal = esTransversal;
            return (
              <div key={i} className="rounded-md bg-muted/30 px-3 py-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm text-foreground">{p.producto ?? "—"}</span>
                      <SemaforoBadge s={psem} />
                      <span className="text-[11px] text-muted-foreground">de {fmtUSD(p.ppto_vigente_usd)}</span>
                    </div>
                    {p.producto_desc && (
                      <div className="text-xs text-muted-foreground">{p.producto_desc}</div>
                    )}
                  </div>
                  <div className="shrink-0 text-xs tabular-nums text-foreground">{ppct}</div>
                </div>
                <div className="mt-1.5">
                  <StackedBar
                    ejecutado={p.ejecutado_usd}
                    comprometido={p.comprometido_usd}
                    planificado={p.ppto_vigente_usd}
                    semaforo={psem}
                    height="h-2"
                  />
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px]">
                  <div className="tabular-nums text-foreground">{fmtUSD(p.ejecutado_usd)} <span className="text-muted-foreground">ejec.</span></div>
                  <div className="tabular-nums text-foreground">{fmtUSD(p.comprometido_usd)} <span className="text-muted-foreground">comp.</span></div>
                  <div className="tabular-nums text-foreground">{fmtUSD(p.saldo_usd)} <span className="text-muted-foreground">saldo</span></div>
                </div>
                {!pTransversal && (
                  <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                    <span className="text-muted-foreground">Avance físico</span>
                    <span className="tabular-nums text-foreground">{fisPct}</span>
                    <SemDot tone={mapSemFisico(fisSem)} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
