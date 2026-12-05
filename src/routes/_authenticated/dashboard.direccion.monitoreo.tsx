import { montoUSD } from "@/lib/moneda";
import { LeyendaSemaforo } from "@/components/leyenda-semaforo";
import { CoreFiltro } from "@/components/core-filtro";
import { pasaFiltroCore, useCoreEntidad, VALOR_TODOS_CORE } from "@/lib/core-entidad";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllEntidades, currentQuarter } from "@/lib/mel-shared";
import { fetchAvanceFisicoEntidadTrimestre, pctFisicoDe, hayAvanceFisico, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { LeyendaAvanceFisico } from "@/components/leyenda-avance-fisico";
import { pct, fmtPct } from "@/lib/utils";
import { semaforoDesdePct, promedioPct, SEMAFORO_LABEL, type SemaforoCanonico } from "@/lib/semaforo";
import { ExportButton } from "@/components/export-button";
import { todayStamp } from "@/lib/export";
import { ArrowLeft, ArrowRight, Download, Loader2 } from "lucide-react";
import { descargarFinancieroTrimestre } from "@/lib/dg-descargas";
import { TrimestralView } from "./dashboard.entidad.trimestral";
import { formatFechaHora } from "@/lib/fecha";
import {
  fetchEnviosTrimestre,
  ESTADO_ENVIO_AYUDA,
  ESTADO_ENVIO_LABEL,
  ESTADO_ENVIO_ORDEN,
  type EnvioEntidad,
  type EnvioRuta,
  type EstadoEnvio,
} from "@/lib/dg-envios";

// Search params: `trim` (trimestre elegido), y para abrir el reporte de una
// entidad en modo lectura `entidad` + `tab` (tecnico | financiero | reportes).
// El lector vive en esta misma ruta para no agregar rutas nuevas al árbol.
type MonitoreoSearch = { trim?: string; entidad?: string; tab?: string };

export const Route = createFileRoute("/_authenticated/dashboard/direccion/monitoreo")({
  validateSearch: (search: Record<string, unknown>): MonitoreoSearch => ({
    trim: typeof search.trim === "string" ? search.trim : undefined,
    entidad: typeof search.entidad === "string" ? search.entidad : undefined,
    tab: typeof search.tab === "string" ? search.tab : undefined,
  }),
  component: Monitoreo,
  head: () => ({ meta: [{ title: "Monitoreo trimestral — Dirección General" }] }),
});

// ZOOM-21 (B5): antes esta pantalla era una maqueta (COHE[] con 5 entidades y
// cifras inventadas, KPIs fijos "Paso 8 de 16", "14/18"). Ahora calcula todo
// desde datos reales: técnico/físico acumulado al cierre del trimestre elegido
// desde v_avance_fisico_entidad_trimestre (F1B-03, tope 100 en BD); financiero
// acumulado desde v_panorama_direccion. El selector de trimestre filtra SOLO
// el avance técnico/físico: el corte por periodo del financiero llega con la
// mini-sesión BD-2 (por eso la columna dice "acumulado" — no se aparenta
// filtrado). Estado del ciclo y fechas límite: pendientes del calendario de
// reportes (BD-1).

const SEM_PILL_DG: Record<SemaforoCanonico, string> = {
  verde: "pill-green",
  amarillo: "pill-amber",
  rojo: "pill-red",
  sin_meta: "pill-gray",
  sin_avance: "pill-gray",
};

function fmtUSD(n: number | null | undefined) {
  return montoUSD(n, 0);
}

function trimestresDelAnio(): string[] {
  const now = new Date();
  const y = now.getFullYear();
  const qActual = Math.floor(now.getMonth() / 3) + 1;
  return Array.from({ length: qActual }, (_, i) => `${y}-Q${i + 1}`);
}

type PanoramaRow = {
  entidad_id: string;
  is_demo: boolean;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
};

const ENVIO_PILL: Record<EstadoEnvio, string> = {
  sin_avance: "pill-gray",
  elaborando: "pill-amber",
  enviado: "pill-blue",
  observado: "pill-red",
  aprobado: "pill-green",
};

function Monitoreo() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const trim = search.trim ?? currentQuarter();
  const setTrim = (t: string) => navigate({ search: (prev) => ({ ...prev, trim: t }) });
  const trimestres = trimestresDelAnio();

  if (search.entidad) {
    return (
      <LectorTrimestral
        entidadId={search.entidad}
        trim={trim}
        tab={search.tab}
        onVolver={() => navigate({ search: (prev) => ({ ...prev, entidad: undefined, tab: undefined }) })}
      />
    );
  }

  return <Tablero trim={trim} setTrim={setTrim} trimestres={trimestres} />;
}

