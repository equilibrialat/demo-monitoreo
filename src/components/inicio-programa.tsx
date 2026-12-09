/**
 * DEMO-40 · Inicio de programa según la maqueta del nuevo Inicio (fase 3), para
 * Monitoreo, Administración y Donante. Solo se toma el diseño de la maqueta.
 *   - Datos: fn_inicio_programa_trimestre() (script supabase/datos/27_inicio_programa.sql),
 *     totales por entidad, fuente y trimestre. Para el Donante solo trae la fuente
 *     del Donante, igual que sus vistas v_seco_*.
 *   - Los dos mecanismos se muestran lado a lado y nunca se suman entre sí.
 *   - En sumas de varias entidades, el avance físico pesa según el presupuesto vigente.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { montoUSD } from "@/lib/moneda";
import { mesAnterior } from "@/lib/periodo-supervision";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: Record<string, unknown>) => any };

export type PerfilPrograma = "monitoreo" | "administracion" | "donante";

const PALETA = ["#2f86c9", "#4f9d69", "#e0a100", "#8b5cf6", "#d9534f", "#0f9aa8"];
const COLOR_MEC: Record<string, string> = { A: "#8b5cf6", B: "#2f86c9" };
const COLOR_PROG = "#7b8796";
const COLOR_EJEC = "#4f9d69";
const COLOR_COMP = "#E0A100";
const COLOR_SALDO = "#3b82c4";
const COLOR_TOTAL = "#1f2937";
const COLOR_FUENTE: Record<string, string> = { SECO: "#4f9d69", CM: "#8fc09f", CNM: "#c3dccb" };
const NOMBRE_FUENTE: Record<string, string> = { SECO: "Donante", CM: "Contrapartida monetaria", CNM: "Contrapartida no monetaria" };
const CORTO_FUENTE: Record<string, string> = { SECO: "Donante", CM: "Contrap. monetaria", CNM: "Contrap. no monetaria" };
const FUENTES = ["SECO", "CM", "CNM"] as const;
const PERIODO_CORTE = "2026-Q2";

const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const pct = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${Math.round(n)} %`);
const usd = (n: number | null | undefined) => montoUSD(n ?? 0, 0);
const usdM = (n: number) => `USD ${(n / 1_000_000).toFixed(2)} M`;
const usdCorto = (n: number) =>
  Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)} M` : Math.abs(n) >= 1_000 ? `${Math.round(n / 1_000)} mil` : `${Math.round(n)}`;
const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
const semColor = (v: number | null) => (v === null ? "#9ca3af" : v > 65 ? "#16a34a" : v >= 45 ? "#d97706" : "#dc2626");

function etiquetaPeriodo(p: string): string {
  if (p === "inicio") return "Inicio";
  if (p === PERIODO_CORTE) return "Al 30/06";
  const m = /^(\d{4})-Q([1-4])$/.exec(p);
  return m ? `T${m[2]} ${m[1]}` : p;
}

type Fila = {
  entidad_id: string;
  entidad: string;
  mecanismo: string;
  region: string | null;
  cadena_valor: string | null;
  fuente: string;
  periodo_trimestre: string;
  ppto_vigente_usd: number;
  ejecutado_acum_usd: number;
  meta_acum_usd: number;
  comprometido_usd: number | null;
  pct_fisico: number | null;
};

type Ent = {
  id: string;
  nombre: string;
  corto: string;
  mec: string;
  region: string | null;
  cadena: string | null;
  vigente: number; // todas las fuentes que ve el perfil
  fisico: Map<string, number | null>; // periodo -> %
};

/** Totales de un grupo de entidades para una fuente ("Total" = todas). */
type Suma = {
  vig: number;
  porPeriodo: Map<string, { ejec: number; meta: number; comp: number; ejecF: Record<string, number> }>;
  vigF: Record<string, number>;
};

function sumar(filas: Fila[], ids: Set<string>, fuente: string, periodos: string[]): Suma {
  const fs = fuente === "Total" ? [...FUENTES] : [fuente];
  const r: Suma = { vig: 0, porPeriodo: new Map(), vigF: {} };
  const ultimo = periodos[periodos.length - 1];
  for (const p of periodos) r.porPeriodo.set(p, { ejec: 0, meta: 0, comp: 0, ejecF: {} });
  const vistos = new Set<string>();
  for (const f of filas) {
    if (!ids.has(f.entidad_id) || !fs.includes(f.fuente as (typeof FUENTES)[number])) continue;
    const k = `${f.entidad_id}|${f.fuente}`;
    if (!vistos.has(k)) {
      vistos.add(k);
      r.vig += num(f.ppto_vigente_usd);
      r.vigF[f.fuente] = (r.vigF[f.fuente] ?? 0) + num(f.ppto_vigente_usd);
    }
    const pp = r.porPeriodo.get(f.periodo_trimestre);
    if (!pp) continue;
    pp.ejec += num(f.ejecutado_acum_usd);
    pp.meta += num(f.meta_acum_usd);
    pp.ejecF[f.fuente] = (pp.ejecF[f.fuente] ?? 0) + num(f.ejecutado_acum_usd);
    if (f.periodo_trimestre === ultimo) pp.comp += num(f.comprometido_usd);
  }
  return r;
}

function fisicoPonderado(ents: Ent[], p: string): number | null {
  let s = 0;
  let w = 0;
  for (const e of ents) {
    const v = e.fisico.get(p);
    if (v === null || v === undefined) continue;
    s += v * e.vigente;
    w += e.vigente;
  }
  return w > 0 ? s / w : null;
}

// ── Piezas visuales ─────────────────────────────────────────────────────────

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`min-w-0 rounded-xl border border-border bg-card p-4 ${className}`}>{children}</div>;
}

function Franja({ titulo, detalle, children, id }: { titulo: string; detalle?: string; children: ReactNode; id: string }) {
  return (
    <section className="space-y-2.5" aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {titulo}
        </h2>
        {detalle && <span className="text-xs text-muted-foreground">{detalle}</span>}
      </div>
      {children}
    </section>
  );
}

function Cifras({ items }: { items: Array<{ t: string; v: ReactNode }> }) {
  return (
    <div className="mt-3 grid gap-2.5 border-t border-border/70 pt-3" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((x) => (
        <div key={x.t}>
          <span className="block text-[11.5px] text-muted-foreground">{x.t}</span>
          <b className="flex items-center text-[14.5px] font-semibold tabular-nums">{x.v}</b>
        </div>
      ))}
    </div>
  );
}

const Punto = ({ v }: { v: number | null }) => <i className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: semColor(v) }} />;

type SerieLinea = { clave: string; nombre: string; color: string; grosor?: number };

