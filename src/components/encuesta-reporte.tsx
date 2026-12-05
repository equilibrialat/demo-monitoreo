import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FileSpreadsheet, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { FechaDmaInput } from "@/components/fecha-dma-input";
import { BotonPdf, useImprimirPdf } from "@/components/uso-vista";
import { EstadoBadge } from "@/components/encuestas-admin";
import { downloadExcel, safeSlug } from "@/lib/export";
import { finDeDiaLima, formatFechaHora, formatFechaNumerica, hoyLima } from "@/lib/fecha";
import {
  fetchConteos,
  fetchEncuesta,
  fetchPreguntas,
  fetchReporte,
  mecanismoLabel,
  mensajeError,
  resumenPlataforma,
  textoTrimestral,
  type ConteoEncuesta,
  type EncuestaPregunta,
  type FilaReporteEncuesta,
} from "@/lib/encuestas";

// ─────────────────────────────────────────────────────────────────────────────
// Admin · Reporte de una encuesta, con fecha de corte (por defecto, ahora).
// Destinatarias, respondidas y pendientes las calcula la BD
// (fn_encuesta_reporte, sin entidades demo); la gráfica sale de
// fn_encuesta_conteos. Una respuesta posterior al corte cuenta como
// pendiente, así el reporte es reproducible para un mismo corte.
// PDF: el patrón de "Uso de la plataforma" (impresión del navegador, A4
// horizontal). Excel: lib/export.
// ─────────────────────────────────────────────────────────────────────────────

const CSS_IMPRESION = `
@media print {
  @page {
    size: A4 landscape;
    margin: 12mm;
    @bottom-center {
      content: "Monitoreo demo · Reporte de encuesta · Hoja " counter(page) " de " counter(pages);
      font-family: system-ui, sans-serif;
      font-size: 8pt;
      color: #666;
    }
  }
  html, body { background: #fff !important; }
  .peer[data-variant], header.sticky, [data-radix-popper-content-wrapper],
  [role="dialog"] { display: none !important; }
  main { overflow: visible !important; padding: 0 !important; margin: 0 !important; }
  .min-h-screen, .min-h-svh { min-height: 0 !important; }
  .enc-print * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .enc-print .overflow-x-auto { overflow: visible !important; }
  .enc-print tr { break-inside: avoid; page-break-inside: avoid; }
  .enc-print thead { display: table-header-group; }
  .enc-print table { font-size: 8.5pt; }
  .enc-print table th, .enc-print table td { padding-top: 3px !important; padding-bottom: 3px !important; }
}`;

// Paleta categórica de referencia (validada: banda de luminosidad, croma,
// separación CVD y contraste), en orden fijo; cada opción toma su lugar por
// orden de aparición en las preguntas, nunca por su conteo.
const PALETA: { light: string; dark: string }[] = [
  { light: "#2a78d6", dark: "#3987e5" },
  { light: "#eb6834", dark: "#d95926" },
  { light: "#1baf7a", dark: "#199e70" },
  { light: "#eda100", dark: "#c98500" },
  { light: "#e87ba4", dark: "#d55181" },
  { light: "#008300", dark: "#008300" },
  { light: "#6250d6", dark: "#9085e9" },
  { light: "#e34948", dark: "#e66767" },
];
const SIN_RESPUESTA = "Sin respuesta";
const OTRAS = "Otras";

/** "12/10/2026 23:59" o el instante "ahora" en hora de Lima. */
function textoCorte(corteDia: string, ahora: string): string {
  return corteDia ? `${formatFechaNumerica(corteDia)} 23:59` : formatFechaHora(ahora);
}

