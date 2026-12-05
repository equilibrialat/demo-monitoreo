import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, CircleCheck, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { cn } from "@/lib/utils";
import { fmtMontoMoneda } from "@/lib/contrato-moneda-tipos";
import { formatFechaCorta, formatFechaNumerica, hoyLima } from "@/lib/fecha";
import { marcarProductoRecibido } from "@/lib/contratos-kanban";
import { invalidarTrasCambioContrato } from "@/lib/contrato-invalidar";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import {
  ESTADOS_CABECERA,
  QK_TABLERO_F,
  agruparTablero,
  cabeceraDe,
  fetchTableroProductos,
  type ContratoTablero,
  type EntidadTablero,
  type EstadoCabecera,
  type FilaTablero,
  type PorEstado,
} from "@/lib/tablero-productos";

// ─────────────────────────────────────────────────────────────────────────────
// Tablero de productos, opción F (reemplaza al Kanban). Pantalla compartida por
// todos los roles y por Mec A y Mec B: lista anidada entidad → contrato →
// producto, de lectura. La única interacción es la casilla "En revisión", que
// solo opera la entidad.
//
// El alcance (qué entidades y qué mecanismo ve cada perfil) lo decide la vista
// `v_tablero_productos`; aquí no se filtra por perfil. Los props solo deciden
// qué filtros se muestran y si la casilla se puede operar.
// ─────────────────────────────────────────────────────────────────────────────

const TODAS = "__todas__";

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/** Colores suaves de cada estado: los mismos en cabeceras, casillas y fichas. */
const COLOR: Record<EstadoCabecera, { suave: string; elegido: string }> = {
  vencido: { suave: "border-red-200 bg-red-50 text-red-900", elegido: "border-red-600" },
  por_vencer: { suave: "border-amber-200 bg-amber-50 text-amber-900", elegido: "border-amber-600" },
  en_plazo: { suave: "border-sky-200 bg-sky-50 text-sky-900", elegido: "border-sky-600" },
  pagado: {
    suave: "border-emerald-200 bg-emerald-50 text-emerald-900",
    elegido: "border-emerald-600",
  },
};

const EN_CERO = "border-dashed border-slate-300 bg-white text-muted-foreground";

const usd = (n: number | null | undefined) => fmtMontoMoneda(n, "USD");
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const nProductos = (n: number) => plural(n, "producto", "productos");
const nDias = (n: number) => plural(n, "día", "días");

function fmtPct(n: number | null | undefined): string {
  return new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 }).format(Number(n ?? 0));
}

// ── Etiquetas ────────────────────────────────────────────────────────────────

const GRIS = "whitespace-nowrap bg-slate-100 text-slate-700 hover:bg-slate-100";

function EstadoProducto({ fila }: { fila: FilaTablero }) {
  const d = fila.dias_restantes;
  switch (fila.estado_f) {
    case "vencido":
      return (
        <Badge className="whitespace-nowrap bg-red-100 text-red-800 hover:bg-red-100">
          {d == null || d >= 0 ? "Vencido" : `Vencido · hace ${nDias(Math.abs(d))}`}
        </Badge>
      );
    case "por_vencer":
      return (
        <Badge className="whitespace-nowrap bg-amber-100 text-amber-800 hover:bg-amber-100">
          {d == null ? "Vence en 15 días" : d === 0 ? "Vence hoy" : `Vence en ${nDias(d)}`}
        </Badge>
      );
    case "en_plazo":
      return (
        <Badge className="whitespace-nowrap bg-sky-100 text-sky-800 hover:bg-sky-100">
          {d == null ? "En plazo" : `En plazo · faltan ${nDias(d)}`}
        </Badge>
      );
    case "pagado":
      return (
        <Badge className="whitespace-nowrap bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
          Pagado
        </Badge>
      );
    case "pre_corte":
      return <Badge className={GRIS}>Pre-corte</Badge>;
    case "sin_fecha":
      return <Badge className={GRIS}>Sin fecha de entrega</Badge>;
    case "sin_monto":
      return <Badge className={GRIS}>Sin monto</Badge>;
    default:
      return <Badge className={GRIS}>{fila.estado_f ?? "—"}</Badge>;
  }
}

