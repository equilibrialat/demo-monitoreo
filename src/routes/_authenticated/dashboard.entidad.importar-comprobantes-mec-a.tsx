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
import { useClaseDocumento } from "@/lib/clase-documento";
import { safeSlug, todayStamp } from "@/lib/export";
import {
  descargarFilasNoCargadas,
  descargarPlantillaComprobantes,
  fechaCeldaParaMostrar,
  type Partida,
  type ResultadoImportacion,
  type TipoGastoPlantilla,
} from "@/lib/importar-comprobantes";
import {
  FORMATO_MEC_A,
  HOJA_POR_PARTIDA_MEC_A,
  HOJAS_PARTIDA_MEC_A,
  leerArchivoComprobantesMecA,
  PLANTILLA_MEC_A,
  type FilaImportacionMecA,
  type LecturaHojaMecA,
} from "@/lib/importar-comprobantes-mec-a";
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
// IMP-02 — Importar comprobantes desde Excel, SOLO Mecanismo A. Mismo flujo que
// el importador Mec B (dashboard.entidad.importar-comprobantes), con su
// plantilla (importar-comprobantes-mec-a.ts) y su RPC.
//
// Sin lógica de negocio: la vista previa es fn_importar_comprobantes_mec_a con
// p_dry_run = true (ensaya la carga real y la deshace) y la carga es la misma
// llamada con p_dry_run = false. Estado, motivo y trimestre de cada fila salen
// del resultado de la RPC; la pantalla solo los cuenta y los muestra.
//
// Una hoja por partida ("SECO" y "Contrapartida monetaria"): una llamada por
// hoja, SECO primero; la fuente sale de la hoja.
// ─────────────────────────────────────────────────────────────────────────────

