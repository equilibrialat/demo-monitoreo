import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, ChevronRight, Download, Info } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FechaDmaInput } from "@/components/fecha-dma-input";
import { CalendarioUso, EntidadesPorDia } from "@/components/uso-graficas";
import { UsoTops } from "@/components/uso-tops";
import { formatFechaHora, formatFechaNumerica, hoyLima } from "@/lib/fecha";
import {
  diasDelRango,
  etiquetaChipDias,
  INICIO_BITACORA,
  partirEnQueTrabajo,
  rangoAtajo,
  textoChipDias,
  type AtajoRango,
  type EstadoUso,
  type Rango,
  type UsoDiarioRow,
  type UsoEntidadBase,
} from "@/lib/uso-plataforma";

// ─────────────────────────────────────────────────────────────────────────────
// Vista de uso por entidad, compartida por /dashboard/admin/uso y por el
// enlace público /uso/compartido/$token. Cada ruta trae sus datos (RPC de
// admin o RPC pública con la clave) y decide qué agrega (columna Usuarios,
// pestaña Equipo, panel lateral); rango, filtros, gráficas, tops, notas,
// tabla y PDF son este mismo código.
// ─────────────────────────────────────────────────────────────────────────────

export type FiltroMec = "todas" | "A" | "B";
export type FiltroEstado = "todos" | EstadoUso;

const ETIQUETA_MEC: Record<FiltroMec, string> = { todas: "Todas", A: "Mec A", B: "Mec B" };

