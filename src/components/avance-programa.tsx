/**
 * DEMO-42 · Avance de ejecución del programa (Monitoreo y Administración).
 * Diseño tomado de la maqueta de avance de ejecución y adaptado a la identidad
 * unificada (src/lib/paleta.ts). Solo se usa el diseño de la maqueta.
 *
 * Datos:
 *   - v_avance_ejecucion, SOLO filas de nivel "actividad". La vista trae además
 *     las filas de producto y de resultado con los mismos montos sumados; la
 *     pantalla anterior sumaba los tres niveles y triplicaba cada cifra.
 *   - fn_inicio_programa_trimestre() para el avance físico y la curva por
 *     trimestre (la misma fuente del Inicio de programa).
 * Semántica: avance acumulado = ejecutado + comprometido; saldo = vigente −
 * avance acumulado. El % con semáforo es ejecutado ÷ vigente. Las dos
 * modalidades se muestran juntas en "Programa" y por separado debajo.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { montoUSD } from "@/lib/moneda";
import { COLOR_FUENTE, DATO, MARCA, SEMAFORO } from "@/lib/paleta";
import { colorAvance, UMBRALES_SEMAFORO } from "@/lib/semaforo";
import { AvanceEntidad } from "@/components/avance-entidad";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string) => any };

const FUENTES = ["SECO", "CM", "CNM"] as const;
type Fuente = (typeof FUENTES)[number];
const NOMBRE_FUENTE: Record<Fuente, string> = { SECO: "Donante", CM: "Contrapartida monetaria", CNM: "Contrapartida no monetaria" };
const CORTO_FUENTE: Record<Fuente, string> = { SECO: "Donante", CM: "Contrap. monetaria", CNM: "Contrap. no monetaria" };
const NOMBRE_MEC: Record<string, string> = { A: "Modalidad Institucional", B: "Modalidad Productiva" };
const PERIODO_CORTE = "2026-Q2";

const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const usd = (n: number) => montoUSD(n, 0);
const pctDe = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
const fmt = (p: number | null) => (p === null || !Number.isFinite(p) ? "—" : `${Math.round(p)} %`);
const semColor = (p: number | null) => {
  const s = colorAvance(p);
  return s === "verde" ? SEMAFORO.verde : s === "amarillo" ? SEMAFORO.ambar : s === "rojo" ? SEMAFORO.rojo : SEMAFORO.gris;
};

type FilaAvance = { entidad_id: string; fuente: string; vig: number; ejec: number; comp: number };
type FilaTrim = { entidad_id: string; fuente: string; periodo_trimestre: string; ppto_vigente_usd: number; ejecutado_acum_usd: number; pct_fisico: number | null };
type Entidad = { id: string; nombre: string; mecanismo: string; region: string | null };

type Monto = { vig: number; ejec: number; comp: number };
type Suma = Monto & { porFuente: Record<Fuente, Monto> };
const cero = (): Monto => ({ vig: 0, ejec: 0, comp: 0 });

function sumar(filas: FilaAvance[], ids: Set<string>): Suma {
  const r: Suma = { ...cero(), porFuente: { SECO: cero(), CM: cero(), CNM: cero() } };
  for (const f of filas) {
    if (!ids.has(f.entidad_id)) continue;
    r.vig += f.vig;
    r.ejec += f.ejec;
    r.comp += f.comp;
    const pf = r.porFuente[f.fuente as Fuente];
    if (pf) {
      pf.vig += f.vig;
      pf.ejec += f.ejec;
      pf.comp += f.comp;
    }
  }
  return r;
}

// ── Piezas visuales ─────────────────────────────────────────────────────────

const CHIP = "inline-flex min-h-9 items-center rounded-full border px-3.5 text-[13px] transition-colors";
const CHIP_ON = "border-primary bg-primary font-semibold text-primary-foreground";
const CHIP_OFF = "border-input bg-card text-foreground hover:bg-accent";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}>
      {children}
    </button>
  );
}

function Punto({ p }: { p: number | null }) {
  return <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: semColor(p) }} aria-hidden />;
}

function Pastilla({ t, p }: { t: string; p: number | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[13px]">
      {t} <b className="tabular-nums">{fmt(p)}</b>
      <Punto p={p} />
    </span>
  );
}

function Etiqueta({ children }: { children: ReactNode }) {
  return <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{children}</span>;
}

function Seccion({
  n,
  titulo,
  detalle,
  abierta,
  alternar,
  extra,
  children,
}: {
  n: number;
  titulo: string;
  detalle?: string;
  abierta: boolean;
  alternar: () => void;
  extra?: ReactNode;
  children: ReactNode;
}) {
  const id = `avance-sec-${n}`;
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card" aria-labelledby={id}>
      <div className="flex flex-wrap items-center justify-between gap-3 bg-muted px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground">{n}</span>
          <h2 id={id} className="text-lg font-semibold">
            {titulo}
          </h2>
          {detalle && <span className="text-[13px] text-muted-foreground">{detalle}</span>}
        </div>
        <div className="flex items-center gap-2">
          {extra}
          <button
            type="button"
            onClick={alternar}
            aria-expanded={abierta}
            aria-controls={`${id}-cuerpo`}
            className="min-h-9 rounded-md border border-input bg-card px-3.5 text-[13px] font-semibold hover:bg-accent"
          >
            {abierta ? "Agrupar" : "Desplegar"}
          </button>
        </div>
      </div>
      {abierta && (
        <div id={`${id}-cuerpo`} className="space-y-4 p-5">
          {children}
        </div>
      )}
    </section>
  );
}

/** Dona del resumen: ejecutado + comprometido sobre el planificado, y el
 *  avance acumulado como anillo exterior. */
