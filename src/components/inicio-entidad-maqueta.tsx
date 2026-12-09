/**
 * DEMO-39 · Inicio del Socio según la maqueta del nuevo Inicio (fase 2).
 * Solo se toma el diseño: anillos de avance en la cabecera, "Lo que requiere tu
 * atención", curvas de ejecución por resultado y barras por trimestre apiladas
 * por fuente. Los datos salen de vistas de la base, nada se inventa aquí:
 *   - v_inicio_fisico_resultado_trimestre y v_inicio_financiero_resultado_trimestre
 *     (script supabase/datos/26_inicio_curvas_por_resultado.sql).
 *   - v_avance_financiero_trimestre (ejecutado acumulado y comprometido por fuente).
 *   - v_linea_saldo, v_alertas_contrato_inicio, v_alertas_producto_inicio y
 *     reporte_cabecera para la lista de atención.
 */
import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { montoUSD } from "@/lib/moneda";
import { formatFechaNumerica } from "@/lib/fecha";

// Las vistas nuevas no están en los tipos generados; se leen sin tipar.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any };

const PALETA = ["#2f86c9", "#4f9d69", "#e0a100", "#8b5cf6", "#d9534f", "#0f9aa8"];
const COLOR_TOTAL = "#1f2937";
const COLOR_PROG = "#7b8796";
const COLOR_COMP = "#E0A100";
const COLOR_FUENTE: Record<string, string> = { SECO: "#4f9d69", CM: "#8fc09f", CNM: "#c3dccb" };
const NOMBRE_FUENTE: Record<string, string> = {
  SECO: "Donante",
  CM: "Contrapartida monetaria",
  CNM: "Contrapartida no monetaria",
};
/** La carga histórica es al 30/06/2026: ese es el primer punto de las curvas. */
const PERIODO_CORTE = "2026-Q2";

const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const pct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${Math.round(n)} %`);
const usd = (n: number | null | undefined) => montoUSD(n ?? 0, 0);
const usdCorto = (n: number) =>
  Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)} M` : Math.abs(n) >= 1_000 ? `${Math.round(n / 1_000)} mil` : `${Math.round(n)}`;

function etiquetaPeriodo(p: string): string {
  if (p === "inicio") return "Inicio";
  if (p === PERIODO_CORTE) return "Al 30/06";
  const m = /^(\d{4})-Q([1-4])$/.exec(p);
  return m ? `T${m[2]} ${m[1]}` : p;
}

// ── Cabecera: anillos de avance ─────────────────────────────────────────────