/** Minúsculas y sin tildes, para que "Concytec" encuentre "CONCYTEC". */
export function normalizar(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

// Notas de lectura (texto acordado con Luva). Se muestran en el bloque "Cómo
// leer esta tabla" y como tooltip de cada encabezado.
export const NOTA = {
  dias: "Días de uso: días en que alguien de la entidad entró o guardó algo. Un día cuenta una vez, sin importar cuántas veces guardó. Debajo: en cuántos de esos días guardó información.",
  ultimo:
    "Último movimiento: la última fecha en que alguien de la entidad entró o guardó algo (mira toda la historia, no solo el rango).",
  enQue:
    'En qué trabajó: en cuántos días guardó algo en cada bloque. "Mensual · 5 días" = guardó avances mensuales en 5 días distintos. No es la cantidad de guardados ni de avances: si guardó 50 veces en 4 días, dice 4 días.',
  estado:
    "Estado: días desde el último movimiento. Verde hasta 7, amarillo de 8 a 14, rojo más de 14 o nunca.",
  soloEntro: '"Solo entró, sin registros": abrió la plataforma en el rango pero no guardó nada.',
} as const;

const CLAVE_NOTAS_VISTAS = "sc-uso-notas-vistas";

// ── PDF ─────────────────────────────────────────────────────────────────────

// PDF = impresión del navegador. Este CSS solo existe mientras la vista está
// montada: oculta sidebar, barra superior, botones, panel lateral y
// tooltips; A4 horizontal con 12 mm de margen y pie "Hoja N de M" (cajas de
// margen de @page: Chrome/Edge 131+; donde no se soportan, no sale y listo);
// colores exactos; filas de tabla sin partir. El orden y los saltos de hoja
// (1: gráfica + tops · 2: calendario · 3+: "Cómo leer" + tabla) van en las
// clases print:order-* / print:break-before-page de PanelEntidadesUso.
const CSS_IMPRESION = `
@media print {
  @page {
    size: A4 landscape;
    margin: 12mm;
    @bottom-center {
      content: "Monitoreo demo · Uso de la plataforma · Hoja " counter(page) " de " counter(pages);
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
  .uso-print * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .uso-print .overflow-x-auto { overflow: visible !important; }
  .uso-print tr { break-inside: avoid; page-break-inside: avoid; }
  .uso-print thead { display: table-header-group; }
  /* Tabla compacta en papel: menos relleno y letra de 9 pt. */
  .uso-print table { font-size: 9pt; }
  .uso-print table th, .uso-print table td { padding-top: 3px !important; padding-bottom: 3px !important; }
  .uso-print table .text-xs { font-size: 7.5pt; }
  .uso-print table .text-base { font-size: 10pt; }
  .uso-print table .rounded-full.border { padding: 0 5px; }
}`;

export function EstiloImpresion() {
  return <style>{CSS_IMPRESION}</style>;
}

/** El PDF se arma tras un render con `imprimiendo` en true (la gráfica toma
 *  su ancho de impresión, "Cómo leer" se abre); `antes` deja la vista lista
 *  (cerrar el panel lateral, volver a la pestaña de entidades…). */
export function useImprimirPdf(antes?: () => void) {
  const [imprimiendo, setImprimiendo] = useState(false);
  const [generadoEn, setGeneradoEn] = useState("");
  const antesRef = useRef(antes);
  antesRef.current = antes;

  const preparar = () => {
    antesRef.current?.();
    setGeneradoEn(formatFechaHora(new Date().toISOString()).replace(",", ""));
    setImprimiendo(true);
  };
  const descargarPdf = () => preparar();

  useEffect(() => {
    if (!imprimiendo) return;
    const t = window.setTimeout(() => window.print(), 400);
    return () => window.clearTimeout(t);
  }, [imprimiendo]);

  // También con Ctrl+P / Imprimir del navegador: se prepara la vista de
  // forma síncrona antes de que el navegador arme las hojas. (La gráfica se
  // re-mide sola recién después; para el PDF completo, usar el botón.)
  useEffect(() => {
    const antesDeImprimir = () => flushSync(preparar);
    const despues = () => setImprimiendo(false);
    window.addEventListener("beforeprint", antesDeImprimir);
    window.addEventListener("afterprint", despues);
    return () => {
      window.removeEventListener("beforeprint", antesDeImprimir);
      window.removeEventListener("afterprint", despues);
    };
  }, []);

  return { imprimiendo, generadoEn, descargarPdf };
}

export function BotonPdf({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      className="print:hidden"
    >
      <Download className="h-4 w-4" /> Descargar PDF
    </Button>
  );
}

/** Solo en el PDF: rango, filtros activos y momento de generación. */
export function EncabezadoImpresion({
  rango,
  filtros,
  generadoEn,
}: {
  rango: Rango | null;
  filtros: FiltrosEntidades;
  generadoEn: string;
}) {
  if (!rango) return null;
  return (
    <div className="hidden print:block text-sm mt-1 space-y-0.5">
      <div>
        Del {formatFechaNumerica(rango.desde)} al {formatFechaNumerica(rango.hasta)}
      </div>
      <div>Filtros: {filtros.texto}</div>
      <div className="text-muted-foreground">Generado el {generadoEn}</div>
    </div>
  );
}

// ── Rango ───────────────────────────────────────────────────────────────────

/** Atajos y rango personalizado. Antes del inicio de la bitácora no hay
 *  datos; `maxDias` (vista pública) limita el largo del rango. */
export function useRangoUso({ maxDias }: { maxDias?: number } = {}) {
  const [atajo, setAtajo] = useState<AtajoRango>("capacitaciones");
  const [desdeP, setDesdeP] = useState("");
  const [hastaP, setHastaP] = useState("");

  const antesDeBitacora = atajo === "personalizado" && !!desdeP && desdeP < INICIO_BITACORA;
  const largoP =
    atajo === "personalizado" && desdeP && hastaP && desdeP <= hastaP
      ? diasDelRango({ desde: desdeP, hasta: hastaP }).length
      : 0;
  const excedeMax = !!maxDias && largoP > maxDias;

  const rango: Rango | null = useMemo(() => {
    if (atajo !== "personalizado") return rangoAtajo(atajo);
    if (!desdeP || !hastaP || desdeP > hastaP || desdeP < INICIO_BITACORA || excedeMax) return null;
    return { desde: desdeP, hasta: hastaP };
  }, [atajo, desdeP, hastaP, excedeMax]);
  const dias = useMemo(() => (rango ? diasDelRango(rango) : []), [rango]);

  const aviso = antesDeBitacora
    ? `No hay datos antes del ${formatFechaNumerica(INICIO_BITACORA)} (inicio de la bitácora). Elige una fecha desde ese día.`
    : excedeMax
      ? `El rango no puede pasar de ${maxDias} días.`
      : null;

  const elegirAtajo = (a: AtajoRango) => {
    if (a === "personalizado" && rango) {
      setDesdeP(rango.desde);
      setHastaP(rango.hasta);
    }
    setAtajo(a);
  };

  return { atajo, elegirAtajo, desdeP, setDesdeP, hastaP, setHastaP, rango, dias, aviso };
}
export type RangoUso = ReturnType<typeof useRangoUso>;

/** Tarjeta de periodo + mecanismo + rango activo (no va al PDF). */
export function SelectorRango({ r, filtros }: { r: RangoUso; filtros: FiltrosEntidades }) {
  return (
    <Card className="print:hidden">
      <CardContent className="p-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Periodo</div>
          <div className="flex flex-wrap gap-1">
            <Segmento
              activo={r.atajo === "capacitaciones"}
              onClick={() => r.elegirAtajo("capacitaciones")}
            >
              Desde capacitaciones (19/09)
            </Segmento>
            <Segmento activo={r.atajo === "mes"} onClick={() => r.elegirAtajo("mes")}>
              Mes en curso
            </Segmento>
            <Segmento
              activo={r.atajo === "personalizado"}
              onClick={() => r.elegirAtajo("personalizado")}
            >
              Personalizado
            </Segmento>
          </div>
        </div>
        {r.atajo === "personalizado" && (
          <div className="flex items-end gap-2">
            <div className="space-y-1 w-36">
              <div className="text-xs font-medium text-muted-foreground">Desde</div>
              <FechaDmaInput value={r.desdeP} onChange={r.setDesdeP} max={hoyLima()} />
            </div>
            <div className="space-y-1 w-36">
              <div className="text-xs font-medium text-muted-foreground">Hasta</div>
              <FechaDmaInput value={r.hastaP} onChange={r.setHastaP} max={hoyLima()} />
            </div>
          </div>
        )}
        <div className="space-y-1">
          <div className="text-xs font-medium text-muted-foreground">Mecanismo</div>
          <SegmentosMec mec={filtros.mec} setMec={filtros.setMec} />
        </div>
        <div className="text-sm text-muted-foreground ml-auto">
          {r.rango ? (
            <>
              Del{" "}
              <span className="font-medium text-foreground">
                {formatFechaNumerica(r.rango.desde)}
              </span>{" "}
              al{" "}
              <span className="font-medium text-foreground">
                {formatFechaNumerica(r.rango.hasta)}
              </span>
            </>
          ) : r.aviso ? (
            <span className="text-amber-700">{r.aviso}</span>
          ) : (
            "Completa un rango válido (desde ≤ hasta)."
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Filtros ─────────────────────────────────────────────────────────────────

/** Un solo estado de mecanismo para gráficas, tops y tabla: cambiarlo arriba
 *  o junto a la tabla cambia los tres. */
export function useFiltrosEntidades() {
  const [mec, setMec] = useState<FiltroMec>("todas");
  const [busca, setBusca] = useState("");
  const [estado, setEstado] = useState<FiltroEstado>("todos");
  const [soloMov, setSoloMov] = useState(false);
  const texto = [
    `Mecanismo: ${ETIQUETA_MEC[mec]}`,
    busca.trim() ? `Búsqueda: "${busca.trim()}"` : null,
    `Estado: ${estado === "todos" ? "Todos" : estado}`,
    soloMov ? "Solo con movimiento en el rango" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return { mec, setMec, busca, setBusca, estado, setEstado, soloMov, setSoloMov, texto };
}
export type FiltrosEntidades = ReturnType<typeof useFiltrosEntidades>;

// ── Bloque de entidades ─────────────────────────────────────────────────────

/** Gráfica, calendario, tops, "Cómo leer", filtros y tabla de entidades.
 *  En pantalla: gráfica, calendario, tops, tabla. En el PDF (print:order y
 *  saltos explícitos): hoja 1 gráfica + tops; hoja 2 calendario; hoja 3+
 *  "Cómo leer" + tabla. `columnaUsuarios` solo la pasa el admin. */
export function PanelEntidadesUso<T extends UsoEntidadBase>({
  rango,
  dias,
  entidadesTodas,
  entidadesCargando,
  entidadesError,
  diario,
  diarioCargando,
  diarioError,
  filtros,
  onSelectEntidad,
  imprimiendo,
  columnaUsuarios,
  notaClic,
}: {
  rango: Rango | null;
  dias: string[];
  /** Todas las entidades del rango, en el orden de la RPC. */
  entidadesTodas: T[] | undefined;
  entidadesCargando: boolean;
  entidadesError: unknown;
  diario: UsoDiarioRow[] | undefined;
  diarioCargando: boolean;
  diarioError: unknown;
  filtros: FiltrosEntidades;
  onSelectEntidad: (e: T) => void;
  imprimiendo: boolean;
  columnaUsuarios?: { titulo: string; celda: (e: T) => ReactNode };
  notaClic: string;
}) {
  const { mec, busca, estado, soloMov } = filtros;
  // Se respeta el orden que trae la RPC (primero las que nunca entraron).
  const entidades = useMemo(
    () => (entidadesTodas ?? []).filter((e) => mec === "todas" || e.mecanismo === mec),
    [entidadesTodas, mec],
  );
  const entidadesTabla = useMemo(() => {
    const q = normalizar(busca.trim());
    return entidades.filter(
      (e) =>
        (!q || normalizar(e.entidad).includes(q)) &&
        (estado === "todos" || e.estado === estado) &&
        (!soloMov || e.dias_uso > 0),
    );
  }, [entidades, busca, estado, soloMov]);
  const cols = columnaUsuarios ? 7 : 6;

  return (
    <div className="flex flex-col gap-3">
      {rango && diario && entidadesTodas && (
        <>
          <EntidadesPorDia
            className="order-1"
            dias={dias}
            diario={diario}
            todasEntidades={entidadesTodas}
            mec={mec}
            paraImprimir={imprimiendo}
          />
          <CalendarioUso
            className="order-2 print:order-3 print:break-before-page"
            dias={dias}
            diario={diario}
            entidades={entidades}
            onSelectEntidad={onSelectEntidad}
            paraImprimir={imprimiendo}
          />
        </>
      )}
      {entidadesTodas && (
        <div className="order-3 print:order-2">
          <UsoTops entidades={entidades} onSelectEntidad={onSelectEntidad} />
        </div>
      )}
      {diarioCargando && (
        <p className="order-1 text-sm text-muted-foreground">Cargando gráficas…</p>
      )}
      {!!diarioError && (
        <p className="order-1 text-sm text-destructive">
          No se pudieron cargar las gráficas:{" "}
          {diarioError instanceof Error ? diarioError.message : String(diarioError)}
        </p>
      )}
      <div className="order-4 space-y-3 print:break-before-page">
        <ComoLeer forzarAbierto={imprimiendo} />
        <FiltrosTabla
          mec={filtros.mec}
          setMec={filtros.setMec}
          busca={filtros.busca}
          setBusca={filtros.setBusca}
          placeholder="Buscar entidad…"
          estado={filtros.estado}
          setEstado={filtros.setEstado}
          soloMov={filtros.soloMov}
          setSoloMov={filtros.setSoloMov}
          contador={
            entidadesTodas
              ? `Mostrando ${entidadesTabla.length} de ${entidadesTodas.length} entidades`
              : null
          }
        />
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-2 text-left">Entidad</th>
                  <th className="p-2 text-left">Mec</th>
                  {columnaUsuarios && <th className="p-2 text-right">{columnaUsuarios.titulo}</th>}
                  <EncabezadosDias />
                </tr>
              </thead>
              <tbody>
                <FilasEstado
                  cols={cols}
                  loading={entidadesCargando}
                  error={entidadesError}
                  vacio={!!rango && !entidadesCargando && entidadesTabla.length === 0}
                />
                {entidadesTabla.map((e) => (
                  <tr
                    key={e.entidad_id}
                    className="border-t cursor-pointer hover:bg-muted/30"
                    onClick={() => onSelectEntidad(e)}
                  >
                    <td className="p-2 font-medium">{e.entidad}</td>
                    <td className="p-2">
                      <MecBadge m={e.mecanismo} />
                    </td>
                    {columnaUsuarios && (
                      <td className="p-2 text-right tabular-nums">{columnaUsuarios.celda(e)}</td>
                    )}
                    <td className="p-2 text-right">
                      <DiasUso dias={e.dias_uso} guardando={e.dias_con_trabajo} />
                    </td>
                    <td className="p-2 tabular-nums">{formatFechaNumerica(e.ultimo_movimiento)}</td>
                    <td className="p-2">
                      <EnQueTrabajo txt={e.en_que_trabajo} />
                    </td>
                    <td className="p-2">
                      <EstadoCelda
                        estado={e.estado}
                        ultimo={e.ultimo_movimiento}
                        dias={e.dias_sin_movimiento}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
        <p className="mt-2 text-xs text-muted-foreground print:hidden">{notaClic}</p>
      </div>
    </div>
  );
}

// ── Piezas ──────────────────────────────────────────────────────────────────

export function Segmento({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button type="button" size="sm" variant={activo ? "default" : "outline"} onClick={onClick}>
      {children}
    </Button>
  );
}

function SegmentosMec({ mec, setMec }: { mec: FiltroMec; setMec: (m: FiltroMec) => void }) {
  return (
    <div className="flex gap-1" role="group" aria-label="Mecanismo">
      <Segmento activo={mec === "todas"} onClick={() => setMec("todas")}>
        Todas
      </Segmento>
      <Segmento activo={mec === "A"} onClick={() => setMec("A")}>
        Mec A
      </Segmento>
      <Segmento activo={mec === "B"} onClick={() => setMec("B")}>
        Mec B
      </Segmento>
    </div>
  );
}

const ETIQUETA_ESTADO: Record<FiltroEstado, string> = {
  todos: "Todos",
  verde: "Verde",
  amarillo: "Amarillo",
  rojo: "Rojo",
};

/** Fila de filtros pegada a la tabla. El mecanismo es opcional (Equipo del
 *  Programa no tiene). */
export function FiltrosTabla({
  mec,
  setMec,
  busca,
  setBusca,
  placeholder,
  estado,
  setEstado,
  soloMov,
  setSoloMov,
  contador,
}: {
  mec?: FiltroMec;
  setMec?: (m: FiltroMec) => void;
  busca: string;
  setBusca: (s: string) => void;
  placeholder: string;
  estado: FiltroEstado;
  setEstado: (e: FiltroEstado) => void;
  soloMov: boolean;
  setSoloMov: (v: boolean) => void;
  contador: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
      {mec && setMec && <SegmentosMec mec={mec} setMec={setMec} />}
      <Input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-56"
        aria-label={placeholder}
      />
      <Select value={estado} onValueChange={(v) => setEstado(v as FiltroEstado)}>
        <SelectTrigger className="h-9 w-40" aria-label="Estado">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(ETIQUETA_ESTADO) as FiltroEstado[]).map((k) => (
            <SelectItem key={k} value={k}>
              {k === "todos" ? "Estado: Todos" : ETIQUETA_ESTADO[k]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox checked={soloMov} onCheckedChange={(v) => setSoloMov(v === true)} />
        Solo con movimiento en el rango
      </label>
      {contador && <span className="ml-auto text-sm text-muted-foreground">{contador}</span>}
    </div>
  );
}

function EncabezadoConNota({
  titulo,
  nota,
  derecha = false,
}: {
  titulo: string;
  nota: string;
  derecha?: boolean;
}) {
  return (
    <th className={`p-2 ${derecha ? "text-right" : "text-left"}`}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex items-center gap-1 cursor-help">
            {titulo} <Info className="h-3 w-3 print:hidden" />
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs normal-case font-normal">{nota}</TooltipContent>
      </Tooltip>
    </th>
  );
}

/** Días de uso · Último movimiento · En qué trabajó · Estado, con su nota. */
export function EncabezadosDias() {
  return (
    <>
      <EncabezadoConNota titulo="Días de uso" nota={NOTA.dias} derecha />
      <EncabezadoConNota titulo="Último movimiento" nota={NOTA.ultimo} />
      <EncabezadoConNota titulo="En qué trabajó" nota={`${NOTA.enQue} ${NOTA.soloEntro}`} />
      <EncabezadoConNota titulo="Estado" nota={NOTA.estado} />
    </>
  );
}

/** Plegable; abierto la primera vez que se entra a la pantalla y siempre en
 *  el PDF (título y texto juntos y pegados a la tabla). */
export function ComoLeer({
  porPersona = false,
  forzarAbierto = false,
}: {
  porPersona?: boolean;
  forzarAbierto?: boolean;
}) {
  const [abierto, setAbierto] = useState(() => {
    try {
      return window.localStorage.getItem(CLAVE_NOTAS_VISTAS) !== "1";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(CLAVE_NOTAS_VISTAS, "1");
    } catch {
      // sin almacenamiento: se abre cada vez, que no es grave
    }
  }, []);
  return (
    <div className="rounded-md border bg-muted/20 text-sm print:break-inside-avoid print:break-after-avoid">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium"
        aria-expanded={abierto}
      >
        <span className="print:hidden">
          {abierto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
        Cómo leer esta tabla
      </button>
      {(abierto || forzarAbierto) && (
        <ul className="space-y-1 px-3 pb-3 pl-9 list-disc text-muted-foreground">
          {porPersona && (
            <li className="list-none -ml-4 text-foreground">
              Mismo criterio que en Entidades, aplicado a cada persona del equipo.
            </li>
          )}
          <li>{NOTA.dias}</li>
          <li>{NOTA.ultimo}</li>
          <li>{NOTA.enQue}</li>
          <li>{NOTA.estado}</li>
          <li>{NOTA.soloEntro}</li>
        </ul>
      )}
    </div>
  );
}

export function DiasUso({ dias, guardando }: { dias: number; guardando: number }) {
  return (
    <div className="leading-tight">
      <div className="text-base font-semibold tabular-nums">{dias}</div>
      <div className="text-xs text-muted-foreground whitespace-nowrap">
        {guardando ?? 0} guardando
      </div>
    </div>
  );
}

/** Bloques tocados en el día, sin conteo (se cuentan días, no guardados). */
export function BloquesDia({ bloques }: { bloques: string[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {bloques.map((b) => (
        <span
          key={b}
          className="inline-flex items-center rounded-full border bg-muted/40 px-2 py-0.5 text-xs whitespace-nowrap"
        >
          {b}
        </span>
      ))}
    </div>
  );
}

export function MecBadge({ m }: { m: "A" | "B" | null }) {
  if (!m) return <span className="text-muted-foreground">—</span>;
  return <Badge variant="outline">{m}</Badge>;
}

function Chips({ chips }: { chips: { bloque: string; n: number }[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {chips.map((c) => (
        <Tooltip key={c.bloque}>
          <TooltipTrigger asChild>
            <span className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-2 py-0.5 text-xs whitespace-nowrap cursor-help">
              {etiquetaChipDias(c)}
            </span>
          </TooltipTrigger>
          <TooltipContent>{textoChipDias(c)}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

export function EnQueTrabajo({ txt }: { txt: string | null }) {
  const chips = partirEnQueTrabajo(txt);
  if (!chips) return <span className="text-muted-foreground">{txt?.trim() || "—"}</span>;
  return <Chips chips={chips} />;
}

const PUNTO: Record<EstadoUso, string> = {
  verde: "bg-emerald-500",
  amarillo: "bg-amber-400",
  rojo: "bg-red-500",
};

export function EstadoCelda({
  estado,
  ultimo,
  dias,
}: {
  estado: EstadoUso | null;
  ultimo: string | null;
  dias: number | null;
}) {
  const texto = !ultimo
    ? "Nunca"
    : dias === 0
      ? "Movimiento hoy"
      : dias === 1
        ? "1 día sin movimiento"
        : `${dias ?? "—"} días sin movimiento`;
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {estado && (
        <span className={`h-2.5 w-2.5 rounded-full ${PUNTO[estado]}`} aria-label={estado} />
      )}
      <span className={ultimo ? "" : "text-muted-foreground"}>{texto}</span>
    </span>
  );
}

export function FilasEstado({
  cols,
  loading,
  error,
  vacio,
  textoVacio = "Sin datos",
}: {
  cols: number;
  loading: boolean;
  error: unknown;
  vacio: boolean;
  textoVacio?: string;
}) {
  if (loading)
    return (
      <tr>
        <td colSpan={cols} className="p-4 text-center text-muted-foreground">
          Cargando…
        </td>
      </tr>
    );
  if (error)
    return (
      <tr>
        <td colSpan={cols} className="p-4 text-center text-destructive">
          No se pudo cargar: {error instanceof Error ? error.message : String(error)}
        </td>
      </tr>
    );
  if (vacio)
    return (
      <tr>
        <td colSpan={cols} className="p-4 text-center text-muted-foreground">
          {textoVacio}
        </td>
      </tr>
    );
  return null;
}