function Dona({ s }: { s: Monto }) {
  const C = 2 * Math.PI * 70;
  const CE = 2 * Math.PI * 88;
  const pe = s.vig > 0 ? Math.min(1, s.ejec / s.vig) : 0;
  const pc = s.vig > 0 ? Math.min(1 - pe, s.comp / s.vig) : 0;
  return (
    <svg width="200" height="200" viewBox="0 0 200 200" role="img" aria-label={`Planificado ${usd(s.vig)}: ejecutado ${fmt(pe * 100)}, comprometido ${fmt(pc * 100)}`}>
      <circle cx="100" cy="100" r="70" fill="none" stroke={DATO.vacio} strokeWidth="22" />
      <circle cx="100" cy="100" r="70" fill="none" stroke={DATO.ejecutado} strokeWidth="22" strokeDasharray={`${pe * C} ${C}`} transform="rotate(-90 100 100)" />
      <circle cx="100" cy="100" r="70" fill="none" stroke={DATO.comprometido} strokeWidth="22" strokeDasharray={`${pc * C} ${C}`} strokeDashoffset={-pe * C} transform="rotate(-90 100 100)" />
      <circle cx="100" cy="100" r="88" fill="none" stroke={MARCA.petroleo} strokeWidth="4" strokeDasharray={`${(pe + pc) * CE} ${CE}`} transform="rotate(-90 100 100)" />
      <text x="100" y="88" textAnchor="middle" fontSize="11" fontWeight="600" fill="#475569">PLANIFICADO</text>
      <text x="100" y="108" textAnchor="middle" fontSize="15" fontWeight="700" fill="#0f172a">{usd(s.vig)}</text>
      <text x="100" y="125" textAnchor="middle" fontSize="11" fill="#475569">100 %</text>
    </svg>
  );
}