export function AnillosAvance({ fisico, financiero }: { fisico: number | null; financiero: number | null }) {
  const items = [
    { t: "Avance físico", v: fisico, c: "#2f86c9", r: 44 },
    { t: "Avance financiero", v: financiero, c: "#4f9d69", r: 31 },
  ];
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card py-2 pl-2 pr-4">
      <svg viewBox="0 0 104 104" width="84" height="84" aria-hidden="true">
        <g transform="rotate(-90 52 52)">
          {items.map((x) => (
            <g key={x.t}>
              <circle cx="52" cy="52" r={x.r} fill="none" stroke="#eef1f5" strokeWidth="9.5" />
              <circle
                cx="52"
                cy="52"
                r={x.r}
                fill="none"
                stroke={x.c}
                strokeWidth="9.5"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={`${Math.min(100, Math.max(0, x.v ?? 0))} 100`}
              />
            </g>
          ))}
        </g>
      </svg>
      <ul className="space-y-1 text-[12.5px] text-muted-foreground">
        {items.map((x) => (
          <li key={x.t} className="flex items-center gap-2 whitespace-nowrap">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: x.c }} />
            {x.t}
            <b className="ml-auto pl-3 font-semibold tabular-nums text-foreground">{pct(x.v)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Lo que requiere tu atención ─────────────────────────────────────────────

type Gravedad = "critica" | "alta" | "media" | "baja";
type ItemAtencion = { g: Gravedad; titulo: string; meta: string; accion?: { texto: string; ruta: string; prim?: boolean } };

const GRAV: Record<Gravedad, { etiqueta: string; barra: string; fondo: string; texto: string; orden: number }> = {
  critica: { etiqueta: "Crítica", barra: "#dc2626", fondo: "bg-red-50", texto: "text-red-700", orden: 0 },
  alta: { etiqueta: "Alta", barra: "#d97706", fondo: "bg-amber-50", texto: "text-amber-700", orden: 1 },
  media: { etiqueta: "Media", barra: "#2f86c9", fondo: "bg-sky-50", texto: "text-sky-700", orden: 2 },
  baja: { etiqueta: "Baja", barra: "#9ca3af", fondo: "bg-muted/40", texto: "text-muted-foreground", orden: 3 },
};

const TIPO_GASTO: Record<string, string> = {
  viajes_viaticos: "viajes y viáticos",
  bienes_consumo: "bienes de consumo",
  honorarios: "honorarios",
};
const NOMBRE_INFORME: Record<string, string> = {
  mensual: "reporte mensual",
  trimestral: "informe trimestral técnico",
  trimestral_financiero: "informe trimestral financiero",
};
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
function nombrePeriodo(p: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) return `${MESES[Number(m[2]) - 1]} ${m[1]}`;
  return etiquetaPeriodo(p);
}

async function cargarAtencion(entidadId: string): Promise<ItemAtencion[]> {
  const [saldoR, contR, prodR, repR] = await Promise.all([
    db.from("v_linea_saldo").select("actividad_id, fuente, tipo_gasto_cat, saldo_usd").eq("entidad_id", entidadId).lt("saldo_usd", 0),
    db.from("v_alertas_contrato_inicio").select("num_contrato, proveedor_nombre, fecha_vencimiento, estado_alerta, dias_restantes").eq("entidad_id", entidadId),
    db
      .from("v_alertas_producto_inicio")
      .select("num_contrato, num_producto, producto, etapa, estado_alerta, dias_restantes, fecha_vencimiento")
      .eq("entidad_id", entidadId)
      .eq("destinatario", "entidad"),
    db.from("reporte_cabecera").select("tipo_reporte, periodo, estado, fecha_decision").eq("entidad_id", entidadId),
  ]);
  for (const r of [saldoR, contR, prodR, repR]) if (r.error) throw r.error;

  const out: ItemAtencion[] = [];

  // Líneas con saldo negativo.
  const lineas = (saldoR.data ?? []) as Array<{ actividad_id: string; fuente: string; tipo_gasto_cat: string; saldo_usd: number }>;
  if (lineas.length) {
    const { data: acts } = await db.from("actividades").select("id, codigo").in("id", lineas.map((l) => l.actividad_id));
    const cod = new Map(((acts ?? []) as Array<{ id: string; codigo: string }>).map((a) => [a.id, a.codigo]));
    for (const l of lineas) {
      out.push({
        g: "critica",
        titulo: `La línea ${NOMBRE_FUENTE[l.fuente] ?? l.fuente} ${cod.get(l.actividad_id) ?? ""} ${TIPO_GASTO[l.tipo_gasto_cat] ?? l.tipo_gasto_cat.replace(/_/g, " ")} tiene saldo negativo de ${usd(Math.abs(num(l.saldo_usd)))}.`,
        meta: "Puedes cubrirlo con una reasignación desde otra línea del mismo resultado.",
        accion: { texto: "Solicitar reasignación", ruta: "/reasignaciones/nueva" },
      });
    }
  }

  // Contratos vencidos o por vencer.
  const contratos = (contR.data ?? []) as Array<{ num_contrato: string; proveedor_nombre: string; fecha_vencimiento: string; estado_alerta: string; dias_restantes: number }>;
  const contratosVencidos = new Set<string>();
  for (const c of contratos) {
    const vencido = c.estado_alerta === "vencido";
    if (vencido) contratosVencidos.add(c.num_contrato);
    const dias = Math.abs(num(c.dias_restantes));
    out.push({
      g: vencido ? "critica" : dias <= 7 ? "alta" : "media",
      titulo: vencido
        ? `El contrato ${c.num_contrato} con ${c.proveedor_nombre} venció hace ${dias} ${dias === 1 ? "día" : "días"}.`
        : `El contrato ${c.num_contrato} con ${c.proveedor_nombre} vence en ${dias} ${dias === 1 ? "día" : "días"} (${formatFechaNumerica(c.fecha_vencimiento)}).`,
      meta: vencido ? "Registra la adenda o el cierre del contrato." : "Revisa que sus entregables tengan no objeción antes del cierre.",
      accion: { texto: "Ver contrato", ruta: "/contratos" },
    });
  }

  // Productos de contratos por vencer (los de un contrato ya vencido van con él).
  const productos = (prodR.data ?? []) as Array<{ num_contrato: string; num_producto: number; producto: string; etapa: string; estado_alerta: string; dias_restantes: number; fecha_vencimiento: string }>;
  for (const p of productos) {
    if (p.etapa === "conforme" || contratosVencidos.has(p.num_contrato)) continue;
    const dias = Math.abs(num(p.dias_restantes));
    if (p.estado_alerta === "por_vencer") {
      out.push({
        g: "alta",
        titulo: `El producto ${p.num_producto} del contrato ${p.num_contrato} vence en ${dias} ${dias === 1 ? "día" : "días"} (${formatFechaNumerica(p.fecha_vencimiento)}).`,
        meta: `${p.producto}. Aún no tiene no objeción.`,
        accion: { texto: "Ver tablero", ruta: "/kanban" },
      });
    } else if (p.estado_alerta === "vencido") {
      out.push({
        g: "critica",
        titulo: `El producto ${p.num_producto} del contrato ${p.num_contrato} venció hace ${dias} ${dias === 1 ? "día" : "días"}.`,
        meta: `${p.producto}. Registra su entrega o pide la ampliación del plazo.`,
        accion: { texto: "Ver tablero", ruta: "/kanban" },
      });
    }
  }

  // Informes observados, en revisión y trimestral listo para preparar.
  const reportes = (repR.data ?? []) as Array<{ tipo_reporte: string; periodo: string; estado: string; fecha_decision: string | null }>;
  for (const r of reportes) {
    const nombre = NOMBRE_INFORME[r.tipo_reporte] ?? r.tipo_reporte;
    const ruta = r.tipo_reporte === "mensual" ? "/mensual" : "/trimestral";
    if (r.estado === "observado") {
      out.push({
        g: "critica",
        titulo: `Tu ${nombre} de ${nombrePeriodo(r.periodo)} tiene observaciones de Monitoreo.`,
        meta: `Corrige lo observado y vuelve a enviar.${r.fecha_decision ? ` Observado el ${formatFechaNumerica(r.fecha_decision)}.` : ""}`,
        accion: { texto: "Abrir informe", ruta, prim: true },
      });
    } else if (r.estado === "en_revision" || r.estado === "enviado") {
      out.push({
        g: "baja",
        titulo: `Tu ${nombre} de ${nombrePeriodo(r.periodo)} está en revisión.`,
        meta: "No tienes que hacer nada por ahora. Te avisaremos si tiene observaciones.",
      });
    }
  }
  const mensualAprobado = new Set(reportes.filter((r) => r.tipo_reporte === "mensual" && r.estado === "aprobado").map((r) => r.periodo));
  const trimestrales = new Set(reportes.filter((r) => r.tipo_reporte === "trimestral").map((r) => r.periodo));
  const trims = new Set([...mensualAprobado].map((p) => `${p.slice(0, 4)}-Q${Math.floor((Number(p.slice(5, 7)) - 1) / 3) + 1}`));
  for (const t of [...trims].sort()) {
    const q = Number(t.slice(-1));
    const meses = [1, 2, 3].map((k) => `${t.slice(0, 4)}-${String((q - 1) * 3 + k).padStart(2, "0")}`);
    if (!trimestrales.has(t) && meses.every((m) => mensualAprobado.has(m))) {
      out.push({
        g: "media",
        titulo: `Ya puedes preparar tu informe trimestral del ${etiquetaPeriodo(t)}.`,
        meta: "Sus tres reportes mensuales están aprobados. La IA te propone una primera redacción.",
        accion: { texto: "Abrir informe", ruta: "/trimestral", prim: true },
      });
    }
  }

  return out.sort((a, b) => GRAV[a.g].orden - GRAV[b.g].orden);
}

export function AtencionEntidad({ entidadId, base, soloLectura }: { entidadId: string; base: string; soloLectura: boolean }) {
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["inicio-atencion", entidadId], queryFn: () => cargarAtencion(entidadId), staleTime: 60_000 });
  const items = q.data ?? [];
  const visibles = items.slice(0, 5);

  return (
    <section className="space-y-2.5" aria-labelledby="inicio-atencion">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="inicio-atencion" className="text-[15px] font-semibold uppercase tracking-wide text-foreground">
          {soloLectura ? "Lo que requiere atención" : "Lo que requiere tu atención"}
        </h2>
        {q.isSuccess && (
          <span className="text-xs text-muted-foreground">
            {items.length === 0 ? "Sin pendientes" : `${items.length} ${items.length === 1 ? "pendiente" : "pendientes"}`}
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {q.isLoading ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">Cargando…</p>
        ) : q.isError ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">
            No se pudieron cargar los pendientes.{" "}
            <button type="button" onClick={() => q.refetch()} className="font-medium text-primary hover:underline">
              Reintentar
            </button>
          </p>
        ) : items.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">No tienes pendientes. Todo está al día.</p>
        ) : (
          visibles.map((it, i) => {
            const g = GRAV[it.g];
            return (
              <div key={i} className={`grid grid-cols-[6px_minmax(0,1fr)] items-center gap-x-4 border-t border-border/60 py-3.5 pr-4 first:border-t-0 sm:grid-cols-[6px_minmax(0,1fr)_auto] ${g.fondo}`}>
                <span className="self-stretch rounded-r" style={{ background: g.barra }} />
                <div className="min-w-0">
                  <span className={`block text-[11px] font-bold uppercase tracking-wider ${g.texto}`}>{g.etiqueta}</span>
                  <b className="block text-[15px] font-semibold text-foreground">{it.titulo}</b>
                  <span className="mt-0.5 block text-[13px] text-muted-foreground">{it.meta}</span>
                </div>
                {it.accion && !soloLectura && (
                  <button
                    type="button"
                    onClick={() => navigate({ to: `${base}${it.accion!.ruta}` })}
                    className={`col-start-2 mt-2 justify-self-start whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12.5px] font-medium sm:col-start-3 sm:mt-0 ${
                      it.accion.prim ? "border-foreground bg-foreground text-background hover:opacity-90" : "border-border bg-card text-foreground hover:bg-accent"
                    }`}
                  >
                    {it.accion.texto}
                  </button>
                )}
              </div>
            );
          })
        )}
        {items.length > visibles.length && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-2.5 text-[12.5px] text-muted-foreground">
            <span>
              Mostrando {visibles.length} de {items.length}, ordenados por gravedad.
            </span>
            <button type="button" onClick={() => navigate({ to: `${base}/alertas` })} className="rounded-lg border border-border bg-card px-3 py-1 font-medium text-foreground hover:bg-accent">
              Ver todas
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

// ── Curvas de ejecución por resultado ───────────────────────────────────────

type FilaFis = { resultado: string; resultado_desc: string; periodo_trimestre: string; pct_fisico: number };
type FilaFin = {
  resultado: string;
  resultado_desc: string;
  fuente: string;
  periodo_trimestre: string;
  ppto_vigente_usd: number;
  ejecutado_acum_usd: number;
  meta_acum_usd: number;
};

export function useCurvasEntidad(entidadId: string | null) {
  const fisQ = useQuery({
    queryKey: ["inicio-fis-resultado", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await db
        .from("v_inicio_fisico_resultado_trimestre")
        .select("resultado, resultado_desc, periodo_trimestre, pct_fisico")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return ((data ?? []) as FilaFis[]).map((r) => ({ ...r, pct_fisico: num(r.pct_fisico) }));
    },
    staleTime: 5 * 60_000,
  });
  const finQ = useQuery({
    queryKey: ["inicio-fin-resultado", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await db
        .from("v_inicio_financiero_resultado_trimestre")
        .select("resultado, resultado_desc, fuente, periodo_trimestre, ppto_vigente_usd, ejecutado_acum_usd, meta_acum_usd")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return ((data ?? []) as FilaFin[]).map((r) => ({
        ...r,
        ppto_vigente_usd: num(r.ppto_vigente_usd),
        ejecutado_acum_usd: num(r.ejecutado_acum_usd),
        meta_acum_usd: num(r.meta_acum_usd),
      }));
    },
    staleTime: 5 * 60_000,
  });
  return { fisQ, finQ };
}

/** Avance físico de hoy: el último trimestre con dato de la fila TOTAL. */
export function fisicoHoy(filas: FilaFis[] | undefined): number | null {
  const tot = (filas ?? []).filter((r) => r.resultado === "TOTAL").sort((a, b) => a.periodo_trimestre.localeCompare(b.periodo_trimestre));
  return tot.length ? tot[tot.length - 1]!.pct_fisico : null;
}

function ordenRes(a: string, b: string) {
  return a.localeCompare(b, "es", { numeric: true });
}

type Serie = { clave: string; codigo: string; nombre: string; color: string };

function Leyenda({ series, conProg }: { series: Serie[]; conProg: boolean }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {series.map((s) => (
        <span key={s.clave} className="inline-flex items-center gap-1.5">
          <i className="inline-block w-[18px]" style={{ borderTop: `${s.codigo === "TOTAL" ? 3.5 : 2.5}px solid ${s.color}` }} />
          <b className="font-semibold text-foreground">{s.codigo === "TOTAL" ? "Total ejecutado" : s.codigo}</b>
          {s.codigo !== "TOTAL" && <span className="max-w-[260px] truncate">{s.nombre}</span>}
        </span>
      ))}
      {conProg && (
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block w-[18px]" style={{ borderTop: `2px dashed ${COLOR_PROG}` }} />
          Total programado
        </span>
      )}
    </div>
  );
}

function TituloInfo({ titulo, info }: { titulo: string; info: string }) {
  return (
    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
      {titulo}
      <span title={info} aria-label={info} tabIndex={0} className="inline-flex cursor-help text-muted-foreground">
        <Info className="h-3.5 w-3.5" />
      </span>
    </h3>
  );
}

function TooltipCurva({ active, payload, label, series, conProg }: { active?: boolean; payload?: Array<{ payload: Record<string, number | null> }>; label?: string; series: Serie[]; conProg: boolean }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]!.payload;
  return (
    <div className="max-w-[280px] rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg">
      <b className="block text-[12.5px]">{label}</b>
      {series.map((s) => (
        <div key={s.clave}>
          <span style={{ color: s.color }}>●</span> {s.codigo === "TOTAL" ? "Total" : s.codigo}: {pct(d[s.clave] as number | null)}
          {conProg && d[`p_${s.clave}`] != null ? ` (programado ${pct(d[`p_${s.clave}`] as number)})` : ""}
        </div>
      ))}
    </div>
  );
}

