import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { safeSlug, todayStamp } from "@/lib/export";
import {
  descargarFilasNoCargadasBancos,
  descargarPlantillaBancos,
  hojaDeResultado,
  HOJA_APERTURAS,
  HOJA_MOVIMIENTOS,
  leerArchivoBancos,
  type FilaApertura,
  type FilaMovimiento,
  type ResultadoImportacionBancos,
} from "@/lib/importar-bancos";
import {
  AvisoError,
  BotonFiltro,
  ESTADO_FILA,
  EstadoFilaPill,
  valorParaMostrar,
  type FiltroEstado,
} from "@/components/importar-comprobantes-ui";

// ─────────────────────────────────────────────────────────────────────────────
// IMP-04 — Importar el auxiliar de bancos (movimientos y saldos de apertura)
// desde Excel. Solo Mec B, fuente SECO. Sin selector de mes: el mes de cada
// movimiento sale de su fecha (lo decide la BD).
//
// Sin lógica de negocio: la vista previa es fn_importar_auxiliar_bancos con
// p_dry_run = true y la carga es la misma llamada con p_dry_run = false. Estado,
// motivo, mes, tipo y monto de cada fila salen del resultado de la RPC; la
// pantalla solo los cuenta y los muestra. El candado del trimestre también es
// de la BD: una fila de un trimestre enviado vuelve en rojo.
// ─────────────────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/_authenticated/dashboard/entidad/bancos/importar")({
  component: Page,
  head: () => ({ meta: [{ title: "Importar auxiliar de bancos — Entidad" }] }),
});