function DonaChica({ m, color }: { m: Monto; color: string }) {
  const C = 2 * Math.PI * 30;
  const pe = m.vig > 0 ? Math.min(1, m.ejec / m.vig) : 0;
  const pc = m.vig > 0 ? Math.min(1 - pe, m.comp / m.vig) : 0;
  return (
    <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden>
      <circle cx="36" cy="36" r="30" fill="none" stroke={DATO.vacio} strokeWidth="10" />
      <circle cx="36" cy="36" r="30" fill="none" stroke={color} strokeWidth="10" strokeDasharray={`${pe * C} ${C}`} transform="rotate(-90 36 36)" />
      <circle cx="36" cy="36" r="30" fill="none" stroke={DATO.comprometido} strokeWidth="10" strokeDasharray={`${pc * C} ${C}`} strokeDashoffset={-pe * C} transform="rotate(-90 36 36)" />
    </svg>
  );
}

function Resumen({ s }: { s: Suma }) {
  const acum = s.ejec + s.comp;
  const saldo = s.vig - acum;
  const fila = (marca: ReactNode, t: ReactNode, v: number, borde = true) => (
    <div className={`flex items-center gap-2.5 py-2.5 ${borde ? "border-b border-border" : ""}`}>
      {marca}
      <span className="flex-1">{t}</span>
      <b className="tabular-nums">{usd(v)}</b>
      <span className="w-12 text-right tabular-nums text-muted-foreground">{fmt(pctDe(v, s.vig))}</span>
    </div>
  );
  const cuadro = (c: string) => <i className="inline-block h-3 w-3 shrink-0 rounded-[3px]" style={{ background: c }} aria-hidden />;
  return (
    <>
      <div className="flex flex-wrap items-center gap-8 p-5">
        <Dona s={s} />
        <div className="min-w-[300px] flex-1 text-sm">
          {fila(cuadro(DATO.ejecutado), <b>Ejecutado</b>, s.ejec)}
          {fila(cuadro(DATO.comprometido), <b>Comprometido</b>, s.comp)}
          {fila(
            <i className="inline-block h-3 w-3 shrink-0 rounded-[3px] border-2" style={{ borderColor: MARCA.petroleo }} aria-hidden />,
            <>
              <b>Avance acumulado</b>
              <span className="block text-xs text-muted-foreground">ejecutado + comprometido (anillo exterior)</span>
            </>,
            acum,
          )}
          {fila(cuadro(DATO.vacio), <b>Saldo</b>, saldo, false)}
          <p className="pt-1.5 text-xs text-muted-foreground">
            Porcentajes sobre el planificado. Ejecutado + comprometido + saldo = planificado. El IGV no entra.
          </p>
        </div>
      </div>
      <div className="grid gap-4 px-5 pb-5 md:grid-cols-3">
        {FUENTES.map((f) => {
          const m = s.porFuente[f];
          const sinComp = f === "CNM";
          return (
            <div key={f} className="flex flex-col gap-2.5 rounded-xl border border-border p-4 text-[13px] tabular-nums">
              <div className="flex items-center gap-3">
                <DonaChica m={m} color={COLOR_FUENTE[f]!} />
                <div>
                  <div className="flex items-center gap-1.5 text-[15px] font-semibold">
                    <i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: COLOR_FUENTE[f] }} aria-hidden />
                    {CORTO_FUENTE[f]}
                  </div>
                  <div className="text-[22px] font-bold leading-tight">{fmt(pctDe(m.ejec, m.vig))}</div>
                  <div className="text-xs text-muted-foreground">ejecutado</div>
                </div>
              </div>
              <div className="flex justify-between"><span className="text-muted-foreground">Planificado</span><b>{usd(m.vig)}</b></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Ejecutado</span><b>{usd(m.ejec)}</b></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Comprometido</span><b>{sinComp ? "No aplica" : usd(m.comp)}</b></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Avance acumulado</span><b>{usd(m.ejec + m.comp)}</b></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Saldo</span><b>{usd(m.vig - m.ejec - m.comp)}</b></div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Tabla "cómo se compone por fuente" de un grupo de entidades. */
function TablaComposicion({ titulo, n, s, fisico }: { titulo: string; n: number; s: Suma; fisico: number | null }) {
  const conceptos: Array<{ t: string; v: (m: Monto) => number; base: "vig" | "total" }> = [
    { t: "Planificado", v: (m) => m.vig, base: "vig" },
    { t: "Ejecutado", v: (m) => m.ejec, base: "total" },
    { t: "Comprometido", v: (m) => m.comp, base: "total" },
    { t: "Avance acumulado", v: (m) => m.ejec + m.comp, base: "total" },
    { t: "Saldo", v: (m) => m.vig - m.ejec - m.comp, base: "total" },
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="flex flex-wrap items-center gap-2.5 bg-muted/60 px-4 py-3">
        <h3 className="text-[15px] font-semibold">{titulo}</h3>
        <span className="text-[13px] text-muted-foreground">{n === 1 ? "1 entidad" : `${n} entidades`}</span>
        <Pastilla t="Financiero" p={pctDe(s.ejec, s.vig)} />
        <Pastilla t="Físico" p={fisico} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm tabular-nums">
          <thead>
            <tr className="border-b border-input text-[11px] uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 text-left font-semibold">Concepto</th>
              <th scope="col" className="px-3 py-2.5 text-left font-semibold">Cómo se compone por fuente</th>
              <th scope="col" className="px-3 py-2.5 text-right font-semibold">Total</th>
              {FUENTES.map((f) => (
                <th key={f} scope="col" className="px-3 py-2.5 text-right font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: COLOR_FUENTE[f] }} aria-hidden />
                    {CORTO_FUENTE[f]}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {conceptos.map((c) => {
              const total = c.v(s);
              return (
                <tr key={c.t} className="border-b border-border last:border-b-0">
                  <th scope="row" className="px-4 py-3 text-left font-semibold">{c.t}</th>
                  <td className="w-[26%] px-3 py-3">
                    <div className="flex h-3.5 overflow-hidden rounded bg-muted" title={`${c.t}: ${usd(total)}`}>
                      {FUENTES.map((f) => {
                        const v = Math.max(0, c.v(s.porFuente[f]));
                        return <span key={f} style={{ width: `${s.vig > 0 ? (v / s.vig) * 100 : 0}%`, background: COLOR_FUENTE[f] }} />;
                      })}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <b>{usd(total)}</b>
                    <div className="text-xs text-muted-foreground">{c.base === "vig" ? "base del 100 %" : `${fmt(pctDe(total, s.vig))} del planificado`}</div>
                  </td>
                  {FUENTES.map((f) => {
                    const v = c.v(s.porFuente[f]);
                    const noAplica = f === "CNM" && c.t === "Comprometido";
                    return (
                      <td key={f} className="px-3 py-3 text-right">
                        {noAplica ? (
                          <span className="text-muted-foreground">No aplica</span>
                        ) : (
                          <>
                            {usd(v)}
                            <div className="text-xs text-muted-foreground">{fmt(pctDe(v, total))} del total</div>
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function etiquetaTrim(p: string) {
  const m = /^(\d{4})-Q([1-4])$/.exec(p);
  return m ? `T${m[2]}` : p;
}

// ── Pantalla ────────────────────────────────────────────────────────────────

export function AvancePrograma() {
  const qEnt = useQuery({
    queryKey: ["avance-programa-entidades"],
    queryFn: async () => {
      const { data, error } = await db.from("entidades").select("id, nombre, mecanismo, region").order("mecanismo").order("nombre");
      if (error) throw error;
      return (data ?? []) as Entidad[];
    },
  });
  const qAv = useQuery({
    queryKey: ["avance-programa-actividades"],
    queryFn: async () => {
      const { data, error } = await db
        .from("v_avance_ejecucion")
        .select("entidad_id, fuente, ppto_vigente_usd, ejecutado_usd, comprometido_usd")
        .eq("nivel", "actividad");
      if (error) throw error;
      return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        entidad_id: String(r.entidad_id ?? ""),
        fuente: String(r.fuente ?? ""),
        vig: num(r.ppto_vigente_usd),
        ejec: num(r.ejecutado_usd),
        comp: num(r.comprometido_usd),
      })) as FilaAvance[];
    },
  });
  const qTrim = useQuery({
    queryKey: ["avance-programa-trimestres"],
    queryFn: async () => {
      const { data, error } = await db.rpc("fn_inicio_programa_trimestre");
      if (error) throw error;
      return ((data ?? []) as Array<Record<string, unknown>>).map((f) => ({
        entidad_id: String(f.entidad_id),
        fuente: String(f.fuente),
        periodo_trimestre: String(f.periodo_trimestre),
        ppto_vigente_usd: num(f.ppto_vigente_usd),
        ejecutado_acum_usd: num(f.ejecutado_acum_usd),
        pct_fisico: f.pct_fisico === null || f.pct_fisico === undefined ? null : num(f.pct_fisico),
      })) as FilaTrim[];
    },
    staleTime: 5 * 60_000,
  });

  const entidades = useMemo(() => (qEnt.data ?? []).filter((e) => e.mecanismo === "A" || e.mecanismo === "B"), [qEnt.data]);
  const filas = qAv.data ?? [];
  const trim = qTrim.data ?? [];

  // Avance físico por entidad y trimestre (desde el corte de la carga histórica).
  const { periodos, fisico } = useMemo(() => {
    const periodos = [...new Set(trim.map((f) => f.periodo_trimestre))].filter((p) => p > PERIODO_CORTE && /^\d{4}-Q[1-4]$/.test(p)).sort();
    const fisico = new Map<string, Map<string, number | null>>();
    for (const f of trim) {
      let m = fisico.get(f.entidad_id);
      if (!m) fisico.set(f.entidad_id, (m = new Map()));
      if (!m.has(f.periodo_trimestre) || f.pct_fisico !== null) m.set(f.periodo_trimestre, f.pct_fisico);
    }
    return { periodos, fisico };
  }, [trim]);
  const ultimoFis = [...periodos].reverse().find((p) => [...fisico.values()].some((m) => m.get(p) != null)) ?? null;

  const vigEnt = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of filas) m.set(f.entidad_id, (m.get(f.entidad_id) ?? 0) + f.vig);
    return m;
  }, [filas]);

  /** Físico ponderado por presupuesto vigente, al periodo dado. */
  const fisicoDe = (ids: string[], p: string | null) => {
    if (!p) return null;
    let s = 0;
    let w = 0;
    for (const id of ids) {
      const v = fisico.get(id)?.get(p);
      if (v === null || v === undefined) continue;
      const peso = vigEnt.get(id) ?? 0;
      s += v * peso;
      w += peso;
    }
    return w > 0 ? s / w : null;
  };

  const [vista, setVista] = useState<"programa" | "A" | "B">("programa");
  const [mecSec1, setMecSec1] = useState<"todas" | "A" | "B">("todas");
  const [urgencia, setUrgencia] = useState<"todas" | "rojo" | "amarillo" | "verde">("todas");
  const [abierta, setAbierta] = useState<Record<number, boolean>>({ 1: true, 2: false, 3: false });
  const [entidadId, setEntidadId] = useState<string | null>(null);
  const detalleRef = useRef<HTMLDivElement>(null);
  const alternar = (n: number) => setAbierta((a) => ({ ...a, [n]: !a[n] }));

  const idsDe = (m: "programa" | "todas" | "A" | "B") =>
    entidades.filter((e) => m === "programa" || m === "todas" || e.mecanismo === m).map((e) => e.id);

  if (qEnt.isLoading || qAv.isLoading) {
    return <div className="rounded-xl border border-border p-10 text-center text-sm text-muted-foreground">Cargando el avance de ejecución…</div>;
  }
  if (qEnt.isError || qAv.isError) {
    return (
      <div className="rounded-xl border border-border p-10 text-center text-sm text-muted-foreground">
        No se pudo cargar el avance de ejecución.{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => { void qEnt.refetch(); void qAv.refetch(); }}>
          Reintentar
        </button>
      </div>
    );
  }

  const hoy = new Date().toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "");
  const sumaVista = sumar(filas, new Set(idsDe(vista)));
  const nA = entidades.filter((e) => e.mecanismo === "A").length;
  const nB = entidades.filter((e) => e.mecanismo === "B").length;

  // Sección 1: grupos a mostrar.
  const grupos: Array<{ titulo: string; ids: string[] }> = [];
  if (mecSec1 === "todas") grupos.push({ titulo: "Programa", ids: idsDe("todas") });
  for (const m of ["A", "B"] as const) if (mecSec1 === "todas" || mecSec1 === m) grupos.push({ titulo: NOMBRE_MEC[m]!, ids: idsDe(m) });

  // Sección 2: físico y financiero por trimestre, por modalidad.
  const datosTrim = (m: "A" | "B") => {
    const ids = new Set(idsDe(m));
    return periodos.map((p) => {
      let vig = 0;
      let ej = 0;
      const vistos = new Set<string>();
      for (const f of trim) {
        if (!ids.has(f.entidad_id) || f.periodo_trimestre !== p) continue;
        ej += f.ejecutado_acum_usd;
        const k = `${f.entidad_id}|${f.fuente}`;
        if (!vistos.has(k)) {
          vistos.add(k);
          vig += f.ppto_vigente_usd;
        }
      }
      const fin = vig > 0 ? Math.min(100, (ej / vig) * 100) : null;
      const fis = fisicoDe([...ids], p);
      return { p: etiquetaTrim(p), fisico: fis === null ? null : Math.round(fis), financiero: fin === null ? null : Math.round(fin) };
    });
  };

  // Sección 3: entidades, las más atrasadas primero.
  const filasEnt = entidades.map((e) => {
    const s = sumar(filas, new Set([e.id]));
    return { e, s, fin: pctDe(s.ejec, s.vig), fis: fisicoDe([e.id], ultimoFis) };
  });
  const color = colorAvance;
  const cuenta = (c: string) => filasEnt.filter((r) => color(r.fin) === c).length;
  const visibles = filasEnt
    .filter((r) => urgencia === "todas" || color(r.fin) === urgencia)
    .sort((a, b) => (a.fin ?? 999) - (b.fin ?? 999));

  const verAvance = (id: string) => {
    setEntidadId(id);
    requestAnimationFrame(() => detalleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Avance de ejecución</h1>
          <p className="text-sm text-muted-foreground">
            {entidades.length} entidades · acumulado al {hoy} · todas las fuentes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3.5 rounded-full border border-border px-3.5 py-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Punto p={0} />menos de {UMBRALES_SEMAFORO.amarillo} %</span>
          <span className="inline-flex items-center gap-1.5"><Punto p={UMBRALES_SEMAFORO.amarillo} />{UMBRALES_SEMAFORO.amarillo} a {UMBRALES_SEMAFORO.verde} %</span>
          <span className="inline-flex items-center gap-1.5"><Punto p={100} />más de {UMBRALES_SEMAFORO.verde} %</span>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-card" aria-labelledby="avance-resumen">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 id="avance-resumen" className="text-lg font-semibold">Resumen del presupuesto</h2>
            <span className="text-[13px] text-muted-foreground">
              {vista === "programa" ? "Programa · 2 modalidades" : NOMBRE_MEC[vista]}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Chip on={vista === "programa"} onClick={() => setVista("programa")}>Programa</Chip>
            <Chip on={vista === "A"} onClick={() => setVista("A")}>Mod. Institucional</Chip>
            <Chip on={vista === "B"} onClick={() => setVista("B")}>Mod. Productiva</Chip>
          </div>
        </div>
        <Resumen s={sumaVista} />
      </section>

      <Seccion n={1} titulo="Avance financiero por modalidad" detalle="acumulado a hoy" abierta={!!abierta[1]} alternar={() => alternar(1)}>
        <div className="flex flex-wrap items-center gap-2">
          <Etiqueta>Modalidad</Etiqueta>
          <Chip on={mecSec1 === "todas"} onClick={() => setMecSec1("todas")}>Todas ({entidades.length})</Chip>
          <Chip on={mecSec1 === "A"} onClick={() => setMecSec1("A")}>Institucional · {nA}</Chip>
          <Chip on={mecSec1 === "B"} onClick={() => setMecSec1("B")}>Productiva · {nB}</Chip>
        </div>
        <div className="rounded-lg bg-acompana-claro px-3.5 py-3 text-[13px] leading-relaxed text-acompana">
          <b>Cómo leer este cuadro.</b> Cada barra es un monto del presupuesto, a escala del planificado. Los colores muestran qué parte
          viene del Donante, de la contrapartida monetaria y de la no monetaria (aporte valorizado, sin comprometido).
        </div>
        {grupos.map((g) => (
          <TablaComposicion key={g.titulo} titulo={g.titulo} n={g.ids.length} s={sumar(filas, new Set(g.ids))} fisico={fisicoDe(g.ids, ultimoFis)} />
        ))}
      </Seccion>

      <Seccion
        n={2}
        titulo="Físico y financiero por trimestre"
        detalle="% acumulado al cierre de cada trimestre"
        abierta={!!abierta[2]}
        alternar={() => alternar(2)}
      >
        {qTrim.isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : periodos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay trimestres con avance después del corte del 30/06.</p>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              {(["A", "B"] as const).map((m) => (
                <div key={m} className="rounded-xl border border-border p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-[15px] font-semibold">{NOMBRE_MEC[m]}</h3>
                    <span className="flex gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: DATO.fisico }} />Físico</span>
                      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-3 rounded-sm" style={{ background: DATO.financiero }} />Financiero</span>
                    </span>
                  </div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={datosTrim(m)} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="p" tick={{ fontSize: 12, fill: "#475569" }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} unit=" %" />
                        <ReferenceLine y={UMBRALES_SEMAFORO.verde} stroke={SEMAFORO.verde} strokeDasharray="4 4" />
                        <ReferenceLine y={UMBRALES_SEMAFORO.amarillo} stroke={SEMAFORO.rojo} strokeDasharray="4 4" />
                        <Tooltip formatter={(v) => `${v} %`} />
                        <Bar dataKey="fisico" name="Físico" fill={DATO.fisico} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false}>
                          <LabelList dataKey="fisico" position="top" fontSize={11} formatter={(v: unknown) => (v == null ? "" : `${v} %`)} />
                        </Bar>
                        <Bar dataKey="financiero" name="Financiero" fill={DATO.financiero} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false}>
                          <LabelList dataKey="financiero" position="top" fontSize={11} formatter={(v: unknown) => (v == null ? "" : `${v} %`)} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              <b>Cómo leerlo.</b> Físico = avance de las actividades ponderado por presupuesto vigente, al cierre del trimestre.
              Financiero = ejecutado acumulado ÷ vigente, sumando todas las fuentes. Las líneas marcan {UMBRALES_SEMAFORO.amarillo} % y {UMBRALES_SEMAFORO.verde} %.
            </p>
          </>
        )}
      </Seccion>

      <Seccion
        n={3}
        titulo="Entidades"
        detalle="las más atrasadas primero · el botón abre su avance de ejecución"
        abierta={!!abierta[3]}
        alternar={() => alternar(3)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Etiqueta>Urgencia</Etiqueta>
          <Chip on={urgencia === "todas"} onClick={() => setUrgencia("todas")}>Todas ({filasEnt.length})</Chip>
          <Chip on={urgencia === "rojo"} onClick={() => setUrgencia("rojo")}><Punto p={0} /><span className="ml-1.5">En rojo ({cuenta("rojo")})</span></Chip>
          <Chip on={urgencia === "amarillo"} onClick={() => setUrgencia("amarillo")}><Punto p={UMBRALES_SEMAFORO.amarillo} /><span className="ml-1.5">En ámbar ({cuenta("amarillo")})</span></Chip>
          <Chip on={urgencia === "verde"} onClick={() => setUrgencia("verde")}><Punto p={100} /><span className="ml-1.5">En verde ({cuenta("verde")})</span></Chip>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[900px] text-sm tabular-nums">
            <thead>
              <tr className="border-b border-input text-[11px] uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="px-4 py-2.5 text-left font-semibold">Entidad</th>
                <th scope="col" className="bg-muted/60 px-3 py-2.5 text-right font-semibold">% avance físico</th>
                <th scope="col" className="bg-acompana-claro px-3 py-2.5 text-right font-semibold">Vigente</th>
                <th scope="col" className="bg-acompana-claro px-3 py-2.5 text-right font-semibold">Ejecutado</th>
                <th scope="col" className="bg-acompana-claro px-3 py-2.5 text-right font-semibold">% ejecutado</th>
                <th scope="col" className="bg-acompana-claro px-3 py-2.5 text-right font-semibold">Comprometido</th>
                <th scope="col" className="bg-acompana-claro px-3 py-2.5 text-right font-semibold">Saldo</th>
                <th scope="col" className="px-3 py-2.5"><span className="sr-only">Acción</span></th>
              </tr>
            </thead>
            <tbody>
              {visibles.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">No hay entidades en este grupo.</td></tr>
              )}
              {visibles.map(({ e, s, fin, fis }) => (
                <tr key={e.id} className={`border-b border-border last:border-b-0 ${entidadId === e.id ? "bg-marca-claro" : ""}`}>
                  <th scope="row" className="px-4 py-3 text-left font-semibold">
                    {e.nombre}
                    <span className="block text-xs font-normal text-muted-foreground">{NOMBRE_MEC[e.mecanismo]}{e.region ? ` · ${e.region}` : ""}</span>
                  </th>
                  <td className="bg-muted/40 px-3 py-3 text-right"><span className="inline-flex items-center gap-1.5"><b>{fmt(fis)}</b><Punto p={fis} /></span></td>
                  <td className="bg-acompana-claro/50 px-3 py-3 text-right">{usd(s.vig)}</td>
                  <td className="bg-acompana-claro/50 px-3 py-3 text-right">{usd(s.ejec)}</td>
                  <td className="bg-acompana-claro/50 px-3 py-3 text-right"><span className="inline-flex items-center gap-1.5"><b>{fmt(fin)}</b><Punto p={fin} /></span></td>
                  <td className="bg-acompana-claro/50 px-3 py-3 text-right">{usd(s.comp)}</td>
                  <td className="bg-acompana-claro/50 px-3 py-3 text-right">{usd(s.vig - s.ejec - s.comp)}</td>
                  <td className="px-3 py-3 text-right">
                    <button type="button" onClick={() => verAvance(e.id)} className="min-h-9 whitespace-nowrap rounded-md border border-input bg-card px-3 text-[13px] font-semibold text-primary hover:bg-accent">
                      Ver avance →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          <b>Cómo leerlo.</b> % ejecutado = ejecutado ÷ vigente (define el semáforo). Saldo = vigente − ejecutado − comprometido.
          El avance físico es el del último trimestre con dato{ultimoFis ? ` (${etiquetaTrim(ultimoFis)})` : ""}.
        </p>
      </Seccion>

      <div ref={detalleRef} className="scroll-mt-20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Detalle por entidad</h2>
          <label className="flex items-center gap-2 text-sm">
            <Etiqueta>Entidad</Etiqueta>
            <select
              value={entidadId ?? ""}
              onChange={(ev) => setEntidadId(ev.target.value || null)}
              className="min-h-9 rounded-md border border-input bg-card px-2 text-sm"
            >
              <option value="">Elige una entidad</option>
              {entidades.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>
        {entidadId ? (
          <AvanceEntidad entidadId={entidadId} />
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
            Elige una entidad o usa «Ver avance» en la tabla de entidades para abrir su desglose por resultado, producto y actividad.
          </div>
        )}
      </div>
    </div>
  );
}