function PanelCurva({
  titulo,
  info,
  sub,
  datos,
  series,
  conProg,
  cargando,
  error,
  reintentar,
}: {
  titulo: string;
  info: string;
  sub: string;
  datos: Array<Record<string, number | string | null>>;
  series: Serie[];
  conProg: boolean;
  cargando: boolean;
  error: boolean;
  reintentar: () => void;
}) {
  let cuerpo: ReactNode;
  if (cargando) cuerpo = <p className="py-16 text-center text-xs text-muted-foreground">Cargando…</p>;
  else if (error)
    cuerpo = (
      <p className="py-16 text-center text-xs text-muted-foreground">
        No se pudo cargar la curva.{" "}
        <button type="button" onClick={reintentar} className="font-medium text-primary hover:underline">
          Reintentar
        </button>
      </p>
    );
  else if (!series.length) cuerpo = <p className="py-16 text-center text-xs text-muted-foreground">Todavía no hay avance registrado.</p>;
  else
    cuerpo = (
      <>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={datos} margin={{ top: 12, right: 16, left: -14, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#eef1f5" />
              <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: "#5d6b7e" }} tickLine={false} axisLine={false} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => (v ? `${v} %` : "0")} tick={{ fontSize: 10.5, fill: "#8a96a6" }} tickLine={false} axisLine={false} />
              <Tooltip content={<TooltipCurva series={series} conProg={conProg} />} />
              {conProg && <Line dataKey="p_TOTAL" stroke={COLOR_PROG} strokeWidth={1.8} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />}
              {series
                .filter((s) => s.codigo !== "TOTAL")
                .map((s) => (
                  <Line key={s.clave} dataKey={s.clave} stroke={s.color} strokeWidth={2} dot={{ r: 2.5, fill: s.color, strokeWidth: 0 }} connectNulls isAnimationActive={false} />
                ))}
              <Line dataKey="TOTAL" stroke={COLOR_TOTAL} strokeWidth={3.2} dot={{ r: 3.5, fill: "#fff", stroke: COLOR_TOTAL, strokeWidth: 2.5 }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <Leyenda series={series} conProg={conProg} />
      </>
    );
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4">
      <TituloInfo titulo={titulo} info={info} />
      <p className="text-xs text-muted-foreground">{sub}</p>
      <div className="mt-2">{cuerpo}</div>
    </div>
  );
}

