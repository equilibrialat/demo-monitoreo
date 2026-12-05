import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { fetchCabecera } from "@/lib/no-objecion";
import { safeSlug, todayStamp } from "@/lib/export";
import {
  descargarFilasNoCargadasCnm,
  descargarPlantillaCnm,
  fechaCeldaParaMostrar,
  HOJA_CNM,
  leerArchivoCnm,
  rotuloTipo,
  type FilaCnm,
  type MecanismoCnm,
  type ResultadoImportacionCnm,
  type TipoCnmPlantilla,
} from "@/lib/importar-cnm";
import {
  AvisoError,
  BotonFiltro,
  ESTADO_EN_RUTA_LABEL,
  ESTADO_FILA,
  EstadoFilaPill,
  listarTrimestres,
  textoCelda,
  trimestreAnterior,
  valorParaMostrar,
  type FiltroEstado,
} from "@/components/importar-comprobantes-ui";

// ─────────────────────────────────────────────────────────────────────────────
// IMP-03 — Importar valorizaciones CNM desde Excel, Mec A y Mec B en una sola
// pantalla. Mismo flujo que los importadores de comprobantes, con su plantilla
// (lib/importar-cnm.ts) y su RPC (fn_importar_valorizaciones_cnm, compartida).
//
// Sin lógica de negocio: la vista previa es la RPC con p_dry_run = true y la
// carga es la misma llamada con p_dry_run = false. Estado, motivo, trimestre e
// importe USD de cada fila salen del resultado de la RPC; la pantalla solo los
// cuenta y los muestra. El mecanismo solo cambia rótulos y catálogo de tipos.
// ─────────────────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/_authenticated/dashboard/entidad/importar-cnm")({
  component: Page,
  head: () => ({
    meta: [{ title: "Importar valorizaciones CNM — Entidad Implementadora · Monitoreo demo" }],
  }),
});

function Page() {
  const { usuario } = useAuth();
  const entidadId = usuario?.entidad_id ?? null;

  const entidadQ = useQuery({
    queryKey: ["imp-entidad", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data } = await supabase
        .from("entidades")
        .select("nombre, mecanismo")
        .eq("id", entidadId!)
        .maybeSingle();
      return {
        nombre: (data?.nombre as string | null) ?? "",
        mecanismo: (data?.mecanismo as "A" | "B" | null) ?? null,
      };
    },
  });

  if (!entidadId) {
    return (
      <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>
    );
  }
  if (entidadQ.isPending) {
    return <div className="max-w-6xl mx-auto p-6 text-sm text-muted-foreground">Cargando…</div>;
  }
  const mecanismo = entidadQ.data?.mecanismo;
  if (mecanismo !== "A" && mecanismo !== "B") {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <Card>
          <CardHeader>
            <CardTitle>Importar valorizaciones CNM</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Disponible solo para entidades del Mecanismo A o B.
          </CardContent>
        </Card>
      </div>
    );
  }
  return (
    <Importador
      entidadId={entidadId}
      entidadNombre={entidadQ.data?.nombre ?? ""}
      mecanismo={mecanismo}
    />
  );
}

