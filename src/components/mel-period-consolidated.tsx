import { CoreFiltro } from "@/components/core-filtro";
import { pasaFiltroCore, useCoreEntidad, VALOR_TODOS_CORE } from "@/lib/core-entidad";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  fetchAllEntidades, fetchActMap,
  fetchEntidadesConMensualIniciado, fetchEntidadesConTrimestralTecnicoIniciado,
} from "@/lib/mel-shared";
import { pct, fmtPct } from "@/lib/utils";
import { promedioPct } from "@/lib/semaforo";
import { NOTA_ACUMULADO_FISICO } from "@/lib/avance-fisico";
import {
  fetchCabecerasControl, fetchPasosActivos, fetchUltimasObservaciones, fetchTraza, seccionLabel,
  type PasoPendiente, type ReporteCabecera, type ReporteEvento, type TipoReporte,
} from "@/lib/no-objecion";
import { perfilPeldanoLabel } from "@/lib/reporte-shared";
import { ChipsFiltroEstado } from "@/components/mel-chips-filtro-estado";
import { formatFechaHora } from "@/lib/fecha";

const ESTADO_VARIANT: Record<string, { label: string; cls: string }> = {
  aprobado: { label: "Aprobado", cls: "bg-marca-claro text-primary" },
  en_revision: { label: "En revisión", cls: "bg-acompana-claro text-acompana" },
  enviado: { label: "Enviado", cls: "bg-acompana-claro text-acompana" },
  observado: { label: "Observado", cls: "bg-red-100 text-red-800" },
  borrador: { label: "Borrador", cls: "bg-amber-50 text-amber-800" },
  no_iniciado: { label: "Sin iniciar", cls: "bg-muted text-muted-foreground" },
};

/**
 * ZOOM-63 / REC-04: estado de ENVÍO del reporte por entidad. Antes salía de
 * avance_cabecera.estado (columna vestigial). Ahora, cuando se pasa `motorTipos`,
 * el estado se lee del MOTOR de no-objeción (reporte_cabecera) — la MISMA fuente
 * que ven la entidad y los revisores — y se enriquece con "en manos de quién"
 * (peldaño activo) y "quién observó" (traza). Solo lectura.
 */
const ENVIO_ESTADO = {
  sin_iniciar: { label: "Sin iniciar", cls: "bg-muted text-muted-foreground", orden: 0 },
  en_proceso: { label: "En proceso", cls: "bg-amber-50 text-amber-800", orden: 1 },
  observado: { label: "Observado", cls: "bg-red-100 text-red-800", orden: 2 },
  enviado: { label: "Enviado", cls: "bg-acompana-claro text-acompana", orden: 3 },
  aprobado: { label: "Aprobado", cls: "bg-marca-claro text-primary", orden: 4 },
} as const;
type EnvioKey = keyof typeof ENVIO_ESTADO;

const TIPO_LABEL: Record<string, string> = {
  mensual: "Mensual",
  trimestral: "Técnico",
  trimestral_financiero: "Financiero",
};

const ACCION_LABEL: Record<string, string> = {
  enviado: "Enviado",
  visado: "No objeción",
  observado: "Observado / devuelto",
  aprobado: "Aprobado (no objeción final)",
};

/**
 * Estado de envío desde el motor. Preserva la distinción Sin iniciar (no hay
 * cabecera en el motor y no hay contenido) vs En proceso (borrador guardado),
 * replicando el fallback de la entidad: `motorEstado ?? (contenido ? en_progreso
 * : no_iniciado)`.
 */
function bucketMotor(motorEstado: string | null | undefined, tieneContenido: boolean): EnvioKey {
  switch (motorEstado) {
    case "aprobado": return "aprobado";
    case "observado": return "observado";
    case "enviado":
    case "en_revision": return "enviado";
    case "en_progreso": return "en_proceso";
    default: return tieneContenido ? "en_proceso" : "sin_iniciar";
  }
}

