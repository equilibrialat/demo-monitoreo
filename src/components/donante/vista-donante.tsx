/**
 * DEMO-45 · DEMO-47 · Vista del Donante con hilo conductor.
 *
 * Pensada para alguien externo que entra por primera vez. Responde, en orden,
 * cuatro preguntas: cómo va tu aporte, a qué contribuye cada entidad (entidad →
 * modalidad → resultado → objetivo), cómo van las metas del programa y qué
 * riesgos hay. DEMO-47 (revisión con el criterio de Ícaro): menos texto, cifras
 * grandes y barras en lugar de párrafos, el camino de cada entidad cambia al
 * elegirla, encabezado fijo en las metas y un solo semáforo (lib/semaforo).
 *
 * Solo muestra lo que Monitoreo validó (no objeción) y consolidó como visible
 * para el Donante. Fuentes, todas de solo lectura para el perfil Donante:
 *  - fn_donante_hilo()         reportes por entidad e indicador con su estado (script 28)
 *  - fn_donante_indicadores()  meta, validado y en revisión por indicador (script 28)
 *  - fn_donante_actividades()  metas de actividades de cada entidad (script 29)
 *  - v_seco_entidad / v_seco_financiero  presupuesto, pagado y avance del aporte del Donante
 *  - v_seco_contenido          riesgos ('riesgo:N'), JSON publicado
 * Semántica: avance = pagado + comprometido; el semáforo financiero mide pagado ÷ vigente.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { CheckCircle2, FileSignature, Gauge } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ML_IMPACTO_TEXTO, ML_RESULTADOS } from "@/lib/indicadores-ml";
import { MARCA, SEMAFORO } from "@/lib/paleta";
import { colorAvance, UMBRALES_SEMAFORO } from "@/lib/semaforo";
import { cn } from "@/lib/utils";

type HiloRow = {
  entidad_id: string;
  entidad: string;
  mecanismo: "A" | "B";
  region: string | null;
  cadena_valor: string | null;
  indicador_codigo: string;
  denominacion: string;
  tipo_periodo: string;
  numero_periodo: number | null;
  valor: number | null;
  estado: string;
};
type IndRow = {
  codigo: string;
  nivel: "impacto" | "resultado" | "producto";
  denominacion: string;
  unidad_medida: string | null;
  meta: number | null;
  validado: number | null;
  por_validar: number | null;
  analisis: string | null;
  aportantes: string | null;
};
type ActRow = {
  entidad_id: string;
  resultado: string;
  producto: string;
  actividad: string;
  descripcion: string;
  unidad_medida: string | null;
  meta: number | null;
  acumulado: number | null;
  pct: number | null;
};
type EntRow = {
  entidad_id: string;
  entidad: string;
  mecanismo: "A" | "B";
  region: string | null;
  cadena_valor: string | null;
  ppto_seco_usd: number | null;
  avance_acum_usd: number | null;
  pct_ejecucion: number | null;
};
type FinRow = {
  mecanismo: string | null;
  fuente: string;
  nivel: string;
  ppto_actualizado_usd: number | null;
  avance_acum_usd: number | null;
  pct_ejecucion: number | null;
};
type Riesgo = { nivel: "alto" | "medio" | "bajo"; riesgo: string; medida: string };
type Montos = { ppto: number; pagado: number; comprometido: number; libre: number; pctPagado: number | null; pctUsado: number | null };

const MODALIDAD = { A: "Modalidad Institucional", B: "Modalidad Productiva" } as const;
const MODALIDAD_DEF = {
  A: "Instituciones que mejoran normas, servicios y crédito para productores.",
  B: "Organizaciones de productores que venden más y mejor.",
} as const;
const RESULTADO_DE = { A: "R1", B: "R2" } as const;
const COLOR = { pagado: MARCA.acompana, comprometido: "#8fb3d6", libre: "#e2e8f0" } as const;

const usd = (n: number | null | undefined) =>
  n == null ? "—" : `US$ ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n)}`;
const num = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(n);
const pct = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b ? (Number(a) / Number(b)) * 100 : null;
const pctTxt = (p: number | null, dec = 1) => (p == null ? "—" : `${p.toFixed(dec).replace(".", ",")} %`);
const corto = (n: string) => n.replace(/\s*\(demo\)\s*$/i, "");
/** Nombre de una o dos palabras para chips y selectores. */
const alias = (n: string) =>
  corto(n).replace(/^(Asociación de Caficultores|Cooperativa Agraria|Instituto Regional de|Agencia Regional de)\s+/i, "");