function Curva({
  datos,
  series,
  prog,
  comp,
  enUsd,
  max,
}: {
  datos: Array<Record<string, number | string | null>>;
  series: SerieLinea[];
  prog?: string;
  comp?: string;
  enUsd?: boolean;
  max?: number;
}) {
  const f = (v: number) => (enUsd ? usd(v) : pct(v));
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={datos} margin={{ top: 12, right: 16, left: enUsd ? 4 : -14, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#eef1f5" />
          <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: "#5d6b7e" }} tickLine={false} axisLine={false} />
          <YAxis
            domain={[0, enUsd ? max ?? "auto" : 100]}
            ticks={enUsd ? undefined : [0, 25, 50, 75, 100]}
            tickFormatter={(v) => (!v ? "0" : enUsd ? usdCorto(Number(v)) : `${v} %`)}
            tick={{ fontSize: 10.5, fill: "#8a96a6" }}
            tickLine={false}
            axisLine={false}
            width={enUsd ? 52 : 50}
          />
          <Tooltip
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0]!.payload as Record<string, number | null>;
              return (
                <div className="max-w-[300px] rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg">
                  <b className="block text-[12.5px]">{label}</b>
                  {series.map((s) => (
                    <div key={s.clave}>
                      <span style={{ color: s.color }}>●</span> {s.nombre}: {d[s.clave] == null ? "—" : f(d[s.clave] as number)}
                    </div>
                  ))}
                  {prog && d[prog] != null && <div>Programado: {f(d[prog] as number)}</div>}
                  {comp && d[comp] != null && <div>Con comprometido: {f(d[comp] as number)}</div>}
                </div>
              );
            }}
          />
          {prog && <Line dataKey={prog} stroke={COLOR_PROG} strokeWidth={1.8} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />}
          {comp && <Line dataKey={comp} stroke={COLOR_COMP} strokeWidth={2} strokeDasharray="2 4" dot={false} connectNulls isAnimationActive={false} />}
          {series.map((s) => (
            <Line
              key={s.clave}
              dataKey={s.clave}
              stroke={s.color}
              strokeWidth={s.grosor ?? 2}
              dot={{ r: series.length === 1 ? 3.5 : 2.5, fill: s.color, strokeWidth: 0 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function LeyendaLineas({ series, prog, comp }: { series: SerieLinea[]; prog?: boolean; comp?: boolean }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {prog && (
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block w-[18px]" style={{ borderTop: `2px dashed ${COLOR_PROG}` }} />
          Programado
        </span>
      )}
      {series.map((s) => (
        <span key={s.clave} className="inline-flex items-center gap-1.5">
          <i className="inline-block w-[18px]" style={{ borderTop: `2.5px solid ${s.color}` }} />
          {s.nombre}
        </span>
      ))}
      {comp && (
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block w-[18px]" style={{ borderTop: `2.5px dotted ${COLOR_COMP}` }} />
          Ejecutado más comprometido
        </span>
      )}
    </div>
  );
}

function Dona({ suma, periodo, fuente, soloDonante }: { suma: Suma; periodo: string; fuente: string; soloDonante: boolean }) {
  const pp = suma.porPeriodo.get(periodo);
  const ejec = pp?.ejec ?? 0;
  const comp = pp?.comp ?? 0;
  const saldo = Math.max(0, suma.vig - ejec - comp);
  const fs = Object.keys(pp?.ejecF ?? {}).filter((f) => (pp?.ejecF[f] ?? 0) > 0 || suma.vigF[f]);
  const varias = fuente === "Total" && fs.length > 1;
  const contra = fuente === "CM" || fuente === "CNM";
  const partes = [
    ...(varias ? FUENTES.filter((f) => fs.includes(f)).map((f) => ({ n: CORTO_FUENTE[f]!, v: pp?.ejecF[f] ?? 0, c: COLOR_FUENTE[f]! })) : [{ n: "Ejecutado", v: ejec, c: COLOR_EJEC }]),
    ...(contra ? [] : [{ n: "Comprometido", v: comp, c: COLOR_COMP }]),
    { n: contra ? "Por aportar" : "Saldo disponible", v: saldo, c: COLOR_SALDO },
  ].filter((x) => x.v > 0);
  const p = (v: number) => (suma.vig > 0 ? `${((v / suma.vig) * 100).toFixed(1).replace(".", ",")} %` : "—");
  const fila = (color: string, t: string, v: number) => (
    <div className="grid grid-cols-[10px_minmax(0,1fr)_auto_auto] items-baseline gap-2.5 border-t border-border/60 py-1.5 text-[13px]">
      <i className="h-2.5 w-2.5 self-center rounded-[3px]" style={{ background: color }} />
      <span className="text-muted-foreground">{t}</span>
      <b className="font-semibold tabular-nums">{usd(v)}</b>
      <small className="min-w-[44px] text-right text-[11.5px] tabular-nums text-muted-foreground">{p(v)}</small>
    </div>
  );
  return (
    <>
      <div className="relative mx-auto my-1 h-[170px] w-[170px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={partes} dataKey="v" nameKey="n" innerRadius={50} outerRadius={78} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
              {partes.map((x) => (
                <Cell key={x.n} fill={x.c} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums">{suma.vig > 0 ? `${Math.round((ejec / suma.vig) * 100)} %` : "—"}</span>
          <span className="text-[11px] text-muted-foreground">ejecutado</span>
        </div>
      </div>
      <div>
        {fila(COLOR_EJEC, "Ejecutado", ejec)}
        {varias && (
          <div className="flex flex-wrap gap-x-3.5 pb-1.5 pl-5 text-[11.5px] tabular-nums text-muted-foreground/80">
            {FUENTES.filter((f) => fs.includes(f)).map((f) => (
              <span key={f}>
                {CORTO_FUENTE[f]}: {usd(pp?.ejecF[f] ?? 0)}
              </span>
            ))}
          </div>
        )}
        {!contra && fila(COLOR_COMP, "Comprometido", comp)}
        {fila(COLOR_SALDO, contra ? "Por aportar" : "Saldo disponible", saldo)}
      </div>
      <p className="mt-2.5 text-xs text-muted-foreground">
        Presupuesto planificado vigente: {usd(suma.vig)}.{contra ? " Las contrapartidas no registran comprometido." : ""}
        {soloDonante ? " Solo el aporte del Donante." : ""}
      </p>
    </>
  );
}

function Barras({ suma, periodos, fuente }: { suma: Suma; periodos: string[]; fuente: string }) {
  const fs = fuente === "Total" ? FUENTES.filter((f) => suma.vigF[f]) : [fuente];
  const datos = periodos.map((p) => {
    const pp = suma.porPeriodo.get(p)!;
    const ultimo = p === periodos[periodos.length - 1];
    return {
      etiqueta: etiquetaPeriodo(p),
      ...Object.fromEntries(fs.map((f) => [f, pp.ejecF[f] ?? 0])),
      ejecutado: pp.ejec,
      comprometido: ultimo ? pp.comp : 0,
      meta: pp.meta || null,
    } as Record<string, number | string | null>;
  });
  return (
    <>
      <div className="mt-2 h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={datos} margin={{ top: 12, right: 8, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#eef1f5" />
            <XAxis dataKey="etiqueta" tick={{ fontSize: 11, fill: "#5d6b7e" }} tickLine={false} axisLine={false} />
            <YAxis domain={[0, Math.max(suma.vig, 1)]} tickFormatter={(v) => (v ? usdCorto(Number(v)) : "0")} tick={{ fontSize: 10.5, fill: "#8a96a6" }} tickLine={false} axisLine={false} width={52} />
            <ReferenceLine y={suma.vig} stroke="#8a96a6" strokeDasharray="4 3" />
            <Tooltip
              cursor={{ fill: "rgba(0,0,0,0.04)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]!.payload as Record<string, number>;
                return (
                  <div className="max-w-[300px] rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg">
                    <b className="block text-[12.5px]">{label}</b>
                    Ejecutado acumulado: {usd(d.ejecutado)}
                    {fs.length > 1 && fs.map((f) => <div key={f}>· {NOMBRE_FUENTE[f]}: {usd(d[f])}</div>)}
                    {d.comprometido > 0 && <div>Comprometido: {usd(d.comprometido)}</div>}
                    {d.meta != null && <div>Meta acumulada: {usd(d.meta)}</div>}
                  </div>
                );
              }}
            />
            {fs.map((f) => (
              <Bar key={f} dataKey={f} stackId="e" fill={COLOR_FUENTE[f]} maxBarSize={56} isAnimationActive={false} />
            ))}
            <Bar dataKey="comprometido" stackId="e" fill={COLOR_COMP} maxBarSize={56} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Line dataKey="meta" stroke={COLOR_TOTAL} strokeWidth={1.6} dot={{ r: 3.2, fill: "#fff", stroke: COLOR_TOTAL, strokeWidth: 1.6 }} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {fs.map((f) => (
          <span key={f} className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: COLOR_FUENTE[f] }} />
            Ejecutado, {NOMBRE_FUENTE[f] === "Donante" ? "Donante" : NOMBRE_FUENTE[f]!.toLowerCase()}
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
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block w-[18px]" style={{ borderTop: "2px dashed #8a96a6" }} />
          Presupuesto vigente
        </span>
      </div>
    </>
  );
}

function Dispersion({ ents, fin, hoy }: { ents: Ent[]; fin: Map<string, number | null>; hoy: string }) {
  const puntos = ents
    .map((e) => ({ id: e.id, nombre: e.nombre, corto: e.corto, mec: e.mec, x: e.fisico.get(hoy) ?? null, y: fin.get(e.id) ?? null, z: e.vigente }))
    .filter((p) => p.x !== null && p.y !== null) as Array<{ id: string; nombre: string; corto: string; mec: string; x: number; y: number; z: number }>;
  const hi = Math.max(70, Math.ceil(Math.max(0, ...puntos.flatMap((p) => [p.x, p.y])) / 10) * 10);
  const mecs = ["A", "B"].filter((m) => puntos.some((p) => p.mec === m));
  return (
    <>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 18 }}>
            <CartesianGrid stroke="#eef1f5" />
            <XAxis type="number" dataKey="x" domain={[0, hi]} tickFormatter={(v) => `${v} %`} tick={{ fontSize: 10.5, fill: "#8a96a6" }} name="Avance físico" label={{ value: "Avance físico acumulado (%)", position: "insideBottom", offset: -10, fontSize: 11.5, fill: "#5d6b7e" }} />
            <YAxis type="number" dataKey="y" domain={[0, hi]} tickFormatter={(v) => `${v} %`} tick={{ fontSize: 10.5, fill: "#8a96a6" }} width={48} label={{ value: "Avance financiero (%)", angle: -90, position: "insideLeft", offset: 12, fontSize: 11.5, fill: "#5d6b7e" }} />
            <ZAxis type="number" dataKey="z" range={[120, 900]} />
            <ReferenceLine segment={[{ x: 0, y: 0 }, { x: hi, y: hi }]} stroke="#8a96a6" strokeDasharray="4 4" />
            <Tooltip
              cursor={false}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]!.payload as (typeof puntos)[number];
                return (
                  <div className="max-w-[300px] rounded-lg bg-foreground px-3 py-2 text-xs text-background shadow-lg">
                    <b className="block text-[12.5px]">{d.nombre}</b>
                    Mecanismo {d.mec}
                    <br />
                    Presupuesto vigente: {usd(d.z)}
                    <br />
                    Avance físico: {pct(d.x)}
                    <br />
                    Avance financiero: {pct(d.y)}
                  </div>
                );
              }}
            />
            {mecs.map((m) => (
              <Scatter
                key={m}
                data={puntos.filter((p) => p.mec === m)}
                fill={COLOR_MEC[m]}
                fillOpacity={0.55}
                stroke="#fff"
                isAnimationActive={false}
                label={puntos.length <= 6 ? { dataKey: "corto", position: "right", fontSize: 11, fontWeight: 600, fill: "#1f2937" } : undefined}
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {mecs.map((m) => (
          <span key={m} className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-full opacity-70" style={{ background: COLOR_MEC[m] }} />
            Mecanismo {m}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block w-[18px]" style={{ borderTop: "2px dashed #8a96a6" }} />
          Mismo avance físico y financiero
        </span>
      </div>
      <details className="mt-2 text-[12.5px] text-muted-foreground">
        <summary className="w-fit cursor-pointer font-medium text-primary">Cómo leer el gráfico</summary>
        <p className="mt-1.5">
          Cada círculo es una entidad y se ubica con sus dos datos: hacia la derecha tiene más avance físico y hacia arriba más avance financiero. El tamaño es su presupuesto vigente.
          Sobre la línea punteada los dos avances son iguales; por encima, la entidad lleva más avance financiero que físico; por debajo, más físico que financiero.
        </p>
      </details>
    </>
  );
}

// ── Lo que requiere atención (Monitoreo y Administración) ───────────────────

type Alerta = { g: "rojo" | "ambar"; titulo: string; meta: string; accion?: { texto: string; ruta: string } };
type Contador = { n: number; t: string; color?: string };

async function cargarAtencion(perfil: PerfilPrograma, ents: Ent[]): Promise<{ contadores: Contador[]; alertas: Alerta[] }> {
  const nombre = new Map(ents.map((e) => [e.id, e.corto]));
  const [repR, saldoR, contR] = await Promise.all([
    db.from("reporte_cabecera").select("entidad_id, tipo_reporte, periodo, estado, enviado_at"),
    db.from("v_linea_saldo").select("entidad_id, saldo_usd").lt("saldo_usd", 0),
    db.from("v_alertas_contrato_inicio").select("entidad_id, num_contrato, estado_alerta, dias_restantes"),
  ]);
  for (const r of [repR, saldoR, contR]) if (r.error) throw r.error;
  const reps = (repR.data ?? []) as Array<{ entidad_id: string; tipo_reporte: string; periodo: string; estado: string; enviado_at: string | null }>;
  const lineas = (saldoR.data ?? []) as Array<{ entidad_id: string; saldo_usd: number }>;
  const contratos = (contR.data ?? []) as Array<{ entidad_id: string; num_contrato: string; estado_alerta: string; dias_restantes: number }>;

  const tipos = perfil === "administracion" ? ["trimestral_financiero"] : ["mensual", "trimestral"];
  const enEspera = reps.filter((r) => tipos.includes(r.tipo_reporte) && (r.estado === "enviado" || r.estado === "en_revision"));
  const observados = reps.filter((r) => tipos.includes(r.tipo_reporte) && r.estado === "observado");
  const masAntiguo = enEspera.reduce<number | null>((m, r) => {
    if (!r.enviado_at) return m;
    const d = Math.floor((Date.now() - new Date(r.enviado_at).getTime()) / 86_400_000);
    return m === null ? d : Math.max(m, d);
  }, null);
  const entsNeg = [...new Set(lineas.map((l) => l.entidad_id))];
  const sumaNeg = lineas.reduce((s, l) => s + Math.abs(num(l.saldo_usd)), 0);
  const porVencer = contratos.filter((c) => c.estado_alerta === "por_vencer" && num(c.dias_restantes) <= 30);
  const vencidos = contratos.filter((c) => c.estado_alerta === "vencido");
  const mes = mesAnterior();
  const mensualSinEnviar = ents.filter((e) => !reps.some((r) => r.entidad_id === e.id && r.tipo_reporte === "mensual" && r.periodo === mes && r.estado !== "borrador"));
  const hoy = [...new Set(ents.flatMap((e) => [...e.fisico.keys()]))].sort().pop() ?? "";
  const fisBajo = ents.filter((e) => (e.fisico.get(hoy) ?? 100) < 45);

  const base = perfil === "administracion" ? "/dashboard/administracion" : "/dashboard/mel";
  const alertas: Alerta[] = [];
  if (enEspera.length)
    alertas.push({
      g: "ambar",
      titulo: `${plural(enEspera.length, perfil === "administracion" ? "informe financiero espera" : "informe espera", perfil === "administracion" ? "informes financieros esperan" : "informes esperan")} tu no objeción.`,
      meta: masAntiguo !== null ? `El más antiguo lleva ${plural(masAntiguo, "día", "días")} en tu bandeja.` : "Están en tu bandeja de Informes.",
      accion: { texto: "Ir a Informes", ruta: "/dashboard/informes" },
    });
  if (observados.length)
    alertas.push({
      g: "ambar",
      titulo: `${plural(observados.length, "informe observado sigue", "informes observados siguen")} sin corregir.`,
      meta: [...new Set(observados.map((r) => nombre.get(r.entidad_id) ?? ""))].filter(Boolean).join(", "),
      accion: { texto: "Ver informes", ruta: "/dashboard/informes" },
    });
  if (lineas.length)
    alertas.push({
      g: "rojo",
      titulo: `${plural(lineas.length, "línea del Donante tiene", "líneas del Donante tienen")} saldo negativo, en ${entsNeg.map((id) => nombre.get(id)).join(" y ")}.`,
      meta: `Suman ${usd(sumaNeg)} sobre el presupuesto vigente. La entidad lo resuelve con una reasignación.`,
      accion: { texto: "Ver reasignaciones", ruta: "/dashboard/aprobacion/reasignaciones" },
    });
  if (vencidos.length || porVencer.length)
    alertas.push({
      g: vencidos.length ? "rojo" : "ambar",
      titulo: vencidos.length
        ? `${plural(vencidos.length, "contrato venció", "contratos vencieron")} sin cierre${porVencer.length ? ` y ${plural(porVencer.length, "vence", "vencen")} en los próximos 30 días` : ""}.`
        : `${plural(porVencer.length, "contrato vence", "contratos vencen")} en los próximos 30 días.`,
      meta: [...vencidos, ...porVencer].map((c) => `${c.num_contrato} (${nombre.get(c.entidad_id) ?? ""})`).join(" · "),
      accion: { texto: perfil === "administracion" ? "Ver contratos" : "Ver tablero", ruta: perfil === "administracion" ? `${base}/contratos-vigentes` : `${base}/kanban` },
    });
  if (perfil === "monitoreo" && fisBajo.length)
    alertas.push({
      g: "rojo",
      titulo: `${plural(fisBajo.length, "entidad tiene", "entidades tienen")} avance físico menor a 45 %.`,
      meta: fisBajo.map((e) => `${e.corto}: ${pct(e.fisico.get(hoy) ?? null)}`).join(" · "),
      accion: { texto: "Ver avance", ruta: `${base}/avance` },
    });

  const contadores: Contador[] =
    perfil === "administracion"
      ? [
          { n: enEspera.length, t: "informes financieros esperan tu no objeción", color: "#d97706" },
          { n: lineas.length, t: "líneas del Donante con saldo negativo", color: "#dc2626" },
          { n: porVencer.length + vencidos.length, t: "contratos vencidos o por vencer en 30 días" },
          { n: entsNeg.length, t: "entidades con sobregiro" },
        ]
      : [
          { n: enEspera.length, t: "informes esperan tu no objeción", color: "#d97706" },
          { n: fisBajo.length, t: "entidades con avance físico menor a 45 %", color: "#dc2626" },
          { n: mensualSinEnviar.length, t: "mensuales del mes pasado sin enviar" },
          { n: porVencer.length + vencidos.length, t: "contratos vencidos o por vencer en 30 días" },
        ];
  const orden = { rojo: 0, ambar: 1 };
  return { contadores, alertas: alertas.sort((a, b) => orden[a.g] - orden[b.g]) };
}

function AtencionPrograma({ perfil, ents }: { perfil: PerfilPrograma; ents: Ent[] }) {
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ["inicio-programa-atencion", perfil, ents.map((e) => e.id).join(",")],
    enabled: ents.length > 0,
    queryFn: () => cargarAtencion(perfil, ents),
    staleTime: 60_000,
  });
  const hoy = new Date().toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
  return (
    <Franja id="prog-atencion" titulo="Lo que requiere atención" detalle={`Actualizado hoy, ${hoy}`}>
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
        ) : (
          <>
            <div className="grid grid-cols-2 border-b border-border/60 lg:grid-cols-4">
              {q.data!.contadores.map((c, i) => (
                <div key={c.t} className={`px-4 py-3 ${i % 2 ? "border-l" : ""} ${i >= 2 ? "border-t lg:border-t-0" : ""} lg:border-l lg:first:border-l-0 border-border/60`}>
                  <b className="block text-[22px] font-semibold tabular-nums" style={{ color: c.n > 0 ? c.color : undefined }}>
                    {c.n}
                  </b>
                  <span className="text-xs text-muted-foreground">{c.t}</span>
                </div>
              ))}
            </div>
            {q.data!.alertas.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">Sin alertas activas.</p>
            ) : (
              q.data!.alertas.slice(0, 4).map((a, i) => (
                <div key={i} className="grid grid-cols-[4px_minmax(0,1fr)] items-center gap-x-3.5 border-t border-border/60 py-3 pr-4 first:border-t-0 sm:grid-cols-[4px_minmax(0,1fr)_auto]">
                  <i className="self-stretch rounded-r" style={{ background: a.g === "rojo" ? "#dc2626" : "#d97706" }} />
                  <div className="min-w-0">
                    <b className="block text-sm font-semibold">{a.titulo}</b>
                    {a.meta && <span className="mt-0.5 block text-xs text-muted-foreground">{a.meta}</span>}
                  </div>
                  {a.accion && (
                    <button
                      type="button"
                      onClick={() => navigate({ to: a.accion!.ruta })}
                      className={`col-start-2 mt-2 justify-self-start whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12.5px] font-medium sm:col-start-3 sm:mt-0 ${
                        i === 0 ? "border-foreground bg-foreground text-background hover:opacity-90" : "border-border bg-card hover:bg-accent"
                      }`}
                    >
                      {a.accion.texto}
                    </button>
                  )}
                </div>
              ))
            )}
          </>
        )}
      </div>
    </Franja>
  );
}

// ── Vista principal ─────────────────────────────────────────────────────────

const ELEGIR = "border-border bg-card text-muted-foreground hover:bg-accent";
const ELEGIDO = "border-foreground bg-foreground text-background";

export function InicioPrograma({ perfil }: { perfil: PerfilPrograma }) {
  const navigate = useNavigate();
  const esDonante = perfil === "donante";
  const q = useQuery({
    queryKey: ["fn_inicio_programa_trimestre", perfil],
    queryFn: async () => {
      const { data, error } = await db.rpc("fn_inicio_programa_trimestre");
      if (error) throw error;
      return ((data ?? []) as Fila[]).map((f) => ({
        ...f,
        ppto_vigente_usd: num(f.ppto_vigente_usd),
        ejecutado_acum_usd: num(f.ejecutado_acum_usd),
        meta_acum_usd: num(f.meta_acum_usd),
        pct_fisico: f.pct_fisico === null ? null : num(f.pct_fisico),
      }));
    },
    staleTime: 5 * 60_000,
  });
  const filas = q.data ?? [];

  const { ents, periodos } = useMemo(() => {
    const periodos = [...new Set(filas.map((f) => f.periodo_trimestre))].filter((p) => p >= PERIODO_CORTE).sort();
    const map = new Map<string, Ent>();
    const vistos = new Set<string>();
    for (const f of filas) {
      let e = map.get(f.entidad_id);
      if (!e) {
        e = {
          id: f.entidad_id,
          nombre: f.entidad,
          corto: f.entidad.replace(/\s*\(demo\)\s*$/, "").split(" ").slice(0, 2).join(" "),
          mec: f.mecanismo,
          region: f.region,
          cadena: f.cadena_valor,
          vigente: 0,
          fisico: new Map(),
        };
        map.set(f.entidad_id, e);
      }
      const k = `${f.entidad_id}|${f.fuente}`;
      if (!vistos.has(k)) {
        vistos.add(k);
        e.vigente += f.ppto_vigente_usd;
      }
      if (!e.fisico.has(f.periodo_trimestre) || f.pct_fisico !== null) e.fisico.set(f.periodo_trimestre, f.pct_fisico);
    }
    return { ents: [...map.values()].sort((a, b) => a.mec.localeCompare(b.mec) || a.nombre.localeCompare(b.nombre, "es")), periodos };
  }, [filas]);
  const hoy = periodos[periodos.length - 1] ?? "";
  const hoyFis = [...periodos].reverse().find((p) => ents.some((e) => e.fisico.get(p) != null)) ?? hoy;

  // Filtros
  const [mec, setMec] = useState<"ambos" | "A" | "B">("ambos");
  const [region, setRegion] = useState<string>("todas");
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [fuente, setFuente] = useState<string>(esDonante ? "SECO" : "Total");
  const [modo, setModo] = useState<"sumadas" | "separadas">("sumadas");
  const filtroRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const cerrar = (ev: MouseEvent) => {
      const d = filtroRef.current;
      if (d?.open && !d.contains(ev.target as Node)) d.open = false;
    };
    document.addEventListener("click", cerrar);
    return () => document.removeEventListener("click", cerrar);
  }, []);

  const regiones = useMemo(() => [...new Set(ents.map((e) => e.region).filter(Boolean))].sort() as string[], [ents]);
  const alcance = ents.filter((e) => (mec === "ambos" || e.mec === mec) && (region === "todas" || (region === "nacional" ? !e.region : e.region === region)));
  const elegidas = sel ? alcance.filter((e) => sel.has(e.id)) : alcance;
  const mecs = ["A", "B"].filter((m) => elegidas.some((e) => e.mec === m));
  const dos = mecs.length === 2;
  const una = elegidas.length === 1;
  const fijar = (cambio: { mec?: "ambos" | "A" | "B"; region?: string }) => {
    if (cambio.mec !== undefined) setMec(cambio.mec);
    if (cambio.region !== undefined) setRegion(cambio.region);
    setSel(null);
  };

  const finPct = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const e of ents) {
      const s = sumar(filas, new Set([e.id]), fuente, periodos);
      const pp = s.porPeriodo.get(hoy);
      m.set(e.id, s.vig > 0 && pp ? Math.min(100, (pp.ejec / s.vig) * 100) : null);
    }
    return m;
  }, [ents, filas, fuente, periodos, hoy]);

  if (q.isLoading) return <Panel><p className="py-8 text-center text-sm text-muted-foreground">Cargando el avance del programa…</p></Panel>;
  if (q.isError)
    return (
      <Panel>
        <p className="py-8 text-center text-sm text-muted-foreground">
          No se pudo cargar el avance del programa.{" "}
          <button type="button" onClick={() => q.refetch()} className="font-medium text-primary hover:underline">
            Reintentar
          </button>
        </p>
      </Panel>
    );
  if (!ents.length) return null;

  const totalVig = ents.reduce((s, e) => s + e.vigente, 0);
  const tarjetaMec = (m: string) => {
    const l = ents.filter((e) => e.mec === m);
    if (!l.length) return null;
    const s = sumar(filas, new Set(l.map((e) => e.id)), esDonante ? "SECO" : "Total", periodos);
    const fis = fisicoPonderado(l, hoyFis);
    const fin = s.vig > 0 ? ((s.porPeriodo.get(hoy)?.ejec ?? 0) / s.vig) * 100 : null;
    return (
      <button
        key={m}
        type="button"
        onClick={() => fijar({ mec: m as "A" | "B", region: "todas" })}
        className="flex min-w-[230px] flex-col gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left hover:border-primary"
        title={`Ver solo el Mecanismo ${m}`}
      >
        <span className="flex items-center gap-2">
          <span className="rounded-md bg-sky-100 px-2 py-0.5 text-[11.5px] font-medium text-sky-800">Mecanismo {m}</span>
          <small className="text-[11.5px] text-muted-foreground">
            {plural(l.length, "entidad", "entidades")} · {usdM(s.vig)}
          </small>
        </span>
        <span className="flex gap-5">
          <span className="flex flex-col text-[11.5px] text-muted-foreground">
            Avance físico
            <b className="flex items-center text-[17px] font-semibold tabular-nums text-foreground">
              <Punto v={fis} />
              {pct(fis)}
            </b>
          </span>
          <span className="flex flex-col text-[11.5px] text-muted-foreground">
            Avance financiero
            <b className="flex items-center text-[17px] font-semibold tabular-nums text-foreground">
              <Punto v={fin} />
              {pct(fin)}
            </b>
          </span>
        </span>
      </button>
    );
  };

  // ── Curvas ──
  const ids = new Set(elegidas.map((e) => e.id));
  const suma = sumar(filas, ids, fuente, periodos);
  const ejeP = ["inicio", ...periodos];
  const separadas = !dos && modo === "separadas" && elegidas.length > 1;
  const quien = una ? elegidas[0]!.nombre : dos ? "Programa" : `Mecanismo ${mecs[0]}`;

  let curvaFis: ReactNode;
  let curvaFin: ReactNode;
  if (dos || separadas) {
    const grupos = dos
      ? mecs.map((m) => ({ clave: `m${m}`, nombre: `Mecanismo ${m}`, color: COLOR_MEC[m]!, ents: elegidas.filter((e) => e.mec === m) }))
      : elegidas.map((e, i) => ({ clave: e.id, nombre: e.corto, color: PALETA[i % PALETA.length]!, ents: [e] }));
    const series: SerieLinea[] = grupos.map((g) => ({ clave: g.clave, nombre: g.nombre, color: g.color }));
    const datosFis = ejeP.map((p) => ({ etiqueta: etiquetaPeriodo(p), ...Object.fromEntries(grupos.map((g) => [g.clave, p === "inicio" ? 0 : fisicoPonderado(g.ents, p)])) }));
    const sumas = grupos.map((g) => sumar(filas, new Set(g.ents.map((e) => e.id)), fuente, periodos));
    const datosFin = ejeP.map((p) => ({
      etiqueta: etiquetaPeriodo(p),
      ...Object.fromEntries(grupos.map((g, i) => [g.clave, p === "inicio" ? 0 : sumas[i]!.vig > 0 ? Math.min(100, ((sumas[i]!.porPeriodo.get(p)?.ejec ?? 0) / sumas[i]!.vig) * 100) : null])),
      prog: p === "inicio" ? 0 : suma.vig > 0 ? Math.min(100, ((suma.porPeriodo.get(p)?.meta ?? 0) / suma.vig) * 100) : null,
    }));
    curvaFis = (
      <>
        <Curva datos={datosFis} series={series} />
        <LeyendaLineas series={series} />
        <p className="mt-2 text-[13px]">
          Al {etiquetaPeriodo(hoyFis)}: {grupos.map((g) => `${g.nombre} ${pct(fisicoPonderado(g.ents, hoyFis))}`).join(" · ")}.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{dos ? "Dentro de cada mecanismo, cada entidad pesa según su presupuesto vigente." : "Una línea por entidad."}</p>
      </>
    );
    curvaFin = (
      <>
        <Curva datos={datosFin} series={series} prog="prog" />
        <LeyendaLineas series={series} prog />
        <p className="mt-2 text-[13px]">
          Al {etiquetaPeriodo(hoy)}: {grupos.map((g, i) => `${g.nombre} ${pct(sumas[i]!.vig > 0 ? ((sumas[i]!.porPeriodo.get(hoy)?.ejec ?? 0) / sumas[i]!.vig) * 100 : null)}`).join(" · ")}.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">Con varias líneas el eje va en porcentaje del presupuesto vigente de cada una, porque sus montos no son comparables.</p>
      </>
    );
  } else {
    const color = una ? PALETA[0]! : COLOR_MEC[mecs[0]!] ?? PALETA[0]!;
    const datosFis = ejeP.map((p) => ({ etiqueta: etiquetaPeriodo(p), fis: p === "inicio" ? 0 : fisicoPonderado(elegidas, p) }));
    const conComp = fuente === "Total" || fuente === "SECO";
    const datosFin = ejeP.map((p) => {
      const pp = suma.porPeriodo.get(p);
      return {
        etiqueta: etiquetaPeriodo(p),
        ejec: p === "inicio" ? 0 : pp?.ejec ?? null,
        prog: p === "inicio" ? 0 : pp?.meta ?? null,
        comp: conComp ? (p === "inicio" ? 0 : pp ? pp.ejec + pp.comp : null) : null,
      };
    });
    const pp = suma.porPeriodo.get(hoy);
    const ej = pp?.ejec ?? 0;
    const fis = fisicoPonderado(elegidas, hoyFis);
    curvaFis = (
      <>
        <Curva datos={datosFis} series={[{ clave: "fis", nombre: "Ejecutado", color, grosor: 3 }]} />
        <LeyendaLineas series={[{ clave: "fis", nombre: "Ejecutado", color }]} />
        <Cifras items={[{ t: `Ejecutado al ${etiquetaPeriodo(hoyFis)}`, v: <><Punto v={fis} />{pct(fis)}</> }, { t: "Entidades", v: elegidas.length }]} />
        <p className="mt-2 text-xs text-muted-foreground">
          El avance físico es lo ejecutado acumulado entre la meta total de cada actividad.{una ? "" : " En la suma, cada entidad pesa según su presupuesto vigente."} No hay programación física por trimestre.
        </p>
      </>
    );
    curvaFin = (
      <>
        <Curva datos={datosFin} series={[{ clave: "ejec", nombre: "Ejecutado", color: COLOR_EJEC, grosor: 3 }]} prog="prog" comp={conComp ? "comp" : undefined} enUsd max={suma.vig} />
        <LeyendaLineas series={[{ clave: "ejec", nombre: "Ejecutado", color: COLOR_EJEC }]} prog comp={conComp} />
        <Cifras
          items={[
            { t: `Programado al ${etiquetaPeriodo(hoy)}`, v: usd(pp?.meta ?? 0) },
            { t: "Ejecutado", v: <><Punto v={suma.vig > 0 ? (ej / suma.vig) * 100 : null} />{usd(ej)}</> },
            ...(conComp ? [{ t: "Comprometido", v: usd(pp?.comp ?? 0) }] : []),
          ]}
        />
        <p className="mt-2 text-[13px]">
          Al {etiquetaPeriodo(hoy)} se había programado ejecutar {usd(pp?.meta ?? 0)} y se ejecutaron {usd(ej)}, el {pct(suma.vig > 0 ? (ej / suma.vig) * 100 : null)} del presupuesto vigente.
        </p>
      </>
    );
  }

  const seccionCurvas = (
    <Franja id="prog-curvas" titulo="Curva de ejecución" detalle="Acumulado por trimestre. El primer punto es la carga al 30/06/2026.">
      <div className="grid gap-3.5 lg:grid-cols-2">
        <Panel>
          <h3 className="text-sm font-semibold">Avance físico</h3>
          <p className="text-xs text-muted-foreground">{dos || separadas ? "% de avance acumulado" : `${quien}: programado frente a ejecutado, acumulado por trimestre`}</p>
          <div className="mt-2">{curvaFis}</div>
        </Panel>
        <Panel>
          <h3 className="text-sm font-semibold">Avance financiero</h3>
          <p className="text-xs text-muted-foreground">
            {dos || separadas ? "% de ejecución acumulada" : "Programado frente a ejecutado, en dólares"}
            {fuente === "Total" ? "" : ` · ${NOMBRE_FUENTE[fuente]}`}
          </p>
          <div className="mt-2">{curvaFin}</div>
        </Panel>
      </div>
    </Franja>
  );

  const seccionFinanzas = (
    <Franja id="prog-finanzas" titulo="Información financiera" detalle={`Montos en dólares${fuente === "Total" ? "" : ` · ${NOMBRE_FUENTE[fuente]}`}`}>
      {dos ? (
        <div className="grid gap-3.5 lg:grid-cols-2">
          {mecs.map((m) => (
            <Panel key={m}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Presupuesto del Mecanismo {m}</h3>
                  <p className="text-xs text-muted-foreground">Suma de {plural(elegidas.filter((e) => e.mec === m).length, "entidad", "entidades")}.</p>
                </div>
                <button type="button" onClick={() => fijar({ mec: m as "A" | "B", region: "todas" })} className="rounded-lg border border-border bg-card px-3 py-1 text-[12.5px] font-medium hover:bg-accent">
                  Ver por trimestre
                </button>
              </div>
              <Dona suma={sumar(filas, new Set(elegidas.filter((e) => e.mec === m).map((e) => e.id)), fuente, periodos)} periodo={hoy} fuente={fuente} soloDonante={esDonante} />
            </Panel>
          ))}
        </div>
      ) : (
        <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <Panel>
            <h3 className="text-sm font-semibold">¿De qué se compone el presupuesto?</h3>
            <p className="mb-1 text-xs text-muted-foreground">{una ? elegidas[0]!.nombre : `${quien}. Suma de ${plural(elegidas.length, "entidad", "entidades")}.`}</p>
            <Dona suma={suma} periodo={hoy} fuente={fuente} soloDonante={esDonante} />
          </Panel>
          <Panel>
            <h3 className="text-sm font-semibold">Avance financiero acumulado por trimestre</h3>
            <p className="text-xs text-muted-foreground">Cada barra es lo acumulado al cierre del trimestre. Pasa el cursor para ver los montos.</p>
            <Barras suma={suma} periodos={periodos} fuente={fuente} />
          </Panel>
        </div>
      )}
    </Franja>
  );

  const rutaEntidad = (id: string) => (perfil === "monitoreo" ? `/dashboard/mel/entidad/${id}` : perfil === "administracion" ? `/dashboard/administracion/entidad/${id}` : null);
  const seccionDonde = (
    <Franja id="prog-donde" titulo="Dónde va el avance" detalle={`Datos al ${etiquetaPeriodo(hoy)}`}>
      <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel>
          <h3 className="text-sm font-semibold">Avance físico y avance financiero de cada entidad</h3>
          <p className="text-xs text-muted-foreground">Pasa el cursor sobre un círculo para ver los datos de la entidad.</p>
          <div className="mt-2">
            <Dispersion ents={elegidas} fin={finPct} hoy={hoyFis} />
          </div>
        </Panel>
        <Panel>
          <h3 className="text-sm font-semibold">Avance por entidad</h3>
          <p className="mb-2 text-xs text-muted-foreground">La barra de color es lo ejecutado; la marca negra, lo programado en dinero a la misma fecha.</p>
          <div className="overflow-hidden rounded-lg border border-border">
            <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] border-b border-border text-xs font-semibold">
              <span className="px-3 py-2" />
              <span className="border-l border-border bg-sky-50/60 px-3 py-2 text-sky-700">Avance físico</span>
              <span className="border-l border-border bg-emerald-50/60 px-3 py-2 text-emerald-700">Avance financiero</span>
            </div>
            {elegidas.map((e) => {
              const fis = e.fisico.get(hoyFis) ?? null;
              const s = sumar(filas, new Set([e.id]), fuente, periodos);
              const fin = finPct.get(e.id) ?? null;
              const prog = s.vig > 0 ? Math.min(100, ((s.porPeriodo.get(hoy)?.meta ?? 0) / s.vig) * 100) : null;
              const ruta = rutaEntidad(e.id);
              return (
                <div key={e.id} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] border-b border-border/60 last:border-b-0">
                  <div className="px-3 py-2.5 text-[13px]">
                    <b className="font-semibold">{e.nombre.replace(/\s*\(demo\)\s*$/, "")}</b>
                    <small className="block text-[11.5px] text-muted-foreground">
                      Mecanismo {e.mec} · {e.region ?? "Alcance nacional"} · {usd(e.vigente)}
                    </small>
                    {ruta && (
                      <button type="button" onClick={() => navigate({ to: ruta })} className="mt-0.5 text-xs font-medium text-primary hover:underline">
                        Ver la entidad
                      </button>
                    )}
                  </div>
                  {[
                    { v: fis, p: null as number | null, bg: "bg-sky-50/40" },
                    { v: fin, p: prog, bg: "bg-emerald-50/40" },
                  ].map((c, i) => (
                    <div key={i} className={`flex flex-col justify-center gap-1.5 border-l border-border px-3 py-2.5 ${c.bg}`}>
                      <div className="flex items-baseline justify-between gap-2 text-[13px] tabular-nums">
                        <span className="flex items-center">
                          <Punto v={c.v} />
                          <b>{pct(c.v)}</b>
                        </span>
                        {c.p !== null && <span className="text-[11.5px] text-muted-foreground">programado {pct(c.p)}</span>}
                      </div>
                      <div className="relative h-2.5 rounded-full bg-muted">
                        <i className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, c.v ?? 0)}%`, background: semColor(c.v) }} />
                        {c.p !== null && <em className="absolute -bottom-1 -top-1 w-0.5 rounded bg-foreground" style={{ left: `calc(${c.p}% - 1px)` }} />}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[11.5px] text-muted-foreground">Semáforo: verde más de 65 %, ámbar de 45 % a 65 %, rojo menos de 45 %.</p>
        </Panel>
      </div>
    </Franja>
  );

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[21px] font-semibold">Programa de monitoreo (demo)</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {plural(ents.length, "entidad", "entidades")} · {usdM(totalVig)} de presupuesto vigente{esDonante ? " del Donante" : ""} · datos al {etiquetaPeriodo(hoy)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {tarjetaMec("A")}
          {tarjetaMec("B")}
        </div>
      </section>

      {!esDonante && <AtencionPrograma perfil={perfil} ents={ents} />}

      <div className="sticky top-0 z-10 flex flex-wrap items-end gap-x-3 gap-y-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-sm">
        <span className="self-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">Estás viendo</span>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
          Mecanismo
          <select value={mec} onChange={(ev) => fijar({ mec: ev.target.value as "ambos" | "A" | "B", region: "todas" })} className="min-w-[150px] rounded-lg border border-border bg-background px-2 py-1.5 text-[13px] font-medium text-foreground">
            <option value="ambos">A y B, lado a lado</option>
            <option value="A">Mecanismo A</option>
            <option value="B">Mecanismo B</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
          Región
          <select value={region} onChange={(ev) => fijar({ region: ev.target.value })} className="min-w-[150px] rounded-lg border border-border bg-background px-2 py-1.5 text-[13px] font-medium text-foreground">
            <option value="todas">Todas</option>
            {ents.some((e) => !e.region) && <option value="nacional">Alcance nacional</option>}
            {regiones.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
          Entidades
          <details ref={filtroRef} className="relative">
            <summary className="min-w-[150px] cursor-pointer list-none rounded-lg border border-border bg-background px-3 py-1.5 text-[13px] font-medium text-foreground">
              {una ? elegidas[0]!.corto : elegidas.length === alcance.length ? `Todas (${elegidas.length})` : `${elegidas.length} de ${alcance.length}`}
            </summary>
            <div className="absolute left-0 top-[calc(100%+6px)] z-20 w-[min(520px,calc(100vw-48px))] rounded-xl border border-border bg-card p-3 font-normal text-foreground shadow-xl">
              <div className="flex gap-1.5 border-b border-border/60 pb-2.5">
                <button type="button" className="rounded-lg border border-border px-3 py-1 text-[12.5px] hover:bg-accent" onClick={() => setSel(null)}>
                  Todas las del filtro
                </button>
                <button type="button" className="rounded-lg border border-border px-3 py-1 text-[12.5px] hover:bg-accent" onClick={() => setSel(new Set())}>
                  Ninguna
                </button>
              </div>
              <div className="mt-2.5 grid gap-3.5 sm:grid-cols-2">
                {["A", "B"].map((m) => {
                  const l = alcance.filter((e) => e.mec === m);
                  if (!l.length) return null;
                  return (
                    <div key={m}>
                      <b className="mb-1 block text-[11.5px] font-semibold text-muted-foreground">Mecanismo {m}</b>
                      {l.map((e) => (
                        <label key={e.id} className="flex cursor-pointer items-start gap-2 py-1 text-[13px]">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={elegidas.some((x) => x.id === e.id)}
                            onChange={(ev) => {
                              const n = new Set(elegidas.map((x) => x.id));
                              if (ev.target.checked) n.add(e.id);
                              else n.delete(e.id);
                              setSel(n);
                            }}
                          />
                          {e.nombre}
                        </label>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </details>
        </div>
        {!esDonante && (
          <div className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
            Fuente
            <div className="flex flex-wrap gap-1">
              {["Total", ...FUENTES].map((f) => (
                <button key={f} type="button" title={f === "Total" ? "Todas las fuentes" : NOMBRE_FUENTE[f]} onClick={() => setFuente(f)} className={`rounded-full border px-3 py-1 text-xs font-medium ${fuente === f ? ELEGIDO : ELEGIR}`}>
                  {f === "Total" ? "Todas" : f === "SECO" ? "Donante" : f}
                </button>
              ))}
            </div>
          </div>
        )}
        {!dos && elegidas.length > 1 && (
          <div className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
            Curvas
            <div className="flex gap-1">
              {(["sumadas", "separadas"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setModo(m)} className={`rounded-full border px-3 py-1 text-xs font-medium ${modo === m ? ELEGIDO : ELEGIR}`}>
                  {m === "sumadas" ? "Sumadas" : "Una por entidad"}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {!elegidas.length ? (
        <Panel>
          <p className="text-sm text-muted-foreground">Selecciona al menos una entidad para ver su avance.</p>
        </Panel>
      ) : (
        <>
          {dos && (
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-[13px] text-muted-foreground">
              Los dos mecanismos se muestran lado a lado y nunca se suman entre sí. Para ver montos en dólares y la composición por trimestre, elige un mecanismo en el filtro.
            </p>
          )}
          {perfil === "administracion" ? (
            <>
              {seccionFinanzas}
              {seccionCurvas}
            </>
          ) : (
            <>
              {seccionCurvas}
              {seccionFinanzas}
            </>
          )}
          {seccionDonde}
        </>
      )}
    </div>
  );
}
