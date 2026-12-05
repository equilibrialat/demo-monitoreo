import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { zipSync, strToU8 } from "fflate";
import { toast } from "sonner";
import { Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  cargarContextoDescarga,
  hojaPartidaTrimestre,
  NOMBRE_HOJA_GUIA,
  NOMBRE_HOJA_PARTIDA,
  type PartidaDescarga,
} from "@/lib/dg-descargas";
import {
  armarInformeFinancieroTrimestral,
  nombreArchivoInforme,
} from "@/lib/informe-financiero-trimestral";
import {
  ESTADO_EN_ARCHIVO,
  fetchEstadosTecnicos,
  wordSinReporte,
  type TipoTecnico,
} from "@/lib/admin-descargas-tecnicos";
import { MensualView } from "./dashboard.entidad.mensual";
import { TrimestralView } from "./dashboard.entidad.trimestral";
import { demoWb } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/admin/descargas")({
  component: Page,
  head: () => ({ meta: [{ title: "Descargas de reportes · Admin" }] }),
});

function Page() {
  const { usuario } = useAuth();
  if (!usuario || usuario.perfil !== "admin") {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Esta pantalla corresponde al perfil Administrador de Plataforma.
      </div>
    );
  }
  return <DescargasReportes />;
}

// Descarga masiva de reportes: un ZIP por tipo, mecanismo y período, con un
// archivo por entidad.
//   · Financiero trimestral (por partida): el mismo Excel de detalle que baja la
//     entidad (mismas vistas, columnas e ítem correlativo).
//   · Técnico mensual y técnico trimestral: el mismo Word que baja la entidad.
//     Se genera montando su reporte oculto, una entidad a la vez, y el Word va
//     al ZIP en vez de descargarse. El nombre lleva el estado del reporte.
// Trae todo lo que existe al momento, esté o no enviado. Las entidades sin
// registros o sin reporte van con su archivo vacío.

//   · Informe financiero trimestral: el Excel completo que baja la entidad desde
//     Trimestral → Financiero (resumen, avance, detalle por partida, consolidado,
//     comprobantes en USD y guías), uno por entidad.

type TipoReporte = "financiero" | "informe" | TipoTecnico;

const TIPOS: { valor: TipoReporte; etiqueta: string }[] = [
  { valor: "financiero", etiqueta: "Financiero trimestral (detalle por partida)" },
  { valor: "informe", etiqueta: "Informe financiero trimestral (completo)" },
  { valor: "mensual", etiqueta: "Técnico mensual" },
  { valor: "trimestral", etiqueta: "Técnico trimestral" },
];

const PARTIDAS: { valor: PartidaDescarga; etiqueta: string }[] = [
  { valor: "SECO", etiqueta: "Cofinanciamiento SECO" },
  { valor: "CM", etiqueta: "Contrapartida monetaria" },
  { valor: "CNM", etiqueta: "Contrapartida no monetaria" },
];

const PREFIJO_TECNICO: Record<TipoTecnico, string> = {
  mensual: "Mensual",
  trimestral: "TecnicoTrimestral",
};

/** Tiempo máximo para que el reporte de una entidad genere su Word. */
const TOPE_WORD_MS = 120_000;

type EntidadFila = { id: string; nombre: string; mecanismo: "A" | "B" };

/** Trimestres desde 2026-Q1 hasta el en curso, el más reciente primero. */
function trimestresDisponibles(hoy = new Date()): string[] {
  const out: string[] = [];
  const yFin = hoy.getFullYear();
  const qFin = Math.floor(hoy.getMonth() / 3) + 1;
  for (let y = 2026; y <= yFin; y++) {
    const hasta = y === yFin ? qFin : 4;
    for (let q = 1; q <= hasta; q++) out.push(`${y}-Q${q}`);
  }
  return out.reverse();
}

/** Meses desde 2026-01 hasta el en curso (AAAA-MM), el más reciente primero. */
function mesesDisponibles(hoy = new Date()): string[] {
  const out: string[] = [];
  const yFin = hoy.getFullYear();
  const mFin = hoy.getMonth() + 1;
  for (let y = 2026; y <= yFin; y++) {
    const hasta = y === yFin ? mFin : 12;
    for (let m = 1; m <= hasta; m++) out.push(`${y}-${String(m).padStart(2, "0")}`);
  }
  return out.reverse();
}

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

function etiquetaPeriodo(p: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) return `${MESES[Number(m[2]) - 1]} ${m[1]}`;
  return p.replace("-", " · ");
}

