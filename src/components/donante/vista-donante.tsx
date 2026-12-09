/**
 * DEMO-44 · Vista del Donante con hilo conductor.
 *
 * Pensada para alguien externo que entra por primera vez: primero explica cómo
 * leerla y después responde, en orden, cinco preguntas: a qué contribuye cada
 * entidad (entidad → modalidad → resultado → objetivo), cómo van las metas, cómo
 * va su aporte, qué riesgos hay y un logro del trimestre.
 *
 * Solo muestra lo que Monitoreo validó (no objeción) y consolidó como visible
 * para el Donante. Fuentes, todas de solo lectura para el perfil Donante:
 *  - fn_donante_hilo()         reportes por entidad e indicador con su estado (script 28)
 *  - fn_donante_indicadores()  meta, validado y en revisión por indicador (script 28)
 *  - v_seco_entidad / v_seco_financiero  presupuesto y avance del aporte del Donante
 *  - v_seco_contenido          riesgos ('riesgo:N') y logro ('hito'), JSON publicado
 * Semántica: avance = ejecutado + comprometido; % = avance ÷ presupuesto vigente.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ML_IMPACTO_TEXTO, ML_RESULTADOS } from "@/lib/indicadores-ml";
import { MARCA, SEMAFORO, SUPERFICIE } from "@/lib/paleta";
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
type EntRow = { entidad_id: string; entidad: string; mecanismo: "A" | "B"; ppto_seco_usd: number | null; avance_acum_usd: number | null };
type FinRow = { mecanismo: string | null; fuente: string; nivel: string; ppto_actualizado_usd: number | null; avance_acum_usd: number | null };
type Riesgo = { nivel: "alto" | "medio" | "bajo"; riesgo: string; medida: string };
type Hito = { titulo: string; texto: string; cita?: string; autor?: string; indicador?: string };

const MODALIDAD = { A: "Modalidad Institucional", B: "Modalidad Productiva" } as const;
const QUE_ES = { A: "iniciativa", B: "proyecto" } as const;
const RESULTADO_DE = { A: "R1", B: "R2" } as const;
const ESTADO: Record<string, { t: string; c: string }> = {
  aprobado: { t: "Validado", c: "bg-[#e7f3ec] text-[#14532d]" },
  en_revision: { t: "En revisión", c: "bg-[#fdf3d7] text-[#713f12]" },
  enviado: { t: "Enviado, por revisar", c: "bg-[#fdf3d7] text-[#713f12]" },
  observado: { t: "Observado", c: "bg-[#fbe4e1] text-[#7f1d1d]" },
};

const usd = (n: number | null | undefined) =>
  n == null ? "—" : `US$ ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n)}`;
const num = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 }).format(n);
const pct = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b ? (a / b) * 100 : null;
const pctTxt = (p: number | null) => (p == null ? "—" : `${p.toFixed(1).replace(".", ",")} %`);
const corto = (n: string) => n.replace(/\s*\(demo\)\s*$/i, "");
const capital = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const periodo = (r: HiloRow) =>
  r.tipo_periodo === "trimestral" ? `Trimestre ${r.numero_periodo}` : r.tipo_periodo === "semestral" ? `Semestre ${r.numero_periodo}` : "Año";

function leerJson<T>(s: string | null | undefined): T | null {
  try {
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function Barra({ p, color }: { p: number | null; color: string }) {
  return (
    <div className="h-2 rounded-full bg-[#e2e8f0]" aria-hidden="true">
      <div className="h-2 rounded-full" style={{ width: `${Math.min(Math.max(p ?? 0, 0), 100)}%`, background: color }} />
    </div>
  );
}

function Seccion({ id, n, titulo, sub, children }: { id: string; n?: number; titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="scroll-mt-20 rounded-xl border border-[#e2e8f0] bg-white p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        {n != null && (
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: MARCA.petroleo }}>
            {n}
          </span>
        )}
        <div>
          <h2 id={`${id}-t`} className="text-lg font-semibold leading-tight text-[#0f172a]">
            {titulo}
          </h2>
          {sub && <p className="mt-1 max-w-3xl text-sm text-[#475569]">{sub}</p>}
        </div>
      </div>
      {children}
    </section>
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
  const entQ = useQuery({
    queryKey: ["donante-entidades"],
    queryFn: async () => {
      const { data, error } = await sb.from("v_seco_entidad").select("entidad_id, entidad, mecanismo, ppto_seco_usd, avance_acum_usd");
      if (error) throw error;
      return (data ?? []) as EntRow[];
    },
  });
  const finQ = useQuery({
    queryKey: ["donante-financiero"],
    queryFn: async () => {
      const { data, error } = await sb.from("v_seco_financiero").select("mecanismo, fuente, nivel, ppto_actualizado_usd, avance_acum_usd");
      if (error) throw error;
      return (data ?? []) as FinRow[];
    },
  });
  const contQ = useQuery({
    queryKey: ["donante-contenido"],
    queryFn: async () => {
      const { data, error } = await sb.from("v_seco_contenido").select("periodo, seccion, contenido, publicado_at");
      if (error) throw error;
      const filas = (data ?? []) as { periodo: string; seccion: string; contenido: string; publicado_at: string | null }[];
      const propias = filas.filter((f) => f.seccion === "hito" || f.seccion.startsWith("riesgo:"));
      const ultimo = propias.map((f) => f.periodo).sort().at(-1);
      const delPeriodo = propias.filter((f) => f.periodo === ultimo);
      return {
        periodo: ultimo ?? null,
        riesgos: delPeriodo
          .filter((f) => f.seccion.startsWith("riesgo:"))
          .sort((a, b) => a.seccion.localeCompare(b.seccion))
          .map((f) => leerJson<Riesgo>(f.contenido))
          .filter((x): x is Riesgo => !!x),
        hito: leerJson<Hito>(delPeriodo.find((f) => f.seccion === "hito")?.contenido),
      };
    },
  });

  const hilo = hiloQ.data ?? [];
  const inds = indQ.data ?? [];
  const ents = entQ.data ?? [];
  const fin = finQ.data ?? [];

  const entidades = useMemo(() => {
    const m = new Map<string, { id: string; nombre: string; mec: "A" | "B"; cadena: string | null; region: string | null; filas: HiloRow[] }>();
    for (const r of hilo) {
      const e = m.get(r.entidad_id) ?? { id: r.entidad_id, nombre: corto(r.entidad), mec: r.mecanismo, cadena: r.cadena_valor, region: r.region, filas: [] };
      e.filas.push(r);
      m.set(r.entidad_id, e);
    }
    for (const x of ents) {
      if (!m.has(x.entidad_id)) m.set(x.entidad_id, { id: x.entidad_id, nombre: corto(x.entidad), mec: x.mecanismo, cadena: null, region: null, filas: [] });
    }
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [hilo, ents]);

  const [sel, setSel] = useState<string | null>(null);
  const elegida = entidades.find((e) => e.id === sel) ?? entidades.find((e) => e.mec === "B") ?? entidades[0];

  const finSeco = (mec: string | null) =>
    fin.find((f) => f.fuente === "SECO" && (mec ? f.mecanismo === mec && f.nivel === "mecanismo" : f.nivel === "total_programa"));
  const total = finSeco(null);
  const contrapartida = fin
    .filter((f) => f.nivel === "total_programa" && f.fuente !== "SECO")
    .reduce((s, f) => s + Number(f.ppto_actualizado_usd ?? 0), 0);
  const apalanca = total?.ppto_actualizado_usd ? contrapartida / Number(total.ppto_actualizado_usd) : null;

  const reportes = (mec: "A" | "B") => {
    const f = hilo.filter((r) => r.mecanismo === mec);
    return { total: f.length, validados: f.filter((r) => r.estado === "aprobado").length };
  };
  const indPorCodigo = new Map(inds.map((i) => [i.codigo, i]));
  const resultadoClave = (rid: string) =>
    inds.filter((i) => i.nivel === "resultado" && i.codigo.startsWith(`${rid}.`) && (i.validado != null || i.por_validar != null));

  const aporteEntidad = (e: (typeof entidades)[number]) => {
    const val = new Map<string, number>();
    for (const r of e.filas) if (r.estado === "aprobado") val.set(r.indicador_codigo, (val.get(r.indicador_codigo) ?? 0) + Number(r.valor ?? 0));
    if (val.size === 0) {
      return e.filas.length
        ? `${e.filas.length} ${e.filas.length === 1 ? "reporte enviado" : "reportes enviados"}; ninguno validado aún`
        : "Sin reportes todavía";
    }
    const partes = [...val.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([c, v]) => `${num(v)} ${(indPorCodigo.get(c)?.unidad_medida ?? c).toLowerCase()}`);
    return `Validado: ${partes.join(" · ")}`;
  };

  const metas = inds.filter((i) => i.nivel !== "producto" || i.validado != null || i.por_validar != null);
  const cargando = hiloQ.isLoading || indQ.isLoading || entQ.isLoading || finQ.isLoading;
  const conError = hiloQ.error || indQ.error || entQ.error || finQ.error;

  if (cargando) return <div className="rounded-xl border border-[#e2e8f0] bg-white p-10 text-center text-sm text-[#475569]">Cargando la información del programa…</div>;
  if (conError) return <div className="rounded-xl border border-[#e2e8f0] bg-white p-6 text-sm text-[#b42318]">No pudimos cargar la información del programa. Recarga la página.</div>;

  const columnaEntidades = (mec: "A" | "B") =>
    entidades
      .filter((e) => e.mec === mec)
      .map((e) => {
        const activa = elegida?.id === e.id;
        return (
          <button
            key={e.id}
            type="button"
            onClick={() => setSel(e.id)}
            aria-pressed={activa}
            className={cn(
              "w-full rounded-lg border p-3 text-left transition-colors",
              activa ? "border-2 bg-[#e6f2f1]" : "border-[#e2e8f0] bg-white hover:bg-[#f1f5f9]",
            )}
            style={activa ? { borderColor: MARCA.petroleo } : undefined}
          >
            <span className="block text-sm font-semibold text-[#0f172a]">{e.nombre}</span>
            <span className="mt-0.5 block text-xs capitalize text-[#475569]">
              {QUE_ES[e.mec]}
              {e.cadena ? `: ${e.cadena.toLowerCase()}` : ""}
              {e.region ? ` · ${e.region}` : ""}
            </span>
            <span className="mt-1.5 block text-xs text-[#0f172a]">{aporteEntidad(e)}</span>
          </button>
        );
      });

  const cajaModalidad = (mec: "A" | "B") => {
    const f = finSeco(mec);
    const r = reportes(mec);
    const n = entidades.filter((e) => e.mec === mec).length;
    return (
      <div className="flex h-full flex-col justify-center gap-1 rounded-lg border p-3" style={{ borderColor: MARCA.petroleo, background: MARCA.petroleoClaro }}>
        <span className="text-sm font-semibold text-[#0f172a]">{MODALIDAD[mec]}</span>
        <span className="text-xs text-[#334155]">
          {n} {mec === "A" ? (n === 1 ? "iniciativa" : "iniciativas") : n === 1 ? "proyecto" : "proyectos"} · {usd(f?.ppto_actualizado_usd)} de tu aporte
        </span>
        <span className="text-xs text-[#334155]">{pctTxt(pct(f?.avance_acum_usd, f?.ppto_actualizado_usd))} gastado + comprometido</span>
        <span className="text-xs font-semibold" style={{ color: r.validados === 0 ? "#713f12" : "#14532d" }}>
          {r.validados} de {r.total} reportes validados
        </span>
      </div>
    );
  };

  const cajaResultado = (rid: "R1" | "R2" | "R3") => {
    const res = ML_RESULTADOS.find((x) => x.id === rid);
    const claves = resultadoClave(rid);
    return (
      <div className={cn("flex h-full flex-col justify-center gap-1 rounded-lg border p-3", rid === "R3" ? "border-dashed border-[#cbd5e1]" : "border-[#e2e8f0]")}>
        <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: MARCA.petroleo }}>
          Resultado {rid.slice(1)}
        </span>
        <span className="text-[13px] font-semibold leading-snug text-[#0f172a]">{res?.texto}</span>
        {claves.length === 0 ? (
          <span className="text-xs text-[#475569]">{rid === "R3" ? "Ninguna entidad aporta todavía a este resultado." : "Sin reportes todavía."}</span>
        ) : (
          claves.map((i) => (
            <span key={i.codigo} className="text-xs text-[#475569]">
              {capital(i.unidad_medida ?? i.codigo)}: {num(i.validado ?? 0)} validados de {num(i.meta)}
              {i.por_validar ? ` (${num(i.por_validar)} en revisión)` : ""}
            </span>
          ))
        )}
      </div>
    );
  };

  const flecha = <div className="flex items-center justify-center text-xl text-[#94a3b8]" aria-hidden="true">→</div>;
  const riesgos = contQ.data?.riesgos ?? [];
  const hito = contQ.data?.hito ?? null;

  return (
    <div className="space-y-6">
      <section id="como-leer" aria-labelledby="como-leer-t" className="scroll-mt-20">
        <h2 id="como-leer-t" className="mb-3 text-lg font-semibold text-[#0f172a]">
          Cómo leer esta vista
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Modalidad Institucional", "Financia a instituciones públicas o aliadas para que mejoren normas, servicios y financiamiento para los productores. Cada una ejecuta una iniciativa."],
            ["Modalidad Productiva", "Financia a organizaciones de productores para que vendan más y mejoren sus procesos en una cadena, como cacao o café. Cada una ejecuta un proyecto."],
            ["Validado por Monitoreo", "Cada entidad reporta lo que logró con su sustento. Solo cuenta para el programa lo que el equipo de Monitoreo revisó y aceptó."],
            ["Gastado + comprometido", "Lo ya pagado más lo firmado en contratos por pagar, frente al presupuesto vigente de tu aporte. El IGV no entra."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border border-[#e2e8f0] bg-white p-4">
              <span className="block text-sm font-semibold" style={{ color: MARCA.petroleo }}>
                {t}
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-[#0f172a]">{d}</span>
            </div>
          ))}
        </div>
      </section>

      <Seccion
        id="contribucion"
        n={1}
        titulo="¿A qué contribuye cada entidad?"
        sub="Se lee de izquierda a derecha: cada entidad aporta a su modalidad, cada modalidad a un resultado y los resultados al objetivo del programa. Toca una entidad para ver sus reportes."
      >
        <div className="overflow-x-auto">
          <div className="grid min-w-[960px] grid-cols-[1.35fr_28px_1fr_28px_1.15fr_28px_1fr] gap-y-3">
            <div className="col-start-1 row-start-1 space-y-2">{columnaEntidades("A")}</div>
            <div className="col-start-2 row-start-1">{flecha}</div>
            <div className="col-start-3 row-start-1">{cajaModalidad("A")}</div>
            <div className="col-start-4 row-start-1">{flecha}</div>
            <div className="col-start-5 row-start-1">{cajaResultado(RESULTADO_DE.A)}</div>
            <div className="col-start-6 row-span-2 row-start-1">{flecha}</div>
            <div className="col-start-7 row-span-3 row-start-1 flex flex-col justify-center gap-2 rounded-lg p-4 text-white" style={{ background: MARCA.petroleo }}>
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#cfe7e5]">Objetivo del programa</span>
              <span className="text-sm font-semibold leading-snug">{ML_IMPACTO_TEXTO}</span>
              <span className="text-xs leading-snug text-[#cfe7e5]">Ventas y empleos se miden al cierre del año: todavía sin medición.</span>
            </div>
            <div className="col-start-1 row-start-2 space-y-2">{columnaEntidades("B")}</div>
            <div className="col-start-2 row-start-2">{flecha}</div>
            <div className="col-start-3 row-start-2">{cajaModalidad("B")}</div>
            <div className="col-start-4 row-start-2">{flecha}</div>
            <div className="col-start-5 row-start-2">{cajaResultado(RESULTADO_DE.B)}</div>
            <div className="col-span-3 col-start-1 row-start-3 self-center text-xs text-[#475569]">Ninguna entidad está asignada todavía al Resultado 3.</div>
            <div className="col-start-5 row-start-3">{cajaResultado("R3")}</div>
          </div>
        </div>

        {elegida && (
          <div className="mt-4 border-t border-[#e2e8f0] pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0f172a]">{elegida.nombre}</h3>
              {(() => {
                const x = ents.find((e) => e.entidad_id === elegida.id);
                return x ? (
                  <span className="text-sm text-[#475569]">
                    Gastado + comprometido: {usd(x.avance_acum_usd)} de {usd(x.ppto_seco_usd)} ({pctTxt(pct(x.avance_acum_usd, x.ppto_seco_usd))})
                  </span>
                ) : null;
              })()}
            </div>
            {elegida.filas.length === 0 ? (
              <p className="mt-2 text-sm text-[#475569]">Esta entidad todavía no envió reportes de indicadores.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] text-left text-xs text-[#475569]">
                      <th className="py-2 pr-3 font-medium">Indicador</th>
                      <th className="py-2 pr-3 font-medium">Periodo</th>
                      <th className="py-2 pr-3 text-right font-medium">Valor</th>
                      <th className="py-2 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {elegida.filas.map((r, i) => (
                      <tr key={i} className="border-b border-[#f1f5f9]">
                        <td className="py-2 pr-3">{capital(r.denominacion)}</td>
                        <td className="py-2 pr-3 text-[#475569]">{periodo(r)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{num(r.valor)}</td>
                        <td className="py-2">
                          <span className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", ESTADO[r.estado]?.c)}>
                            {ESTADO[r.estado]?.t ?? r.estado}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Seccion>

      <Seccion
        id="metas"
        n={2}
        titulo="¿Cómo van las metas del programa?"
        sub="Suma de lo validado por Monitoreo frente a la meta total del programa. Lo que está en revisión ya fue reportado por las entidades, pero todavía no cuenta."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-[#e2e8f0] text-left text-xs text-[#475569]">
                <th className="py-2 pr-3 font-medium">Indicador</th>
                <th className="py-2 pr-3 text-right font-medium">Validado</th>
                <th className="py-2 pr-3 text-right font-medium">Meta</th>
                <th className="w-40 py-2 pr-3 font-medium">Avance</th>
                <th className="py-2 pr-3 text-right font-medium">En revisión</th>
                <th className="py-2 font-medium">Quién aporta</th>
              </tr>
            </thead>
            <tbody>
              {metas.map((i) => {
                const p = pct(i.validado, i.meta);
                const color = p == null ? SEMAFORO.gris : p >= 65 ? SEMAFORO.verde : p >= 45 ? SEMAFORO.ambar : SEMAFORO.rojo;
                const nivel =
                  i.nivel === "impacto" ? "Objetivo del programa" : i.nivel === "resultado" ? `Resultado ${i.codigo.slice(1, 2)}` : `Producto del resultado ${i.codigo.slice(1, 2)}`;
                return (
                  <tr key={i.codigo} className="border-b border-[#f1f5f9] align-top">
                    <td className="py-2.5 pr-3">
                      <span className="block text-xs text-[#475569]">{nivel}</span>
                      <span className="block text-[#0f172a]">{capital(i.denominacion)}</span>
                      {i.analisis && <span className="mt-1 block text-xs text-[#475569]">{i.analisis}</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{i.validado != null ? num(i.validado) : "—"}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{i.meta != null ? num(i.meta) : "Por definir"}</td>
                    <td className="py-2.5 pr-3">
                      <Barra p={p} color={color} />
                      <span className="text-xs text-[#475569]">
                        {i.nivel === "impacto" && i.validado == null ? "Se mide al cierre del año" : p == null ? "Sin dato validado" : `${Math.round(p)} % de la meta`}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[#713f12]">{i.por_validar ? num(i.por_validar) : "—"}</td>
                    <td className="py-2.5 text-xs text-[#0f172a]">{i.aportantes ? i.aportantes.split(" · ").map(corto).join(" · ") : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Seccion>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Seccion
          id="aporte"
          n={3}
          titulo="¿Cómo va tu aporte?"
          sub={`Cuánto de tu aporte ya se gastó o comprometió, de la modalidad a cada entidad.${apalanca != null ? ` Por cada US$ 1 tuyo, las entidades ponen US$ ${apalanca.toFixed(2)} de contrapartida.` : ""}`}
        >
          <div className="space-y-4">
            {[
              { k: "total", nombre: "Todo tu aporte", f: total, fuerte: true, color: MARCA.petroleo },
              ...(["B", "A"] as const).flatMap((mec) => [
                { k: mec, nombre: MODALIDAD[mec], f: finSeco(mec), fuerte: true, color: MARCA.acompana },
                ...ents
                  .filter((e) => e.mecanismo === mec)
                  .sort((a, b) => corto(a.entidad).localeCompare(corto(b.entidad)))
                  .map((e) => ({
                    k: e.entidad_id,
                    nombre: corto(e.entidad),
                    f: { ppto_actualizado_usd: e.ppto_seco_usd, avance_acum_usd: e.avance_acum_usd } as Partial<FinRow>,
                    fuerte: false,
                    color: "#7fa7c9",
                  })),
              ]),
            ].map((b) => {
              const p = pct(b.f?.avance_acum_usd, b.f?.ppto_actualizado_usd);
              return (
                <div key={b.k} className={cn(!b.fuerte && "pl-4")}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className={cn(b.fuerte ? "font-semibold text-[#0f172a]" : "text-[#0f172a]")}>{b.nombre}</span>
                    <span className="font-semibold tabular-nums">{pctTxt(p)}</span>
                  </div>
                  <Barra p={p} color={b.color} />
                  <span className="text-xs text-[#475569]">
                    {usd(b.f?.avance_acum_usd)} de {usd(b.f?.ppto_actualizado_usd)}
                  </span>
                </div>
              );
            })}
          </div>
        </Seccion>

        <Seccion id="riesgos" n={4} titulo="Riesgos y qué se está haciendo" sub="Los escribe Monitoreo cada trimestre, con la medida acordada.">
          {riesgos.length === 0 ? (
            <p className="text-sm text-[#475569]">Monitoreo no registró riesgos en este periodo.</p>
          ) : (
            <ul className="space-y-3">
              {riesgos.map((r, i) => (
                <li key={i} className="flex gap-3 border-b border-[#f1f5f9] pb-3 last:border-0">
                  <span
                    className={cn(
                      "h-fit shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold capitalize",
                      r.nivel === "alto" ? "bg-[#fbe4e1] text-[#7f1d1d]" : r.nivel === "medio" ? "bg-[#fdf3d7] text-[#713f12]" : "bg-[#f1f5f9] text-[#475569]",
                    )}
                  >
                    {r.nivel}
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-[#0f172a]">{r.riesgo}</span>
                    <span className="block text-[13px] text-[#475569]">Medida: {r.medida}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Seccion>
      </div>

      {hito && (
        <Seccion id="logro" n={5} titulo="Un logro del trimestre">
          <div className="space-y-2">
            <h3 className="text-base font-semibold text-[#0f172a]">{hito.titulo}</h3>
            <p className="max-w-3xl text-sm leading-relaxed text-[#0f172a]">{hito.texto}</p>
            {hito.cita && (
              <blockquote className="max-w-3xl rounded-lg p-3 text-sm italic text-[#0f172a]" style={{ background: SUPERFICIE.suave }}>
                “{hito.cita}”{hito.autor && <span className="mt-1 block text-xs not-italic text-[#475569]">{hito.autor}</span>}
              </blockquote>
            )}
            {hito.indicador && indPorCodigo.get(hito.indicador) && (
              <p className="text-xs text-[#475569]">Aporta a: {capital(indPorCodigo.get(hito.indicador)!.denominacion)}</p>
            )}
          </div>
        </Seccion>
      )}
    </div>
  );
}