export function ReporteEncuesta({ id }: { id: string }) {
  const [ahora, setAhora] = useState(() => new Date().toISOString());
  const [corteDia, setCorteDia] = useState("");
  const [corteInvalido, setCorteInvalido] = useState(false);
  // Apagado por defecto: las entidades demo (is_demo) no cuentan.
  const [incluirDemo, setIncluirDemo] = useState(false);
  const corte = corteDia ? finDeDiaLima(corteDia) : ahora;
  const corteTxt = textoCorte(corteDia, ahora);

  const encuestaQ = useQuery({ queryKey: ["encuesta", id], queryFn: () => fetchEncuesta(id) });
  const preguntasQ = useQuery({
    queryKey: ["encuesta-preguntas", id],
    queryFn: () => fetchPreguntas(id),
  });
  const reporteQ = useQuery({
    queryKey: ["encuesta-reporte", id, corte, incluirDemo],
    queryFn: () => fetchReporte(id, corte, incluirDemo),
  });
  const conteosQ = useQuery({
    queryKey: ["encuesta-conteos", id, corte, incluirDemo],
    queryFn: () => fetchConteos(id, corte, incluirDemo),
  });

  const encuesta = encuestaQ.data ?? null;
  const preguntas = preguntasQ.data ?? [];
  const filas = reporteQ.data ?? [];
  const respondidas = filas.filter((f) => f.estado_respuesta === "respondida");
  const pendientes = filas.filter((f) => f.estado_respuesta === "pendiente");
  const pct = filas.length ? Math.round((respondidas.length / filas.length) * 100) : 0;

  const tituloDoc = encuesta ? `Encuesta ${encuesta.titulo} · corte ${corteTxt}` : "Encuesta";
  const { imprimiendo, generadoEn, descargarPdf } = useImprimirPdf();
  // El título del documento da el nombre por defecto del PDF guardado.
  useLayoutEffect(() => {
    if (!imprimiendo) return;
    const previo = document.title;
    document.title = tituloDoc;
    return () => {
      document.title = previo;
    };
  }, [imprimiendo, tituloDoc]);

  const descargarExcel = () => {
    if (!encuesta) return;
    try {
      excelReporte(encuesta.titulo, corteTxt, incluirDemo, preguntas, filas, conteosQ.data ?? []);
      toast.success("Excel generado");
    } catch (e) {
      toast.error(mensajeError(e));
    }
  };

  if (encuestaQ.isLoading) return <p className="p-6 text-sm text-muted-foreground">Cargando…</p>;
  if (encuestaQ.error)
    return (
      <p className="p-6 text-sm text-destructive">
        No se pudo cargar: {mensajeError(encuestaQ.error)}
      </p>
    );
  if (!encuesta) return <p className="p-6 text-sm text-muted-foreground">La encuesta no existe.</p>;

  const cargando = reporteQ.isLoading || conteosQ.isLoading || preguntasQ.isLoading;
  const error = reporteQ.error ?? conteosQ.error ?? preguntasQ.error;

  return (
    <>
      <style>{CSS_IMPRESION}</style>
      <div className="enc-print space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <Link
              to="/dashboard/admin/encuestas"
              search={{ id }}
              className="text-xs text-muted-foreground hover:underline print:hidden"
            >
              ← Encuesta
            </Link>
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
              {encuesta.titulo} · corte {corteTxt}
              <span className="print:hidden">
                <EstadoBadge estado={encuesta.estado} />
              </span>
            </h1>
            <p className="text-sm text-muted-foreground">
              {mecanismoLabel(encuesta.mecanismo)} ·{" "}
              {encuesta.obligatoria ? "Obligatoria" : "Informativa"}
              {encuesta.publicada_at && ` · publicada el ${formatFechaHora(encuesta.publicada_at)}`}
              {encuesta.cerrada_at && ` · cerrada el ${formatFechaHora(encuesta.cerrada_at)}`}
            </p>
            <p className="hidden text-sm text-muted-foreground print:block">
              Monitoreo demo · Generado el {generadoEn}
              {incluirDemo && " · Incluye entidades de prueba"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="outline" onClick={descargarExcel} disabled={cargando || !!error}>
              <FileSpreadsheet className="h-4 w-4" /> Descargar Excel
            </Button>
            <BotonPdf onClick={descargarPdf} disabled={cargando || !!error || imprimiendo} />
          </div>
        </div>

        <Card className="print:hidden">
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <div className="space-y-1">
              <Label htmlFor="enc-corte">Fecha de corte (dd/mm/aaaa)</Label>
              <FechaDmaInput
                id="enc-corte"
                value={corteDia}
                onChange={setCorteDia}
                max={hoyLima()}
                onInvalidoChange={setCorteInvalido}
              />
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setCorteDia("");
                setAhora(new Date().toISOString());
              }}
              disabled={corteInvalido}
            >
              <RefreshCw className="h-4 w-4" /> Ahora
            </Button>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Switch checked={incluirDemo} onCheckedChange={setIncluirDemo} />
              Incluir entidades de prueba
            </label>
            <p className="pb-2 text-xs text-muted-foreground">
              {corteDia
                ? "Cuenta las respuestas hasta el final de ese día (hora de Lima)."
                : "Vacío: corte en este momento. Una respuesta posterior al corte cuenta como pendiente."}
            </p>
          </CardContent>
        </Card>

        {error ? (
          <p className="text-sm text-destructive">No se pudo cargar: {mensajeError(error)}</p>
        ) : cargando ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Indicador
                titulo="Respondidas"
                valor={respondidas.length}
                sub={`de ${filas.length} entidades`}
              />
              <Indicador
                titulo="Pendientes"
                valor={pendientes.length}
                sub={`de ${filas.length} entidades`}
              />
              <Indicador titulo="% de respuesta" valor={`${pct} %`} sub={`al ${corteTxt}`} />
            </div>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  Entidades pendientes ({pendientes.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {pendientes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Todas las entidades respondieron.</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {pendientes.map((f) => (
                      <li
                        key={f.entidad_id}
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs"
                      >
                        {f.entidad}
                        <Badge variant="outline" className="px-1 py-0 text-[10px]">
                          {f.mecanismo}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <GraficaConteos
              preguntas={preguntas}
              conteos={conteosQ.data ?? []}
              paraImprimir={imprimiendo}
            />

            <Card className="print:break-before-page">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Respuestas por entidad</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <TablaRespuestas filas={filas} preguntas={preguntas} />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </>
  );
}

function Indicador({
  titulo,
  valor,
  sub,
}: {
  titulo: string;
  valor: string | number;
  sub: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs uppercase text-muted-foreground">{titulo}</div>
        <div className="text-3xl font-bold tabular-nums">{valor}</div>
        <div className="text-xs text-muted-foreground">{sub}</div>
      </CardContent>
    </Card>
  );
}

function PlataformaCelda({ s }: { s: FilaReporteEncuesta["sistema_al_responder"] }) {
  const r = resumenPlataforma(s);
  if (!r) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="space-y-0.5 text-xs">
      <div>
        Mensuales enviados: <span className="font-medium tabular-nums">{r.mensualesEnviados}</span>
      </div>
      <div>Trim. técnico: {textoTrimestral(r.ultimoTrimTecnico)}</div>
      <div>Trim. financiero: {textoTrimestral(r.ultimoTrimFinanciero)}</div>
    </div>
  );
}

function TablaRespuestas({
  filas,
  preguntas,
}: {
  filas: FilaReporteEncuesta[];
  preguntas: EncuestaPregunta[];
}) {
  const cols = 5 + preguntas.length;
  return (
    <table className="w-full text-sm">
      <thead className="bg-muted/40 text-xs text-muted-foreground">
        <tr>
          <th className="p-2 text-left uppercase">Entidad</th>
          <th className="p-2 text-left uppercase">Respondió</th>
          <th className="p-2 text-left uppercase">Cuándo</th>
          {preguntas.map((p) => (
            <th
              key={p.id}
              className="min-w-40 max-w-64 p-2 text-left font-medium normal-case"
              title={p.texto}
            >
              {p.orden}. {p.texto}
            </th>
          ))}
          <th className="min-w-56 p-2 text-left uppercase">Plataforma al responder</th>
          <th className="p-2 text-left uppercase">Estado</th>
        </tr>
      </thead>
      <tbody>
        {filas.length === 0 && (
          <tr>
            <td colSpan={cols} className="p-4 text-center text-muted-foreground">
              Sin entidades destinatarias.
            </td>
          </tr>
        )}
        {filas.map((f) => {
          const porOrden = new Map((f.respuestas ?? []).map((r) => [r.orden, r]));
          return (
            <tr key={f.entidad_id} className="border-t align-top">
              <td className="p-2">
                <div className="font-medium">{f.entidad}</div>
                <div className="text-xs text-muted-foreground">Mec {f.mecanismo}</div>
              </td>
              <td className="p-2 text-xs">{f.usuario_email ?? "—"}</td>
              <td className="p-2 whitespace-nowrap text-xs tabular-nums">
                {f.respondida_at ? formatFechaHora(f.respondida_at) : "—"}
              </td>
              {preguntas.map((p) => {
                const r = porOrden.get(p.orden);
                return (
                  <td key={p.id} className="p-2">
                    <div>{r?.valor ?? (f.estado_respuesta === "respondida" ? "—" : "")}</div>
                    {r?.comentario && (
                      <div className="mt-0.5 text-xs text-muted-foreground">“{r.comentario}”</div>
                    )}
                  </td>
                );
              })}
              <td className="p-2">
                <PlataformaCelda s={f.sistema_al_responder} />
              </td>
              <td className="p-2">
                {f.estado_respuesta === "respondida" ? (
                  <Badge variant="outline">Respondida</Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">
                    Pendiente
                  </Badge>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ── Gráfica de barras apiladas por pregunta ─────────────────────────────────

type SerieValor = { key: string; valor: string };

function armarSeries(preguntas: EncuestaPregunta[], conteos: ConteoEncuesta[]) {
  // Orden fijo: opciones en el orden en que aparecen en las preguntas; luego
  // valores que no estén entre las opciones; "Sin respuesta" al final.
  const orden: string[] = [];
  const agregar = (v: string) => {
    if (!orden.includes(v)) orden.push(v);
  };
  for (const p of preguntas) if (p.tipo === "opcion_unica") (p.opciones ?? []).forEach(agregar);
  for (const c of conteos) if (c.valor != null) agregar(c.valor);
  if (conteos.some((c) => c.valor == null)) agregar(SIN_RESPUESTA);

  // Más de 8 valores: el resto se agrupa en "Otras" (nunca un color generado).
  const visibles = orden.length > PALETA.length ? orden.slice(0, PALETA.length - 1) : orden;
  const series: SerieValor[] = visibles.map((valor, i) => ({ key: `s${i}`, valor }));
  if (orden.length > PALETA.length) series.push({ key: `s${PALETA.length - 1}`, valor: OTRAS });
  const keyDe = (v: string) =>
    series.find((s) => s.valor === v)?.key ?? series[series.length - 1]?.key;

  const config: ChartConfig = {};
  series.forEach((s, i) => {
    config[s.key] = { label: s.valor, theme: PALETA[i] };
  });

  const filas = preguntas
    .filter((p) => p.tipo === "opcion_unica")
    .map((p) => {
      const fila: Record<string, string | number> = {
        etiqueta: `P${p.orden}`,
        pregunta: p.texto,
        total: 0,
      };
      for (const s of series) fila[s.key] = 0;
      for (const c of conteos.filter((c) => c.orden === p.orden)) {
        const k = keyDe(c.valor ?? SIN_RESPUESTA);
        if (!k) continue;
        fila[k] = Number(fila[k]) + c.n;
        fila.total = Number(fila.total) + c.n;
      }
      return fila;
    });
  return { series, config, filas };
}

function GraficaConteos({
  preguntas,
  conteos,
  paraImprimir,
}: {
  preguntas: EncuestaPregunta[];
  conteos: ConteoEncuesta[];
  paraImprimir: boolean;
}) {
  const { series, config, filas } = useMemo(
    () => armarSeries(preguntas, conteos),
    [preguntas, conteos],
  );

  return (
    <Card className="print:break-inside-avoid">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Respuestas por pregunta</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {filas.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay preguntas de opción única para graficar.
          </p>
        ) : (
          <>
            <ChartContainer
              config={config}
              className={paraImprimir ? "aspect-auto w-[960px] max-w-none" : "aspect-auto w-full"}
              style={{ height: 56 + filas.length * 44 }}
            >
              <BarChart
                data={filas}
                layout="vertical"
                margin={{ left: 0, right: 12, top: 4, bottom: 0 }}
              >
                <CartesianGrid horizontal={false} />
                <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
                <YAxis
                  type="category"
                  dataKey="etiqueta"
                  tickLine={false}
                  axisLine={false}
                  width={36}
                />
                <ChartTooltip
                  cursor={{ fillOpacity: 0.08 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const f = payload[0].payload as Record<string, string | number>;
                    return (
                      <div className="max-w-xs space-y-1 rounded-md border bg-background px-3 py-2 text-xs shadow-md">
                        <div className="font-medium">
                          {String(f.etiqueta).slice(1)}. {f.pregunta}
                        </div>
                        {series
                          .filter((s) => Number(f[s.key]) > 0)
                          .map((s) => (
                            <div key={s.key} className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-sm"
                                style={{ background: `var(--color-${s.key})` }}
                              />
                              <span>
                                {s.valor}: {f[s.key]} de {f.total}
                              </span>
                            </div>
                          ))}
                        {Number(f.total) === 0 && <div>Sin respuestas al corte.</div>}
                      </div>
                    );
                  }}
                />
                <ChartLegend content={<ChartLegendContent />} />
                {series.map((s) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    name={s.key}
                    stackId="a"
                    fill={`var(--color-${s.key})`}
                    stroke="var(--card)"
                    strokeWidth={2}
                    barSize={22}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ChartContainer>

            {/* La misma información como tabla (lectura sin color). */}
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="p-2 text-left font-medium">Pregunta</th>
                    {series.map((s) => (
                      <th key={s.key} className="p-2 text-right font-medium">
                        {s.valor}
                      </th>
                    ))}
                    <th className="p-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={String(f.etiqueta)} className="border-t">
                      <td className="p-2">
                        {String(f.etiqueta).slice(1)}. {f.pregunta}
                      </td>
                      {series.map((s) => (
                        <td key={s.key} className="p-2 text-right tabular-nums">
                          {f[s.key]}
                        </td>
                      ))}
                      <td className="p-2 text-right font-medium tabular-nums">{f.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Excel ───────────────────────────────────────────────────────────────────

function excelReporte(
  titulo: string,
  corteTxt: string,
  incluirDemo: boolean,
  preguntas: EncuestaPregunta[],
  filas: FilaReporteEncuesta[],
  conteos: ConteoEncuesta[],
) {
  const respondidas = filas.filter((f) => f.estado_respuesta === "respondida").length;
  const pct = filas.length ? Math.round((respondidas / filas.length) * 100) : 0;
  const tituloHoja = `${titulo} · corte ${corteTxt}`;

  const colsResp = [
    { header: "Entidad", key: "entidad", width: 36 },
    { header: "Mecanismo", key: "mecanismo", width: 10 },
    { header: "Estado", key: "estado", width: 12 },
    { header: "Respondió", key: "email", width: 30 },
    { header: "Cuándo", key: "cuando", width: 18 },
    ...preguntas.flatMap((p) => [
      { header: `${p.orden}. ${p.texto}`, key: `v${p.orden}`, width: 28 },
      { header: `${p.orden}. Comentario`, key: `c${p.orden}`, width: 32 },
    ]),
    { header: "Mensuales enviados", key: "mens", width: 12 },
    { header: "Último trimestral técnico", key: "tt", width: 26 },
    { header: "Último trimestral financiero", key: "tf", width: 26 },
  ];
  const rowsResp: Record<string, unknown>[] = filas.map((f) => {
    const r = resumenPlataforma(f.sistema_al_responder);
    const row: Record<string, unknown> = {
      entidad: f.entidad,
      mecanismo: f.mecanismo,
      estado: f.estado_respuesta === "respondida" ? "Respondida" : "Pendiente",
      email: f.usuario_email ?? "",
      cuando: f.respondida_at ? formatFechaHora(f.respondida_at) : "",
      mens: r ? r.mensualesEnviados : "",
      tt: r ? textoTrimestral(r.ultimoTrimTecnico) : "",
      tf: r ? textoTrimestral(r.ultimoTrimFinanciero) : "",
    };
    for (const it of f.respuestas ?? []) {
      row[`v${it.orden}`] = it.valor ?? "";
      row[`c${it.orden}`] = it.comentario ?? "";
    }
    return row;
  });

  downloadExcel(
    [
      {
        name: "Resumen",
        columns: [
          { header: "Dato", key: "k", width: 24 },
          { header: "Valor", key: "v", width: 60 },
        ],
        rows: [
          { k: "Reporte", v: tituloHoja },
          { k: "Encuesta", v: titulo },
          { k: "Fecha de corte", v: corteTxt },
          { k: "Entidades de prueba", v: incluirDemo ? "Incluidas" : "Excluidas" },
          { k: "Destinatarias", v: filas.length },
          { k: "Respondidas", v: respondidas },
          { k: "Pendientes", v: filas.length - respondidas },
          { k: "% de respuesta", v: `${pct} %` },
          {
            k: "Entidades pendientes",
            v: filas
              .filter((f) => f.estado_respuesta === "pendiente")
              .map((f) => f.entidad)
              .join(", "),
          },
        ],
      },
      { name: "Respuestas", columns: colsResp, rows: rowsResp },
      {
        name: "Conteos",
        columns: [
          { header: "Pregunta", key: "p", width: 50 },
          { header: "Respuesta", key: "v", width: 20 },
          { header: "Entidades", key: "n", width: 10 },
        ],
        rows: conteos.map((c) => ({
          p: `${c.orden}. ${c.pregunta}`,
          v: c.valor ?? SIN_RESPUESTA,
          n: c.n,
        })),
      },
    ],
    `encuesta_${safeSlug(titulo)}_corte_${safeSlug(corteTxt)}`,
  );
}
