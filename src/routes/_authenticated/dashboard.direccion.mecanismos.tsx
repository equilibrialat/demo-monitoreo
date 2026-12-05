import { montoUSD } from "@/lib/moneda";
import { LeyendaSemaforo } from "@/components/leyenda-semaforo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchEntidadesDG } from "@/lib/dg-shared";
import { fetchEstadosReporte, estadoDe } from "@/lib/estado-reportes";
import { ultimoTrimestreCerrado, etiquetaTrim } from "@/lib/periodo-supervision";
import { ESTADO_LABEL, type EstadoReporte } from "@/lib/reporte-shared";
import { AvisoEstados } from "@/components/estado-reporte-badge";
import { pct, fmtPct } from "@/lib/utils";
import { semaforoDesdePct, type SemaforoCanonico } from "@/lib/semaforo";
import { fetchAvanceFisicoEntidad, pctFisicoDe, hayAvanceFisico, NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import { ExportButton } from "@/components/export-button";
import { todayStamp } from "@/lib/export";

export const Route = createFileRoute("/_authenticated/dashboard/direccion/mecanismos")({
  component: Mecanismos,
  head: () => ({ meta: [{ title: "Mecanismos A y B — Dirección General" }] }),
});

/**
 * ZOOM-24 (B11): semáforo / avance por mecanismo A y B con datos reales y drill
 * a cada iniciativa (planificado vs ejecutado). Antes era un esqueleto con pills
 * "Sin avance aún" (B0-2). Ahora:
 *  - Avance técnico/físico ACUMULADO por entidad (F1B-01): pct_fisico de
 *    v_avance_fisico_entidad (ejecutado mensual acumulado ÷ meta_total, tope 100).
 *  - "Estado reporte" sale del motor (reporte_cabecera), S2 4-nov-2026.
 *  - Avance financiero = ejecutado / ppto vigente ACUMULADO (v_panorama_direccion).
 *    El corte por periodo financiero está ⛔ BD-2 (por eso es acumulado, no del T).
 *  - Cada fila entra al detalle de la entidad (planificado/ejecutado por actividad).
 * E0: sin ejecución = "sin avance aún" neutro, nunca rojo por ausencia.
 * Umbral único aprobado 45/65 (lib/semaforo, QW-01).
 */

const PILL: Record<SemaforoCanonico, string> = {
  verde: "pill-green",
  amarillo: "pill-amber",
  rojo: "pill-red",
  sin_meta: "pill-gray",
  sin_avance: "pill-gray",
};
const SEM_TXT: Record<SemaforoCanonico, string> = {
  verde: "En meta",
  amarillo: "Atención",
  rojo: "Riesgo",
  sin_meta: "Sin meta",
  sin_avance: "Sin avance aún",
};

const PILL_ESTADO: Record<EstadoReporte, string> = {
  no_iniciado: "pill-gray",
  en_progreso: "pill-amber",
  enviado: "pill-blue",
  en_revision: "pill-blue",
  observado: "pill-red",
  aprobado: "pill-green",
};

function SemPill({ sem, pctVal }: { sem: SemaforoCanonico; pctVal: number | null }) {
  const conDato = sem === "verde" || sem === "amarillo" || sem === "rojo";
  return (
    <span className={`pill ${PILL[sem]}`}>
      {conDato && pctVal != null ? `${fmtPct(pctVal)} · ${SEM_TXT[sem]}` : SEM_TXT[sem]}
    </span>
  );
}

function Mecanismos() {
  const [mec, setMec] = useState<"all" | "A" | "B">("all");
  // ZOOM-76: filtro por fuente de financiamiento (SECO / CM / CNM) para el
  // drill-down de iniciativas por mecanismo. Mismo patrón de chips que la dona
  // "¿Cómo se compone el presupuesto?" del panel de dirección.
  const [fuente, setFuente] = useState<"Todas" | "SECO" | "CM" | "CNM">("Todas");
  // S2: último trimestre cerrado (el que se está reportando).
  const q = ultimoTrimestreCerrado();

  const { data: entidades = [], isLoading } = useQuery({
    queryKey: ["dg-mec-ents"],
    queryFn: fetchEntidadesDG,
  });
  const entIds = useMemo(() => entidades.map((e) => e.id), [entidades]);

  // Financiero acumulado por entidad
  const { data: panorama = [] } = useQuery({
    queryKey: ["dg-mec-panorama"],
    queryFn: async () => {
      const { data } = await supabase
        .from("v_panorama_direccion" as never)
        .select("entidad_id, fuente, ppto_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd, is_demo");
      return ((data ?? []) as unknown as Array<{
        entidad_id: string;
        fuente: string | null;
        ppto_vigente_usd: number | null;
        ejecutado_usd: number | null;
        comprometido_usd: number | null;
        saldo_usd: number | null;
        is_demo: boolean;
      }>).filter((r) => !r.is_demo);
    },
  });

  // F1B-01: físico acumulado por entidad (v_avance_fisico_entidad).
  const { data: fisico } = useQuery({
    queryKey: ["dg-mec-fisico", entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: () => fetchAvanceFisicoEntidad(entIds),
  });

  // S2 · A5: estado del trimestral técnico desde el motor (reporte_cabecera).
  const { data: estados, error: errEstados, isLoading: cargEstados } = useQuery({
    queryKey: ["dg-mec-estados", q],
    queryFn: () => fetchEstadosReporte(["trimestral"], q),
  });

  const finByEnt = useMemo(() => {
    const m = new Map<string, { ppto: number; ejec: number; saldo: number }>();
    const filas = fuente === "Todas"
      ? panorama
      : panorama.filter((r) => (r.fuente ?? "").toUpperCase() === fuente);
    for (const r of filas) {
      const cur = m.get(r.entidad_id) ?? { ppto: 0, ejec: 0, saldo: 0 };
      cur.ppto += Number(r.ppto_vigente_usd ?? 0);
      cur.ejec += Number(r.ejecutado_usd ?? 0);
      // Saldo no ejecutado = vigente − ejecutado − comprometido (vista lo entrega
      // pero recalculamos por seguridad al agregar por fuente).
      cur.saldo += Number(r.ppto_vigente_usd ?? 0) - Number(r.ejecutado_usd ?? 0) - Number(r.comprometido_usd ?? 0);
      m.set(r.entidad_id, cur);
    }
    return m;
  }, [panorama, fuente]);

  // Fuentes presentes en la data (mismo orden que la dona del panel).
  const fuentesPresentes = useMemo(() => {
    const orden = ["SECO", "CM", "CNM"] as const;
    const set = new Set(panorama.map((r) => (r.fuente ?? "").toUpperCase()).filter(Boolean));
    return orden.filter((f) => set.has(f));
  }, [panorama]);
  const opcionesFuente: Array<"Todas" | "SECO" | "CM" | "CNM"> =
    fuentesPresentes.length <= 1 ? (fuentesPresentes as Array<"SECO" | "CM" | "CNM">) : ["Todas", ...(fuentesPresentes as Array<"SECO" | "CM" | "CNM">)];

  const rows = useMemo(
    () =>
      entidades.map((e) => {
        const fin = finByEnt.get(e.id);
        const fis = fisico?.get(e.id);
        const pctTec = pctFisicoDe(fis);
        const semTec = semaforoDesdePct(pctTec, { hayAvance: hayAvanceFisico(fis) });
        // Financiero E0-neutral: sin EJECUCIÓN (no solo sin ppto) = sin avance aún.
        const pctFin = fin && fin.ejec > 0 ? pct(fin.ejec, fin.ppto) : null;
        const semFin: SemaforoCanonico = fin && fin.ejec > 0 ? semaforoDesdePct(pctFin, { hayAvance: true }) : "sin_avance";
        return {
          ...e,
          pctTec,
          semTec,
          pctFin,
          semFin,
          estTec: estadoDe(estados, e.id, "trimestral"),
          vigente: fin?.ppto ?? 0,
          ejecutado: fin?.ejec ?? 0,
          saldo: fin?.saldo ?? 0,
        };
      }),
    [entidades, finByEnt, fisico, estados],
  );

  const countA = entidades.filter((e) => e.mecanismo === "A").length;
  const countB = entidades.filter((e) => e.mecanismo === "B").length;
  const filtradasMec = rows.filter((r) => mec === "all" || r.mecanismo === mec);
  // ZOOM-76: cuando hay fuente seleccionada, ordenar por saldo no ejecutado
  // descendente para identificar dónde se concentra el pendiente.
  const filtered = fuente === "Todas"
    ? filtradasMec
    : [...filtradasMec].sort((a, b) => b.saldo - a.saldo);

  const fmtUSD = (n: number) =>
    montoUSD(n, 0);

  return (
    <>
      <div className="mb-[22px]">
        <div className="dg-page-title">Mecanismos A y B</div>
        <div className="dg-page-sub">
          Avance técnico/físico y financiero acumulados por entidad · estado del trimestral técnico de {etiquetaTrim(q)} · {NOTA_ACUMULADO_FISICO}
        </div>
          <LeyendaSemaforo className="mt-1.5" />
        <div style={{ marginTop: 8 }}><AvisoEstados error={errEstados} cargando={cargEstados} /></div>
      </div>

      <div className="flex items-center justify-between gap-2.5 mb-5 flex-wrap">
        <div className="dg-seg">
          <button className={mec === "all" ? "active" : ""} onClick={() => setMec("all")}>Todas ({entidades.length})</button>
          <button className={mec === "A" ? "active" : ""} onClick={() => setMec("A")}>Mec. A ({countA})</button>
          <button className={mec === "B" ? "active" : ""} onClick={() => setMec("B")}>Mec. B ({countB})</button>
        </div>
        <span title="El export se habilita cuando las entidades registren avances.">
          <ExportButton
            kind="excel"
            label="Exportar análisis"
            filename={`mecanismos_${mec === "all" ? "todas" : mec}_${todayStamp()}`}
            disabled
            build={() => []}
          />
        </span>
      </div>

      {opcionesFuente.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] uppercase tracking-wide text-[#5f5e5a] mr-1">Fuente:</span>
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

      <div className="dg-panel">
        <div style={{ overflowX: "auto" }}>
          <table className="dg-tbl">
            <thead>
              <tr>
                <th style={{ minWidth: 190 }}>Entidad</th>
                <th>Mecanismo</th>
                <th>Cadena / Área</th>
                <th>Avance técnico/físico acumulado</th>
                <th>Avance financiero</th>
                {fuente !== "Todas" && <th style={{ textAlign: "right" }}>Vigente {fuente}</th>}
                {fuente !== "Todas" && <th style={{ textAlign: "right" }}>Ejecutado {fuente}</th>}
                {fuente !== "Todas" && <th style={{ textAlign: "right" }}>Saldo no ejecutado</th>}
                <th>Estado reporte</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="font-medium text-xs">{r.nombre}</div>
                    <div className="text-[11px] text-[#5f5e5a]">{r.region ?? "—"}</div>
                  </td>
                  <td><span className={`pill ${r.mecanismo === "A" ? "pill-blue" : "pill-green"}`}>{r.mecanismo}</span></td>
                  <td>{r.cadena_valor ?? "—"}</td>
                  <td><SemPill sem={r.semTec} pctVal={r.pctTec} /></td>
                  <td><SemPill sem={r.semFin} pctVal={r.pctFin} /></td>
                  {fuente !== "Todas" && <td className="mono" style={{ textAlign: "right" }}>{fmtUSD(r.vigente)}</td>}
                  {fuente !== "Todas" && <td className="mono" style={{ textAlign: "right" }}>{fmtUSD(r.ejecutado)}</td>}
                  {fuente !== "Todas" && (
                    <td className="mono" style={{ textAlign: "right", fontWeight: r.saldo > 0 ? 600 : 400 }}>
                      {fmtUSD(Math.max(0, r.saldo))}
                    </td>
                  )}
                  <td><span className={`pill ${PILL_ESTADO[r.estTec]}`}>{ESTADO_LABEL[r.estTec]}</span></td>
                  <td style={{ textAlign: "right" }}>
                    <Link to="/dashboard/direccion/entidad/$entidadId" params={{ entidadId: r.id }} className="inline-flex items-center gap-1 text-[11px] text-[#134e4a] hover:underline">
                      Ver detalle <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
              {!isLoading && filtered.length === 0 && (
                <tr>
                  <td colSpan={fuente === "Todas" ? 7 : 10} style={{ textAlign: "center", padding: "24px 12px" }}>
                    Sin entidades registradas para este filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