/** Nombre apto para archivo: sin tildes ni símbolos. */
function nombreArchivo(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

/** Fecha de corte dd-mm-aaaa (hora de Lima). */
function fechaCorte(): string {
  const p = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date());
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${v("day")}-${v("month")}-${v("year")}`;
}

function bajarZip(archivos: Record<string, Uint8Array>, nombre: string) {
  // Excel y Word ya vienen comprimidos: se guardan sin volver a comprimir.
  const zip = zipSync(archivos, { level: 0 });
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Agrega un archivo sin pisar otro del mismo nombre. */
function agregar(archivos: Record<string, Uint8Array>, base: string, ext: string, bytes: Uint8Array) {
  let b = base;
  while (archivos[`${b}.${ext}`]) b += "_2";
  archivos[`${b}.${ext}`] = bytes;
}

type Montaje = { key: string; entidadId: string; tipo: TipoTecnico; periodo: string };

function DescargasReportes() {
  const trimestres = useMemo(() => trimestresDisponibles(), []);
  const meses = useMemo(() => mesesDisponibles(), []);
  const [tipo, setTipo] = useState<TipoReporte>("financiero");
  const [partida, setPartida] = useState<PartidaDescarga>("SECO");
  const [mecanismo, setMecanismo] = useState<"A" | "B">("B");
  // Por defecto, el período anterior al en curso: el que normalmente se cierra.
  const [trimestre, setTrimestre] = useState<string>(() => trimestres[1] ?? trimestres[0]);
  const [mes, setMes] = useState<string>(() => meses[1] ?? meses[0]);
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [avance, setAvance] = useState<{ hecho: number; total: number; actual: string } | null>(null);

  // Reporte técnico montado oculto, de a uno, para que genere su Word.
  const [montaje, setMontaje] = useState<Montaje | null>(null);
  const espera = useRef<{ resolver: (b: Blob | null) => void; blob: Blob | null } | null>(null);
  const secuencia = useRef(0);

  const periodo = tipo === "mensual" ? mes : trimestre;

  const { data: entidades = [], isLoading } = useQuery({
    queryKey: ["admin-descargas-entidades"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo")
        .eq("is_demo", false)
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as EntidadFila[];
    },
  });

  const delMecanismo = useMemo(
    () => entidades.filter((e) => e.mecanismo === mecanismo),
    [entidades, mecanismo],
  );

  // Al cambiar de mecanismo (o al cargar), quedan marcadas todas sus entidades.
  useEffect(() => {
    setSeleccion(new Set(delMecanismo.map((e) => e.id)));
  }, [delMecanismo]);

  const elegidas = delMecanismo.filter((e) => seleccion.has(e.id));
  const prefijo = tipo === "financiero" ? partida : tipo === "informe" ? "Informe" : PREFIJO_TECNICO[tipo];
  const nombreZip = `${prefijo}_Mec${mecanismo}_${periodo}_corte-${fechaCorte()}.zip`;
  const etiquetaTipo =
    tipo === "financiero"
      ? `Financiero trimestral · ${PARTIDAS.find((p) => p.valor === partida)?.etiqueta ?? partida}`
      : (TIPOS.find((t) => t.valor === tipo)?.etiqueta ?? tipo);

  const alternar = (id: string, marcar: boolean) =>
    setSeleccion((prev) => {
      const s = new Set(prev);
      if (marcar) s.add(id);
      else s.delete(id);
      return s;
    });

  /** Monta el reporte de una entidad y espera su Word (null si falla o se pasa del tope). */
  const generarWord = (entidadId: string, t: TipoTecnico, p: string) =>
    new Promise<Blob | null>((resolve) => {
      const tope = setTimeout(() => terminar(null), TOPE_WORD_MS);
      function terminar(b: Blob | null) {
        clearTimeout(tope);
        espera.current = null;
        setMontaje(null);
        resolve(b);
      }
      espera.current = { resolver: terminar, blob: null };
      secuencia.current += 1;
      setMontaje({ key: `${entidadId}|${p}|${secuencia.current}`, entidadId, tipo: t, periodo: p });
    });

  const alRecibirWord = (b: Blob) => {
    if (espera.current) espera.current.blob = b;
  };
  const alTerminarWord = (ok: boolean) => {
    const e = espera.current;
    if (!e) return;
    e.resolver(ok ? e.blob : null);
  };

  const descargarFinanciero = async (archivos: Record<string, Uint8Array>, fallidas: string[]) => {
    let registros = 0;
    // Catálogos del mecanismo una sola vez para todo el ZIP.
    const ctx = await cargarContextoDescarga(mecanismo);
    for (let i = 0; i < elegidas.length; i++) {
      const e = elegidas[i];
      setAvance({ hecho: i, total: elegidas.length, actual: e.nombre });
      try {
        const { hoja, guia, registros: n } = await hojaPartidaTrimestre({
          entidadId: e.id,
          mecanismo,
          periodo: trimestre,
          partida,
          ctx,
        });
        registros += n;
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, hoja, NOMBRE_HOJA_PARTIDA[partida]);
        XLSX.utils.book_append_sheet(wb, guia, NOMBRE_HOJA_GUIA);
        const bytes = XLSX.write(demoWb(wb), { type: "array", bookType: "xlsx" }) as ArrayBuffer;
        agregar(archivos, `${nombreArchivo(e.nombre)}_${partida}_${trimestre}`, "xlsx", new Uint8Array(bytes));
      } catch (err) {
        console.error(err);
        fallidas.push(`${e.nombre}: ${err instanceof Error ? err.message : "error"}`);
      }
    }
    return `${registros} registros`;
  };

  const descargarInforme = async (archivos: Record<string, Uint8Array>, fallidas: string[]) => {
    let registros = 0;
    const ctx = await cargarContextoDescarga(mecanismo);
    for (let i = 0; i < elegidas.length; i++) {
      const e = elegidas[i];
      setAvance({ hecho: i, total: elegidas.length, actual: e.nombre });
      try {
        // Mismo libro con formato (ExcelJS) que el botón del trimestral.
        const { bytes, registros: n } = await armarInformeFinancieroTrimestral({
          entidadId: e.id,
          entidadNombre: e.nombre,
          mecanismo,
          periodo: trimestre,
          ctx,
        });
        registros += n.SECO + n.CM + n.CNM;
        agregar(archivos, nombreArchivoInforme(e.nombre, trimestre).replace(/\.xlsx$/, ""), "xlsx", bytes);
      } catch (err) {
        console.error(err);
        fallidas.push(`${e.nombre}: ${err instanceof Error ? err.message : "error"}`);
      }
    }
    return `${registros} registros`;
  };

  const descargarTecnico = async (
    t: TipoTecnico,
    archivos: Record<string, Uint8Array>,
    fallidas: string[],
  ) => {
    const estados = await fetchEstadosTecnicos(t, elegidas.map((e) => e.id), periodo);
    let conReporte = 0;
    for (let i = 0; i < elegidas.length; i++) {
      const e = elegidas[i];
      setAvance({ hecho: i, total: elegidas.length, actual: e.nombre });
      const estado = estados.get(e.id) ?? "sin_avance";
      const base = `${nombreArchivo(e.nombre)}_${PREFIJO_TECNICO[t]}_${periodo}_${ESTADO_EN_ARCHIVO[estado]}`;
      try {
        const blob =
          estado === "sin_avance"
            ? await wordSinReporte({ tipo: t, entidadNombre: e.nombre, mecanismo, periodo })
            : await generarWord(e.id, t, periodo);
        if (!blob) {
          fallidas.push(`${e.nombre}: el reporte no terminó de generar su Word`);
          continue;
        }
        if (estado !== "sin_avance") conReporte++;
        agregar(archivos, base, "docx", new Uint8Array(await blob.arrayBuffer()));
      } catch (err) {
        console.error(err);
        fallidas.push(`${e.nombre}: ${err instanceof Error ? err.message : "error"}`);
      }
    }
    return `${conReporte} con reporte, ${elegidas.length - conReporte - fallidas.length} sin reporte`;
  };

  const descargar = async () => {
    if (!elegidas.length || avance) return;
    setAvance({ hecho: 0, total: elegidas.length, actual: elegidas[0].nombre });
    const archivos: Record<string, Uint8Array> = {};
    const fallidas: string[] = [];
    const nombre = nombreZip;
    try {
      const resumen =
        tipo === "financiero"
          ? await descargarFinanciero(archivos, fallidas)
          : tipo === "informe"
            ? await descargarInforme(archivos, fallidas)
            : await descargarTecnico(tipo, archivos, fallidas);
      if (fallidas.length) {
        archivos["NO_GENERADOS.txt"] = strToU8(
          `Entidades cuyo archivo no se pudo generar (vuelve a intentar):\r\n\r\n${fallidas.join("\r\n")}\r\n`,
        );
      }
      bajarZip(archivos, nombre);
      const generadas = elegidas.length - fallidas.length;
      if (fallidas.length) {
        toast.warning(
          `ZIP descargado con ${generadas} de ${elegidas.length} entidades. ${fallidas.length} no se generaron (ver NO_GENERADOS.txt).`,
        );
      } else {
        toast.success(`ZIP descargado: ${generadas} entidades (${resumen}).`);
      }
    } catch (err) {
      console.error(err);
      toast.error(`No se pudo armar el ZIP: ${err instanceof Error ? err.message : "error"}`);
    } finally {
      setAvance(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Descargas de reportes</h1>
        <p className="text-sm text-muted-foreground">
          Un ZIP por tipo de reporte, mecanismo y período, con un archivo por entidad. Cada archivo
          es el mismo que descarga la entidad y trae todo lo que existe hasta hoy, esté o no enviado.
        </p>
      </div>

      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label>Reporte</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as TipoReporte)} disabled={!!avance}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIPOS.map((t) => (
                    <SelectItem key={t.valor} value={t.valor}>{t.etiqueta}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {tipo === "financiero" ? (
              <div className="space-y-1.5">
                <Label>Partida</Label>
                <Select value={partida} onValueChange={(v) => setPartida(v as PartidaDescarga)} disabled={!!avance}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PARTIDAS.map((p) => (
                      <SelectItem key={p.valor} value={p.valor}>{p.etiqueta}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label>Mecanismo</Label>
              <Select value={mecanismo} onValueChange={(v) => setMecanismo(v as "A" | "B")} disabled={!!avance}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="A">Mecanismo A</SelectItem>
                  <SelectItem value="B">Mecanismo B</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {tipo === "mensual" ? (
              <div className="space-y-1.5">
                <Label>Mes</Label>
                <Select value={mes} onValueChange={setMes} disabled={!!avance}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {meses.map((m) => (
                      <SelectItem key={m} value={m}>{etiquetaPeriodo(m)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Trimestre</Label>
                <Select value={trimestre} onValueChange={setTrimestre} disabled={!!avance}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {trimestres.map((t) => (
                      <SelectItem key={t} value={t}>{etiquetaPeriodo(t)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>
                Entidades ({elegidas.length} de {delMecanismo.length})
              </Label>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!!avance}
                  onClick={() => setSeleccion(new Set(delMecanismo.map((e) => e.id)))}
                >
                  Todas
                </Button>
                <Button size="sm" variant="ghost" disabled={!!avance} onClick={() => setSeleccion(new Set())}>
                  Ninguna
                </Button>
              </div>
            </div>
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Cargando entidades…</p>
            ) : delMecanismo.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay entidades en este mecanismo.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-md border p-3">
                {delMecanismo.map((e) => (
                  <label key={e.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox
                      checked={seleccion.has(e.id)}
                      disabled={!!avance}
                      onCheckedChange={(v) => alternar(e.id, v === true)}
                    />
                    <span>{e.nombre}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-md bg-muted/40 px-3 py-2 text-sm">
            <div>
              <span className="text-muted-foreground">Vas a descargar: </span>
              <b>{etiquetaTipo}</b> · Mecanismo {mecanismo} · {etiquetaPeriodo(periodo)} ·{" "}
              {elegidas.length} {elegidas.length === 1 ? "entidad" : "entidades"}
            </div>
            <div className="text-muted-foreground break-all">Archivo: {nombreZip}</div>
            {tipo !== "financiero" && tipo !== "informe" ? (
              <div className="text-muted-foreground">
                Cada Word lleva en el nombre el estado del reporte (borrador, enviado, observado,
                aprobado o sin-reporte). Se arman de a uno: puede tomar unos segundos por entidad.
              </div>
            ) : null}
          </div>

          {avance ? (
            <div className="space-y-1.5">
              <Progress value={(avance.hecho / avance.total) * 100} />
              <p className="text-xs text-muted-foreground">
                Generando {avance.hecho + 1} de {avance.total}: {avance.actual}
              </p>
            </div>
          ) : null}

          <Button onClick={descargar} disabled={!elegidas.length || !!avance}>
            {avance ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
            Descargar ZIP
          </Button>
        </CardContent>
      </Card>

      {montaje ? (
        <div aria-hidden style={{ display: "none" }}>
          {montaje.tipo === "mensual" ? (
            <MensualView
              key={montaje.key}
              entidadId={montaje.entidadId}
              canEdit={false}
              initialPeriodo={montaje.periodo}
              autoDescargarWord
              onWordBlob={alRecibirWord}
              onAutoDescarga={alTerminarWord}
            />
          ) : (
            <TrimestralView
              key={montaje.key}
              entidadId={montaje.entidadId}
              canEdit={false}
              initialPeriodo={montaje.periodo}
              autoDescargarWord
              onWordBlob={alRecibirWord}
              onAutoDescarga={alTerminarWord}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