function EtiquetaEnRevision() {
  return (
    <Badge className="whitespace-nowrap bg-green-600 text-white hover:bg-green-600">
      En revisión
    </Badge>
  );
}

/** Culminado con la fecha del último pago; nunca "venció". Si no culminó, su
 *  vencimiento con los días que faltan o los que pasaron. */
function VencimientoContrato({ c }: { c: ContratoTablero }) {
  // Más grande que las etiquetas de producto: es el dato principal del contrato.
  const base = "whitespace-nowrap rounded-md px-3 py-1 text-sm";
  if (c.culminado) {
    return (
      <Badge className={cn(base, "bg-emerald-100 text-emerald-800 hover:bg-emerald-100")}>
        {c.fechaCulminado ? `Culminado · ${formatFechaCorta(c.fechaCulminado)}` : "Culminado"}
      </Badge>
    );
  }
  if (!c.vencimiento) {
    return (
      <Badge className={cn(base, "bg-slate-100 text-slate-700 hover:bg-slate-100")}>
        Sin fecha de vencimiento
      </Badge>
    );
  }
  const d = c.diasRestantes;
  if (d != null && d < 0) {
    return (
      <Badge
        className={cn(base, "bg-red-100 text-red-800 hover:bg-red-100")}
        title={`Venció el ${formatFechaCorta(c.vencimiento)}`}
      >
        Venció hace {nDias(Math.abs(d))}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={cn(base, "bg-white font-medium")}>
      Vence el {formatFechaCorta(c.vencimiento)}
      {d == null ? "" : d === 0 ? " · vence hoy" : ` · faltan ${nDias(d)}`}
    </Badge>
  );
}

// ── Casillas de la entidad y fichas del contrato ─────────────────────────────

function CasillasEntidad({ porEstado }: { porEstado: PorEstado }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {ESTADOS_CABECERA.map((e) => {
        const n = porEstado[e.key].productos;
        return (
          <div
            key={e.key}
            className={cn(
              "min-w-[4.5rem] rounded border px-1.5 py-1 text-center",
              n > 0 ? COLOR[e.key].suave : EN_CERO,
            )}
          >
            <div className="text-sm font-semibold tabular-nums leading-tight">{n}</div>
            <div className="text-[10px] leading-tight">{e.label}</div>
          </div>
        );
      })}
    </div>
  );
}

/** Fichas compactas: ancho según su contenido y dos líneas (monto arriba;
 *  abajo estado y cantidad, y en "Pagado" la fecha del último pago). */
