import { montoUSD } from "@/lib/moneda";
import { colorAvanceRatio } from "@/lib/semaforo";
import { LeyendaSemaforo } from "@/components/leyenda-semaforo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Search, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";
import { fetchAllEntidades } from "@/lib/mel-shared";
import { fetchAvanceFisicoEntidadTrimestre, pctFisicoDe, hayAvanceFisico, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { fmtPct } from "@/lib/utils";
import { semaforoDesdePct, promedioPct, SEMAFORO_TEXT, SEMAFORO_LABEL } from "@/lib/semaforo";

export const Route = createFileRoute("/_authenticated/dashboard/direccion/")({
  component: PanelDireccion,
  head: () => ({ meta: [{ title: "Panel de dirección · Monitoreo demo" }] }),
});

const COLOR_EJEC = "#4F9D69";
const COLOR_COMP = "#E0A100";
const COLOR_SALDO = "#3B82C4";

type MecFilter = "Todos" | "A" | "B";
type FuenteSel = "Todas" | "SECO" | "CM" | "CNM";
type Sem = "verde" | "amarillo" | "rojo" | "sin_ppto";

type PanoramaRow = {
  entidad_id: string;
  entidad: string;
  mecanismo: "A" | "B";
  is_demo: boolean;
  fuente: string;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
};

type AlertaRow = {
  id: string;
  entidad_id: string | null;
  tipo: string;
  severidad: "critica" | "alta" | "media" | "baja" | string;
  mecanismo: "A" | "B" | null;
  titulo: string;
  estado: string;
  fecha_generada: string | null;
  is_demo: boolean;
};

type SegmentoDona = { key: string; name: string; value: number; color: string; desc: string };

function fmtUSD(n: number | null | undefined) {
  return montoUSD(n, 0);
}
function fmtPctNum(n: number, total: number): string {
  if (total <= 0) return "—";
  return `${((n / total) * 100).toFixed(1)}%`;
}
function calcSem(ejec: number, ppto: number): Sem {
  if (ppto <= 0) return "sin_ppto";
  // DEMO-47 · Un solo semáforo (lib/semaforo), antes 90/60 propio.
  return colorAvanceRatio(ejec / ppto) ?? "sin_ppto";
}
const SEM_PILL: Record<Sem, string> = {
  verde: "pill-green",
  amarillo: "pill-amber",
  rojo: "pill-red",
  sin_ppto: "pill-gray",
};
const SEM_LABEL: Record<Sem, string> = {
  verde: "En meta",
  amarillo: "Atención",
  rojo: "Riesgo",
  sin_ppto: "Sin ppto",
};

function PanelDireccion() {
  const [mec, setMec] = useState<MecFilter>("Todos");
  const [fuente, setFuente] = useState<FuenteSel>("Todas");
  const [q, setQ] = useState("");
  const [segmentoActivo, setSegmentoActivo] = useState<SegmentoDona | null>(null);

  const { data: panorama = [] } = useQuery<PanoramaRow[]>({
    queryKey: ["dg-panorama"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_panorama_direccion" as never).select("*");
      if (error) throw error;
      return ((data ?? []) as unknown as PanoramaRow[]).filter((r) => !r.is_demo);
    },
  });

  // Último movimiento registrado por entidad (v_fichas_inicio.ultimo_movimiento).
  // Se agrega en cliente respetando el filtro de mecanismo activo.
  const { data: ultimosMovs = [] } = useQuery<{ entidad_id: string; ultimo_movimiento: string | null }[]>({
    queryKey: ["dg-ultimo-movimiento"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_fichas_inicio" as never)
        .select("entidad_id, ultimo_movimiento");
      if (error) throw error;
      return (data ?? []) as unknown as { entidad_id: string; ultimo_movimiento: string | null }[];
    },
  });

  const { data: alertas = [] } = useQuery<AlertaRow[]>({
    queryKey: ["dg-alertas-activas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alertas")
        .select("id, entidad_id, tipo, severidad, mecanismo, titulo, estado, fecha_generada, is_demo")
        .in("estado", ["activa", "en_seguimiento"])
        .eq("is_demo", false);
      if (error) throw error;
      return (data ?? []) as unknown as AlertaRow[];
    },
  });

  // ZOOM-23: línea de tiempo técnico/físico por mecanismo. F1B-03: cada trimestre
  // es el promedio, por mecanismo, del pct_fisico acumulado al cierre de ese
  // trimestre de las entidades con fila en v_avance_fisico_entidad_trimestre
  // (tope 100 en BD). El financiero por periodo está ⛔ BD-2. Trimestres del año
  // en curso — el calendario real de fase llega con BD-1.
  const tlYear = new Date().getFullYear();
  const tlPeriods = useMemo(() => [1, 2, 3, 4].map((n) => `${tlYear}-Q${n}`), [tlYear]);
  const tlCurrentQ = Math.floor(new Date().getMonth() / 3) + 1;

  const { data: tlData } = useQuery({
    queryKey: ["dg-timeline-tec", tlYear],
    queryFn: async () => {
      const ents = await fetchAllEntidades();
      const entMec: Record<string, "A" | "B" | null> = {};
      ents.forEach((e) => { entMec[e.id] = (e.mecanismo as "A" | "B" | null) ?? null; });
      const rows = await fetchAvanceFisicoEntidadTrimestre(ents.map((e) => e.id), tlPeriods);
      return { rows, entMec };
    },
  });

  const timeline = useMemo(() => {
    return tlPeriods.map((p, i) => {
      const calc = (m: "A" | "B") => {
        const filas = (tlData?.rows ?? []).filter(
          (r) => r.periodo_trimestre === p && tlData!.entMec[r.entidad_id] === m,
        );
        const pc = promedioPct(filas.map(pctFisicoDe));
        return { pct: pc, sem: semaforoDesdePct(pc, { hayAvance: filas.some(hayAvanceFisico) }) };
      };
      return { periodo: p, label: `T${i + 1}`, esActual: i + 1 === tlCurrentQ, A: calc("A"), B: calc("B") };
    });
  }, [tlData, tlPeriods, tlCurrentQ]);

  const { data: pendNoObj = 0 } = useQuery<number>({
    queryKey: ["dg-noobjecion-pend"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_paso_pendiente" as never)
        .select("paso_id")
        .eq("mecanismo", "A")
        .eq("perfil_requerido", "direccion_general");
      if (error) throw error;
      return (data ?? []).length;
    },
  });

  // Filtro por mecanismo aplicado a todo
  const rowsMec = useMemo(
    () => (mec === "Todos" ? panorama : panorama.filter((r) => r.mecanismo === mec)),
    [panorama, mec],
  );

  // KPIs
  const pptoTotal = rowsMec.reduce((s, r) => s + Number(r.ppto_vigente_usd ?? 0), 0);
  const ejecTotal = rowsMec.reduce((s, r) => s + Number(r.ejecutado_usd ?? 0), 0);
  const pctGlobal = pptoTotal > 0 ? (ejecTotal / pptoTotal) * 100 : 0;
  const entidadesEnAlerta = new Set(
    alertas
      .filter((a) => a.tipo !== "desfase_tecnico_financiero")
      .filter((a) => (mec === "Todos" ? true : a.mecanismo === mec))
      .map((a) => a.entidad_id)
      .filter(Boolean),
  ).size;

  // Dona: agregada por fuente
  const fuentesPresentes = useMemo(() => {
    const orden = ["SECO", "CM", "CNM"];
    const set = new Set(rowsMec.map((r) => (r.fuente ?? "").toUpperCase()).filter(Boolean));
    return orden.filter((f) => set.has(f));
  }, [rowsMec]);

  const opcionesFuente: FuenteSel[] = useMemo(() => {
    if (fuentesPresentes.length <= 1) return (fuentesPresentes as FuenteSel[]);
    return ["Todas", ...(fuentesPresentes as FuenteSel[])];
  }, [fuentesPresentes]);

  // Auto-corregir fuente si no aplica
  useMemo(() => {
    if (opcionesFuente.length > 0 && !opcionesFuente.includes(fuente)) {
      setFuente(opcionesFuente[0]);
    }
  }, [opcionesFuente, fuente]);

  const rowsDona = useMemo(() => {
    if (fuente === "Todas") return rowsMec;
    return rowsMec.filter((r) => (r.fuente ?? "").toUpperCase() === fuente);
  }, [rowsMec, fuente]);
  const donaPpto = rowsDona.reduce((s, r) => s + Number(r.ppto_vigente_usd ?? 0), 0);
  const donaEjec = rowsDona.reduce((s, r) => s + Number(r.ejecutado_usd ?? 0), 0);
  const donaComp = rowsDona.reduce((s, r) => s + Number(r.comprometido_usd ?? 0), 0);
  const donaSaldo = Math.max(0, rowsDona.reduce((s, r) => s + Number(r.saldo_usd ?? 0), 0));

  const saldoNombre =
    fuente === "SECO" ? "Saldo disponible" : fuente === "CM" || fuente === "CNM" ? "Por aportar / ejecutar" : "Saldo por ejecutar";

  const segmentos = useMemo(() => {
    const arr: SegmentoDona[] = [];
    arr.push({ key: "ejec", name: "Ejecutado", value: donaEjec, color: COLOR_EJEC, desc: "Ya gastado y rendido con comprobantes." });
    if (donaComp > 0)
      arr.push({ key: "comp", name: "Comprometido", value: donaComp, color: COLOR_COMP, desc: "Reservado en contratos firmados, todavía sin ejecutar." });
    arr.push({
      key: "saldo",
      name: saldoNombre,
      value: donaSaldo,
      color: COLOR_SALDO,
      desc:
        fuente === "CM" || fuente === "CNM"
          ? "Aporte de contrapartida del socio aún no materializado."
          : "Libre = vigente − ejecutado − comprometido.",
    });
    return arr;
  }, [donaEjec, donaComp, donaSaldo, saldoNombre, fuente]);

  // Barras por mecanismo (sin afectarse por filtro de mecanismo — siempre muestra ambos)
  const porMec = useMemo(() => {
    const calc = (m: "A" | "B") => {
      const rs = panorama.filter((r) => r.mecanismo === m);
      const p = rs.reduce((s, r) => s + Number(r.ppto_vigente_usd ?? 0), 0);
      const e = rs.reduce((s, r) => s + Number(r.ejecutado_usd ?? 0), 0);
      return { ppto: p, ejec: e, pct: p > 0 ? (e / p) * 100 : 0 };
    };
    return { A: calc("A"), B: calc("B") };
  }, [panorama]);

  // Tabla de entidades (agrega fuentes)
  const tabla = useMemo(() => {
    const map = new Map<string, { entidad_id: string; entidad: string; mecanismo: "A" | "B"; ppto: number; ejec: number }>();
    for (const r of rowsMec) {
      const cur = map.get(r.entidad_id) ?? {
        entidad_id: r.entidad_id,
        entidad: r.entidad,
        mecanismo: r.mecanismo,
        ppto: 0,
        ejec: 0,
      };
      cur.ppto += Number(r.ppto_vigente_usd ?? 0);
      cur.ejec += Number(r.ejecutado_usd ?? 0);
      map.set(r.entidad_id, cur);
    }
    const arr = Array.from(map.values()).map((e) => ({
      ...e,
      pct: e.ppto > 0 ? (e.ejec / e.ppto) * 100 : 0,
      sem: calcSem(e.ejec, e.ppto),
    }));
    const ql = q.trim().toLowerCase();
    return (ql ? arr.filter((e) => e.entidad.toLowerCase().includes(ql)) : arr).sort((a, b) =>
      a.entidad.localeCompare(b.entidad),
    );
  }, [rowsMec, q]);

  // Top alertas
  const sevOrder: Record<string, number> = { critica: 0, alta: 1, media: 2, baja: 3 };
  const topAlertas = useMemo(() => {
    const filtradas = alertas
      .filter((a) => a.tipo !== "desfase_tecnico_financiero")
      .filter((a) => (mec === "Todos" ? true : a.mecanismo === mec));
    const sorted = [...filtradas].sort((a, b) => (sevOrder[a.severidad] ?? 9) - (sevOrder[b.severidad] ?? 9));
    const nameById = new Map(panorama.map((r) => [r.entidad_id, r.entidad]));
    return sorted.slice(0, 6).map((a) => ({ ...a, entidad: a.entidad_id ? nameById.get(a.entidad_id) ?? "—" : "—" }));
  }, [alertas, mec, panorama]);

  const sevColor = (s: string) =>
    s === "critica" ? "#a32d2d" : s === "alta" ? "#ba7517" : s === "media" ? "#185fa5" : "#888780";

  // Última fecha de movimiento agregada al ámbito visible (según filtro `mec`).
  const ultimoMovimientoLabel = useMemo(() => {
    const entIdsAmbito = new Set(rowsMec.map((r) => r.entidad_id));
    const fechas = ultimosMovs
      .filter((u) => entIdsAmbito.has(u.entidad_id) && u.ultimo_movimiento)
      .map((u) => u.ultimo_movimiento as string);
    if (fechas.length === 0) return null;
    const maxIso = fechas.reduce((a, b) => (a > b ? a : b));
    const [y, m, d] = maxIso.split("-");
    if (!y || !m || !d) return null;
    return `${d}/${m}/${y}`;
  }, [rowsMec, ultimosMovs]);

  return (
    <>
      <div className="mb-[18px] flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="dg-page-title">Panel de dirección</div>
          <div className="dg-page-sub">
            Cockpit del programa · {panorama.length > 0 ? `${new Set(panorama.map((r) => r.entidad_id)).size} entidades` : "—"} ·
            Mecanismos A y B · cifras en dólares (USD)
            {ultimoMovimientoLabel ? ` · Último movimiento registrado: ${ultimoMovimientoLabel}` : ""}
          </div>
          <LeyendaSemaforo className="mt-1.5" />
        </div>
        <div className="dg-seg">
          {(["Todos", "A", "B"] as MecFilter[]).map((m) => (
            <button key={m} className={mec === m ? "active" : ""} onClick={() => setMec(m)}>
              {m === "Todos" ? "Todos" : `Mec. ${m}`}
            </button>
          ))}
        </div>
      </div>

      {/* KPIs */}
      <div className="dg-kpi-grid">
        <div className="dg-kpi">
          <div className="dg-kpi-bar navy" />
          {/* ZOOM-19: definición provisional (P6, por validar con Administración/Administración). */}
          <div
            className="dg-kpi-label"
            title="Vigente = presupuesto planificado con las reasignaciones ya aprobadas. Cifra acumulada del total de la fase (sin corte por trimestre o año)."
          >
            Presupuesto vigente del programa ⓘ
          </div>
          <div className="dg-kpi-value mono">{fmtUSD(pptoTotal)}</div>
          <div className="dg-kpi-meta"><span>{mec === "Todos" ? "Mec. A + B" : `Mec. ${mec}`} · todas las fuentes · total de la fase</span></div>
        </div>
        <div className="dg-kpi">
          <div className="dg-kpi-bar" />
          <div className="dg-kpi-label">Ejecutado global</div>
          <div className="dg-kpi-value">
            {pctGlobal.toFixed(1)}<span className="text-base font-normal">%</span>
          </div>
          <div className="dg-kpi-meta"><span className="mono">{fmtUSD(ejecTotal)}</span> de {fmtUSD(pptoTotal)}</div>
          <div className="mt-2 dg-progress"><div className="dg-fill-green" style={{ width: `${Math.min(100, pctGlobal)}%` }} /></div>
        </div>
        <Link to="/dashboard/direccion/alertas" className="dg-kpi block">
          <div className="dg-kpi-bar red" />
          <div className="dg-kpi-label">Entidades en alerta</div>
          <div className="dg-kpi-value" style={{ color: entidadesEnAlerta > 0 ? "#a32d2d" : undefined }}>{entidadesEnAlerta}</div>
          <div className="dg-kpi-meta"><span className="dot dot-red" /><span>{alertas.filter((a) => a.tipo !== "desfase_tecnico_financiero").length} alertas activas</span></div>
        </Link>
        {/* Lleva a la bandeja de reasignaciones compartida (donde DG da su no objeción). */}
        <Link to="/dashboard/aprobacion/reasignaciones" className="dg-kpi block">
          <div className="dg-kpi-bar amber" />
          <div className="dg-kpi-label">Pendiente de no objeción</div>
          <div className="dg-kpi-value" style={{ color: pendNoObj > 0 ? "#ba7517" : undefined }}>{pendNoObj}</div>
          <div className="dg-kpi-meta"><span>Reasignaciones Mec. A</span></div>
        </Link>
      </div>

      {/* Dona + Barras por mecanismo */}
      <div className="dg-grid-2">
        <div className="dg-section">
          <div className="dg-section-head"><div className="dg-section-title">¿Cómo se compone el presupuesto?</div></div>
          <div className="dg-panel"><div className="dg-panel-body">
            {opcionesFuente.length > 0 && (
              <div className="mb-4 flex flex-wrap gap-1.5">
                {opcionesFuente.map((op) => {
                  const activo = op === fuente;
                  const dis = opcionesFuente.length === 1;
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => !dis && setFuente(op)}
                      disabled={dis}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        activo ? "border-[#134e4a] bg-[#134e4a] text-white" : "border-[#e0dfd8] bg-white text-[#5f5e5a] hover:bg-[#f5f5f2]"
                      } ${dis ? "cursor-default opacity-80" : ""}`}
                    >
                      {op}
                    </button>
                  );
                })}
              </div>
            )}
            {donaPpto <= 0 ? (
              <div className="rounded-md border border-dashed border-[#e0dfd8] bg-[#f5f5f2]/40 px-4 py-8 text-center text-sm text-[#5f5e5a]">
                Sin presupuesto en esta fuente.
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-[200px_1fr] md:items-center">
                <div className="relative mx-auto h-[200px] w-[200px] md:mx-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart onMouseLeave={() => setSegmentoActivo(null)}>
                        <Pie
                          data={segmentos}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={62}
                          outerRadius={92}
                          paddingAngle={1}
                          stroke="none"
                          isAnimationActive={false}
                          onMouseEnter={(_entry: unknown, index: number) => setSegmentoActivo(segmentos[index] ?? null)}
                        >
                          {segmentos.map((s) => (
                            <Cell key={s.key} fill={s.color} opacity={!segmentoActivo || segmentoActivo.key === s.key ? 1 : 0.55} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[10px] uppercase tracking-wider text-[#a09f9a]">Ppto vigente (USD)</span>
                    <span className="mt-0.5 text-lg font-semibold tabular-nums">{fmtUSD(donaPpto)}</span>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {segmentoActivo && (
                    <div className="mb-3 w-full rounded-md border border-[#e0dfd8] bg-white px-3 py-2 text-xs shadow-sm">
                      <div className="flex items-center gap-2">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: segmentoActivo.color }} />
                        <span className="font-medium">{segmentoActivo.name}</span>
                      </div>
                      <div className="mt-1 tabular-nums">{fmtUSD(segmentoActivo.value)} · {fmtPctNum(segmentoActivo.value, donaPpto)}</div>
                      <div className="mt-1 text-[#5f5e5a]">{segmentoActivo.desc}</div>
                    </div>
                  )}
                  {segmentos.map((s) => (
                    <div key={s.key} className="flex items-start gap-2.5">
                      <span className="mt-1.5 inline-block h-3 w-3 shrink-0 rounded-sm" style={{ background: s.color }} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="text-[13px] font-medium">{s.name}</span>
                          <span className="text-[13px] tabular-nums">{fmtUSD(s.value)}</span>
                          <span className="text-[11px] text-[#5f5e5a]">({fmtPctNum(s.value, donaPpto)})</span>
                        </div>
                        <div className="text-[11px] text-[#5f5e5a]">{s.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div></div>
        </div>

        <div className="dg-section">
          <div className="dg-section-head"><div><div className="dg-section-title">Avance financiero por mecanismo</div><div className="text-[10px] text-[#a09f9a] mt-0.5">Ejecución acumulada del programa · el corte por periodo todavía no está disponible</div></div></div>
          <div className="dg-panel"><div className="dg-panel-body">
            {(["A", "B"] as const).map((m) => {
              const d = porMec[m];
              const sem = calcSem(d.ejec, d.ppto);
              const fill = sem === "verde" ? "dg-fill-green" : sem === "amarillo" ? "dg-fill-amber" : sem === "rojo" ? "dg-fill-red" : "dg-fill-blue";
              return (
                <div key={m} className="mb-4 last:mb-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[12px] font-medium">Mecanismo {m}</span>
                    <span className="text-[12px] tabular-nums">{d.pct.toFixed(1)}%</span>
                  </div>
                  <div className="dg-progress"><div className={fill} style={{ width: `${Math.min(100, d.pct)}%` }} /></div>
                  <div className="text-[10px] text-[#a09f9a] mt-1 tabular-nums">{fmtUSD(d.ejec)} de {fmtUSD(d.ppto)}</div>
                </div>
              );
            })}
          </div></div>
        </div>
      </div>

      <div className="dg-section">
        <div className="dg-section-head"><div>
          <div className="dg-section-title">Avance técnico/físico por mecanismo · línea de tiempo</div>
          <div className="text-[10px] text-[#a09f9a] mt-0.5">Trimestres {tlYear} · promedio entre entidades del % físico acumulado al cierre de cada trimestre · {NOTA_ACUMULADO_FISICO}</div>
        </div></div>
        <div className="dg-panel"><div className="dg-panel-body">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {timeline.map((t) => (
              <div key={t.periodo} className={`rounded-md border p-2.5 ${t.esActual ? "border-[#134e4a] bg-[#f5f7fb]" : "border-[#e0dfd8]"}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12px] font-medium">{t.label} {tlYear}</span>
                  {t.esActual && <span className="pill pill-blue text-[9px]">actual</span>}
                </div>
                {(["A", "B"] as const).map((m) => {
                  const d = t[m];
                  const fill = d.sem === "verde" ? "dg-fill-green" : d.sem === "amarillo" ? "dg-fill-amber" : d.sem === "rojo" ? "dg-fill-red" : "dg-fill-blue";
                  return (
                    <div key={m} className="mb-1.5 last:mb-0">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#5f5e5a]">Mec {m}</span>
                        <span className={`tabular-nums ${SEMAFORO_TEXT[d.sem]}`}>{d.pct != null ? fmtPct(d.pct) : SEMAFORO_LABEL[d.sem]}</span>
                      </div>
                      <div className="dg-progress mt-0.5"><div className={fill} style={{ width: `${d.pct != null ? Math.min(100, d.pct) : 0}%` }} /></div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div></div>
      </div>

      {/* Tabla de entidades */}
      <div className="dg-section">
        <div className="dg-section-head">
          <div className="dg-section-title">Entidades del programa</div>
          <div className="relative w-full max-w-[260px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a09f9a]" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar entidad…"
              className="w-full rounded-md border border-[#e0dfd8] bg-white py-1.5 pl-8 pr-2 text-xs text-[#1a1a18] outline-none focus:border-[#134e4a]"
            />
          </div>
        </div>
        <div className="dg-panel">
          <table className="dg-tbl">
            <thead>
              <tr>
                <th>Entidad</th>
                <th>Mec.</th>
                <th style={{ textAlign: "right" }}>Ppto vigente (USD)</th>
                <th style={{ textAlign: "right" }}>% ejec</th>
                <th>Semáforo</th>
                <th style={{ textAlign: "right" }}></th>
              </tr>
            </thead>
            <tbody>
              {tabla.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: "center", color: "#a09f9a" }}>Sin entidades para mostrar.</td></tr>
              )}
              {tabla.map((e) => (
                <tr key={e.entidad_id}>
                  <td><span className="font-medium">{e.entidad}</span></td>
                  <td><span className={`pill ${e.mecanismo === "A" ? "pill-blue" : "pill-green"}`}>Mec. {e.mecanismo}</span></td>
                  <td className="mono" style={{ textAlign: "right" }}>{fmtUSD(e.ppto)}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{e.ppto > 0 ? `${e.pct.toFixed(1)}%` : "—"}</td>
                  <td><span className={`pill ${SEM_PILL[e.sem]}`}>{SEM_LABEL[e.sem]}</span></td>
                  <td style={{ textAlign: "right" }}>
                    <Link
                      to="/dashboard/direccion/entidad/$entidadId"
                      params={{ entidadId: e.entidad_id }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#185fa5] hover:underline"
                    >
                      entrar <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Requiere atención */}
      <div className="dg-section">
        <div className="dg-section-head">
          <div className="dg-section-title">Requiere atención</div>
          <Link to="/dashboard/direccion/alertas" className="dg-section-link">ver todas →</Link>
        </div>
        <div className="dg-panel">
          {topAlertas.length === 0 ? (
            <div className="dg-panel-body text-center text-[12px] text-[#a09f9a]">Sin alertas activas.</div>
          ) : (
            topAlertas.map((a) => (
              /* ZOOM-22: cada ítem navega al centro de alertas DG prefiltrado a su
                 entidad y tipo — ahí está el detalle completo (descripción, actividad
                 de origen y acceso a la entidad). */
              <Link
                key={a.id}
                to="/dashboard/direccion/alertas"
                search={{ ...(a.entidad_id ? { entidad: a.entidad_id } : {}), tipo: a.tipo }}
                className="dg-alert-item"
                style={{ textDecoration: "none", color: "inherit" }}
                title="Ver origen de la alerta"
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full mt-1.5 shrink-0"
                  style={{ background: sevColor(a.severidad) }}
                  title={a.severidad}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{a.titulo}</div>
                  <div className="text-[11px] text-[#5f5e5a] mt-0.5">
                    {a.entidad}{a.mecanismo ? ` · Mec. ${a.mecanismo}` : ""} · <span style={{ textTransform: "capitalize" }}>{a.severidad}</span>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 mt-1.5 shrink-0 text-[#a09f9a]" />
              </Link>
            ))
          )}
        </div>
      </div>
    </>
  );
}