export function CurvasEjecucion({ entidadId }: { entidadId: string }) {
  const { fisQ, finQ } = useCurvasEntidad(entidadId);

  const fis = useMemo(() => {
    const filas = fisQ.data ?? [];
    const codigos = [...new Set(filas.map((r) => r.resultado))].filter((c) => c !== "TOTAL").sort(ordenRes);
    // Un resultado sin metas físicas (todo en 0) no aporta a la lectura.
    const conAvance = codigos.filter((c) => filas.some((r) => r.resultado === c && r.pct_fisico > 0));
    const series: Serie[] = [
      ...conAvance.map((c, i) => ({ clave: c, codigo: c, nombre: filas.find((r) => r.resultado === c)?.resultado_desc ?? c, color: PALETA[i % PALETA.length]! })),
      ...(filas.length ? [{ clave: "TOTAL", codigo: "TOTAL", nombre: "Total", color: COLOR_TOTAL }] : []),
    ];
    const periodos = [...new Set(filas.map((r) => r.periodo_trimestre))].sort();
    const datos = [
      { etiqueta: "Inicio", ...Object.fromEntries(series.map((s) => [s.clave, 0])) },
      ...periodos.map((p) => ({
        etiqueta: etiquetaPeriodo(p),
        ...Object.fromEntries(series.map((s) => [s.clave, filas.find((r) => r.resultado === s.clave && r.periodo_trimestre === p)?.pct_fisico ?? null])),
      })),
    ];
    return { series, datos };
  }, [fisQ.data]);

  const fin = useMemo(() => {
    const filas = (finQ.data ?? []).filter((r) => r.fuente === "SECO");
    const codigos = [...new Set(filas.map((r) => r.resultado))].filter((c) => c !== "TOTAL").sort(ordenRes);
    const series: Serie[] = [
      ...codigos.map((c, i) => ({ clave: c, codigo: c, nombre: filas.find((r) => r.resultado === c)?.resultado_desc ?? c, color: PALETA[i % PALETA.length]! })),
      ...(filas.length ? [{ clave: "TOTAL", codigo: "TOTAL", nombre: "Total", color: COLOR_TOTAL }] : []),
    ];
    const periodos = [...new Set(filas.map((r) => r.periodo_trimestre))].filter((p) => p >= PERIODO_CORTE).sort();
    const pctDe = (c: string, p: string, campo: "ejecutado_acum_usd" | "meta_acum_usd") => {
      const f = filas.find((r) => r.resultado === c && r.periodo_trimestre === p);
      if (!f || f.ppto_vigente_usd <= 0) return null;
      return Math.min(100, (f[campo] / f.ppto_vigente_usd) * 100);
    };
    const datos = [
      { etiqueta: "Inicio", ...Object.fromEntries(series.flatMap((s) => [[s.clave, 0], [`p_${s.clave}`, 0]])) },
      ...periodos.map((p) => ({
        etiqueta: etiquetaPeriodo(p),
        ...Object.fromEntries(series.flatMap((s) => [[s.clave, pctDe(s.clave, p, "ejecutado_acum_usd")], [`p_${s.clave}`, pctDe(s.clave, p, "meta_acum_usd")]])),
      })),
    ];
    return { series, datos };
  }, [finQ.data]);

  return (
    <section className="space-y-2.5" aria-labelledby="inicio-curvas">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="inicio-curvas" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Curva de ejecución
        </h2>
        <span className="text-xs text-muted-foreground">Acumulado por trimestre. El primer punto es la carga al 30/06/2026.</span>
      </div>
      <div className="grid gap-3.5 lg:grid-cols-2">
        <PanelCurva
          titulo="Avance físico"
          info="El avance de cada actividad es lo ejecutado acumulado dividido entre su meta total. El avance de un resultado es el promedio de sus actividades. No hay programación física por trimestre, por eso esta curva no muestra lo programado."
          sub="% de avance acumulado por resultado"
          datos={fis.datos}
          series={fis.series}
          conProg={false}
          cargando={fisQ.isLoading}
          error={fisQ.isError}
          reintentar={() => fisQ.refetch()}
        />
        <PanelCurva
          titulo="Avance financiero"
          info="El avance de cada resultado es lo ejecutado del presupuesto del Donante dividido entre su presupuesto planificado vigente. No incluye lo comprometido. Lo programado sale de las metas trimestrales."
          sub="% de ejecución acumulada del presupuesto del Donante por resultado"
          datos={fin.datos}
          series={fin.series}
          conProg
          cargando={finQ.isLoading}
          error={finQ.isError}
          reintentar={() => finQ.refetch()}
        />
      </div>
    </section>
  );
}