export function MelPeriodConsolidated({
  title,
  subtitle,
  periodo,
  mecanismo = "todos",
  showEntityDrilldown = false,
  motorTipos,
  modoAsesora = false,
}: {
  title: string;
  subtitle: string;
  periodo: string;
  mecanismo?: "todos" | "A" | "B";
  showEntityDrilldown?: boolean;
  /** REC-04: si se pasa, superpone el estado del MOTOR de no-objeción (estado +
   *  peldaño activo + observación) para esos tipos. Sin él, vista de avance
   *  (semestral/anual quedan intactos). */
  motorTipos?: TipoReporte[];
  /** ASESORA-16NOV filas 98 a 103 (consulta por estado del mensual de la asesora):
   *  sin columna de mecanismo ni "En manos de"; la columna del tipo se llama
   *  "Estado"; "Aprobadas" pasa a "Acción" con el botón Consultar (abre la pestaña
   *  Reporte mensual de la entidad en Iniciativas); selector por entidad; debajo de
   *  cada entidad, "Regional · región" o "Nacional". */
  modoAsesora?: boolean;
}) {
  const navigate = useNavigate();
  const [filtroEntidad, setFiltroEntidad] = useState<string>("todas");
  const { data: allEntidades = [] } = useQuery({ queryKey: ["mel-ents"], queryFn: fetchAllEntidades });
  // FE-C5: filtro por CORE (core_entidad). Sin asignaciones legibles, no aparece.
  const [filtroCore, setFiltroCore] = useState<string>(VALOR_TODOS_CORE);
  const coreQ = useCoreEntidad();
  const entidades = (mecanismo === "todos" ? allEntidades : allEntidades.filter((e) => e.mecanismo === mecanismo))
    .filter((e) => pasaFiltroCore(coreQ.data, e.id, filtroCore));
  const entIds = entidades.map((e) => e.id);
  const [expanded, setExpanded] = useState<string | null>(null);
  // MEL-CHIPS: filtro múltiple por estado del motor sobre "Detalle por entidad".
  const [estadosSeleccionados, setEstadosSeleccionados] = useState<Set<string>>(new Set());
  const conMotor = !!motorTipos && motorTipos.length > 0;
  const tipos = motorTipos ?? [];

  // Avance (aprobadas/progreso por entidad). Se conserva en ambas vistas.
  const { data: agg } = useQuery({
    queryKey: ["mel-period", periodo, entIds.join(",")],
    enabled: entIds.length > 0,
    queryFn: async () => {
      const map = await fetchActMap(entIds);
      const avRes = map.actIds.length
        ? await supabase.from("avance_operativo").select("actividad_id, estado").in("actividad_id", map.actIds).eq("periodo", periodo)
        : { data: [] };
      return { ...map, rows: (avRes.data ?? []) as Array<{ actividad_id: string; estado: string }> };
    },
  });

  // REC-04: estado del motor de no-objeción (solo cuando conMotor).
  const { data: motor } = useQuery({
    queryKey: ["mel-motor", periodo, tipos.join(","), entIds.join(",")],
    enabled: conMotor && entIds.length > 0,
    queryFn: async () => {
      const [cabeceras, pasos] = await Promise.all([
        fetchCabecerasControl(tipos, periodo),
        fetchPasosActivos(tipos, periodo),
      ]);
      const scoped = cabeceras.filter((c) => entIds.includes(c.entidad_id));
      const [obs, mensualIni, trimTecIni] = await Promise.all([
        fetchUltimasObservaciones(scoped.map((c) => c.id)),
        tipos.includes("mensual") ? fetchEntidadesConMensualIniciado(entIds, periodo) : Promise.resolve(new Set<string>()),
        tipos.includes("trimestral") ? fetchEntidadesConTrimestralTecnicoIniciado(entIds, periodo) : Promise.resolve(new Set<string>()),
      ]);
      const cabPorEntTipo = new Map<string, ReporteCabecera>();
      scoped.forEach((c) => cabPorEntTipo.set(`${c.entidad_id}|${c.tipo_reporte}`, c));
      const pasoPorEntTipo = new Map<string, PasoPendiente>();
      pasos.forEach((p) => pasoPorEntTipo.set(`${p.entidad_id}|${p.tipo_reporte}`, p));
      // La traza viene más reciente primero: el primero por cabecera es la última observación.
      const obsPorCab = new Map<string, ReporteEvento>();
      obs.forEach((o) => { if (!obsPorCab.has(o.cabecera_id)) obsPorCab.set(o.cabecera_id, o); });
      return { cabPorEntTipo, pasoPorEntTipo, obsPorCab, mensualIni, trimTecIni };
    },
  });

  const entConAvanceMes = new Set(
    (agg?.rows ?? []).map((r) => agg?.actToEnt[r.actividad_id]).filter((x): x is string => !!x),
  );

  function celda(entidadId: string, tipo: TipoReporte) {
    const cab = motor?.cabPorEntTipo.get(`${entidadId}|${tipo}`);
    // Fallback de "en proceso" (borrador) replicando la lógica de la entidad:
    // mensual y trimestral técnico derivan en_progreso de su contenido; el
    // trimestral financiero NO (solo motor).
    // SUP-EST-02: en el mensual también cuenta como borrador tener avance guardado en
    // avance_operativo del mes (aunque no exista fila en avance_cabecera).
    const tieneContenido =
      tipo === "mensual" ? !!motor?.mensualIni.has(entidadId) || entConAvanceMes.has(entidadId)
      : tipo === "trimestral" ? !!motor?.trimTecIni.has(entidadId)
      : false;
    const bucket = bucketMotor(cab?.estado, tieneContenido);
    const paso = motor?.pasoPorEntTipo.get(`${entidadId}|${tipo}`);
    const obs = cab ? motor?.obsPorCab.get(cab.id) : undefined;
    return { cab, bucket, paso, obs };
  }

  function enManosDe(c: ReturnType<typeof celda>): { texto: string; sub: string } {
    switch (c.bucket) {
      case "enviado":
        return {
          texto: c.paso ? perfilPeldanoLabel(c.paso.perfil_requerido) : "En revisión",
          sub: c.paso?.es_paso_final ? "peldaño final" : "",
        };
      case "observado":
        return {
          texto: "Devuelto a la entidad",
          sub: c.obs ? `Observado por ${perfilPeldanoLabel(c.obs.perfil)}` : "Observado",
        };
      case "aprobado":
        return { texto: "Finalizado", sub: "" };
      case "en_proceso":
        return { texto: "Con la entidad", sub: "borrador" };
      default:
        return { texto: "—", sub: "" };
    }
  }

  const rowsBase = entidades.map((e) => {
    const actEnt = Object.keys(agg?.actToEnt ?? {}).filter((aid) => agg!.actToEnt[aid] === e.id);
    const avs = (agg?.rows ?? []).filter((a) => actEnt.includes(a.actividad_id));
    const total = actEnt.length;
    const aprobados = avs.filter((a) => a.estado === "aprobado").length;
    const enviados = avs.filter((a) => ["enviado", "en_revision", "aprobado"].includes(a.estado)).length;
    let dominante = "no_iniciado";
    const counts: Record<string, number> = {};
    avs.forEach((a) => { counts[a.estado] = (counts[a.estado] ?? 0) + 1; });
    let best = 0;
    Object.entries(counts).forEach(([k, v]) => { if (v > best) { best = v; dominante = k; } });
    // REC-04: orden de "pendientes primero" según el peor bucket del motor entre sus tipos.
    // MEL-CHIPS: bucketsFila = estados de envío de esta entidad (uno por tipo), fuente
    // del filtro por estado. Mismo cálculo que alimenta los conteos de los chips.
    const bucketsFila = conMotor ? tipos.map((t) => celda(e.id, t).bucket as string) : [];
    const ordenMotor = conMotor
      ? Math.min(...bucketsFila.map((b) => ENVIO_ESTADO[b as EnvioKey].orden))
      : 0;
    return { ...e, total, aprobados, enviados, dominante, ordenMotor, bucketsFila };
  });
  const rows = conMotor
    ? [...rowsBase].sort((a, b) => a.ordenMotor - b.ordenMotor || a.nombre.localeCompare(b.nombre))
    : rowsBase;
  // MEL-CHIPS: Set vacío → todas las filas; si hay estados seleccionados, la fila entra
  // cuando alguno de sus reportes (tipos) está en un estado seleccionado. Compone con el
  // filtro de mecanismo, ya aplicado sobre `entidades`. Solo afecta a la LISTA: los
  // agregados y conteos de arriba siguen sobre el conjunto completo del periodo.
  const rowsPorEstado = estadosSeleccionados.size === 0
    ? rows
    : rows.filter((r) => r.bucketsFila.some((b) => estadosSeleccionados.has(b)));
  const rowsVisibles = filtroEntidad === "todas" ? rowsPorEstado : rowsPorEstado.filter((r) => r.id === filtroEntidad);

  const totalEnt = rows.length;
  const completos = rows.filter((r) => r.total > 0 && r.aprobados === r.total).length;
  const enviadosOK = rows.filter((r) => r.total > 0 && r.enviados === r.total).length;
  const totalAct = rows.reduce((s, r) => s + r.total, 0);
  const totalAprobAct = rows.reduce((s, r) => s + r.aprobados, 0);
  const pctPrograma = pct(totalAprobAct, totalAct);

  // REC-04: conteo de REPORTES (entidad × tipo) por estado del motor.
  const buckets = conMotor
    ? entidades.flatMap((e) => tipos.map((t) => celda(e.id, t).bucket))
    : [];
  const conteoEnvio = (Object.keys(ENVIO_ESTADO) as EnvioKey[]).map((k) => ({
    key: k,
    ...ENVIO_ESTADO[k],
    n: buckets.filter((b) => b === k).length,
  }));

  const nCols = conMotor
    ? modoAsesora
      ? (showEntityDrilldown ? 1 : 0) + 2 + tipos.length
      : (showEntityDrilldown ? 1 : 0) + 3 + tipos.length * 2
    : (showEntityDrilldown ? 1 : 0) + 5;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {modoAsesora && (
            <select
              value={filtroEntidad}
              onChange={(e) => setFiltroEntidad(e.target.value)}
              className="h-8 rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground"
              aria-label="Entidad"
            >
              <option value="todas">Todas las entidades</option>
              {[...entidades].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((e) => (
                <option key={e.id} value={e.id}>{e.nombre}</option>
              ))}
            </select>
          )}
          <CoreFiltro value={filtroCore} onChange={setFiltroCore} />
          <Badge variant="outline" className="bg-acompana-claro text-acompana">{periodo}</Badge>
        </div>
      </div>
      {conMotor ? (
        /* REC-04: conteo por estado del motor de no-objeción.
           MEL-CHIPS: los chips ahora filtran la lista "Detalle por entidad" (multi-select). */
        <div className="flex flex-wrap items-center gap-2">
          {estadosSeleccionados.size > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs text-muted-foreground"
              onClick={() => setEstadosSeleccionados(new Set())}
            >
              Todos ({buckets.length})
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">
              {buckets.length} reporte{buckets.length === 1 ? "" : "s"}
              {tipos.length > 1 ? ` (${totalEnt} entidades × ${tipos.length} tipos)` : ""}:
            </span>
          )}
          <ChipsFiltroEstado
            items={conteoEnvio.map((c) => ({ estado: c.key, conteo: c.n, etiqueta: c.label, color: c.cls }))}
            seleccionados={estadosSeleccionados}
            onToggle={(estado) =>
              setEstadosSeleccionados((prev) => {
                const next = new Set(prev);
                if (next.has(estado)) next.delete(estado);
                else next.add(estado);
                return next;
              })
            }
          />
          <span className="ml-auto text-xs text-muted-foreground">
            Actividades aprobadas del periodo: {totalAprobAct}/{totalAct} ({fmtPct(pctPrograma)})
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Entidades</div><div className="text-2xl font-semibold">{totalEnt}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Con reporte enviado</div><div className="text-2xl font-semibold text-acompana">{enviadosOK}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Reporte aprobado completo</div><div className="text-2xl font-semibold text-primary">{completos}</div></CardContent></Card>
          <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Avance del programa</div><div className="text-2xl font-semibold">{fmtPct(pctPrograma)}</div><Progress value={pctPrograma ?? 0} className="h-1.5 mt-2" /></CardContent></Card>
        </div>
      )}
      <Card>
        <CardHeader><CardTitle className="text-sm">Detalle por entidad · {periodo}</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  {showEntityDrilldown && <th className="py-2 px-2 w-8"></th>}
                  <th className="py-2 px-2">Entidad</th>
                  {!modoAsesora && <th className="py-2 px-2">Mec.</th>}
                  {conMotor ? (
                    <>
                      {tipos.map((t) => (
                        <th key={`h-${t}`} className="py-2 px-2" colSpan={modoAsesora ? 1 : 2}>
                          {modoAsesora ? "Estado" : (TIPO_LABEL[t] ?? t)}
                        </th>
                      ))}
                      <th className="py-2 px-2">{modoAsesora ? "Acción" : "Aprobadas"}</th>
                    </>
                  ) : (
                    <>
                      <th className="py-2 px-2">Estado dominante</th>
                      <th className="py-2 px-2">Aprobadas</th>
                      <th className="py-2 px-2">Progreso</th>
                    </>
                  )}
                </tr>
                {conMotor && !modoAsesora && (
                  <tr className="border-b text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                    {showEntityDrilldown && <th className="px-2"></th>}
                    <th className="px-2"></th>
                    <th className="px-2"></th>
                    {tipos.map((t) => (
                      <Fragment key={`sub-${t}`}>
                        <th className="px-2 font-normal">Estado</th>
                        <th className="px-2 font-normal">En manos de</th>
                      </Fragment>
                    ))}
                    <th className="px-2"></th>
                  </tr>
                )}
              </thead>
              <tbody>
                {rowsVisibles.map((r) => {
                  const isOpen = expanded === r.id;
                  const pctFila = pct(r.aprobados, r.total);
                  const domV = ESTADO_VARIANT[r.dominante] ?? ESTADO_VARIANT.no_iniciado;
                  return (
                    <>
                    <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                      {showEntityDrilldown && (
                        <td className="py-3 px-2">
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => setExpanded(isOpen ? null : r.id)}>
                            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </Button>
                        </td>
                      )}
                      <td className="py-3 px-2">
                        <div className="font-medium">{r.nombre}</div>
                        <div className="text-xs text-muted-foreground">
                          {modoAsesora
                            ? (r.region && r.region.trim() ? `Regional · ${r.region}` : "Nacional")
                            : (r.region ?? "—")}
                        </div>
                      </td>
                      {!modoAsesora && (
                        <td className="py-3 px-2"><Badge variant="outline" className={r.mecanismo === "A" ? "bg-marca-claro text-primary" : "bg-acompana-claro text-acompana"}>{r.mecanismo}</Badge></td>
                      )}
                      {conMotor ? (
                        <>
                          {tipos.map((t) => {
                            const c = celda(r.id, t);
                            const v = ENVIO_ESTADO[c.bucket];
                            const em = enManosDe(c);
                            return (
                              <Fragment key={`cell-${r.id}-${t}`}>
                                <td className="py-3 px-2">
                                  <Badge variant="outline" className={v.cls}>{v.label}</Badge>
                                </td>
                                {!modoAsesora && (
                                  <td className="py-3 px-2 text-xs">
                                    <div>{em.texto}</div>
                                    {em.sub && <div className="text-[11px] text-muted-foreground">{em.sub}</div>}
                                  </td>
                                )}
                              </Fragment>
                            );
                          })}
                          {modoAsesora ? (
                            <td className="py-3 px-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  navigate({ to: "/dashboard/asesora/entidad/$entidadId/mensual", params: { entidadId: r.id } })
                                }
                              >
                                Consultar
                              </Button>
                            </td>
                          ) : (
                            <td className="py-3 px-2 text-xs">{r.aprobados} / {r.total}</td>
                          )}
                        </>
                      ) : (
                        <>
                          <td className="py-3 px-2"><Badge variant="outline" className={domV.cls}>{domV.label}</Badge></td>
                          <td className="py-3 px-2 text-xs">{r.aprobados} / {r.total}</td>
                          <td className="py-3 px-2 w-40"><Progress value={pctFila ?? 0} className="h-1.5" /></td>
                        </>
                      )}
                    </tr>
                    {showEntityDrilldown && isOpen && (
                      <tr key={`${r.id}-d`} className="border-b bg-muted/20">
                        <td colSpan={nCols} className="p-3 space-y-4">
                          {conMotor && (
                            <EntidadMotorHistorial
                              cabeceras={tipos
                                .map((t) => ({ tipo: t, cab: motor?.cabPorEntTipo.get(`${r.id}|${t}`) }))
                                .filter((x): x is { tipo: TipoReporte; cab: ReporteCabecera } => !!x.cab)}
                            />
                          )}
                          <EntidadReporteDetalle entidadId={r.id} periodo={periodo} actMap={agg?.actToEnt ?? {}} />
                        </td>
                      </tr>
                    )}
                    </>
                  );
                })}
                {rowsVisibles.length === 0 && (
                  <tr>
                    <td colSpan={nCols} className="py-8 text-center text-muted-foreground">
                      {estadosSeleccionados.size > 0
                        ? "Ninguna entidad coincide con los estados seleccionados."
                        : "Sin entidades para este filtro."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * REC-04: historial de no-objeción (traza del motor) por tipo de reporte, SOLO
 * LECTURA — sin tarjeta de decisión (el MEL no visa ni observa).
 */
function EntidadMotorHistorial({ cabeceras }: { cabeceras: Array<{ tipo: TipoReporte; cab: ReporteCabecera }> }) {
  if (cabeceras.length === 0) {
    return (
      <div className="rounded-md border border-dashed px-4 py-3 text-xs text-muted-foreground">
        Sin reportes en el motor de no-objeción para este período (aún no enviados).
      </div>
    );
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {cabeceras.map(({ tipo, cab }) => (
        <TipoTraza key={cab.id} tipo={tipo} cab={cab} />
      ))}
    </div>
  );
}

function TipoTraza({ tipo, cab }: { tipo: TipoReporte; cab: ReporteCabecera }) {
  const { data: traza = [], isLoading } = useQuery({
    queryKey: ["mel-motor-traza", cab.id],
    queryFn: () => fetchTraza(cab.id),
  });
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs uppercase tracking-wide text-muted-foreground">
          Historial de no-objeción · {TIPO_LABEL[tipo] ?? tipo}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="text-xs text-muted-foreground">Cargando…</div>
        ) : traza.length === 0 ? (
          <div className="text-xs text-muted-foreground">Sin eventos registrados.</div>
        ) : (
          <ul className="space-y-1 text-xs">
            {traza.map((t) => (
              <li key={t.id} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{ACCION_LABEL[t.accion] ?? t.accion}</span>
                {seccionLabel(t.seccion) && (
                  <Badge variant="outline" className="text-[10px]">{seccionLabel(t.seccion)}</Badge>
                )}
                {t.perfil && <span className="text-muted-foreground">{perfilPeldanoLabel(t.perfil)}</span>}
                <span className="text-muted-foreground">{t.actor_nombre ?? "—"}</span>
                <span className="text-muted-foreground">{formatFechaHora(t.created_at)}</span>
                {t.comentarios && <span className="w-full whitespace-pre-wrap text-muted-foreground">“{t.comentarios}”</span>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function EntidadReporteDetalle({ entidadId, periodo, actMap }: { entidadId: string; periodo: string; actMap: Record<string, string> }) {
  // F1B-04: el uso trimestral lee el técnico de v_avance_trimestral_tecnico.
  if (/^\d{4}-Q[1-4]$/.test(periodo)) return <EntidadTrimestralTecnicoDetalle entidadId={entidadId} periodo={periodo} />;
  return <EntidadReportePeriodoDetalle entidadId={entidadId} periodo={periodo} actMap={actMap} />;
}

/** F1B-04: detalle técnico del trimestre (ejecutado del trimestre, acumulado y % de cumplimiento). */
function EntidadTrimestralTecnicoDetalle({ entidadId, periodo }: { entidadId: string; periodo: string }) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["mel-ent-trim-tecnico", entidadId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_avance_trimestral_tecnico")
        .select("actividad_id, actividad, actividad_desc, unidad_medida, meta_total, ejec_trimestre, acumulado, pct_cumplimiento")
        .eq("entidad_id", entidadId)
        .eq("periodo_trimestre", periodo)
        .order("actividad");
      if (error) throw error;
      return data ?? [];
    },
  });
  if (isLoading) return <div className="text-xs text-muted-foreground">Cargando…</div>;
  const conAvance = data.filter((r) => Number(r.ejec_trimestre ?? 0) > 0);
  if (conAvance.length === 0) {
    return (
      <div className="rounded-md border border-dashed px-4 py-4 text-xs text-muted-foreground">
        La entidad no registra avance técnico en {periodo}.
      </div>
    );
  }
  const promedio = promedioPct(data.map((r) => (r.pct_cumplimiento == null ? null : Number(r.pct_cumplimiento))));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span className="font-medium text-muted-foreground">Avance técnico de {periodo}:</span>
        <span>Actividades con avance en el trimestre: <strong>{conAvance.length}/{data.length}</strong></span>
        <span>Cumplimiento acumulado promedio: <strong>{fmtPct(promedio)}</strong></span>
      </div>
      <div className="text-[11px] text-muted-foreground">{NOTA_ACUMULADO_FISICO}</div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-1 px-2">Cód.</th>
              <th className="py-1 px-2">Actividad</th>
              <th className="py-1 px-2">Meta total</th>
              <th className="py-1 px-2">Ejecutado del trimestre</th>
              <th className="py-1 px-2">Acumulado</th>
              <th className="py-1 px-2">% cumplimiento</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.actividad_id ?? r.actividad ?? ""} className="border-b last:border-0">
                <td className="py-1 px-2 font-mono">{r.actividad ?? "—"}</td>
                <td className="py-1 px-2">{r.actividad_desc ?? "—"}</td>
                <td className="py-1 px-2">{r.meta_total != null ? `${r.meta_total}${r.unidad_medida ? ` ${r.unidad_medida}` : ""}` : "—"}</td>
                <td className="py-1 px-2">{r.ejec_trimestre ?? "—"}</td>
                <td className="py-1 px-2">{r.acumulado ?? "—"}</td>
                <td className="py-1 px-2">{fmtPct(r.pct_cumplimiento == null ? null : Number(r.pct_cumplimiento))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Usos mensual y anual. Aún leen ejec_meta/plan_meta: el anual se rehace en la
 *  fase 3 y el mensual quedó fuera de F1B (solo se reconectó el uso trimestral). */
function EntidadReportePeriodoDetalle({ entidadId, periodo, actMap }: { entidadId: string; periodo: string; actMap: Record<string, string> }) {
  const actIds = Object.keys(actMap).filter((aid) => actMap[aid] === entidadId);
  const { data, isLoading } = useQuery({
    queryKey: ["mel-ent-detalle", entidadId, periodo, actIds.join(",")],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const [actsRes, avRes] = await Promise.all([
        // ZOOM-64: meta_total = meta global de la actividad, junto a la meta del periodo.
        supabase.from("actividades").select("id, codigo, descripcion, unidad_medida, meta_total").in("id", actIds),
        supabase.from("avance_operativo").select("actividad_id, plan_meta, ejec_meta, estado, descripcion_avance").in("actividad_id", actIds).eq("periodo", periodo),
      ]);
      return {
        acts: (actsRes.data ?? []) as Array<{ id: string; codigo: string; descripcion: string; unidad_medida: string | null; meta_total: number | null }>,
        av: (avRes.data ?? []) as Array<{ actividad_id: string; plan_meta: number | null; ejec_meta: number | null; estado: string; descripcion_avance: string | null }>,
      };
    },
  });
  if (isLoading) return <div className="text-xs text-muted-foreground">Cargando…</div>;
  if (!data || data.acts.length === 0) return <div className="text-xs text-muted-foreground">Sin actividades planificadas.</div>;
  // ZOOM-64 / E0: entidad sin reporte en el periodo → vacío intencional.
  if (data.av.length === 0) {
    return (
      <div className="rounded-md border border-dashed px-4 py-4 text-xs text-muted-foreground">
        La entidad aún no reporta este periodo. La fecha límite se mostrará aquí
        cuando exista el calendario de reportes (BD-1).
      </div>
    );
  }
  // ZOOM-64: resumen — meta del periodo (Σ plan), ejecutado (Σ ejec) y % respecto a la meta.
  const sumPlan = data.av.reduce((s, r) => s + Number(r.plan_meta ?? 0), 0);
  const sumEjec = data.av.reduce((s, r) => s + Number(r.ejec_meta ?? 0), 0);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span className="font-medium text-muted-foreground">Reporte de {periodo}:</span>
        <span>Meta del periodo: <strong>{sumPlan}</strong></span>
        <span>Ejecutado: <strong>{sumEjec}</strong></span>
        <span>Ejecutado vs. meta: <strong>{fmtPct(pct(sumEjec, sumPlan))}</strong></span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-1 px-2">Cód.</th>
              <th className="py-1 px-2">Actividad</th>
              <th className="py-1 px-2">Meta global</th>
              <th className="py-1 px-2">Meta del periodo</th>
              <th className="py-1 px-2">Ejecutado</th>
              <th className="py-1 px-2">% vs. meta</th>
              <th className="py-1 px-2">Estado</th>
              <th className="py-1 px-2">Avance descrito</th>
            </tr>
          </thead>
          <tbody>
            {data.acts.map((a) => {
              const r = data.av.find((x) => x.actividad_id === a.id);
              const v = ESTADO_VARIANT[r?.estado ?? "no_iniciado"] ?? ESTADO_VARIANT.no_iniciado;
              return (
                <tr key={a.id} className="border-b last:border-0">
                  <td className="py-1 px-2 font-mono">{a.codigo}</td>
                  <td className="py-1 px-2">{a.descripcion}</td>
                  <td className="py-1 px-2">{a.meta_total != null ? `${a.meta_total}${a.unidad_medida ? ` ${a.unidad_medida}` : ""}` : "—"}</td>
                  <td className="py-1 px-2">{r?.plan_meta ?? "—"}</td>
                  <td className="py-1 px-2">{r?.ejec_meta ?? "—"}</td>
                  <td className="py-1 px-2">{fmtPct(pct(Number(r?.ejec_meta ?? 0), Number(r?.plan_meta ?? 0)))}</td>
                  <td className="py-1 px-2"><Badge variant="outline" className={v.cls}>{v.label}</Badge></td>
                  <td className="py-1 px-2 max-w-md truncate" title={r?.descripcion_avance ?? ""}>{r?.descripcion_avance ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