export const Route = createFileRoute(
  "/_authenticated/dashboard/entidad/importar-comprobantes-mec-a",
)({
  component: Page,
  head: () => ({
    meta: [{ title: "Importar comprobantes — Entidad Implementadora · Monitoreo demo" }],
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
  if (entidadQ.isPending || entidadQ.data?.mecanismo == null) {
    return <div className="max-w-6xl mx-auto p-6 text-sm text-muted-foreground">Cargando…</div>;
  }
  if (entidadQ.data.mecanismo !== "A") {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <Card>
          <CardHeader>
            <CardTitle>Importar comprobantes</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Disponible solo para Mecanismo A
          </CardContent>
        </Card>
      </div>
    );
  }
  return <Importador entidadId={entidadId} entidadNombre={entidadQ.data.nombre} />;
}

type Resultados = Partial<Record<Partida, ResultadoImportacion>>;
type ErroresHoja = Partial<Record<Partida, string>>;
type FiltroHoja = "todas" | Partida;

const claveFila = (partida: Partida, fila: number) => `${partida}:${fila}`;

function Importador({ entidadId, entidadNombre }: { entidadId: string; entidadNombre: string }) {
  const qc = useQueryClient();
  const trimestres = useMemo(() => listarTrimestres(), []);
  const [periodo, setPeriodo] = useState(() => trimestreAnterior(trimestres[0]));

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

  // ─── Catálogos de la plantilla ──────────────────────────────────────────
  const clases = useClaseDocumento();
  // Tipos de recurso Mec A: activos y por `orden` (el número que se escribe
  // en la plantilla), como el formulario de comprobante Mec A.
  const tiposQ = useQuery({
    queryKey: ["imp-tipos-recurso-a"],
    queryFn: async (): Promise<TipoGastoPlantilla[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", "A")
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
  const catalogosListos = !clases.isLoading && !clases.isError && tiposQ.isSuccess;

  const descargarPlantilla = () => {
    try {
      descargarPlantillaComprobantes(
        `Importar_comprobantes_MecA_${safeSlug(entidadNombre)}.xlsx`,
        clases.captura,
        tiposQ.data ?? [],
        PLANTILLA_MEC_A,
      );
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar la plantilla.");
    }
  };

  // ─── Archivo, vista previa y carga ──────────────────────────────────────
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivoNombre, setArchivoNombre] = useState("");
  const [lecturas, setLecturas] = useState<LecturaHojaMecA[] | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [resultados, setResultados] = useState<Resultados>({});
  const [erroresHoja, setErroresHoja] = useState<ErroresHoja>({});
  const [cargado, setCargado] = useState(false);
  const [procesando, setProcesando] = useState<"ensayo" | "carga" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [filtro, setFiltro] = useState<FiltroEstado>("todos");
  const [filtroHoja, setFiltroHoja] = useState<FiltroHoja>("todas");
  // Descarta respuestas viejas si cambian el archivo o el trimestre a medias.
  const llamadaRef = useRef(0);

  const limpiarResultados = () => {
    setResultados({});
    setErroresHoja({});
    setErrorGeneral(null);
    setProcesando(null);
  };

  /**
   * Una llamada a fn_importar_comprobantes_mec_a por hoja, en orden (SECO primero),
   * con el mismo p_periodo. Vista previa: todas las hojas con filas. Carga:
   * solo las que tuvieron vista previa sin error de llamada. Un error de
   * llamada en una hoja no detiene la otra (cada llamada es independiente).
   */
  const llamar = async (hojas: LecturaHojaMecA[], per: string, dryRun: boolean) => {
    const id = ++llamadaRef.current;
    setProcesando(dryRun ? "ensayo" : "carga");
    setErrorGeneral(null);
    const res: Resultados = {};
    const errs: ErroresHoja = {};
    for (const h of hojas) {
      // `as never`: la función aún no está en types.ts (deuda: regenerar).
      const { data, error } = await supabase.rpc(
        "fn_importar_comprobantes_mec_a" as never,
        { p_entidad_id: entidadId, p_periodo: per, p_filas: h.filas, p_dry_run: dryRun } as never,
      );
      if (id !== llamadaRef.current) return null;
      // Error de toda la llamada (columna faltante, entidad ajena, periodo,
      // "solo para Mecanismo A"…): el mensaje de la BD tal cual, en su hoja.
      if (error) errs[h.partida] = error.message;
      else res[h.partida] = data as unknown as ResultadoImportacion;
    }
    setProcesando(null);
    setErroresHoja(errs);
    // Si falla la carga real de una hoja, su vista previa queda a la vista.
    setResultados((prev) => (dryRun ? res : { ...prev, ...res }));
    setFiltro("todos");
    setFiltroHoja("todas");
    return res;
  };

  /** Hojas que se mandan: sin error de formato y con al menos una fila. */
  const hojasEnviables = (ls: LecturaHojaMecA[]) =>
    ls.filter((l) => !l.error && l.filas.length > 0);

  const ensayar = (ls: LecturaHojaMecA[], per: string) => {
    const enviables = hojasEnviables(ls);
    if (enviables.length === 0) {
      if (!ls.some((l) => l.error)) {
        setErrorGeneral(
          "El archivo no tiene filas para cargar (las filas de ejemplo no se cargan).",
        );
      }
      return;
    }
    void llamar(enviables, per, true);
  };

  const onArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    llamadaRef.current++;
    setArchivoNombre(file.name);
    setCargado(false);
    limpiarResultados();
    const lectura = leerArchivoComprobantesMecA(await file.arrayBuffer());
    if (!lectura.ok) {
      setLecturas(null);
      setErrorGeneral(lectura.error);
      return;
    }
    setLecturas(lectura.hojas);
    ensayar(lectura.hojas, periodo);
  };

  // Cambiar el trimestre antes de cargar rehace la vista previa con el nuevo
  // p_periodo (el trimestre de regularización cambia lo que devuelve la BD).
  // Espera a conocer el estado del financiero del trimestre nuevo.
  const [reensayar, setReensayar] = useState(false);
  const cambiarPeriodo = (p: string) => {
    setPeriodo(p);
    if (!lecturas || cargado) return;
    llamadaRef.current++;
    limpiarResultados();
    setReensayar(true);
  };
  useEffect(() => {
    if (!reensayar || !cabQ.isSuccess) return;
    setReensayar(false);
    if (!enRuta && lecturas) ensayar(lecturas, periodo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reensayar, cabQ.isSuccess, enRuta, periodo]);

  // Filas originales por hoja y número de fila (para la tabla y el archivo
  // de no cargadas).
  const filaOriginal = useMemo(() => {
    const m = new Map<string, FilaImportacionMecA>();
    for (const l of lecturas ?? []) for (const f of l.filas) m.set(claveFila(l.partida, f.fila), f);
    return m;
  }, [lecturas]);

  const hojasConResultado = HOJAS_PARTIDA_MEC_A.filter((h) => resultados[h.partida]);
  const seCarganDe = (p: Partida) => {
    const r = resultados[p]?.resumen;
    return r ? r.validas + r.con_aviso : 0;
  };
  const enVistaPrevia = hojasConResultado.some((h) => resultados[h.partida]!.dry_run);
  const seCarganTotal = seCarganDe("SECO") + seCarganDe("CM");

  const importar = async () => {
    setConfirmOpen(false);
    if (!lecturas) return;
    const conVistaPrevia = hojasEnviables(lecturas).filter((l) => resultados[l.partida]?.dry_run);
    const res = await llamar(conVistaPrevia, periodo, false);
    if (!res || Object.keys(res).length === 0) return;
    setCargado(true);
    const cargadas = Object.values(res).reduce((s, r) => s + (r?.resumen.cargadas ?? 0), 0);
    const total = Object.values(res).reduce((s, r) => s + (r?.resumen.total ?? 0), 0);
    toast.success(`Cargadas ${cargadas} de ${total}`);
    // Lista de comprobantes del trimestral Mec A (todas sus entradas por
    // periodo). Nada de Mec B ni del Kanban.
    qc.invalidateQueries({ queryKey: ["mecA-comps-flat", entidadId] });
  };

  // Todas las filas del resultado, con su hoja, en orden SECO → contrapartida.
  const filasResultado = useMemo(
    () =>
      HOJAS_PARTIDA_MEC_A.flatMap((h) =>
        (resultados[h.partida]?.filas ?? []).map((r) => ({ ...r, partida: h.partida })),
      ),
    [resultados],
  );

  // Reparto por trimestre de las filas que se cargan, sumando las dos hojas:
  // solo cuenta el `periodo` que devolvió la RPC.
  const reparto = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of filasResultado) {
      if (f.estado === "error" || !f.periodo) continue;
      m.set(f.periodo, (m.get(f.periodo) ?? 0) + 1);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filasResultado]);

  const filasVistas = useMemo(
    () =>
      filasResultado.filter(
        (f) =>
          (filtro === "todos" || f.estado === filtro) &&
          (filtroHoja === "todas" || f.partida === filtroHoja),
      ),
    [filasResultado, filtro, filtroHoja],
  );
  const noCargadas = useMemo(
    () => filasResultado.filter((f) => f.estado === "error"),
    [filasResultado],
  );

  const descargarNoCargadas = () => {
    try {
      descargarFilasNoCargadas(
        `Comprobantes_no_cargados_${safeSlug(entidadNombre)}_${periodo}_${todayStamp()}.xlsx`,
        noCargadas.flatMap((f) => {
          const original = filaOriginal.get(claveFila(f.partida, f.fila));
          return original ? [{ partida: f.partida, original, motivo: f.motivo }] : [];
        }),
        FORMATO_MEC_A,
      );
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el archivo.");
    }
  };

  const puedeImportar =
    enVistaPrevia && !cargado && seCarganTotal > 0 && !pasosBloqueados && !procesando;

  const totalCargadas = hojasConResultado.reduce(
    (s, h) => s + resultados[h.partida]!.resumen.cargadas,
    0,
  );
  const totalFilas = hojasConResultado.reduce(
    (s, h) => s + resultados[h.partida]!.resumen.total,
    0,
  );

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Importar comprobantes</h1>
          <p className="text-sm text-muted-foreground max-w-3xl">
            Cofinanciamiento SECO y contrapartida monetaria desde un Excel, cada partida en su hoja.
            La contrapartida no monetaria (CNM) se registra en su formulario.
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
            La fecha de cada comprobante decide su trimestre. Aquí entran los gastos de trimestres
            ya cerrados, como regularización.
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
            disabled={!catalogosListos}
          >
            <FileSpreadsheet className="h-4 w-4 mr-1" />
            {catalogosListos ? "Descargar plantilla" : "Cargando catálogos…"}
          </Button>
          <span className="text-xs text-muted-foreground">
            Hojas "SECO" y "Contrapartida monetaria" con ejemplos, y hoja "Instrucciones" con los
            tipos de comprobante y los tipos de recurso vigentes.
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

          {lecturas && (
            <div className="space-y-2">
              {lecturas.map((l) => {
                const hoja = HOJA_POR_PARTIDA_MEC_A[l.partida];
                const r = resultados[l.partida];
                const errLlamada = erroresHoja[l.partida];
                return (
                  <div key={l.partida} className="space-y-1">
                    {l.error ? (
                      <AvisoError texto={l.error} />
                    ) : errLlamada ? (
                      <AvisoError texto={`${hoja.nombre}: ${errLlamada}`} />
                    ) : null}
                    {r &&
                      (r.dry_run ? (
                        <div className="font-medium">
                          {hoja.nombre}: {r.resumen.total} filas · {seCarganDe(l.partida)} se cargan
                          ({r.resumen.con_aviso} con aviso) · {r.resumen.rechazadas} no se cargan
                        </div>
                      ) : (
                        <div className="font-medium">
                          {hoja.nombre}: Cargadas {r.resumen.cargadas} de {r.resumen.total}
                        </div>
                      ))}
                    {!l.error && l.filas.length === 0 && (
                      <div className="text-xs text-muted-foreground">
                        {hoja.nombre}: sin filas para cargar.
                      </div>
                    )}
                    {l.ejemplos > 0 && (
                      <div className="text-xs text-muted-foreground">
                        {hoja.nombre}: {l.ejemplos} filas de ejemplo ignoradas
                      </div>
                    )}
                  </div>
                );
              })}
              {cargado && hojasConResultado.length > 1 && (
                <div className="font-medium">
                  Total: Cargadas {totalCargadas} de {totalFilas}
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
              <div className="flex flex-wrap gap-4">
                <div className="flex flex-wrap gap-1">
                  {(["todas", "SECO", "CM"] as FiltroHoja[]).map((f) => (
                    <BotonFiltro key={f} activo={filtroHoja === f} onClick={() => setFiltroHoja(f)}>
                      {f === "todas" ? "Las dos hojas" : HOJA_POR_PARTIDA_MEC_A[f].corto}
                    </BotonFiltro>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(["todos", "ok", "aviso", "error"] as FiltroEstado[]).map((f) => (
                    <BotonFiltro key={f} activo={filtro === f} onClick={() => setFiltro(f)}>
                      {f === "todos" ? "Todas" : ESTADO_FILA[f].label}
                    </BotonFiltro>
                  ))}
                </div>
              </div>

              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Hoja</TableHead>
                      <TableHead>Fila</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Trimestre</TableHead>
                      <TableHead className="min-w-[220px]">Motivo</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Proveedor</TableHead>
                      <TableHead className="whitespace-nowrap">
                        Contrato/Producto o Actividad
                      </TableHead>
                      <TableHead className="text-right">PEN</TableHead>
                      <TableHead className="text-right">USD</TableHead>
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
                        const o = filaOriginal.get(claveFila(r.partida, r.fila));
                        const conContrato = o?.num_contrato != null || o?.num_producto != null;
                        const vinculo = conContrato
                          ? `${textoCelda(o?.num_contrato)} / ${textoCelda(o?.num_producto)}`
                          : textoCelda(o?.actividad);
                        return (
                          <TableRow key={claveFila(r.partida, r.fila)}>
                            <TableCell className="whitespace-nowrap text-xs">
                              {HOJA_POR_PARTIDA_MEC_A[r.partida].corto}
                            </TableCell>
                            <TableCell className="tabular-nums">{r.fila}</TableCell>
                            <TableCell>
                              <EstadoFilaPill estado={r.estado} />
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {r.estado === "error" ? "" : (r.periodo ?? "")}
                            </TableCell>
                            <TableCell className="text-xs">{r.motivo ?? ""}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {fechaCeldaParaMostrar(o?.fecha)}
                            </TableCell>
                            <TableCell className="text-xs">{textoCelda(o?.proveedor)}</TableCell>
                            <TableCell className="text-xs">{vinculo}</TableCell>
                            <TableCell className="whitespace-nowrap text-right text-xs tabular-nums">
                              {valorParaMostrar(o?.pen)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right text-xs tabular-nums">
                              {valorParaMostrar(o?.usd)}
                            </TableCell>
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
            Solo las filas en rojo de cada hoja, con sus valores originales y una columna "Motivo".
            Corrígelas en ese archivo y vuelve a subirlo; la columna Motivo se ignora.
          </span>
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importar comprobantes · {periodo}</AlertDialogTitle>
            <AlertDialogDescription>
              Se cargarán {seCarganTotal} comprobantes ({seCarganDe("SECO")} SECO,{" "}
              {seCarganDe("CM")} contrapartida). Las filas en rojo no se cargan.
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