function Page() {
  const { usuario } = useAuth();
  const entidadId = usuario?.entidad_id ?? null;
  const mecQ = useQuery({
    queryKey: ["entidad-mec", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("mecanismo")
        .eq("id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return (data?.mecanismo as "A" | "B") ?? null;
    },
  });

  if (!usuario?.entidad_id)
    return (
      <p className="text-sm text-muted-foreground">Tu usuario no está asociado a una entidad.</p>
    );
  // Tres estados: cargando -> spinner; B -> render; otro -> no disponible.
  if (mecQ.isPending || mecQ.data == null) {
    return <p className="text-sm text-muted-foreground">Cargando…</p>;
  }
  if (mecQ.data !== "B") {
    return (
      <p className="text-sm text-muted-foreground">
        Esta sección aplica únicamente a entidades de Mecanismo B.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Importar auxiliar de bancos</h1>
        <p className="text-sm text-muted-foreground">
          Movimientos y saldos de apertura del libro bancos desde Excel (Anexo 9.4) · Fuente SECO ·
          Soles.
        </p>
      </div>
      <Importador entidadId={usuario.entidad_id} />
    </div>
  );
}

// Etiquetas legibles del `tipo` que devuelve la RPC (el valor no se cambia).
const TIPO_LABEL: Record<string, string> = {
  ingreso: "Ingreso",
  egreso: "Salida",
  salida: "Salida",
  apertura: "Saldo de apertura",
};

function ymToLabel(p: string) {
  const [y, m] = p.split("-").map(Number);
  if (!y || !m) return p;
  return new Date(y, m - 1, 1).toLocaleDateString("es-PE", { year: "numeric", month: "long" });
}

// Clave de una fila por el `hoja` literal que devuelve la RPC y su número.
const claveFila = (hoja: string | null | undefined, fila: number) => `${hoja ?? ""}:${fila}`;

function Importador({ entidadId }: { entidadId: string }) {
  // Misma queryKey y forma que los otros importadores.
  const entidadQ = useQuery({
    queryKey: ["imp-entidad", entidadId],
    queryFn: async () => {
      const { data } = await supabase
        .from("entidades")
        .select("nombre, mecanismo")
        .eq("id", entidadId)
        .maybeSingle();
      return {
        nombre: (data?.nombre as string | null) ?? "",
        mecanismo: (data?.mecanismo as "A" | "B" | null) ?? null,
      };
    },
  });
  const entidadNombre = entidadQ.data?.nombre ?? "";

  const descargarPlantilla = () => {
    try {
      descargarPlantillaBancos(`Importar_auxiliar_bancos_${safeSlug(entidadNombre)}.xlsx`);
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar la plantilla.");
    }
  };

  // ─── Archivo, vista previa y carga ──────────────────────────────────────
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivoNombre, setArchivoNombre] = useState("");
  const [lectura, setLectura] = useState<{
    movimientos: FilaMovimiento[];
    aperturas: FilaApertura[];
  } | null>(null);
  const [ejemplos, setEjemplos] = useState(0);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacionBancos | null>(null);
  const [cargado, setCargado] = useState(false);
  const [procesando, setProcesando] = useState<"ensayo" | "carga" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [filtro, setFiltro] = useState<FiltroEstado>("todos");
  // Descarta respuestas viejas si cambian el archivo a medias.
  const llamadaRef = useRef(0);

  /** Una llamada a fn_importar_auxiliar_bancos con las dos hojas. Si la RPC
   *  lanza excepción (columna faltante, entidad ajena, mecanismo…), el mensaje
   *  de la BD tal cual como error general. Con la carga fallida, la vista
   *  previa queda a la vista. */
  const llamar = async (
    datos: { movimientos: FilaMovimiento[]; aperturas: FilaApertura[] },
    dryRun: boolean,
  ) => {
    const id = ++llamadaRef.current;
    setProcesando(dryRun ? "ensayo" : "carga");
    setErrorGeneral(null);
    // `as never`: la función aún no está en types.ts (deuda: regenerar).
    const { data, error } = await supabase.rpc(
      "fn_importar_auxiliar_bancos" as never,
      {
        p_entidad_id: entidadId,
        p_movimientos: datos.movimientos,
        p_aperturas: datos.aperturas,
        p_dry_run: dryRun,
      } as never,
    );
    if (id !== llamadaRef.current) return null;
    setProcesando(null);
    setFiltro("todos");
    if (error) {
      setErrorGeneral(error.message);
      return null;
    }
    const res = data as unknown as ResultadoImportacionBancos;
    setResultado(res);
    return res;
  };

  const onArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    llamadaRef.current++;
    setArchivoNombre(file.name);
    setCargado(false);
    setResultado(null);
    setErrorGeneral(null);
    setProcesando(null);
    const l = leerArchivoBancos(await file.arrayBuffer());
    if (!l.ok) {
      setLectura(null);
      setEjemplos(0);
      setErrorGeneral(l.error);
      return;
    }
    const datos = { movimientos: l.movimientos, aperturas: l.aperturas };
    setLectura(datos);
    setEjemplos(l.ejemplos);
    if (datos.movimientos.length === 0 && datos.aperturas.length === 0) {
      setErrorGeneral("El archivo no tiene filas para cargar (las filas de ejemplo no se cargan).");
      return;
    }
    void llamar(datos, true);
  };

  // Filas originales por hoja y número de fila (tabla y no cargadas).
  const originales = useMemo(() => {
    const mov = new Map<string, FilaMovimiento>();
    const ape = new Map<string, FilaApertura>();
    for (const f of lectura?.movimientos ?? []) mov.set(claveFila(HOJA_MOVIMIENTOS, f.fila), f);
    for (const f of lectura?.aperturas ?? []) ape.set(claveFila(HOJA_APERTURAS, f.fila), f);
    return { mov, ape };
  }, [lectura]);

  const filasResultado = useMemo(() => resultado?.filas ?? [], [resultado]);
  const resumen = resultado?.resumen;
  const enVistaPrevia = !!resultado?.dry_run;
  const listas = resumen ? resumen.validas + resumen.con_aviso : 0;
  const meses = resultado && !resultado.dry_run ? (resultado.meses ?? []) : [];

  const importar = async () => {
    setConfirmOpen(false);
    if (!lectura || !enVistaPrevia) return;
    const res = await llamar(lectura, false);
    if (!res) return;
    setCargado(true);
    const { total, cargadas } = res.resumen;
    toast.success(`Cargadas ${cargadas} de ${total}. No cargadas ${total - cargadas}.`);
    // Sin invalidaciones: bancos-auxiliar (saldo corrido, resumen del mes,
    // apertura) y bancos-conciliacion (cuadre, cabecera, partidas) no usan
    // react-query; leen con useEffect al montar y al cambiar de mes, así que
    // "Ver el auxiliar" o el sidebar siempre traen los datos recién cargados.
    // Si esas lecturas pasan a useQuery, invalidar aquí sus claves.
  };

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
      const mov: { original: FilaMovimiento; motivo: string | null }[] = [];
      const ape: { original: FilaApertura; motivo: string | null }[] = [];
      let sinHoja = 0;
      for (const f of noCargadas) {
        const hoja = hojaDeResultado(f.hoja);
        const k = claveFila(f.hoja, f.fila);
        if (hoja === "aperturas") {
          const o = originales.ape.get(k);
          if (o) ape.push({ original: o, motivo: f.motivo });
        } else if (hoja === "movimientos") {
          const o = originales.mov.get(k);
          if (o) mov.push({ original: o, motivo: f.motivo });
        } else {
          sinHoja++;
        }
      }
      if (sinHoja > 0) {
        toast.warning(
          `${sinHoja} filas no cargadas no traen una hoja conocida y no van en el archivo. Revísalas en la tabla.`,
        );
      }
      descargarFilasNoCargadasBancos(
        `Auxiliar_bancos_no_cargadas_${safeSlug(entidadNombre)}_${todayStamp()}.xlsx`,
        mov,
        ape,
      );
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el archivo.");
    }
  };

  const puedeImportar = enVistaPrevia && !cargado && listas > 0 && !procesando;

  return (
    <div className="space-y-6">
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
            disabled={entidadQ.isPending}
          >
            <FileSpreadsheet className="h-4 w-4 mr-1" />
            Descargar plantilla
          </Button>
          <span className="text-xs text-muted-foreground">
            Hojas "{HOJA_MOVIMIENTOS}" y "{HOJA_APERTURAS}" con ejemplos, y hoja "Instrucciones". El
            mes de cada movimiento sale de su fecha: un archivo puede traer varios meses.
          </span>
        </CardContent>
      </Card>

      {/* Paso 2 */}
      <Card>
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
              disabled={!!procesando}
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
                      <TableHead>Hoja</TableHead>
                      <TableHead>Fila</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="min-w-[220px]">Motivo</TableHead>
                      <TableHead>Mes</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead className="text-right">Monto (S/)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filasVistas.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="text-center text-xs text-muted-foreground py-6"
                        >
                          Sin filas en este filtro.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filasVistas.map((r) => {
                        return (
                          <TableRow key={claveFila(r.hoja, r.fila)}>
                            <TableCell className="whitespace-nowrap text-xs">
                              {r.hoja ?? ""}
                            </TableCell>
                            <TableCell className="tabular-nums">{r.fila}</TableCell>
                            <TableCell>
                              <EstadoFilaPill estado={r.estado} />
                            </TableCell>
                            <TableCell className="text-xs">{r.motivo ?? ""}</TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {r.periodo ?? ""}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              {r.tipo ? (TIPO_LABEL[r.tipo] ?? r.tipo) : ""}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right text-xs tabular-nums">
                              {valorParaMostrar(r.monto)}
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
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Paso 3 · Importar filas correctas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" disabled={!puedeImportar} onClick={() => setConfirmOpen(true)}>
              {procesando === "carga" ? "Importando…" : "Importar filas correctas"}
            </Button>
            {cargado && (
              <Button size="sm" variant="outline" asChild>
                <Link to="/dashboard/entidad/bancos/auxiliar">Ver el auxiliar</Link>
              </Button>
            )}
            <span className="text-xs text-muted-foreground">
              {cargado
                ? "Importación hecha. Para importar otra vez, sube otro archivo."
                : "Entran solo las filas verdes y amarillas."}
            </span>
          </div>
          {cargado && meses.length > 0 && (
            <div className="text-xs text-muted-foreground">
              Meses afectados: {meses.map(ymToLabel).join(" · ")}
            </div>
          )}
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
            Solo las filas en rojo de las dos hojas, con sus valores originales y una columna
            "Motivo". Corrígelas en ese archivo y vuelve a subirlo; la columna Motivo se ignora.
          </span>
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importar auxiliar de bancos</AlertDialogTitle>
            <AlertDialogDescription>
              Se cargarán {listas} filas ({resumen?.con_aviso ?? 0} con aviso). Las{" "}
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
