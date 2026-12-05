import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { AlertTriangle, TrendingUp, Wallet } from "lucide-react";
import { fetchMecAEntidades } from "@/lib/mec-a-shared";
import { fetchEstadoTrimestral, FILA_VACIA, type EstadoTrimestral } from "@/lib/estado-trimestral";
import {
  ultimoTrimestreCerrado,
  trimestresSelector,
  etiquetaTrim,
  mesAnterior,
  mesesSelector,
  etiquetaMes,
} from "@/lib/periodo-supervision";
import { AvisoEstados, SelectorPeriodo } from "@/components/estado-reporte-badge";
import { fetchAvanceFisicoEntidad, pctFisicoDe, hayAvanceFisico } from "@/lib/avance-fisico";
import { semaforoDesdePct, SEMAFORO_DOT, SEMAFORO_LABEL, SEMAFORO_TEXT } from "@/lib/semaforo";
import { IndicadoresProgramaKpiCard } from "@/components/indicadores-programa/kpi-card";
import {
  FUENTES_AVANCE,
  type FuenteAvance,
  fetchAvanceMecanismo,
  fetchFinancieroHoy,
  fetchProductosVencidos,
  fetchEstadoMensual,
  etiquetaTc,
  fmtPct1,
  fmtUsdPantalla,
} from "@/lib/avance-panel";

export const Route = createFileRoute("/_authenticated/dashboard/asesora/")({
  component: Page,
  head: () => ({ meta: [{ title: "Panel Asesora de Políticas Públicas" }] }),
});

// ASESORA-16NOV fila 64: estado de presentación de informes, 5 estados visibles.
// "en_revision" se muestra como "Enviado" (sigue en la ruta, no ha vuelto a la entidad).
type EstadoVisible = "sin_avance" | "en_elaboracion" | "enviado" | "observado" | "aprobado";

const ESTADO_VISIBLE_LABEL: Record<EstadoVisible, string> = {
  sin_avance: "Sin iniciar",
  en_elaboracion: "En elaboración",
  enviado: "Enviado",
  observado: "Observado",
  aprobado: "Aprobado",
};

const ESTADO_VISIBLE_CLASES: Record<EstadoVisible, string> = {
  sin_avance: "bg-muted text-muted-foreground",
  en_elaboracion: "bg-amber-100 text-amber-800",
  enviado: "bg-sky-100 text-sky-800",
  observado: "bg-red-100 text-red-800",
  aprobado: "bg-emerald-100 text-emerald-800",
};

function visible(e: EstadoTrimestral): EstadoVisible {
  return e === "en_revision" ? "enviado" : e;
}

function EstadoBadge({ estado }: { estado: EstadoVisible }) {
  return (
    <Badge variant="outline" className={`text-[11px] font-medium border-transparent ${ESTADO_VISIBLE_CLASES[estado]}`}>
      {ESTADO_VISIBLE_LABEL[estado]}
    </Badge>
  );
}