function Importador({
  entidadId,
  entidadNombre,
  mecanismo,
}: {
  entidadId: string;
  entidadNombre: string;
  mecanismo: MecanismoCnm;
}) {
  const qc = useQueryClient();
  const trimestres = useMemo(() => listarTrimestres(), []);
  const [periodo, setPeriodo] = useState(() => trimestreAnterior(trimestres[0]));
  const tipoRotulo = rotuloTipo(mecanismo);

  // Cabecera del financiero del trimestre: misma queryKey que la pantalla
  // trimestral y que useTrimestreCerrado.
  const cabQ = useQuery({
    queryKey: ["tri-gob-fin", entidadId, periodo],
    queryFn: () => fetchCabecera(entidadId, "trimestral_financiero", periodo),
  });
  const estadoFin = String(cabQ.data?.estado ?? "");
  const enRuta = estadoFin in ESTADO_EN_RUTA_LABEL;
  // Mientras no se sabe el estado, los pasos 2 y 3 esperan.
  const pasosBloqueados = cabQ.isPending || enRuta;

  // ─── Catálogo de tipos del mecanismo (leyenda y ejemplo de la plantilla) ──
  const tiposQ = useQuery({
    queryKey: ["imp-cnm-tipos", mecanismo],
    queryFn: async (): Promise<TipoCnmPlantilla[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", mecanismo)
        .eq("activo", true)
        .order("orden");
      if (error) throw error;
      return (data ?? []).map((r) => ({
        codigo: r.codigo as string,
        etiqueta: r.etiqueta as string,
        orden: (r.orden as number | null) ?? null,
      }));
    },
  });
  // Rótulo del número escrito en la celda, solo para mostrar en la tabla.
  const etiquetaTipo = (v: FilaCnm["tipo"] | undefined) => {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim()) : NaN;
    const t = (tiposQ.data ?? []).find((x) => x.orden != null && x.orden === n);
    return t ? `${t.orden} · ${t.etiqueta}` : textoCelda(v);
  };

  const descargarPlantilla = () => {
    try {
      descargarPlantillaCnm(
        `Importar_valorizaciones_CNM_${safeSlug(entidadNombre)}.xlsx`,
        mecanismo,
        tiposQ.data ?? [],
      );
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar la plantilla.");
    }
  };

  // ─── Archivo, vista previa y carga ──────────────────────────────────────
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivoNombre, setArchivoNombre] = useState("");
  const [filas, setFilas] = useState<FilaCnm[] | null>(null);
  const [ejemplos, setEjemplos] = useState(0);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacionCnm | null>(null);
  const [cargado, setCargado] = useState(false);
  const [procesando, setProcesando] = useState<"ensayo" | "carga" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [filtro, setFiltro] = useState<FiltroEstado>("todos");
  // Descarta respuestas viejas si cambian el archivo o el trimestre a medias.
  const llamadaRef = useRef(0);

  const limpiarResultados = () => {
    setResultado(null);
    setErrorGeneral(null);
    setProcesando(null);
  };

  /** Una llamada a fn_importar_valorizaciones_cnm con todas las filas. Si la
   *  RPC lanza excepción (columna faltante, entidad ajena, periodo…), el
   *  mensaje de la BD tal cual como error general. Con la carga fallida, la
   *  vista previa queda a la vista. */
  const llamar = async (fs: FilaCnm[], per: string, dryRun: boolean) => {
    const id = ++llamadaRef.current;
    setProcesando(dryRun ? "ensayo" : "carga");
    setErrorGeneral(null);
    // `as never`: la función aún no está en types.ts (deuda: regenerar).
    const { data, error } = await supabase.rpc(
      "fn_importar_valorizaciones_cnm" as never,
      { p_entidad_id: entidadId, p_periodo: per, p_filas: fs, p_dry_run: dryRun } as never,
    );
    if (id !== llamadaRef.current) return null;
    setProcesando(null);
    setFiltro("todos");
    if (error) {
      setErrorGeneral(error.message);
      return null;
    }
    const res = data as unknown as ResultadoImportacionCnm;
    setResultado(res);
    return res;
  };

  const ensayar = (fs: FilaCnm[], per: string) => {
    if (fs.length === 0) {
      setErrorGeneral("El archivo no tiene filas para cargar (las filas de ejemplo no se cargan).");
      return;
    }
    void llamar(fs, per, true);
  };

  const onArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    llamadaRef.current++;
    setArchivoNombre(file.name);
    setCargado(false);
    limpiarResultados();
    const lectura = leerArchivoCnm(await file.arrayBuffer());
    if (!lectura.ok) {
      setFilas(null);
      setEjemplos(0);
      setErrorGeneral(lectura.error);
      return;
    }
    setFilas(lectura.filas);
    setEjemplos(lectura.ejemplos);
    ensayar(lectura.filas, periodo);
  };

  // Cambiar el trimestre antes de cargar rehace la vista previa con el nuevo
  // p_periodo. Espera a conocer el estado del financiero del trimestre nuevo.
  const [reensayar, setReensayar] = useState(false);
  const cambiarPeriodo = (p: string) => {
    setPeriodo(p);
    if (!filas || cargado) return;
    llamadaRef.current++;
    limpiarResultados();
    setReensayar(true);
  };
  useEffect(() => {
    if (!reensayar || !cabQ.isSuccess) return;
    setReensayar(false);
    if (!enRuta && filas) ensayar(filas, periodo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reensayar, cabQ.isSuccess, enRuta, periodo]);

  // Filas originales por número de fila (tabla y archivo de no cargadas).
  const filaOriginal = useMemo(() => {
    const m = new Map<number, FilaCnm>();
    for (const f of filas ?? []) m.set(f.fila, f);
    return m;
  }, [filas]);

  const filasResultado = useMemo(() => resultado?.filas ?? [], [resultado]);
  const resumen = resultado?.resumen;
  const enVistaPrevia = !!resultado?.dry_run;
  const listas = resumen ? resumen.validas + resumen.con_aviso : 0;

  const importar = async () => {
    setConfirmOpen(false);
    if (!filas || !enVistaPrevia) return;
    const res = await llamar(filas, periodo, false);
    if (!res) return;
    setCargado(true);
    const { total, cargadas } = res.resumen;
    toast.success(`Cargadas ${cargadas} de ${total}. No cargadas ${total - cargadas}.`);
    // Lista CNM del trimestral Mec A y Mec B, y la descarga CNM de Reportes.
    qc.invalidateQueries({ queryKey: ["mecA-cnm", entidadId] });
    qc.invalidateQueries({ queryKey: ["fin-b-cnm"] });
    qc.invalidateQueries({ queryKey: ["rf-det-cnm"] });
  };

  // Reparto por trimestre de las filas que se cargan: solo cuenta el `periodo`
  // que devolvió la RPC.
  const reparto = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of filasResultado) {
      if (f.estado === "error" || !f.periodo) continue;
      m.set(f.periodo, (m.get(f.periodo) ?? 0) + 1);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filasResultado]);

  const filasVistas = useMemo(
    () => filasResultado.filter((f) => filtro === "todos" || f.estado === filtro),
    [filasResultado, filtro],
  );
  const noCargadas = useMemo(
    () => filasResultado.filter((f) => f.estado === "error"),
    [filasResultado],
  );

  const descargarNoCargadas = () => {
    try {
      descargarFilasNoCargadasCnm(
        `Valorizaciones_CNM_no_cargadas_${safeSlug(entidadNombre)}_${periodo}_${todayStamp()}.xlsx`,
        mecanismo,
        noCargadas.flatMap((f) => {
          const original = filaOriginal.get(f.fila);
          return original ? [{ original, motivo: f.motivo }] : [];
        }),
      );
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el archivo.");
    }
  };

  const puedeImportar = enVistaPrevia && !cargado && listas > 0 && !pasosBloqueados && !procesando;

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Importar valorizaciones CNM</h1>
          <p className="text-sm text-muted-foreground max-w-3xl">
            Contrapartida no monetaria desde un Excel, en soles con tipo de cambio (Mecanismo {mecanismo}).
            Una fila por valorización: socio, actividad, {tipoRotulo.toLowerCase()}, fechas,
            persona, cantidad, costo unitario S/ y tipo de cambio. El USD lo calcula la plataforma.
          </p>
        </div>
        <div className="space-y-1">
          <div className="text-xs font-medium">Trimestre que estás reportando</div>
          <Select value={periodo} onValueChange={cambiarPeriodo} disabled={procesando === "carga"}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {trimestres.map((q) => (
                <SelectItem key={q} value={q}>
                  {q}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground max-w-xs">
            La fecha de fin de cada valorización decide su trimestre. Aquí entran también las de
            trimestres ya cerrados, como regularización.
          </p>
        </div>
      </div>

      {enRuta && (
        <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            El financiero de {periodo} está {ESTADO_EN_RUTA_LABEL[estadoFin]}. No se puede importar
            hasta que la ruta de aprobación lo observe y lo devuelva.
          </span>
        </div>
      )}

      {/* Paso 1 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Paso 1 · Descargar plantilla</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          <Button
            variant="outline"
            size="sm"
            onClick={descargarPlantilla}
            disabled={!tiposQ.isSuccess}
          >
            <FileSpreadsheet className="h-4 w-4 mr-1" />
            {tiposQ.isSuccess ? "Descargar plantilla" : "Cargando catálogo…"}
          </Button>
          <span className="text-xs text-muted-foreground">
            Hoja "{HOJA_CNM}" con ejemplos, y hoja "Instrucciones" con los tipos vigentes (
            {tipoRotulo.toLowerCase()}).
          </span>
        </CardContent>
      </Card>

      {/* Paso 2 */}
      <Card className={cn(pasosBloqueados && "opacity-60")}>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Paso 2 · Subir archivo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                void onArchivo(e);
                e.target.value = "";
              }}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={pasosBloqueados || !!procesando}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-4 w-4 mr-1" />
              Subir archivo (.xlsx)
            </Button>
            {archivoNombre && (
              <span className="text-xs text-muted-foreground">{archivoNombre}</span>
            )}
            {procesando === "ensayo" && (
              <span className="text-xs text-muted-foreground">Revisando filas…</span>
            )}
            {procesando === "carga" && (
              <span className="text-xs text-muted-foreground">Importando…</span>
            )}
            {cabQ.isPending && (
              <span className="text-xs text-muted-foreground">
                Verificando el estado del financiero…
              </span>
            )}
          </div>

          {errorGeneral && <AvisoError texto={errorGeneral} />}

          {(resumen || ejemplos > 0) && (
            <div className="space-y-1">
              {resumen &&
                (resultado!.dry_run ? (
                  <div className="font-medium">
                    {resumen.total} filas: {listas} listas, {resumen.con_aviso} con aviso,{" "}
                    {resumen.rechazadas} rechazadas
                  </div>
                ) : (
                  <div className="font-medium">
                    Cargadas {resumen.cargadas} de {resumen.total}. No cargadas{" "}
                    {resumen.total - resumen.cargadas}.
                  </div>
                ))}
              {ejemplos > 0 && (
                <div className="text-xs text-muted-foreground">
                  {ejemplos} filas de ejemplo ignoradas
                </div>
              )}
              {reparto.length > 0 && (
                <div className="text-xs text-muted-foreground">
                  {reparto
                    .map(([p, n], i) =>
                      cargado
                        ? `${n} ${i === 0 ? "quedaron " : ""}en ${p}`
                        : `${n} ${i === 0 ? "van " : ""}a ${p}`,
                    )
                    .join(" · ")}
                </div>
              )}
            </div>
          )}

          {filasResultado.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1">
                {(["todos", "ok", "aviso", "error"] as FiltroEstado[]).map((f) => (
                  <BotonFiltro key={f} activo={filtro === f} onClick={() => setFiltro(f)}>
                    {f === "todos" ? "Todas" : ESTADO_FILA[f].label}
                  </BotonFiltro>
                ))}
              </div>

              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fila</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Trimestre</TableHead>
                      <TableHead>Socio</TableHead>
                      <TableHead>Actividad</TableHead>
                      <TableHead>{tipoRotulo}</TableHead>
                      <TableHead>Persona</TableHead>
                      <TableHead>Fechas</TableHead>
                      <TableHead className="text-right">USD</TableHead>
                      <TableHead className="min-w-[220px]">Motivo</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filasVistas.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={10}
                          className="text-center text-xs text-muted-foreground py-6"
                        >
                          Sin filas en este filtro.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filasVistas.map((r) => {
                        const o = filaOriginal.get(r.fila);
                        const ini = fechaCeldaParaMostrar(o?.fecha_inicio);
                        const fin = fechaCeldaParaMostrar(o?.fecha_fin);
                        return (
                          <TableRow key={r.fila}>
                            <TableCell className="tabular-nums">{r.fila}</TableCell>
                            <TableCell>
                              <EstadoFilaPill estado={r.estado} />
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {r.estado === "error" ? "" : (r.periodo ?? "")}
                            </TableCell>
                            <TableCell className="text-xs">{textoCelda(o?.socio)}</TableCell>
                            <TableCell className="text-xs">{textoCelda(o?.actividad)}</TableCell>
                            <TableCell className="text-xs">{etiquetaTipo(o?.tipo)}</TableCell>
                            <TableCell className="text-xs">
                              {textoCelda(o?.nombre_persona)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {ini && fin && ini !== fin ? `${ini} – ${fin}` : ini || fin}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right text-xs tabular-nums">
                              {valorParaMostrar(r.importe_usd)}
                            </TableCell>
                            <TableCell className="text-xs">{r.motivo ?? ""}</TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Paso 3 */}
      <Card className={cn(pasosBloqueados && "opacity-60")}>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Paso 3 · Importar filas correctas</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          <Button size="sm" disabled={!puedeImportar} onClick={() => setConfirmOpen(true)}>
            {procesando === "carga" ? "Importando…" : "Importar filas correctas"}
          </Button>
          {cargado && (
            <Button size="sm" variant="outline" asChild>
              <Link to="/dashboard/entidad/trimestral">Ver en el trimestral</Link>
            </Button>
          )}
          <span className="text-xs text-muted-foreground">
            {cargado
              ? "Importación hecha. Para importar otra vez, sube otro archivo."
              : "Entran solo las filas verdes y amarillas."}
          </span>
        </CardContent>
      </Card>

      {/* Paso 4 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Paso 4 · Descargar filas no cargadas</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          <Button
            size="sm"
            variant="outline"
            disabled={noCargadas.length === 0}
            onClick={descargarNoCargadas}
          >
            <Download className="h-4 w-4 mr-1" />
            Descargar filas no cargadas{noCargadas.length > 0 ? ` (${noCargadas.length})` : ""}
          </Button>
          <span className="text-xs text-muted-foreground">
            Solo las filas en rojo, con sus valores originales y una columna "Motivo". Corrígelas
            en ese archivo y vuelve a subirlo; la columna Motivo se ignora.
          </span>
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importar valorizaciones CNM · {periodo}</AlertDialogTitle>
            <AlertDialogDescription>
              Se cargarán {listas} valorizaciones ({resumen?.con_aviso ?? 0} con aviso). Las{" "}
              {resumen?.rechazadas ?? 0} filas en rojo no se cargan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void importar()}>Importar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