function FichasContrato({ c }: { c: ContratoTablero }) {
  return (
    <div className="flex flex-wrap gap-2">
      {ESTADOS_CABECERA.map((e) => {
        const casilla = c.porEstado[e.key];
        const hay = casilla.productos > 0;
        return (
          <div
            key={e.key}
            className={cn(
              "rounded-md border px-2.5 py-1 leading-tight",
              hay ? COLOR[e.key].suave : EN_CERO,
            )}
          >
            <div className="text-sm font-semibold tabular-nums">{usd(casilla.usd)}</div>
            <div className="whitespace-nowrap text-[11px] tabular-nums">
              {e.label} · {nProductos(casilla.productos)}
              {e.key === "pagado" && c.fechaUltimoPago
                ? ` · último pago ${formatFechaCorta(c.fechaUltimoPago)}`
                : ""}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Producto ─────────────────────────────────────────────────────────────────

type ControlRevision = {
  onMarcar: (fila: FilaTablero, marcar: boolean) => void;
  enCurso: string | null;
};

function FilaProducto({ fila, control }: { fila: FilaTablero; control: ControlRevision | null }) {
  const enRevision = fila.en_revision === true;
  // Pagados y pre-corte no llevan casilla: solo la etiqueta si ya tenían marca.
  const cerrado = cabeceraDe(fila.estado_f) === "pagado";
  const opera = !!control && !cerrado && !!fila.contrato_producto_id;

  return (
    <TableRow className="even:bg-slate-50 hover:bg-slate-100/70">
      <TableCell className="align-top tabular-nums">
        {fila.num_producto != null ? `P${fila.num_producto}` : "—"}
      </TableCell>
      <TableCell className="align-top whitespace-normal">
        {fila.producto ?? "Sin descripción"}
      </TableCell>
      <TableCell className="align-top text-right tabular-nums whitespace-nowrap">
        {usd(fila.monto_usd)}
      </TableCell>
      <TableCell className="align-top whitespace-nowrap">
        {formatFechaCorta(fila.plazo_limite_entrega)}
      </TableCell>
      <TableCell className="align-top">
        <div className="whitespace-nowrap">
          {fila.fecha_pago
            ? formatFechaCorta(fila.fecha_pago)
            : fila.estado_f === "pre_corte"
              ? "Antes del corte"
              : "Sin pago"}
        </div>
        {fila.es_pago_parcial && (
          <div className="text-[11px] text-muted-foreground">
            Pago parcial · pagado al {fmtPct(fila.pct_pagado)} %
          </div>
        )}
      </TableCell>
      <TableCell className="align-top">
        {/* Cada etiqueta va entera en una línea; si no caben las dos, "En
            revisión" baja debajo del estado. */}
        <div className="flex flex-wrap items-center gap-1.5">
          <EstadoProducto fila={fila} />
          {enRevision && <EtiquetaEnRevision />}
        </div>
      </TableCell>
      {control && (
        <TableCell className="align-top">
          {opera ? (
            <div className="flex flex-col items-start gap-1 text-xs">
              <Checkbox
                aria-label={`En revisión — producto P${fila.num_producto ?? ""}`}
                checked={enRevision}
                disabled={control.enCurso === fila.contrato_producto_id}
                onCheckedChange={(v) => control.onMarcar(fila, v === true)}
              />
              {enRevision && fila.fecha_recepcion && (
                <span className="whitespace-nowrap text-[11px] leading-tight text-muted-foreground">
                  desde el {formatFechaNumerica(fila.fecha_recepcion)}
                </span>
              )}
            </div>
          ) : null}
        </TableCell>
      )}
    </TableRow>
  );
}

// ── Contrato ─────────────────────────────────────────────────────────────────

function BloqueContrato({
  c,
  visibles,
  abierto,
  onAlternar,
  control,
}: {
  c: ContratoTablero;
  visibles: FilaTablero[];
  abierto: boolean;
  onAlternar: () => void;
  control: ControlRevision | null;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={onAlternar}
        aria-expanded={abierto}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-t-md px-3 py-2 text-left hover:bg-slate-50"
      >
        {abierto ? (
          <ChevronDown className="h-4 w-4 shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0" />
        )}
        <span className="text-sm font-medium">{c.numContrato ?? "Sin número"}</span>
        <span className="text-xs text-muted-foreground">{c.proveedor ?? "Sin proveedor"}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {nProductos(c.productos.length)} · {usd(c.totalUsd)}
        </span>
        <span className="ml-auto">
          <VencimientoContrato c={c} />
        </span>
      </button>
      <div className="px-3 pb-3">
        <FichasContrato c={c} />
        {abierto && (
          <div className="mt-3">
            {visibles.length < c.productos.length && (
              <p className="mb-1 text-[11px] text-muted-foreground">
                Se muestran {visibles.length} de {nProductos(c.productos.length)} por los filtros de
                estado y de revisión.
              </p>
            )}
            <div className="overflow-hidden rounded-md border border-slate-200">
              <Table className="text-xs">
                <TableHeader>
                  <TableRow className="bg-slate-100 hover:bg-slate-100">
                    <TableHead className="h-8">N.º</TableHead>
                    <TableHead className="h-8 min-w-64">Producto</TableHead>
                    <TableHead className="h-8 text-right">Monto</TableHead>
                    <TableHead className="h-8">Fecha de entrega programada</TableHead>
                    <TableHead className="h-8">Fecha de pago</TableHead>
                    <TableHead className="h-8">Estado</TableHead>
                    {control && <TableHead className="h-8">En revisión</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibles.map((f) => (
                    <FilaProducto key={f.contrato_producto_id} fila={f} control={control} />
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Pantalla ─────────────────────────────────────────────────────────────────

export function TableroProductos({
  esEntidad = false,
  conFiltroMecanismo = false,
}: {
  /** Perfil entidad: sin filtro de entidad y con la casilla "En revisión"
   *  operable. Los demás roles la ven en lectura. */
  esEntidad?: boolean;
  /** Filtro de mecanismo: solo MEL, Administración y Dirección. */
  conFiltroMecanismo?: boolean;
}) {
  const qc = useQueryClient();
  // ML-02: en "Ver como entidad" el tablero se acota a la entidad elegida (la
  // vista solo recorta por RLS a la entidad conectada) y nadie marca "En
  // revisión". Fuera de ese modo, todo igual.
  const { entidadId: entidadLectura, soloLectura } = useEntidadActiva();
  const tableroQ = useQuery({
    queryKey: soloLectura ? [QK_TABLERO_F, "lectura", entidadLectura] : [QK_TABLERO_F],
    queryFn: () => fetchTableroProductos(soloLectura ? entidadLectura : null),
    enabled: !soloLectura || !!entidadLectura,
  });
  const filas = useMemo(() => tableroQ.data ?? [], [tableroQ.data]);

  const [fEntidad, setFEntidad] = useState(TODAS);
  const [fMecanismo, setFMecanismo] = useState(TODAS);
  const [fAnio, setFAnio] = useState(TODAS);
  const [fMes, setFMes] = useState(TODAS);
  const [fEstados, setFEstados] = useState<ReadonlySet<EstadoCabecera>>(new Set());
  const [soloRevision, setSoloRevision] = useState(false);
  const [entidadesAbiertas, setEntidadesAbiertas] = useState<ReadonlySet<string>>(new Set());
  const [contratosAbiertos, setContratosAbiertos] = useState<ReadonlySet<string>>(new Set());

  // Opciones de los filtros: salen de lo que la vista devuelve, no de catálogos.
  const filasMec = useMemo(
    () => (fMecanismo === TODAS ? filas : filas.filter((f) => f.mecanismo === fMecanismo)),
    [filas, fMecanismo],
  );
  const entidadesOpts = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of filasMec) if (f.entidad_id) m.set(f.entidad_id, f.entidad ?? "—");
    return [...m.entries()]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [filasMec]);
  const aniosOpts = useMemo(() => {
    const s = new Set<string>();
    for (const f of filas) if (f.contrato_vencimiento) s.add(f.contrato_vencimiento.slice(0, 4));
    return [...s].sort();
  }, [filas]);

  // Si el mecanismo elegido deja fuera a la entidad elegida, se ignora.
  const entidadSel = entidadesOpts.some((e) => e.id === fEntidad) ? fEntidad : TODAS;

  // Entidad, mecanismo y vencimiento del contrato recalculan TODO (totales,
  // casillas y fichas). Estado y revisión solo deciden qué filas se listan.
  const base = useMemo(
    () =>
      filasMec.filter((f) => {
        if (entidadSel !== TODAS && f.entidad_id !== entidadSel) return false;
        if (fAnio !== TODAS) {
          const v = f.contrato_vencimiento;
          if (!v || v.slice(0, 4) !== fAnio) return false;
          if (fMes !== TODAS && v.slice(5, 7) !== fMes) return false;
        }
        return true;
      }),
    [filasMec, entidadSel, fAnio, fMes],
  );
  const tablero = useMemo(() => agruparTablero(base), [base]);

  const filtraFilas = fEstados.size > 0 || soloRevision;
  const pasaFila = (f: FilaTablero) => {
    if (soloRevision && !f.en_revision) return false;
    if (fEstados.size > 0) {
      const cab = cabeceraDe(f.estado_f);
      if (!cab || !fEstados.has(cab)) return false;
    }
    return true;
  };

  // Con filtro de filas, los contratos y entidades sin productos que mostrar se
  // ocultan; los que quedan conservan sus fichas y casillas completas.
  const visibles = tablero.entidades
    .map((e) => ({
      entidad: e,
      contratos: e.contratos
        .map((c) => ({ c, filas: filtraFilas ? c.productos.filter(pasaFila) : c.productos }))
        .filter((x) => x.filas.length > 0),
    }))
    .filter((x) => x.contratos.length > 0);

  // Línea de ayuda bajo las tarjetas: qué se está mostrando y cuánto.
  const mostrando = [
    ...ESTADOS_CABECERA.filter((e) => fEstados.has(e.key)).map((e) => e.label),
    ...(soloRevision ? ["en revisión"] : []),
  ];
  const contratosVisibles = visibles.reduce((n, x) => n + x.contratos.length, 0);
  const productosVisibles = visibles.reduce(
    (n, x) => n + x.contratos.reduce((m, y) => m + y.filas.length, 0),
    0,
  );

  // Con una sola entidad (el caso de la entidad implementadora) va abierta.
  const unaSola = tablero.entidades.length === 1;
  const entidadAbierta = (id: string) => unaSola || entidadesAbiertas.has(id);

  const alternar = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
    const s = new Set(set);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    return s;
  };
  const desplegarTodo = () => {
    setEntidadesAbiertas(new Set(tablero.entidades.map((e) => e.id)));
    setContratosAbiertos(new Set(tablero.entidades.flatMap((e) => e.contratos.map((c) => c.id))));
  };
  const agruparTodo = () => {
    setEntidadesAbiertas(new Set());
    setContratosAbiertos(new Set());
  };

  // ── Casilla "En revisión" (solo la entidad) ───────────────────────────────
  // Las reglas son de fn_marcar_producto_recibido: si rechaza (por ejemplo, al
  // desmarcar un producto que ya no está en revisión por la entidad), se
  // muestra su mensaje tal cual y se vuelve a leer.
  const mut = useMutation({
    mutationFn: (v: { productoId: string; marcar: boolean }) =>
      marcarProductoRecibido(v.productoId, v.marcar, v.marcar ? hoyLima() : null),
    onSuccess: (_d, v) => {
      toast.success(v.marcar ? "Producto marcado en revisión" : "Marca de revisión retirada");
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "No se pudo actualizar la marca de revisión");
    },
    // Incluye la F, Contratos y la campana (CLAVES_CONTRATO).
    onSettled: () => invalidarTrasCambioContrato(qc),
  });
  const control: ControlRevision | null =
    esEntidad && !soloLectura
      ? {
          onMarcar: (fila, marcar) => {
            if (fila.contrato_producto_id) {
              mut.mutate({ productoId: fila.contrato_producto_id, marcar });
            }
          },
          enCurso: mut.isPending ? (mut.variables?.productoId ?? null) : null,
        }
      : null;

  // ── Estados de pantalla ───────────────────────────────────────────────────
  if (tableroQ.isError) {
    return (
      <div className="p-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tablero de productos</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-destructive">
            No se pudo cargar el tablero. {(tableroQ.error as Error | null)?.message ?? ""}
          </CardContent>
        </Card>
      </div>
    );
  }

  const cargando = tableroQ.isLoading;
  const { fuera } = tablero;
  const notasFuera = [
    fuera.sinFecha > 0 ? `${nProductos(fuera.sinFecha)} sin fecha de entrega` : null,
    fuera.sinMonto > 0 ? `${nProductos(fuera.sinMonto)} sin monto` : null,
    fuera.otros > 0 ? `${nProductos(fuera.otros)} con estado no reconocido` : null,
  ].filter((t): t is string => t != null);

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <header>
        <h1 className="text-lg font-semibold">Tablero de productos</h1>
        <p className="text-sm text-muted-foreground">
          Productos de contratos por entidad y contrato, con su estado según la fecha de entrega
          programada y el pago.
        </p>
      </header>

      {/* Filtros de alcance: recalculan totales, casillas y fichas. */}
      <div className="flex flex-wrap items-end gap-3">
        {!esEntidad && (
          <div className="min-w-56">
            <div className="mb-1 text-xs text-muted-foreground">Entidad</div>
            <Select value={entidadSel} onValueChange={setFEntidad}>
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todas las entidades</SelectItem>
                {entidadesOpts.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {conFiltroMecanismo && (
          <div className="min-w-36">
            <div className="mb-1 text-xs text-muted-foreground">Mecanismo</div>
            <Select value={fMecanismo} onValueChange={setFMecanismo}>
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todos</SelectItem>
                <SelectItem value="A">Mec A</SelectItem>
                <SelectItem value="B">Mec B</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Vencimiento del contrato</div>
          <div className="flex gap-2">
            <Select
              value={fAnio}
              onValueChange={(v) => {
                setFAnio(v);
                if (v === TODAS) setFMes(TODAS);
              }}
            >
              <SelectTrigger className="h-9 w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todos los años</SelectItem>
                {aniosOpts.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={fMes} onValueChange={setFMes} disabled={fAnio === TODAS}>
              <SelectTrigger className="h-9 w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS}>Todos los meses</SelectItem>
                {MESES.map((m, i) => (
                  <SelectItem key={m} value={String(i + 1).padStart(2, "0")}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Las cuatro cabeceras de color: totales y, a la vez, filtro de estado. */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {ESTADOS_CABECERA.map((e) => {
            const casilla = tablero.totales[e.key];
            const activo = fEstados.has(e.key);
            return (
              <button
                key={e.key}
                type="button"
                aria-pressed={activo}
                title={activo ? "Quitar el filtro de este estado" : "Filtrar por este estado"}
                onClick={() =>
                  setFEstados((prev) => alternar(prev, e.key) as ReadonlySet<EstadoCabecera>)
                }
                className={cn(
                  "rounded-lg border-2 p-4 text-left transition",
                  COLOR[e.key].suave,
                  activo && cn("shadow-sm", COLOR[e.key].elegido),
                  !activo && fEstados.size > 0 && "opacity-55 hover:opacity-90",
                )}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wide">
                  {e.label}
                  {activo && <CircleCheck className="h-4 w-4 shrink-0" aria-hidden />}
                </div>
                <div className="mt-1 text-lg font-semibold tabular-nums">
                  {cargando ? "…" : nProductos(casilla.productos)}
                </div>
                <div className="text-xs tabular-nums">{cargando ? "" : usd(casilla.usd)}</div>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {!filtraFilas
            ? "Toca una tarjeta para ver solo esos productos. Puedes elegir varias; vuelve a tocar una para quitarla."
            : `Mostrando: ${mostrando.join(", ")} · ${nProductos(productosVisibles)} en ${plural(contratosVisibles, "contrato", "contratos")}`}
        </p>
        {notasFuera.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Fuera de los cuatro totales: {notasFuera.join(" y ")}. "Pagado" incluye los productos
            ejecutados antes del corte (etiqueta "Pre-corte").
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            aria-pressed={soloRevision}
            onClick={() => setSoloRevision((v) => !v)}
            className={cn(
              "h-8 border border-green-600",
              soloRevision
                ? "bg-green-600 text-white hover:bg-green-700"
                : "bg-background text-green-700 hover:bg-green-50",
            )}
          >
            Productos en revisión · {cargando ? "…" : tablero.enRevision}
          </Button>
          {filtraFilas && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => {
                setFEstados(new Set());
                setSoloRevision(false);
              }}
            >
              <X className="mr-1 h-3.5 w-3.5" aria-hidden />
              Quitar filtros de estado y de revisión
            </Button>
          )}
          <span className="ml-auto flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={desplegarTodo}
            >
              Desplegar todo
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-8" onClick={agruparTodo}>
              Agrupar todo
            </Button>
          </span>
        </div>
        {filtraFilas && (
          <p className="text-xs text-muted-foreground">
            Los filtros de estado y de revisión eligen qué productos se listan; los totales, las
            casillas de la entidad y las fichas del contrato no cambian.
          </p>
        )}
      </div>

      {cargando ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Cargando tablero…</p>
      ) : visibles.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No hay productos de contrato con los filtros seleccionados.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibles.map(({ entidad, contratos }) => (
            <BloqueEntidad
              key={entidad.id}
              entidad={entidad}
              abierta={entidadAbierta(entidad.id)}
              fija={unaSola}
              onAlternar={() => setEntidadesAbiertas((prev) => alternar(prev, entidad.id))}
            >
              {contratos.map(({ c, filas: filasVisibles }) => (
                <BloqueContrato
                  key={c.id}
                  c={c}
                  visibles={filasVisibles}
                  abierto={contratosAbiertos.has(c.id)}
                  onAlternar={() => setContratosAbiertos((prev) => alternar(prev, c.id))}
                  control={control}
                />
              ))}
            </BloqueEntidad>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Entidad ──────────────────────────────────────────────────────────────────

function BloqueEntidad({
  entidad,
  abierta,
  fija,
  onAlternar,
  children,
}: {
  entidad: EntidadTablero;
  abierta: boolean;
  /** Una sola entidad en pantalla: siempre abierta, sin flecha. */
  fija: boolean;
  onAlternar: () => void;
  children: React.ReactNode;
}) {
  const cabecera = (
    <>
      {!fija &&
        (abierta ? (
          <ChevronDown className="h-4 w-4 shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0" />
        ))}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{entidad.nombre}</span>
          {entidad.mecanismo && (
            <Badge variant="outline" className="font-normal">
              Mec {entidad.mecanismo}
            </Badge>
          )}
        </div>
        <div className="text-xs text-muted-foreground tabular-nums">
          {plural(entidad.contratos.length, "contrato", "contratos")} ·{" "}
          {nProductos(entidad.productos)} · {usd(entidad.totalUsd)}
        </div>
      </div>
      <CasillasEntidad porEstado={entidad.porEstado} />
    </>
  );
  const clase = "flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left";

  return (
    <div
      className={cn(
        "rounded-lg border",
        // Abierta: celeste muy suave y opaco, para que los contratos (tarjetas
        // blancas) se distingan encima. Colores fijos: igual en todos los roles.
        abierta ? "border-[#cfdde8] bg-[#edf3f8]" : "border-slate-200 bg-white",
      )}
    >
      {fija ? (
        <div className={clase}>{cabecera}</div>
      ) : (
        <button
          type="button"
          onClick={onAlternar}
          aria-expanded={abierta}
          className={cn(clase, "rounded-lg", abierta ? "hover:bg-[#e3ecf3]" : "hover:bg-slate-50")}
        >
          {cabecera}
        </button>
      )}
      {abierta && <div className="space-y-2 px-3 pb-3">{children}</div>}
    </div>
  );
}