function Punto({ pct }: { pct: number | null }) {
  const s = semaforoDesdePct(pct, { hayAvance: pct !== null });
  return <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${SEMAFORO_DOT[s]}`} />;
}

function Page() {
  const [mes, setMes] = useState<string>(() => mesAnterior());
  const meses = useMemo(() => mesesSelector(), []);
  const [q, setQ] = useState<string>(() => ultimoTrimestreCerrado());
  const trimestres = useMemo(() => trimestresSelector(), []);
  const [filtroEstado, setFiltroEstado] = useState<EstadoVisible | "todos">("todos");
  const [fuente, setFuente] = useState<FuenteAvance>("SECO");
  const [openVencidos, setOpenVencidos] = useState(false);

  // Tarjetas 1 y 2: todo el Mec A (v_avance_mecanismo).
  const mecQ = useQuery({
    queryKey: ["asesora-avance-mecanismo"],
    queryFn: () => fetchAvanceMecanismo("A"),
  });
  // Tarjeta 3: productos vencidos del Mec A (misma regla que la campanita).
  const vencQ = useQuery({
    queryKey: ["asesora-productos-vencidos"],
    queryFn: () => fetchProductosVencidos("A"),
  });

  // Lista de iniciativas: semáforos al día + estado de informes del mes y del trimestre elegidos.
  const { data, error: errEstados, isLoading: cargEstados } = useQuery({
    queryKey: ["asesora-resumen", mes, q],
    queryFn: async () => {
      const ents = await fetchMecAEntidades();
      const ids = ents.map((e) => e.id);
      const [fis, fin, estTrim, estMes] = await Promise.all([
        fetchAvanceFisicoEntidad(ids),
        fetchFinancieroHoy(ids, "SECO"),
        fetchEstadoTrimestral(q),
        fetchEstadoMensual(mes),
      ]);
      return ents.map((e) => {
        const fisEnt = fis.get(e.id);
        const pctFis = pctFisicoDe(fisEnt);
        const est = estTrim.get(e.id) ?? FILA_VACIA;
        return {
          ...e,
          pctFis,
          semFis: semaforoDesdePct(pctFis, { hayAvance: hayAvanceFisico(fisEnt) }),
          pctFin: fin.get(e.id)?.pctEjecutadoAcum ?? null,
          mensual: visible(estMes.get(e.id)?.estado ?? "sin_avance"),
          tec: visible(est.tec),
          finEst: visible(est.fin),
          mesesConDatos: est.mesesConDatos,
        };
      });
    },
  });

  const lista = data ?? [];
  const listaFiltrada =
    filtroEstado === "todos"
      ? lista
      : lista.filter((e) => e.mensual === filtroEstado || e.tec === filtroEstado || e.finEst === filtroEstado);

  const mecTotal = mecQ.data?.get("TOTAL");
  const mecFuente = mecQ.data?.get(fuente);
  const vencidos = vencQ.data ?? [];
  const totalVencidosUsd = vencidos.reduce((s, p) => s + (p.montoUsd ?? 0), 0);
  const top10 = vencidos.filter((p) => p.ranking <= 10);

  const semFisMec = semaforoDesdePct(mecTotal?.pctFisico ?? null, { hayAvance: mecTotal?.pctFisico != null });
  const semFinMec = semaforoDesdePct(mecFuente?.pctEjecutado ?? null, { hayAvance: mecFuente?.pctEjecutado != null });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Panel de Políticas Públicas · Mec A</h1>
        <div className="mt-2"><AvisoEstados error={errEstados} cargando={cargEstados} /></div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Tarjeta 1 · Avance técnico */}
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <TrendingUp className="h-4 w-4" />Avance técnico
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${SEMAFORO_DOT[semFisMec]}`} />
              <span className={`text-2xl font-semibold ${SEMAFORO_TEXT[semFisMec]}`}>
                {fmtPct1(mecTotal?.pctFisico ?? null)}
              </span>
            </div>
            {mecTotal && (
              <div className="mt-1 text-xs text-muted-foreground">
                {mecTotal.nActConMeta} {mecTotal.nActConMeta === 1 ? "actividad" : "actividades"} · {mecTotal.nIniciativas}{" "}
                {mecTotal.nIniciativas === 1 ? "iniciativa" : "iniciativas"}
              </div>
            )}
            <div className="mt-2 border-t pt-2 text-[11px] text-muted-foreground">
              El % acumulado es el promedio simple del % de cumplimiento de todas las actividades
            </div>
          </CardContent>
        </Card>

        {/* Tarjeta 2 · Avance financiero */}
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Wallet className="h-4 w-4" />Avance financiero
              </div>
              <select
                value={fuente}
                onChange={(e) => setFuente(e.target.value as FuenteAvance)}
                className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground"
                aria-label="Fuente"
              >
                {FUENTES_AVANCE.map((f) => (
                  <option key={f.value} value={f.value}>{f.label}</option>
                ))}
              </select>
            </div>
            <div className="mt-2 text-2xl font-semibold text-foreground whitespace-nowrap">
              {fmtUsdPantalla(mecFuente?.ejecutado ?? null)}
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs">
              <span className={`inline-block h-2 w-2 rounded-full ${SEMAFORO_DOT[semFinMec]}`} />
              <span className={`font-semibold ${SEMAFORO_TEXT[semFinMec]}`}>{fmtPct1(mecFuente?.pctEjecutado ?? null)}</span>
              <span className="text-muted-foreground">de {fmtUsdPantalla(mecFuente?.vigente ?? null)}</span>
            </div>
            <div className="mt-2 flex items-center gap-2 border-t pt-2 text-[11px] text-muted-foreground">
              <Punto pct={mecFuente?.pctAvanceAcum ?? null} />
              <span>
                Avance acumulado (incluye comprometido): <strong className="text-foreground">{fmtPct1(mecFuente?.pctAvanceAcum ?? null)}</strong>
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Tarjeta 3 · Productos vencidos */}
        <Popover open={openVencidos} onOpenChange={setOpenVencidos}>
          <PopoverTrigger asChild>
            <button type="button" className="text-left" title="Ver los 10 productos vencidos de mayor monto">
              <Card className="h-full">
                <CardContent className="p-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <AlertTriangle className="h-4 w-4" />Productos vencidos
                  </div>
                  <div className={`mt-2 text-2xl font-semibold whitespace-nowrap ${vencidos.length ? "text-red-600" : "text-foreground"}`}>
                    {vencQ.isLoading ? "—" : fmtUsdPantalla(totalVencidosUsd)}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {vencidos.length} {vencidos.length === 1 ? "producto" : "productos"} · clic para ver el detalle
                  </div>
                </CardContent>
              </Card>
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[min(640px,95vw)] p-0">
            <div className="border-b px-3 py-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Productos vencidos · 10 de mayor monto</div>
            </div>
            <div className="max-h-[360px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-1.5">Iniciativa</th>
                    <th className="px-3 py-1.5">Contrato</th>
                    <th className="px-3 py-1.5">Producto</th>
                    <th className="px-3 py-1.5 text-right">Monto</th>
                    <th className="px-3 py-1.5">TC</th>
                  </tr>
                </thead>
                <tbody>
                  {top10.map((p) => (
                    <tr key={`${p.numContrato}-${p.numProducto}-${p.ranking}`} className="border-b last:border-0 align-top">
                      <td className="px-3 py-1.5 font-medium">{p.entidad}</td>
                      <td className="px-3 py-1.5 max-w-[160px] break-words">{p.numContrato}</td>
                      <td className="px-3 py-1.5 max-w-[200px]">
                        <div className="line-clamp-2" title={p.producto ?? undefined}>
                          {p.numProducto}{p.producto ? ` · ${p.producto}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{fmtUsdPantalla(p.montoUsd)}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground">{etiquetaTc(p)}</td>
                    </tr>
                  ))}
                  {!top10.length && (
                    <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">Sin productos vencidos.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <IndicadoresProgramaKpiCard gestionarHref="/dashboard/asesora/indicadores-programa/anual" />

      <Card>
        <CardHeader className="space-y-3">
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Semáforo de iniciativas</CardTitle>
          <div className="flex flex-wrap items-center gap-3">
            <SelectorPeriodo value={mes} opciones={meses} etiqueta={etiquetaMes} onChange={setMes} label="Mes" />
            <SelectorPeriodo value={q} opciones={trimestres} etiqueta={etiquetaTrim} onChange={setQ} label="Trimestre" />
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Estado</span>
              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value as EstadoVisible | "todos")}
                className="rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground"
              >
                <option value="todos">Todos</option>
                {(Object.keys(ESTADO_VISIBLE_LABEL) as EstadoVisible[]).map((k) => (
                  <option key={k} value={k}>{ESTADO_VISIBLE_LABEL[k]}</option>
                ))}
              </select>
            </label>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Iniciativa</th>
                  <th className="py-2 px-2">Avance Físico - Acumulado</th>
                  <th className="py-2 px-2">Avance Financiero - Acumulado</th>
                  <th className="py-2 px-2">Reporte mensual · {etiquetaMes(mes)}</th>
                  <th className="py-2 px-2">Trimestral técnico · {etiquetaTrim(q)}</th>
                  <th className="py-2 px-2">Trimestral financiero · {etiquetaTrim(q)}</th>
                </tr>
              </thead>
              <tbody>
                {listaFiltrada.map((e) => {
                  const semFin = semaforoDesdePct(e.pctFin, { hayAvance: e.pctFin !== null });
                  return (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="py-3 px-2">
                        {/* Fila 69: la iniciativa abre su Resumen ejecutivo. */}
                        <Link
                          to="/dashboard/asesora/entidad/$entidadId"
                          params={{ entidadId: e.id }}
                          className="font-medium text-foreground hover:underline"
                        >
                          {e.nombre}
                        </Link>
                        <div className="text-xs text-muted-foreground">{e.region ?? "—"} · {e.cadena_valor ?? "—"}</div>
                      </td>
                      <td className="py-3 px-2 w-44">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${SEMAFORO_DOT[e.semFis]}`} />
                          <span className={`text-xs ${SEMAFORO_TEXT[e.semFis]}`}>
                            {e.pctFis !== null ? fmtPct1(e.pctFis) : SEMAFORO_LABEL[e.semFis]}
                          </span>
                        </div>
                        <Progress value={e.pctFis ?? 0} className="h-1.5 mt-1" />
                      </td>
                      <td className="py-3 px-2 w-44">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${SEMAFORO_DOT[semFin]}`} />
                          <span className={`text-xs ${SEMAFORO_TEXT[semFin]}`}>{e.pctFin !== null ? fmtPct1(e.pctFin) : "—"}</span>
                        </div>
                        <Progress value={e.pctFin ?? 0} className="h-1.5 mt-1" />
                      </td>
                      <td className="py-3 px-2"><EstadoBadge estado={e.mensual} /></td>
                      <td className="py-3 px-2">
                        <EstadoBadge estado={e.tec} />
                        <div className="text-[11px] text-muted-foreground mt-1">Mensuales: {e.mesesConDatos} de 3 con datos</div>
                      </td>
                      <td className="py-3 px-2"><EstadoBadge estado={e.finEst} /></td>
                    </tr>
                  );
                })}
                {!listaFiltrada.length && (
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Sin iniciativas Mec A.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <ul className="mt-3 space-y-0.5 text-[11px] text-muted-foreground leading-relaxed">
            <li><strong>Sin iniciar:</strong> Sin dato registrado en ese período</li>
            <li><strong>En elaboración:</strong> Tiene datos registrados pero no se ha enviado.</li>
            <li><strong>Enviado:</strong> Remitido por la entidad al FN</li>
            <li><strong>Observado:</strong> Devuelto a la entidad para corrección</li>
            <li><strong>Aprobado:</strong> Cuenta con validación del FN.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