function Tablero({ trim, setTrim, trimestres }: { trim: string; setTrim: (t: string) => void; trimestres: string[] }) {
  const navigate = useNavigate({ from: Route.fullPath });
  const [filtroEnvio, setFiltroEnvio] = useState<EstadoEnvio | "todas">("todas");
  const [filtroMec, setFiltroMec] = useState<"todos" | "A" | "B">("todos");
  const abrir = (entidadId: string, tab: "tecnico" | "financiero") =>
    navigate({ search: (prev) => ({ ...prev, trim, entidad: entidadId, tab }) });

  const { data: todasEntidades = [] } = useQuery({ queryKey: ["dg-mon-ents"], queryFn: fetchAllEntidades });
  // FE-C5: filtro por CORE (core_entidad).
  const [filtroCore, setFiltroCore] = useState<string>(VALOR_TODOS_CORE);
  const coreQ = useCoreEntidad();
  const entidades = useMemo(
    () => todasEntidades.filter((e) => pasaFiltroCore(coreQ.data, e.id, filtroCore)),
    [todasEntidades, coreQ.data, filtroCore],
  );
  const entIds = entidades.map((e) => e.id);

  const { data: envios, isLoading: cargandoEnvios, error: errorEnvios } = useQuery({
    queryKey: ["dg-mon-envios", entIds.join(","), trim],
    enabled: entIds.length > 0,
    queryFn: () => fetchEnviosTrimestre(entIds, trim),
  });

  const { data: fisicoTrim } = useQuery({
    queryKey: ["dg-mon-fisico-trim", entIds.join(","), trim],
    enabled: entIds.length > 0,
    queryFn: async () => {
      const filas = await fetchAvanceFisicoEntidadTrimestre(entIds, [trim]);
      return new Map(filas.map((f) => [f.entidad_id, f]));
    },
  });

  const { data: panorama = [] } = useQuery<PanoramaRow[]>({
    queryKey: ["dg-mon-panorama"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_panorama_direccion" as never).select("entidad_id, is_demo, ppto_vigente_usd, ejecutado_usd, comprometido_usd");
      if (error) throw error;
      return ((data ?? []) as unknown as PanoramaRow[]).filter((r) => !r.is_demo);
    },
  });

  const rows = useMemo(() => {
    return entidades.map((e) => {
      const fis = fisicoTrim?.get(e.id);
      const conAvance = hayAvanceFisico(fis);
      const pctTec = pctFisicoDe(fis);
      const semTec = semaforoDesdePct(pctTec, { hayAvance: conAvance });
      // FE-D3: el % financiero y su semáforo van sobre ejecutado ÷ vigente
      // (semáforo único 45/65 de lib/semaforo); lo comprometido no entra.
      const finEnt = panorama.filter((p) => p.entidad_id === e.id);
      const ppto = finEnt.reduce((s, p) => s + Number(p.ppto_vigente_usd ?? 0), 0);
      const avUsd = finEnt.reduce((s, p) => s + Number(p.ejecutado_usd ?? 0), 0);
      const pctFin = pct(avUsd, ppto);
      const semFin = semaforoDesdePct(pctFin, { hayAvance: ppto > 0 });
      const brecha = pctTec !== null && pctFin !== null ? pctTec - pctFin : null;
      return { ...e, pctTec, semTec, pctFin, semFin, brecha, conAvance, ppto, avUsd };
    });
  }, [entidades, fisicoTrim, panorama]);

  const conAvance = rows.filter((r) => r.conAvance).length;
  const avgTec = promedioPct(rows.map((r) => r.pctTec));
  const avgFin = promedioPct(rows.map((r) => r.pctFin));

  const porMec = (m: "A" | "B") => {
    const rs = rows.filter((r) => r.mecanismo === m);
    const tec = promedioPct(rs.map((r) => r.pctTec));
    const ppto = rs.reduce((s, r) => s + r.ppto, 0);
    const avUsd = rs.reduce((s, r) => s + r.avUsd, 0);
    return { n: rs.length, tec, fin: pct(avUsd, ppto), ppto, avUsd };
  };
  const mecA = porMec("A");
  const mecB = porMec("B");

  return (
    <>
      <div className="mb-[22px]">
        <div className="dg-page-title">Monitoreo trimestral · {trim}</div>
        <div className="dg-page-sub">Quién envió su informe trimestral, quién lo está elaborando y quién no tiene avance; y el avance consolidado técnico-financiero por entidad.</div>
          <LeyendaSemaforo className="mt-1.5" />
        <div className="text-[11px] text-[#a09f9a] mt-1">
          El estado del ciclo y las fechas límite de reportes se mostrarán cuando se configure el calendario del programa.
        </div>
      </div>

      <div className="flex items-center justify-between gap-2.5 mb-5 flex-wrap">
        <div className="dg-seg" role="group" aria-label="Trimestre">
          {trimestres.map((t) => (
            <button key={t} className={trim === t ? "active" : ""} onClick={() => setTrim(t)}>{t.replace("-", " · ")}</button>
          ))}
        </div>
        <CoreFiltro value={filtroCore} onChange={setFiltroCore} />
        <span title={rows.length === 0 ? "El export se habilita cuando haya entidades." : undefined}>
          <ExportButton
            kind="excel"
            label="Exportar"
            filename={`monitoreo_${trim}_${todayStamp()}`}
            disabled={rows.length === 0}
            build={() => [{
              name: `Envíos ${trim}`,
              columns: [
                { header: "Entidad", key: "entidad", width: 34 },
                { header: "Mecanismo", key: "mec", width: 11 },
                { header: "Técnico", key: "tec", width: 14 },
                { header: "Técnico en manos de", key: "tecManos", width: 18 },
                { header: "Productos reportados", key: "prod", width: 12 },
                { header: "Financiero", key: "fin", width: 14 },
                { header: "Financiero en manos de", key: "finManos", width: 18 },
                { header: "Comprobantes SECO", key: "seco", width: 12 },
                { header: "Comprobantes CM", key: "cm", width: 12 },
                { header: "Valorizaciones CNM", key: "cnm", width: 12 },
              ],
              rows: rows.map((r) => {
                const env = envios?.get(r.id);
                return {
                  entidad: r.nombre,
                  mec: r.mecanismo,
                  tec: env ? ESTADO_ENVIO_LABEL[env.tec.estado] : "—",
                  tecManos: env?.tec.enManos ?? "",
                  prod: env?.productosTec ?? 0,
                  fin: env ? ESTADO_ENVIO_LABEL[env.fin.estado] : "—",
                  finManos: env?.fin.enManos ?? "",
                  seco: env?.compSeco ?? 0,
                  cm: env?.compCm ?? 0,
                  cnm: env?.cnm ?? 0,
                };
              }),
            }, {
              name: `Monitoreo ${trim}`,
              columns: [
                { header: "Entidad", key: "entidad", width: 34 },
                { header: "Mecanismo", key: "mec", width: 11 },
                { header: `Avance técnico/físico acumulado a ${trim} (%)`, key: "tec", width: 26 },
                { header: "% ejecutado acumulado (ejecutado ÷ vigente)", key: "fin", width: 28 },
                { header: "Brecha T-F (pp)", key: "brecha", width: 15 },
                { header: "Semáforo", key: "sem", width: 16 },
              ],
              rows: rows.map((r) => ({
                entidad: r.nombre,
                mec: r.mecanismo,
                tec: r.pctTec !== null ? Math.round(r.pctTec) : "Sin avance aún",
                fin: r.pctFin !== null ? Math.round(r.pctFin) : "Sin avance aún",
                brecha: r.brecha !== null ? Math.round(r.brecha) : "—",
                sem: SEMAFORO_LABEL[r.semTec],
              })),
            }]}
          />
        </span>
      </div>

      <EnviosTrimestre
        trim={trim}
        rows={rows}
        envios={envios}
        cargando={cargandoEnvios}
        error={errorEnvios ? String((errorEnvios as Error).message ?? errorEnvios) : null}
        filtroEnvio={filtroEnvio}
        setFiltroEnvio={setFiltroEnvio}
        filtroMec={filtroMec}
        setFiltroMec={setFiltroMec}
        abrir={abrir}
      />

      <div className="dg-kpi-grid">
        <div className="dg-kpi">
          <div className="dg-kpi-bar navy" />
          <div className="dg-kpi-label">Entidades</div>
          <div className="dg-kpi-value">{entidades.length || "—"}</div>
          <div className="dg-kpi-meta">Mec. A: {rows.filter((r) => r.mecanismo === "A").length} · Mec. B: {rows.filter((r) => r.mecanismo === "B").length}</div>
        </div>
        <div className="dg-kpi">
          <div className="dg-kpi-bar blue" />
          <div className="dg-kpi-label">Con avance al cierre de {trim}</div>
          <div className="dg-kpi-value">{conAvance}<span className="text-base font-normal">/{entidades.length || "—"}</span></div>
          <div className="dg-kpi-meta">{conAvance === 0 ? "Las entidades aún no registran avance físico a este trimestre" : "Entidades con avance físico registrado (acumulado)"}</div>
        </div>
        <div className="dg-kpi">
          <div className="dg-kpi-bar" />
          <div className="dg-kpi-label">Avance técnico/físico promedio</div>
          <div className="dg-kpi-value">{avgTec !== null ? fmtPct(avgTec) : "—"}</div>
          <div className="dg-kpi-meta">{avgTec !== null ? `Promedio de entidades, acumulado al cierre de ${trim}` : "Sin avance aún"}</div>
          <LeyendaAvanceFisico className="mt-2" filas={entidades.map((e) => fisicoTrim?.get(e.id))} totalEntidades={entidades.length} corte={`al cierre de ${trim}`} />
        </div>
        <div className="dg-kpi">
          <div className="dg-kpi-bar amber" />
          <div className="dg-kpi-label">% ejecutado promedio</div>
          <div className="dg-kpi-value">{avgFin !== null ? fmtPct(avgFin) : "—"}</div>
          <div className="dg-kpi-meta">{avgFin !== null ? `Promedio de ${rows.filter((r) => r.pctFin !== null).length} de ${rows.length} entidades: ejecutado ÷ presupuesto vigente (lo comprometido no entra), acumulado a hoy` : "Sin ejecución registrada aún"}</div>
        </div>
      </div>

      <div className="dg-grid-2 mb-[26px]">
        <div className="dg-panel">
          <div className="dg-panel-head"><div className="dg-section-title">Avance técnico/físico por mecanismo · acumulado a {trim}</div></div>
          <div className="dg-panel-body">
            <MecBar tag="A" nombre="Políticas públicas" pctValor={mecA.tec} detalle={`${mecA.n} entidades`} fill="dg-fill-blue" />
            <MecBar tag="B" nombre="Cadenas de valor" pctValor={mecB.tec} detalle={`${mecB.n} entidades`} fill="dg-fill-green" ultimo />
          </div>
        </div>
        <div className="dg-panel">
          <div className="dg-panel-head"><div className="dg-section-title">% ejecutado por mecanismo · acumulado (ejecutado ÷ vigente)</div></div>
          <div className="dg-panel-body">
            <MecBar tag="A" nombre="Políticas públicas" pctValor={mecA.fin} detalle={`${fmtUSD(mecA.avUsd)} ejecutado de ${fmtUSD(mecA.ppto)} vigente (USD)`} fill="dg-fill-blue" />
            <MecBar tag="B" nombre="Cadenas de valor" pctValor={mecB.fin} detalle={`${fmtUSD(mecB.avUsd)} ejecutado de ${fmtUSD(mecB.ppto)} vigente (USD)`} fill="dg-fill-green" ultimo />
          </div>
        </div>
      </div>

      <div className="dg-section">
        <div className="dg-section-head">
          <div className="dg-section-title">Coherencia técnico-financiera por entidad</div>
        </div>
        <div className="dg-panel">
          <div className="dg-panel-head"><div className="text-[11px] text-[#5f5e5a]">Un avance técnico/físico significativamente mayor al financiero puede indicar actividades no costeadas; uno financiero mayor al técnico, riesgo de gasto sin respaldo operativo. El técnico/físico es el acumulado al cierre de {trim}; el financiero es acumulado a hoy. {NOTA_ACUMULADO_FISICO}</div></div>
          <div style={{ overflowX: "auto" }}>
            <table className="dg-tbl">
              <thead><tr><th style={{ minWidth: 190 }}>Entidad</th><th>Mec.</th><th>Avance técnico/físico · acum. {trim}</th><th>% ejecutado · acum. (ejecutado ÷ vigente)</th><th>Brecha T-F</th><th>Semáforo de ejecución</th><th>Semáforo técnico</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="font-medium text-xs">{r.nombre}</div>
                      <div className="text-[11px] text-[#5f5e5a]">{r.region ?? "—"}</div>
                    </td>
                    <td><span className={`pill ${r.mecanismo === "A" ? "pill-blue" : "pill-green"}`}>{r.mecanismo}</span></td>
                    <td>{r.pctTec !== null ? fmtPct(r.pctTec) : <span className="pill pill-gray">Sin avance aún</span>}</td>
                    <td>{r.pctFin !== null ? fmtPct(r.pctFin) : <span className="pill pill-gray">Sin ejecución aún</span>}</td>
                    <td className="text-xs">{r.brecha !== null ? `${r.brecha >= 0 ? "+" : "−"}${Math.abs(Math.round(r.brecha))}pp` : "—"}</td>
                    <td><span className={`pill ${SEM_PILL_DG[r.semFin]}`}>{SEMAFORO_LABEL[r.semFin]}</span></td>
                    <td><span className={`pill ${SEM_PILL_DG[r.semTec]}`}>{SEMAFORO_LABEL[r.semTec]}</span></td>
                    <td>
                      <Link
                        to="/dashboard/direccion/entidad/$entidadId"
                        params={{ entidadId: r.id }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#185fa5] hover:underline"
                      >
                        entrar <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: "center", padding: "24px 12px" }}>Sin entidades registradas.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

function MecBar({ tag, nombre, pctValor, detalle, fill, ultimo }: { tag: "A" | "B"; nombre: string; pctValor: number | null; detalle: string; fill: string; ultimo?: boolean }) {
  return (
    <div className={ultimo ? undefined : "mb-4"}>
      <div className="flex justify-between items-center mb-1.5">
        <span className="text-xs font-medium flex items-center gap-1.5">
          <span className={`pill ${tag === "A" ? "pill-blue" : "pill-green"}`} style={{ fontSize: 10 }}>{tag}</span> {nombre}
        </span>
        <span className="text-[13px] font-semibold">{pctValor !== null ? fmtPct(pctValor) : "Sin avance aún"}</span>
      </div>
      <div className="dg-progress"><div className={fill} style={{ width: `${Math.min(100, Math.max(0, pctValor ?? 0))}%` }} /></div>
      <div className="text-[10px] text-[#a09f9a] mt-1">{detalle}</div>
    </div>
  );
}

type FilaEntidad = { id: string; nombre: string; mecanismo: "A" | "B"; region: string | null };

function EnviosTrimestre({
  trim,
  rows,
  envios,
  cargando,
  error,
  filtroEnvio,
  setFiltroEnvio,
  filtroMec,
  setFiltroMec,
  abrir,
}: {
  trim: string;
  rows: FilaEntidad[];
  envios: Map<string, EnvioEntidad> | undefined;
  cargando: boolean;
  error: string | null;
  filtroEnvio: EstadoEnvio | "todas";
  setFiltroEnvio: (f: EstadoEnvio | "todas") => void;
  filtroMec: "todos" | "A" | "B";
  setFiltroMec: (m: "todos" | "A" | "B") => void;
  abrir: (entidadId: string, tab: "tecnico" | "financiero") => void;
}) {
  // Descarga directa: técnico = el mismo Excel del informe trimestral técnico que
  // baja la entidad (fila 189); financiero = un Excel con las tres partidas.
  const [descargando, setDescargando] = useState<{ id: string; ruta: "tec" | "fin" } | null>(null);

  const descargarTecnico = async (r: FilaEntidad) => {
    if (descargando) return;
    setDescargando({ id: r.id, ruta: "tec" });
    try {
      const { descargarInformeTrimestralTecnico } = await import("@/lib/informe-trimestral-tecnico-excel");
      await descargarInformeTrimestralTecnico({ entidadId: r.id, periodo: trim });
      toast.success("Excel del informe trimestral técnico descargado");
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el Excel del informe trimestral técnico. Vuelve a intentarlo o ábrelo con Ver.");
    } finally {
      setDescargando(null);
    }
  };
  const descargarFinanciero = async (r: FilaEntidad) => {
    if (descargando) return;
    setDescargando({ id: r.id, ruta: "fin" });
    try {
      const n = await descargarFinancieroTrimestre({
        entidadId: r.id,
        entidadNombre: r.nombre,
        mecanismo: r.mecanismo,
        periodo: trim,
      });
      toast.success(`Excel descargado: SECO ${n.seco} · CM ${n.cm} · CNM ${n.cnm}`);
    } catch (e) {
      console.error(e);
      toast.error(`No se pudo generar el Excel: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setDescargando(null);
    }
  };

  const delMec = rows.filter((r) => filtroMec === "todos" || r.mecanismo === filtroMec);
  const contar = (estado: EstadoEnvio, ruta: "tec" | "fin") =>
    delMec.filter((r) => envios?.get(r.id)?.[ruta].estado === estado).length;
  const visibles = delMec.filter((r) => {
    if (filtroEnvio === "todas") return true;
    const env = envios?.get(r.id);
    return env?.tec.estado === filtroEnvio || env?.fin.estado === filtroEnvio;
  });

  return (
    <div className="dg-section">
      <div className="dg-section-head flex-wrap gap-2">
        <div className="dg-section-title">Estado de envío del informe trimestral · {trim}</div>
        <div className="dg-seg" role="group" aria-label="Mecanismo">
          {(["todos", "A", "B"] as const).map((m) => (
            <button key={m} className={filtroMec === m ? "active" : ""} onClick={() => setFiltroMec(m)}>
              {m === "todos" ? "Todos" : `Mec. ${m}`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-2.5 mb-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        {ESTADO_ENVIO_ORDEN.map((e) => {
          const activo = filtroEnvio === e;
          return (
            <button
              key={e}
              type="button"
              onClick={() => setFiltroEnvio(activo ? "todas" : e)}
              aria-pressed={activo}
              title={ESTADO_ENVIO_AYUDA[e]}
              className="text-left bg-white rounded-[11px] px-3.5 py-2.5 transition-shadow hover:shadow-sm"
              style={{ border: activo ? "1.5px solid #0f1f3d" : "1px solid #e0dfd8" }}
            >
              <span className={`pill ${ENVIO_PILL[e]}`}>{ESTADO_ENVIO_LABEL[e]}</span>
              <div className="flex gap-4 mt-2 text-[11px] text-[#5f5e5a]">
                <span>Técnico <b className="text-[15px] text-[#1a1a18] ml-0.5">{envios ? contar(e, "tec") : "—"}</b></span>
                <span>Financiero <b className="text-[15px] text-[#1a1a18] ml-0.5">{envios ? contar(e, "fin") : "—"}</b></span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="dg-panel">
        <div className="dg-panel-head">
          <div className="text-[11px] text-[#5f5e5a]">
            "En elaboración" significa que la entidad ya cargó información del trimestre pero aún no envía ese reporte.
            "Ver" abre el reporte en modo lectura. "Descargar" se habilita cuando la entidad ya lo envió: el técnico baja en Excel (informe trimestral técnico) y el financiero en otro Excel con SECO, contrapartida monetaria y no monetaria.
            {filtroEnvio !== "todas" && (
              <>
                {" "}Filtrando: <b>{ESTADO_ENVIO_LABEL[filtroEnvio]}</b> ·{" "}
                <button type="button" className="text-[#185fa5] hover:underline" onClick={() => setFiltroEnvio("todas")}>ver todas</button>
              </>
            )}
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="dg-tbl">
            <thead>
              <tr>
                <th style={{ minWidth: 190 }}>Entidad</th>
                <th>Mec.</th>
                <th style={{ minWidth: 220 }}>Técnico</th>
                <th style={{ minWidth: 260 }}>Financiero</th>
              </tr>
            </thead>
            <tbody>
              {error && (
                <tr><td colSpan={4} style={{ padding: "16px 14px", color: "#a32d2d" }}>No se pudo leer el estado de envío: {error}</td></tr>
              )}
              {!error && cargando && (
                <tr><td colSpan={4} style={{ textAlign: "center", padding: "20px 12px", color: "#5f5e5a" }}>Cargando estado de envío…</td></tr>
              )}
              {!error && !cargando && visibles.map((r) => {
                const env = envios?.get(r.id);
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="font-medium text-xs">{r.nombre}</div>
                      <div className="text-[11px] text-[#5f5e5a]">{r.region ?? "—"}</div>
                    </td>
                    <td><span className={`pill ${r.mecanismo === "A" ? "pill-blue" : "pill-green"}`}>{r.mecanismo}</span></td>
                    <td>
                      {env ? (
                        <CeldaEnvio
                          ruta={env.tec}
                          detalle={env.productosTec === 0 ? "Sin productos reportados" : `${env.productosTec} producto${env.productosTec === 1 ? "" : "s"} reportado${env.productosTec === 1 ? "" : "s"}`}
                          onAbrir={() => abrir(r.id, "tecnico")}
                          onDescargar={() => descargarTecnico(r)}
                          descargando={descargando?.id === r.id && descargando.ruta === "tec"}
                          ocupado={!!descargando}
                          ayudaDescarga="Descarga el Excel del informe trimestral técnico"
                        />
                      ) : "—"}
                    </td>
                    <td>
                      {env ? (
                        <CeldaEnvio
                          ruta={env.fin}
                          detalle={
                            env.compSeco + env.compCm + env.cnm === 0
                              ? "Sin registros en el trimestre"
                              : `SECO ${env.compSeco} · CM ${env.compCm} · CNM ${env.cnm}`
                          }
                          onAbrir={() => abrir(r.id, "financiero")}
                          onDescargar={() => descargarFinanciero(r)}
                          descargando={descargando?.id === r.id && descargando.ruta === "fin"}
                          ocupado={!!descargando}
                          ayudaDescarga="Descarga un Excel con SECO, contrapartida monetaria y no monetaria registrados en el trimestre"
                        />
                      ) : "—"}
                    </td>
                  </tr>
                );
              })}
              {!error && !cargando && visibles.length === 0 && (
                <tr><td colSpan={4} style={{ textAlign: "center", padding: "20px 12px", color: "#5f5e5a" }}>Ninguna entidad en este estado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// La descarga se habilita cuando la entidad ya envió esa ruta (incluye en
// revisión, observado y aprobado); en "Elaborando" el contenido aún puede cambiar.
const SE_PUEDE_DESCARGAR: Record<EstadoEnvio, boolean> = {
  sin_avance: false,
  elaborando: false,
  enviado: true,
  observado: true,
  aprobado: true,
};

function CeldaEnvio({
  ruta,
  detalle,
  onAbrir,
  onDescargar,
  descargando,
  ocupado,
  ayudaDescarga,
}: {
  ruta: EnvioRuta;
  detalle: string;
  onAbrir: () => void;
  onDescargar: () => void;
  descargando: boolean;
  ocupado: boolean;
  ayudaDescarga: string;
}) {
  const puedeDescargar = SE_PUEDE_DESCARGAR[ruta.estado];
  const vacio = ruta.estado === "sin_avance";
  const nota =
    ruta.estado === "enviado" && ruta.enManos
      ? `En manos de: ${ruta.enManos}`
      : ruta.enviadoAt && ruta.estado !== "elaborando" && ruta.estado !== "sin_avance"
        ? `La entidad lo envió el ${formatFechaHora(ruta.enviadoAt)}${ruta.autor ? ` (${ruta.autor})` : ""}`
        : null;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <span className={`pill ${ENVIO_PILL[ruta.estado]}`}>{ESTADO_ENVIO_LABEL[ruta.estado]}</span>
        <div className="text-[11px] text-[#5f5e5a] mt-1">{detalle}</div>
        {nota && <div className="text-[10px] text-[#a09f9a] mt-0.5">{nota}</div>}
      </div>
      <div className="flex gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onAbrir}
          className="dg-btn dg-btn-outline dg-btn-sm"
          style={vacio ? { color: "#a09f9a" } : undefined}
          title={vacio ? "No hay información cargada en este trimestre" : "Abrir el reporte en modo lectura"}
        >
          Ver <ArrowRight className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={onDescargar}
          disabled={!puedeDescargar || ocupado}
          className="dg-btn dg-btn-outline dg-btn-sm disabled:cursor-not-allowed"
          style={!puedeDescargar ? { color: "#c9c8c2" } : undefined}
          title={puedeDescargar ? ayudaDescarga : "Se habilita cuando la entidad envíe este reporte"}
          aria-label="Descargar"
        >
          {descargando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
          Descargar
        </button>
      </div>
    </div>
  );
}

function LectorTrimestral({ entidadId, trim, tab, onVolver }: { entidadId: string; trim: string; tab?: string; onVolver: () => void }) {
  const { data: entidad } = useQuery({
    queryKey: ["dg-lector-entidad", entidadId],
    queryFn: async () => {
      const { data } = await supabase.from("entidades").select("id, nombre, mecanismo").eq("id", entidadId).single();
      return data;
    },
  });
  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <button type="button" onClick={onVolver} className="dg-btn dg-btn-outline dg-btn-sm">
          <ArrowLeft className="h-3 w-3" /> Volver al estado de envíos
        </button>
        <div className="text-[11px] text-[#5f5e5a]">
          {entidad ? <><b className="text-[#1a1a18]">{entidad.nombre}</b> · Mec. {entidad.mecanismo} · </> : null}
          Modo lectura: sin edición. Las descargas están en cada pestaña.
        </div>
      </div>
      <div className="bg-white border border-[#e0dfd8] rounded-[13px] p-4">
        <TrimestralView key={`${entidadId}|${trim}|${tab ?? ""}`} entidadId={entidadId} canEdit={false} initialPeriodo={trim} initialTab={tab} />
      </div>
    </>
  );
}