const capital = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
/** Denominación del catálogo sin "Nº de" y en tipo oración. */
const nombreInd = (s: string) => capital(s.replace(/^N[ºo°]\s*DE\s+/i, "").replace(/\s*\(EN SOLES\)\s*$/i, ""));
const colorSem = (p: number | null) => {
  const c = colorAvance(p);
  return c === "verde" ? SEMAFORO.verde : c === "amarillo" ? SEMAFORO.ambar : c === "rojo" ? SEMAFORO.rojo : SEMAFORO.gris;
};

function leerJson<T>(s: string | null | undefined): T | null {
  try {
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function montos(ppto: number | null | undefined, avance: number | null | undefined, pctEjec: number | null | undefined): Montos {
  const p = Number(ppto ?? 0);
  const av = Number(avance ?? 0);
  const pagado = pctEjec != null ? (Number(pctEjec) * p) / 100 : 0;
  return {
    ppto: p,
    pagado,
    comprometido: Math.max(av - pagado, 0),
    libre: Math.max(p - av, 0),
    pctPagado: p ? (pagado / p) * 100 : null,
    pctUsado: p ? (av / p) * 100 : null,
  };
}

function Seccion({ id, n, titulo, sub, children, extra }: { id: string; n: number; titulo: string; sub?: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="scroll-mt-20 rounded-xl border border-[#e2e8f0] bg-white p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: MARCA.petroleo }}>
            {n}
          </span>
          <div>
            <h2 id={`${id}-t`} className="text-xl font-semibold leading-tight text-[#0f172a]">
              {titulo}
            </h2>
            {sub && <p className="mt-1 text-sm text-[#475569]">{sub}</p>}
          </div>
        </div>
        {extra}
      </div>
      {children}
    </section>
  );
}

function Punto({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
      {children}
    </span>
  );
}

/** Barra apilada pagado | comprometido | libre sobre el presupuesto. */
function BarraAporte({ m, alto = 16 }: { m: Montos; alto?: number }) {
  const w = (v: number) => (m.ppto ? `${(v / m.ppto) * 100}%` : "0%");
  return (
    <div className="flex w-full overflow-hidden rounded-full" style={{ height: alto, background: COLOR.libre }} aria-hidden="true">
      <div style={{ width: w(m.pagado), background: COLOR.pagado }} />
      <div style={{ width: w(m.comprometido), background: COLOR.comprometido }} />
    </div>
  );
}

export function VistaDonante() {
  const sb = supabase as any;
  const hiloQ = useQuery({
    queryKey: ["donante-hilo"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("fn_donante_hilo");
      if (error) throw error;
      return ((data ?? []) as HiloRow[]).filter((r) => r.estado !== "borrador");
    },
  });
  const indQ = useQuery({
    queryKey: ["donante-indicadores"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("fn_donante_indicadores");
      if (error) throw error;
      return (data ?? []) as IndRow[];
    },
  });
  const actQ = useQuery({
    queryKey: ["donante-actividades"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("fn_donante_actividades");
      if (error) throw error;
      return ((data ?? []) as ActRow[]).filter((a) => a.resultado !== "R0" && Number(a.meta ?? 0) > 0);
    },
  });
  const entQ = useQuery({
    queryKey: ["donante-entidades"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("v_seco_entidad")
        .select("entidad_id, entidad, mecanismo, region, cadena_valor, ppto_seco_usd, avance_acum_usd, pct_ejecucion");
      if (error) throw error;
      return (data ?? []) as EntRow[];
    },
  });
  const finQ = useQuery({
    queryKey: ["donante-financiero"],
    queryFn: async () => {
      const { data, error } = await sb.from("v_seco_financiero").select("mecanismo, fuente, nivel, ppto_actualizado_usd, avance_acum_usd, pct_ejecucion");
      if (error) throw error;
      return (data ?? []) as FinRow[];
    },
  });
  const contQ = useQuery({
    queryKey: ["donante-contenido"],
    queryFn: async () => {
      const { data, error } = await sb.from("v_seco_contenido").select("periodo, seccion, contenido");
      if (error) throw error;
      const filas = ((data ?? []) as { periodo: string; seccion: string; contenido: string }[]).filter((f) => f.seccion.startsWith("riesgo:"));
      const ultimo = filas.map((f) => f.periodo).sort().at(-1);
      return filas
        .filter((f) => f.periodo === ultimo)
        .sort((a, b) => a.seccion.localeCompare(b.seccion))
        .map((f) => leerJson<Riesgo>(f.contenido))
        .filter((x): x is Riesgo => !!x);
    },
  });

  const hilo = hiloQ.data ?? [];
  const inds = indQ.data ?? [];
  const acts = actQ.data ?? [];
  const ents = entQ.data ?? [];
  const fin = finQ.data ?? [];

  const entidades = useMemo(
    () =>
      ents
        .map((e) => ({
          ...e,
          nombre: corto(e.entidad),
          corto: alias(e.entidad),
          filas: hilo.filter((r) => r.entidad_id === e.entidad_id),
          acts: acts.filter((a) => a.entidad_id === e.entidad_id),
          m: montos(e.ppto_seco_usd, e.avance_acum_usd, e.pct_ejecucion),
        }))
        .sort((a, b) => a.mecanismo.localeCompare(b.mecanismo) || a.nombre.localeCompare(b.nombre)),
    [ents, hilo, acts],
  );

  const [sel, setSel] = useState<string | null>(null);
  const elegida = entidades.find((e) => e.entidad_id === sel) ?? entidades.find((e) => e.mecanismo === "B") ?? entidades[0];

  const finSeco = (mec: "A" | "B" | null) =>
    fin.find((f) => f.fuente === "SECO" && (mec ? f.mecanismo === mec && f.nivel === "mecanismo" : f.nivel === "total_programa"));
  const montosDe = (f: FinRow | undefined) => montos(f?.ppto_actualizado_usd, f?.avance_acum_usd, f?.pct_ejecucion);
  const total = montosDe(finSeco(null));
  const contrapartida = fin
    .filter((f) => f.nivel === "total_programa" && f.fuente !== "SECO")
    .reduce((s, f) => s + Number(f.ppto_actualizado_usd ?? 0), 0);
  const apalanca = total.ppto ? contrapartida / total.ppto : null;
  const validados = hilo.filter((r) => r.estado === "aprobado").length;

  const cargando = hiloQ.isLoading || indQ.isLoading || entQ.isLoading || finQ.isLoading;
  const conError = hiloQ.error || indQ.error || entQ.error || finQ.error;
  if (cargando) return <div className="rounded-xl border border-[#e2e8f0] bg-white p-10 text-center text-sm text-[#475569]">Cargando la información del programa…</div>;
  if (conError) return <div className="rounded-xl border border-[#e2e8f0] bg-white p-6 text-sm text-[#b42318]">No pudimos cargar la información del programa. Recarga la página.</div>;

  return (
    <div className="space-y-6">
      {/* Cómo leer: tres claves, una línea cada una. */}
      <section id="como-leer" aria-label="Cómo leer esta vista" className="scroll-mt-20 grid gap-3 rounded-xl p-4 sm:grid-cols-3" style={{ background: MARCA.petroleoClaro }}>
        {[
          { I: CheckCircle2, t: "Solo cuenta lo que Monitoreo validó." },
          { I: FileSignature, t: "Usado = pagado + comprometido en contratos firmados." },
          { I: Gauge, t: `Semáforo: rojo < ${UMBRALES_SEMAFORO.amarillo} %, ámbar ${UMBRALES_SEMAFORO.amarillo} a ${UMBRALES_SEMAFORO.verde} %, verde > ${UMBRALES_SEMAFORO.verde} %.` },
        ].map(({ I, t }) => (
          <div key={t} className="flex items-center gap-2.5 text-sm font-medium" style={{ color: MARCA.petroleoOscuro }}>
            <I className="h-5 w-5 shrink-0" style={{ color: MARCA.petroleo }} aria-hidden="true" />
            {t}
          </div>
        ))}
      </section>

      <SeccionAporte
        total={total}
        apalanca={apalanca}
        validados={validados}
        reportes={hilo.length}
        modalidades={(["B", "A"] as const).map((mec) => ({
          mec,
          m: montosDe(finSeco(mec)),
          ents: entidades.filter((e) => e.mecanismo === mec),
        }))}
      />

      {elegida && <SeccionContribucion entidades={entidades} elegida={elegida} setSel={setSel} inds={inds} finSeco={(mec) => montosDe(finSeco(mec))} />}

      <SeccionMetas inds={inds} />

      <SeccionRiesgos riesgos={contQ.data ?? []} />
    </div>
  );
}

/* ───────────────────────── 1 · ¿Cómo va tu aporte? ───────────────────────── */

type EntVista = EntRow & { nombre: string; corto: string; filas: HiloRow[]; acts: ActRow[]; m: Montos };

function SeccionAporte({
  total,
  apalanca,
  validados,
  reportes,
  modalidades,
}: {
  total: Montos;
  apalanca: number | null;
  validados: number;
  reportes: number;
  modalidades: { mec: "A" | "B"; m: Montos; ents: EntVista[] }[];
}) {
  const dona = [
    { k: "Pagado", v: total.pagado, c: COLOR.pagado },
    { k: "Comprometido", v: total.comprometido, c: COLOR.comprometido },
    { k: "Por usar", v: total.libre, c: COLOR.libre },
  ];
  const Fila = ({ nombre, m, fuerte }: { nombre: string; m: Montos; fuerte?: boolean }) => (
    <div className={cn("grid items-center gap-x-4 gap-y-1 sm:grid-cols-[200px_minmax(0,1fr)_170px]", !fuerte && "sm:pl-4")}>
      <span className={cn("text-sm", fuerte ? "font-semibold text-[#0f172a]" : "text-[#334155]")}>{nombre}</span>
      <BarraAporte m={m} alto={fuerte ? 18 : 12} />
      <span className="flex items-baseline justify-between gap-2 sm:justify-end">
        <span className={cn("tabular-nums", fuerte ? "text-base font-bold" : "text-sm font-semibold")}>{pctTxt(m.pctUsado, 0)}</span>
        <span className="text-xs tabular-nums text-[#475569]">de {usd(m.ppto)}</span>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorSem(m.pctPagado) }} title={`Pagado: ${pctTxt(m.pctPagado)}`} aria-label={`Semáforo de lo pagado: ${pctTxt(m.pctPagado)}`} />
      </span>
    </div>
  );
  return (
    <Seccion id="aporte" n={1} titulo="¿Cómo va tu aporte?" sub="Cuánto de tu dinero ya se pagó, cuánto está comprometido y cuánto queda por usar.">
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="relative mx-auto h-[220px] w-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={dona} dataKey="v" nameKey="k" innerRadius={72} outerRadius={104} startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false}>
                {dona.map((d) => (
                  <Cell key={d.k} fill={d.c} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-3xl font-bold tabular-nums text-[#0f172a]">{pctTxt(total.pctUsado)}</span>
            <span className="text-xs text-[#475569]">usado de tu aporte</span>
          </div>
        </div>
        <div className="grid grid-cols-2 content-center gap-3 xl:grid-cols-4">
          {[
            { k: "Tu aporte", v: usd(total.ppto), s: "presupuesto vigente" },
            { k: "Pagado", v: usd(total.pagado), s: pctTxt(total.pctPagado), c: COLOR.pagado },
            { k: "Comprometido", v: usd(total.comprometido), s: "en contratos firmados", c: COLOR.comprometido },
            { k: "Por usar", v: usd(total.libre), s: pctTxt(total.ppto ? (total.libre / total.ppto) * 100 : null), c: "#94a3b8" },
          ].map((x) => (
            <div key={x.k} className="rounded-xl border border-[#e2e8f0] p-4">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#475569]">
                {x.c && <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.c }} aria-hidden="true" />}
                {x.k}
              </span>
              <span className="mt-1 block text-xl font-bold tabular-nums text-[#0f172a] sm:text-2xl">{x.v}</span>
              <span className="text-xs text-[#475569]">{x.s}</span>
            </div>
          ))}
          <div className="col-span-2 rounded-xl p-4" style={{ background: MARCA.acompanaClaro }}>
            <span className="text-xs font-semibold uppercase tracking-wide text-[#475569]">Contrapartida de las entidades</span>
            <span className="mt-1 block text-2xl font-bold tabular-nums" style={{ color: MARCA.acompana }}>
              {apalanca != null ? `US$ ${apalanca.toFixed(2).replace(".", ",")}` : "—"}
            </span>
            <span className="text-xs text-[#334155]">por cada US$ 1 de tu aporte</span>
          </div>
          <div className="col-span-2 rounded-xl p-4" style={{ background: MARCA.petroleoClaro }}>
            <span className="text-xs font-semibold uppercase tracking-wide text-[#475569]">Reportes validados por Monitoreo</span>
            <span className="mt-1 block text-2xl font-bold tabular-nums" style={{ color: MARCA.petroleo }}>
              {validados} de {reportes}
            </span>
            <span className="text-xs text-[#334155]">los demás están en revisión u observados</span>
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-[#e2e8f0] pt-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-[#0f172a]">Por modalidad y por entidad</h3>
          <div className="flex flex-wrap gap-4">
            <Punto color={COLOR.pagado}>Pagado</Punto>
            <Punto color={COLOR.comprometido}>Comprometido</Punto>
            <Punto color="#cbd5e1">Por usar</Punto>
            <Punto color={SEMAFORO.verde}>Semáforo de lo pagado</Punto>
          </div>
        </div>
        <div className="space-y-5">
          {modalidades.map(({ mec, m, ents }) => (
            <div key={mec} className="space-y-2.5">
              <Fila nombre={MODALIDAD[mec]} m={m} fuerte />
              {ents.map((e) => (
                <Fila key={e.entidad_id} nombre={e.corto} m={e.m} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </Seccion>
  );
}

/* ─────────────────── 2 · ¿A qué contribuye cada entidad? ─────────────────── */

const ESTADO_CHIP: Record<string, { t: [string, string]; bg: string; fg: string }> = {
  aprobado: { t: ["validado", "validados"], bg: "#e7f3ec", fg: "#14532d" },
  en_revision: { t: ["en revisión", "en revisión"], bg: "#fdf3d7", fg: "#713f12" },
  enviado: { t: ["por revisar", "por revisar"], bg: "#fdf3d7", fg: "#713f12" },
  observado: { t: ["observado", "observados"], bg: "#fbe4e1", fg: "#7f1d1d" },
};

function SeccionContribucion({
  entidades,
  elegida,
  setSel,
  inds,
  finSeco,
}: {
  entidades: EntVista[];
  elegida: EntVista;
  setSel: (id: string) => void;
  inds: IndRow[];
  finSeco: (mec: "A" | "B") => Montos;
}) {
  const mec = elegida.mecanismo;
  const rid = RESULTADO_DE[mec];
  const resultado = ML_RESULTADOS.find((r) => r.id === rid);
  const indPorCodigo = new Map(inds.map((i) => [i.codigo, i]));

  // Indicadores del marco lógico de la entidad, sumados por estado.
  const porInd = new Map<string, Record<string, number>>();
  for (const r of elegida.filas) {
    const x = porInd.get(r.indicador_codigo) ?? {};
    x[r.estado] = (x[r.estado] ?? 0) + Number(r.valor ?? 0);
    porInd.set(r.indicador_codigo, x);
  }
  const indsEntidad = [...porInd.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  // Indicador de resultado más fuerte de la entidad: su parte del total validado.
  const claveRes = indsEntidad
    .filter(([c]) => indPorCodigo.get(c)?.nivel === "resultado")
    .sort((a, b) => (b[1].aprobado ?? 0) - (a[1].aprobado ?? 0))[0];
  const indRes = claveRes ? indPorCodigo.get(claveRes[0]) : undefined;
  const nVal = elegida.filas.filter((r) => r.estado === "aprobado").length;
  const mMec = finSeco(mec);
  const pctFis = elegida.acts.length
    ? elegida.acts.reduce((s, a) => s + Math.min(Number(a.pct ?? 0), 100), 0) / elegida.acts.length
    : null;

  const Nodo = ({ k, titulo, cifra, pie, oscuro }: { k: string; titulo: string; cifra?: string; pie?: string; oscuro?: boolean }) => (
    <div
      className={cn("flex min-h-[150px] flex-col gap-1 rounded-xl p-4", oscuro ? "text-white" : "border-2 bg-white")}
      style={oscuro ? { background: MARCA.petroleo } : { borderColor: MARCA.petroleo }}
    >
      <span className={cn("text-[11px] font-semibold uppercase tracking-wider", oscuro ? "text-[#cfe7e5]" : "")} style={oscuro ? undefined : { color: MARCA.petroleo }}>
        {k}
      </span>
      <span className="text-sm font-semibold leading-snug">{titulo}</span>
      {cifra && <span className="mt-auto pt-2 text-2xl font-bold tabular-nums leading-none">{cifra}</span>}
      {pie && <span className={cn("text-xs leading-snug", oscuro ? "text-[#cfe7e5]" : "text-[#475569]")}>{pie}</span>}
    </div>
  );
  const Flecha = () => (
    <div className="flex items-center justify-center py-1 lg:py-0" aria-hidden="true">
      <span className="block h-6 w-0.5 lg:h-0.5 lg:w-full" style={{ background: MARCA.petroleo }} />
      <span className="hidden text-lg leading-none lg:block" style={{ color: MARCA.petroleo }}>
        ▸
      </span>
    </div>
  );

  return (
    <Seccion id="contribucion" n={2} titulo="¿A qué contribuye cada entidad?" sub="Elige una entidad para ver cómo su trabajo contribuye al objetivo del programa.">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="tablist" aria-label="Entidades">
        {entidades.map((e) => {
          const activa = e.entidad_id === elegida.entidad_id;
          const v = e.filas.filter((r) => r.estado === "aprobado").length;
          return (
            <button
              key={e.entidad_id}
              type="button"
              role="tab"
              aria-selected={activa}
              onClick={() => setSel(e.entidad_id)}
              className={cn("rounded-xl border-2 p-3 text-left transition-colors", activa ? "" : "border-[#e2e8f0] bg-white hover:bg-[#f8fafc]")}
              style={activa ? { borderColor: MARCA.petroleo, background: MARCA.petroleoClaro } : undefined}
            >
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#475569]">{MODALIDAD[e.mecanismo]}</span>
              <span className="block text-base font-semibold text-[#0f172a]">{e.corto}</span>
              <span className="mt-1 flex items-center gap-1.5 text-xs text-[#475569]">
                <span className="h-2 w-2 rounded-full" style={{ background: v ? SEMAFORO.verde : SEMAFORO.gris }} aria-hidden="true" />
                {v} de {e.filas.length} reportes validados
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 grid items-stretch gap-0 lg:grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)_40px_minmax(0,1.2fr)_40px_minmax(0,1.1fr)]">
        <Nodo
          k={mec === "A" ? "Iniciativa" : "Proyecto"}
          titulo={elegida.nombre}
          cifra={pctTxt(elegida.m.pctUsado, 0)}
          pie={`de ${usd(elegida.m.ppto)} de tu aporte ya usado`}
        />
        <Flecha />
        <Nodo k="Modalidad" titulo={MODALIDAD[mec]} cifra={usd(mMec.ppto)} pie={MODALIDAD_DEF[mec]} />
        <Flecha />
        <Nodo
          k={`Resultado ${rid.slice(1)}`}
          titulo={resultado?.texto ?? ""}
          cifra={indRes && claveRes ? `${num(claveRes[1].aprobado ?? 0)} de ${num(indRes.validado ?? 0)}` : "—"}
          pie={indRes ? `${nombreInd(indRes.denominacion)}: lo validado de esta entidad frente al total del programa.` : "Todavía sin aporte validado a este resultado."}
        />
        <Flecha />
        <Nodo k="Objetivo del programa" titulo={ML_IMPACTO_TEXTO} pie="Ventas y empleos se miden al cierre del año." oscuro />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-[#e2e8f0] p-4">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-[#0f172a]">Indicadores del marco lógico</h3>
            <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: MARCA.petroleoClaro, color: MARCA.petroleoOscuro }}>
              Suman a las metas del programa · {nVal} validados
            </span>
          </div>
          {indsEntidad.length === 0 ? (
            <p className="text-sm text-[#475569]">Esta entidad todavía no envió reportes.</p>
          ) : (
            <ul className="divide-y divide-[#f1f5f9]">
              {indsEntidad.map(([codigo, est]) => {
                const ind = indPorCodigo.get(codigo);
                return (
                  <li key={codigo} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0 flex-1 text-sm text-[#0f172a]">
                      <span className="mr-1.5 text-xs font-semibold text-[#475569]">{ind?.nivel === "resultado" ? "Resultado" : "Producto"}</span>
                      {ind ? nombreInd(ind.denominacion) : codigo}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {Object.entries(est).map(([e, v]) => (
                        <span key={e} className="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums" style={{ background: ESTADO_CHIP[e]?.bg, color: ESTADO_CHIP[e]?.fg }}>
                          {num(v)} {ESTADO_CHIP[e]?.t[v === 1 ? 0 : 1] ?? e}
                        </span>
                      ))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-[#e2e8f0] p-4">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-[#0f172a]">Metas de sus actividades</h3>
            <span className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-xs font-semibold text-[#334155]">
              Plan de trabajo de la entidad · {pctTxt(pctFis, 0)} de avance
            </span>
          </div>
          {elegida.acts.length === 0 ? (
            <p className="text-sm text-[#475569]">Sin actividades con meta registrada.</p>
          ) : (
            <ul className="space-y-2.5">
              {elegida.acts.map((a) => {
                const p = Math.min(Number(a.pct ?? 0), 100);
                return (
                  <li key={a.actividad} className="grid grid-cols-[minmax(0,1fr)_90px] items-center gap-x-3 gap-y-1">
                    <span className="truncate text-sm text-[#0f172a]" title={a.descripcion}>
                      {a.descripcion}
                    </span>
                    <span className="text-right text-xs tabular-nums text-[#475569]">
                      {num(a.acumulado)} de {num(a.meta)}
                    </span>
                    <div className="col-span-2 h-2 rounded-full bg-[#e2e8f0]" aria-hidden="true">
                      <div className="h-2 rounded-full" style={{ width: `${p}%`, background: colorSem(p) }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-[#475569]">Lo que la entidad se comprometió a hacer. No suma a las metas del programa.</p>
        </div>
      </div>
    </Seccion>
  );
}

/* ─────────────────── 3 · ¿Cómo van las metas del programa? ─────────────────── */

function SeccionMetas({ inds }: { inds: IndRow[] }) {
  const grupos = [
    { k: "impacto", t: "Objetivo del programa", f: (i: IndRow) => i.nivel === "impacto" },
    ...ML_RESULTADOS.map((r) => ({ k: r.id, t: `Resultado ${r.id.slice(1)} · ${r.texto}`, f: (i: IndRow) => i.nivel !== "impacto" && i.codigo.startsWith(`${r.id}.`) })),
  ]
    .map((g) => {
      const todos = inds.filter(g.f);
      const filas = todos.filter((i) => i.validado != null || i.por_validar != null);
      return { ...g, filas, sinDato: todos.length - filas.length, total: todos.length };
    })
    .filter((g) => g.total);
  const cols = "md:grid-cols-[minmax(0,2.4fr)_130px_minmax(0,1.5fr)_96px_minmax(0,1.1fr)]";

  return (
    <Seccion
      id="metas"
      n={3}
      titulo="¿Cómo van las metas del programa?"
      sub="Lo validado por Monitoreo frente a la meta total. Lo que está en revisión todavía no cuenta."
      extra={
        <div className="flex flex-wrap gap-4">
          <Punto color={SEMAFORO.verde}>Validado (color del semáforo)</Punto>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
            <span className="h-2.5 w-4 rounded-sm" style={{ background: "repeating-linear-gradient(45deg,#f5d98a 0 3px,#fdf3d7 3px 6px)" }} aria-hidden="true" />
            En revisión
          </span>
        </div>
      }
    >
      <div role="table" aria-label="Metas del programa">
        {/* Encabezado fijo: se queda visible al bajar (56 px = barra superior). */}
        <div role="row" className={cn("sticky top-14 z-10 hidden gap-4 border-b-2 bg-white py-2.5 text-xs font-semibold uppercase tracking-wide text-[#475569] md:grid", cols)} style={{ borderColor: MARCA.petroleo }}>
          <span role="columnheader">Indicador</span>
          <span role="columnheader" className="text-right">Validado / meta</span>
          <span role="columnheader">Avance</span>
          <span role="columnheader" className="text-right">En revisión</span>
          <span role="columnheader">Quién aporta</span>
        </div>
        {grupos.map((g) => (
          <div key={g.k} role="rowgroup">
            <div className="mt-4 rounded-md px-3 py-2 text-sm font-semibold" style={{ background: MARCA.petroleoClaro, color: MARCA.petroleoOscuro }}>
              {g.t}
            </div>
            {g.filas.length === 0 && (
              <p className="py-3 text-sm text-[#475569]">
                {g.k === "impacto"
                  ? `${g.total} indicadores de impacto (ventas, empleos, rendimiento) se miden al cierre del año.`
                  : "Ninguna entidad reporta todavía a este resultado."}
              </p>
            )}
            {g.filas.map((i) => {
              const p = pct(i.validado, i.meta);
              const pRev = pct(i.por_validar, i.meta);
              const impacto = i.nivel === "impacto";
              return (
                <div key={i.codigo} role="row" className={cn("grid gap-x-4 gap-y-2 border-b border-[#f1f5f9] py-3", cols)}>
                  <div role="cell" className="min-w-0">
                    <span className="mr-2 rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[11px] font-semibold text-[#475569]">
                      {impacto ? "Impacto" : i.nivel === "resultado" ? "Resultado" : "Producto"}
                    </span>
                    <span className="text-sm text-[#0f172a]">{nombreInd(i.denominacion)}</span>
                    {i.analisis && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs font-medium" style={{ color: MARCA.petroleo }}>
                          Comentario de Monitoreo
                        </summary>
                        <p className="mt-1 text-xs leading-relaxed text-[#475569]">{i.analisis}</p>
                      </details>
                    )}
                  </div>
                  <div role="cell" className="md:text-right">
                    <span className="text-lg font-bold tabular-nums text-[#0f172a]">{i.validado != null ? num(i.validado) : "—"}</span>
                    <span className="block text-xs tabular-nums text-[#475569]">{i.meta != null ? `de ${num(i.meta)}` : "meta por definir"}</span>
                  </div>
                  <div role="cell" className="self-center">
                    {impacto && i.validado == null ? (
                      <span className="text-xs text-[#475569]">Se mide al cierre del año</span>
                    ) : (
                      <>
                        <div className="flex h-3.5 overflow-hidden rounded-full bg-[#e2e8f0]" aria-hidden="true">
                          <div style={{ width: `${Math.min(p ?? 0, 100)}%`, background: colorSem(p) }} />
                          <div style={{ width: `${Math.min(pRev ?? 0, Math.max(100 - (p ?? 0), 0))}%`, background: "repeating-linear-gradient(45deg,#f5d98a 0 3px,#fdf3d7 3px 6px)" }} />
                        </div>
                        <span className="text-xs font-semibold tabular-nums" style={{ color: colorSem(p) === SEMAFORO.gris ? "#475569" : colorSem(p) }}>
                          {p == null ? "Sin dato validado" : `${pctTxt(p, 0)} de la meta`}
                        </span>
                      </>
                    )}
                  </div>
                  <div role="cell" className="text-sm tabular-nums text-[#713f12] md:text-right">
                    <span className="md:hidden text-xs text-[#475569]">En revisión: </span>
                    {i.por_validar ? num(i.por_validar) : "—"}
                  </div>
                  <div role="cell" className="flex flex-wrap content-start gap-1">
                    {(i.aportantes ?? "")
                      .split(" · ")
                      .filter(Boolean)
                      .map((a) => (
                        <span key={a} className="rounded-full border border-[#e2e8f0] px-2 py-0.5 text-xs text-[#334155]">
                          {alias(a)}
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}
            {g.filas.length > 0 && g.sinDato > 0 && (
              <p className="py-2 text-xs text-[#475569]">
                {g.sinDato === 1 ? "1 indicador más todavía sin reportes." : `${g.sinDato} indicadores más todavía sin reportes.`}
              </p>
            )}
          </div>
        ))}
      </div>
    </Seccion>
  );
}

/* ─────────────────── 4 · Riesgos y qué se está haciendo ─────────────────── */

function SeccionRiesgos({ riesgos }: { riesgos: Riesgo[] }) {
  const estilo = {
    alto: { c: SEMAFORO.rojo, bg: "#fbe4e1", fg: "#7f1d1d" },
    medio: { c: SEMAFORO.ambar, bg: "#fdf3d7", fg: "#713f12" },
    bajo: { c: SEMAFORO.gris, bg: "#f1f5f9", fg: "#475569" },
  } as const;
  return (
    <Seccion id="riesgos" n={4} titulo="Riesgos y qué se está haciendo" sub="Los registra Monitoreo cada trimestre, con la medida acordada.">
      {riesgos.length === 0 ? (
        <p className="text-sm text-[#475569]">Monitoreo no registró riesgos en este periodo.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {riesgos.map((r, i) => {
            const s = estilo[r.nivel] ?? estilo.bajo;
            return (
              <div key={i} className="rounded-xl border border-[#e2e8f0] border-l-4 p-4" style={{ borderLeftColor: s.c }}>
                <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: s.bg, color: s.fg }}>
                  Riesgo {r.nivel}
                </span>
                <p className="mt-2 text-sm font-semibold leading-snug text-[#0f172a]">{r.riesgo}</p>
                <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-[#475569]">Qué se hace</p>
                <p className="text-sm leading-snug text-[#334155]">{r.medida}</p>
              </div>
            );
          })}
        </div>
      )}
    </Seccion>
  );
}