// ── Barras por trimestre, apiladas por fuente ───────────────────────────────

type FilaFinTrim = { fuente: string; periodo_trimestre: string; ejecutado_acum_usd: number; comprometido_usd: number | null; es_ultimo: boolean };

export function BarrasFuenteTrimestre({ entidadId }: { entidadId: string }) {
  const ejQ = useQuery({
    queryKey: ["inicio-barras-fuente", entidadId],
    queryFn: async () => {
      const { data, error } = await db
        .from("v_avance_financiero_trimestre")
        .select("fuente, periodo_trimestre, ejecutado_acum_usd, comprometido_usd, es_ultimo")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return (data ?? []) as FilaFinTrim[];
    },
    staleTime: 5 * 60_000,
  });
  const { finQ } = useCurvasEntidad(entidadId);

  const { datos, fuentes } = useMemo(() => {
    const filas = ejQ.data ?? [];
    const metas = (finQ.data ?? []).filter((r) => r.resultado === "TOTAL");
    const fuentes = ["SECO", "CM", "CNM"].filter((f) => filas.some((r) => r.fuente === f));
    const periodos = [...new Set(filas.map((r) => r.periodo_trimestre))].filter((p) => p >= PERIODO_CORTE).sort();
    const datos = periodos.map((p) => {
      const fila: Record<string, number | string | null> = { periodo: p, etiqueta: etiquetaPeriodo(p) };
      let total = 0;
      for (const f of fuentes) {
        const v = num(filas.find((r) => r.fuente === f && r.periodo_trimestre === p)?.ejecutado_acum_usd);
        fila[f] = v;
        total += v;
      }
      fila.ejecutado = total;
      const tot = filas.find((r) => r.fuente === "TOTAL" && r.periodo_trimestre === p);
      fila.comprometido = tot?.es_ultimo ? num(tot.comprometido_usd) : 0;
      fila.meta = metas.filter((m) => m.periodo_trimestre === p).reduce((s, m) => s + m.meta_acum_usd, 0) || null;
      return fila;
    });
    return { datos, fuentes };
  }, [ejQ.data, finQ.data]);

  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4">
      <h3 className="text-sm font-semibold text-foreground">Avance financiero acumulado por trimestre</h3>
      <p className="text-xs text-muted-foreground">Monto ejecutado acumulado al cierre de cada trimestre (USD). Pasa el cursor sobre una barra para ver los montos.</p>
      {ejQ.isLoading ? (
        <p className="py-16 text-center text-xs text-muted-foreground">Cargando…</p>
      ) : ejQ.isError ? (
        <p className="py-16 text-center text-xs text-muted-foreground">
          No se pudo cargar el avance financiero.{" "}
          <button type="button" onClick={() => ejQ.refetch()} className="font-medium text-primary hover:underline">
            Reintentar
          </button>
        </p>
      ) : !datos.length ? (
        <p className="py-16 text-center text-xs text-muted-foreground">Sin presupuesto registrado.</p>
      ) : (
        <>
          <div className="mt-2 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={datos} margin={{ top: 12, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef1f5" />
                <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: "#5d6b7e" }} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={(v) => (v ? usdCorto(Number(v)) : "0")} tick={{ fontSize: 10.5, fill: "#8a96a6" }} tickLine={false} axisLine={false} width={52} />
                <Tooltip
                  cursor={{ fill: "rgba(0,0,0,0.04)" }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0]!.payload as Record<string, number>;
                    return (
                      <div className="max-w-[300px] rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg">
                        <b className="block text-[12.5px]">{label}</b>
                        Ejecutado acumulado: {usd(d.ejecutado)}
                        {fuentes.length > 1 &&
                          fuentes.map((f) => (
                            <div key={f}>
                              · {NOMBRE_FUENTE[f]}: {usd(d[f])}
                            </div>
                          ))}
                        {d.comprometido > 0 && <div>Comprometido: {usd(d.comprometido)}</div>}
                        {d.meta != null && <div>Meta acumulada: {usd(d.meta)}</div>}
                      </div>
                    );
                  }}
                />
                {fuentes.map((f) => (
                  <Bar key={f} dataKey={f} stackId="e" fill={COLOR_FUENTE[f]} maxBarSize={56} isAnimationActive={false} />
                ))}
                <Bar dataKey="comprometido" stackId="e" fill={COLOR_COMP} maxBarSize={56} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Line dataKey="meta" stroke={COLOR_TOTAL} strokeWidth={1.6} dot={{ r: 3.2, fill: "#fff", stroke: COLOR_TOTAL, strokeWidth: 1.6 }} connectNulls isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {fuentes.map((f) => (
              <span key={f} className="inline-flex items-center gap-1.5">
                <i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: COLOR_FUENTE[f] }} />
                Ejecutado, {NOMBRE_FUENTE[f]!.toLowerCase().replace("donante", "Donante")}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: COLOR_COMP }} />
              Comprometido
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block w-[18px]" style={{ borderTop: `2px solid ${COLOR_TOTAL}` }} />
              Meta acumulada
            </span>
          </div>
        </>
      )}
    </div>
  );
}

