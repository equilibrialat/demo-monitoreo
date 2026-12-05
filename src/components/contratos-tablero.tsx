import { montoUSD } from "@/lib/moneda";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { diasHastaFecha, formatFechaCorta } from "@/lib/fecha";
import type { CulminadoF } from "@/lib/tablero-productos";
import { fmtMontoMoneda, normMoneda, simboloMoneda } from "@/lib/contrato-moneda-tipos";
import { TcContratoDetalle, type TcContratoB } from "@/components/contrato-tc-detalle";
import { RecibidoCelda, type RecepcionControl } from "@/components/recibido-celda";
import { useEtiquetaTipoGastoPorId } from "@/lib/tipo-gasto-etiqueta";

// Piezas de presentación compartidas por el seguimiento de contratos de la
// entidad (dashboard.entidad.contratos) y el tablero read-only multi-entidad de
// Administración (dashboard.administracion.contratos-vigentes). Fuente única de
// tablas `contrato` / `contrato_producto`.

export type ProductoRow = {
  id: string;
  contrato_id: string;
  num_producto: number;
  nombre: string | null;
  actividad_id: string;
  // Tipo de gasto (Mec B) / tipo de recurso (Mec A) del producto: uuid de
  // tipo_gasto_catalogo. Es la llave de la línea a la que va el comprometido.
  tipo_gasto_cat_id?: string | null;
  // F4: NULL en contratos en dólares (el monto va en monto_usd).
  monto_soles: number | null;
  monto_usd: number | null;
  estado_producto: string;
  plazo_limite_entrega: string | null;
  fecha_no_objecion: string | null;
  medidas_correctivas: string | null;
  fuente: string;
  url_entregable: string | null;
  // A9 — Producto ya pagado antes del corte de jun-2026 (carga histórica). La
  // vista `v_entregable_saldo` lo excluye, así que no genera comprometido, y el
  // backend rechaza comprobantes contra él. Acá solo se muestra y se corrige.
  // NO afecta el vencimiento: ese es del contrato, no del producto.
  ejecutado_pre_corte: boolean;
  // Marca "En revisión", antes "Recibido" (fn_marcar_producto_recibido). Columna
  // nueva, no está en types.ts: la consulta que la trae va casteada.
  fecha_recepcion?: string | null;
};

export type ContratoRow = {
  id: string;
  num_contrato: string;
  clase: "contrato" | "acuerdo_servicios";
  proveedor_nombre: string;
  proveedor_doc: string | null;
  objetivo: string | null;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  vigencia_fin: string | null;
  monto_total_soles: number | null;
  monto_total_usd: number | null;
  estado: string;
  mecanismo: "A" | "B";
  // F4: 'PEN' | 'USD'. Aún no está en types.ts (ver contrato-moneda-tipos):
  // la consulta que lo trae ya va casteada.
  moneda?: string | null;
  entidad_id?: string;
  // Contrato 176 / Producto 2 — TDR del que nació el contrato. Solo tiene
  // sentido en Mec B (el flujo de TDR no existe en Mec A) y es la ÚNICA fuente
  // para distinguir el contrato "desde TDR" del contrato "directo". No está en
  // los tipos generados de Supabase: la consulta que lo trae va casteada.
  tdr_id?: string | null;
  // TC del contrato (Mec B en soles). Columnas nuevas, no están en types.ts:
  // la consulta que las trae va casteada.
  tc_referencia?: number | null;
  tc_remesa_id?: string | null;
  tc_origen?: string | null;
  tc_nota?: string | null;
  productos: ProductoRow[];
};

export type ActividadOpt = { id: string; codigo: string; descripcion: string };

// F4: `moneda` y `saldo_moneda` van al final de v_entregable_saldo (aún no
// en types.ts). En contratos USD los *_soles no sirven: se usan los *_usd y
// saldo_moneda. estado_pago y pct_pagado ya vienen en la moneda del contrato.
export type SaldoRow = {
  contrato_producto_id: string;
  monto_soles: number | null;
  pagado_soles: number | null;
  saldo_soles: number | null;
  pagado_usd: number | null;
  moneda: string | null;
  saldo_moneda: number | null;
  pct_pagado: number;
  estado_pago: "pendiente" | "parcial" | "pagado" | string;
};

/** Columnas de v_entregable_saldo que leen los tableros de contratos. */
export const SALDO_ENTREGABLE_SELECT =
  "contrato_producto_id, monto_soles, pagado_soles, saldo_soles, pagado_usd, moneda, saldo_moneda, pct_pagado, estado_pago";

// El enlace del entregable se digita a mano (el form solo avisa, no bloquea), así
// que muchos llegan sin esquema: "drive.google.com/…". Un href sin esquema es
// RELATIVO: el navegador lo resuelve contra la ruta actual y la flecha "vuelve"
// a la misma vista de contratos en vez de abrir el Drive. Normalizamos a https://
// cuando falta el esquema; los enlaces ya absolutos quedan intactos.
export function hrefExterno(url: string): string {
  const u = url.trim();
  if (!u) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) || u.startsWith("//")) return u;
  return `https://${u}`;
}

// Las fechas de `contrato` / `contrato_producto` son columnas `date`: se
// parsean como día LOCAL (src/lib/fecha.ts), nunca con `new Date('YYYY-MM-DD')`,
// que las leería como medianoche UTC y las mostraría un día antes en Lima.
export function daysUntil(dateStr: string | null) {
  return diasHastaFecha(dateStr);
}

export function fmtUSD(n: number | null) {
  if (n == null) return "—";
  return montoUSD(n, 0);
}
export function fmtPEN(n: number | null) {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", maximumFractionDigits: 0 }).format(n);
}

// `montoSoles` es el monto de la línea: cuando vale 0 la etiqueta se deriva del
// MONTO y no de `estado_pago` de `v_entregable_saldo`, porque esa columna todavía
// devuelve "pendiente" para los productos sin costo (se corrige aparte, en base).
//
// Mec A y Mec B: lo que la plataforma ve son comprobantes REGISTRADOS, no
// pagos; las etiquetas dicen "Registrado". Solo cambia el texto: `estado_pago`
// y sus valores internos siguen iguales. `mecanismo` ya no cambia el texto.
export function PagoBadge({
  estado,
  montoSoles,
  mecanismo,
}: {
  estado: string | undefined;
  montoSoles?: number | null;
  mecanismo?: "A" | "B";
}) {
  if (montoSoles != null && Number(montoSoles) === 0) {
    return <Badge className="bg-slate-100 text-slate-700 hover:bg-slate-100">Sin costo</Badge>;
  }
  const v = (estado ?? "").toLowerCase();
  if (v === "pagado") return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Registrado: 100%</Badge>;
  if (v === "parcial") return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Registrado: parcial</Badge>;
  if (v === "pendiente") return <Badge className="bg-slate-100 text-slate-800 hover:bg-slate-100">Sin registro</Badge>;
  return <Badge variant="outline">Registrado: —</Badge>;
}

export function EstadoBadge({ estado }: { estado: string | null }) {
  const v = (estado ?? "").toLowerCase();
  if (v.includes("aprob")) return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Aprobado</Badge>;
  if (v.includes("obs")) return <Badge className="bg-red-100 text-red-800 hover:bg-red-100">Observado</Badge>;
  if (v.includes("pend")) return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Pendiente</Badge>;
  if (v.includes("vig") || v.includes("act")) return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">Vigente</Badge>;
  if (v.includes("cerr") || v.includes("fin")) return <Badge variant="outline">Cerrado</Badge>;
  return <Badge variant="outline">{estado ?? "—"}</Badge>;
}

// Contrato 176 / Producto 2 — Origen del contrato, SOLO Mecanismo B: ahí un
// contrato o nace de un TDR aprobado, o se registra por la puerta directa
// (`contratos.puerta_directa_b`). En Mec A no hay flujo de TDR, así que no se
// pinta nada y la celda queda como estaba.
//
// La distinción la da `tdr_id` y nada más; el correlativo sale del mapa
// `tdrNumeroById` (lectura aparte de `tdr`). Si ese mapa no trae el número
// —porque la RLS del rol que mira no alcanza `tdr`— se dice "Desde TDR" sin
// número: el origen se sigue viendo, que es lo que importa acá.
export function OrigenContrato({
  contrato,
  tdrNumeroById,
}: {
  contrato: ContratoRow;
  tdrNumeroById?: Map<string, number>;
}) {
  if (contrato.mecanismo !== "B") return null;
  if (!contrato.tdr_id) {
    return <div className="text-xs text-muted-foreground">Directo</div>;
  }
  const numero = tdrNumeroById?.get(contrato.tdr_id) ?? null;
  return (
    <div className="text-xs text-muted-foreground">
      {numero != null ? `Desde TDR ${numero}` : "Desde TDR"}
    </div>
  );
}

// El prop recibe la fecha de vencimiento efectiva del contrato, que es
// `vigencia_fin ?? fecha_fin` — no `fecha_fin`. Se llama `fechaVencimiento`
// para que el nombre no contradiga lo que se le pasa.
export function AlertaVencimiento({ fechaVencimiento }: { fechaVencimiento: string | null }) {
  const d = daysUntil(fechaVencimiento);
  if (d < 0) return <Badge className="bg-red-100 text-red-800 hover:bg-red-100">Vencido</Badge>;
  if (d <= 30) return <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">Vence en {d}d</Badge>;
  return null;
}

// Contrato cumplido (regla de Luva, 26-nov-2026): tiene al menos un producto y
// ninguno pendiente. Pendiente = monto > 0, no ejecutado pre-corte y sin pago
// al 100 % (`estado_pago` distinto de 'pagado' en v_entregable_saldo). El pago
// parcial sigue pendiente. Los productos pre-corte no tienen fila en
// v_entregable_saldo: se cuentan como ejecutados por su marca.
export function contratoCumplido(c: ContratoRow, saldosMap: Map<string, SaldoRow>): boolean {
  if (c.productos.length === 0) return false;
  const enUsd = normMoneda(c.moneda) === "USD";
  return c.productos.every((p) => {
    if (p.ejecutado_pre_corte) return true;
    const monto = Number((enUsd ? p.monto_usd : p.monto_soles) ?? 0);
    if (!(monto > 0)) return true;
    return (saldosMap.get(p.id)?.estado_pago ?? "").toLowerCase() === "pagado";
  });
}

/** TABLERO-F-04: culminado del contrato para las vistas que deben decir lo mismo
 *  que el tablero de productos. Si se pasa el mapa de la regla F
 *  (`contrato_culminado` de v_tablero_productos) y trae el contrato, manda la
 *  base; si no lo trae (la vista no entrega ese contrato) o no se pasa el mapa,
 *  queda la regla del cliente. */
export function contratoCulminado(
  c: ContratoRow,
  saldosMap: Map<string, SaldoRow>,
  culminadosF?: Map<string, CulminadoF>,
): boolean {
  const f = culminadosF?.get(c.id);
  return f ? f.culminado : contratoCumplido(c, saldosMap);
}

/** "Culminado" con la fecha del último pago, como en el tablero de productos. */
export function CulminadoBadge({ fecha }: { fecha: string | null }) {
  return (
    <Badge className="whitespace-nowrap bg-green-100 text-green-800 hover:bg-green-100">
      {fecha ? `Culminado · ${formatFechaCorta(fecha)}` : "Culminado"}
    </Badge>
  );
}

export function CumplidoBadge() {
  return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Cumplido</Badge>;
}

// A9 — Etiqueta del producto ya pagado antes del corte de jun-2026.
export function PreCorteBadge() {
  return (
    <Badge variant="outline" className="border-dashed text-[10px] font-normal">
      Ejecutado pre-corte
    </Badge>
  );
}

// A9 — Razón única del bloqueo del interruptor de corrección. La impone el
// disparador `trg_bloquea_marca_pre_corte`; acá solo se explica.
export const RAZON_MARCA_BLOQUEADA =
  "No se puede cambiar la marca: el contrato ya tiene comprobantes registrados.";

// Editar / eliminar un contrato: la BD lo rechaza si ya tiene comprobantes.
// La pantalla solo lo anticipa (mismo Set que el interruptor pre-corte).
export const MOTIVO_CONTRATO_CON_COMPROBANTES =
  "Tiene comprobantes registrados: los cambios van por adenda.";

// A9 — Interruptor de corrección de la marca, solo en la vista de la entidad.
// El tablero de Administración es read-only y no lo pasa. El cliente NO replica
// la regla del backend: `contratosConComprobante` solo decide si el control se
// ve habilitado; quien rechaza de verdad es el disparador, y su mensaje se
// muestra tal cual.
export type PreCorteControl = {
  /** Contratos con al menos un comprobante registrado contra sus productos. */
  contratosConComprobante: Set<string>;
  /** Mientras sea false no se sabe todavía: el interruptor queda inhabilitado. */
  listo: boolean;
  onToggle: (producto: ProductoRow, siguiente: boolean) => void;
  /** Producto cuyo update está en vuelo. */
  productoEnCurso?: string | null;
};

// Editar / eliminar, solo en la vista de la entidad (Administración y el
// repositorio no lo pasan). El cliente NO replica la regla: el Set solo decide
// si los botones se ven habilitados; quien rechaza es la BD, y su mensaje se
// muestra tal cual.
export type GestionContratos = {
  /** Contratos con al menos un comprobante registrado contra sus productos. */
  contratosConComprobante: Set<string>;
  /** Mientras sea false no se sabe todavía: los botones quedan inhabilitados. */
  listo: boolean;
  /** Elimina el contrato. Si falla, rechaza (el diálogo queda abierto). */
  onEliminar: (contrato: ContratoRow) => Promise<unknown>;
};

function AccionesContrato({
  contrato: c,
  gestion,
  onPedirEliminar,
}: {
  contrato: ContratoRow;
  gestion: GestionContratos;
  onPedirEliminar: (c: ContratoRow) => void;
}) {
  const motivo = !gestion.listo
    ? "Verificando comprobantes del contrato…"
    : gestion.contratosConComprobante.has(c.id)
      ? MOTIVO_CONTRATO_CON_COMPROBANTES
      : null;
  return (
    <div className="flex flex-col items-end gap-1">
      {/* El title va en el envoltorio: un botón deshabilitado no recibe
          eventos de puntero. */}
      <span className="inline-flex gap-1" title={motivo ?? undefined}>
        {motivo ? (
          <Button size="sm" variant="ghost" disabled aria-label={`Editar contrato ${c.num_contrato}`}>
            <Pencil className="h-4 w-4" /> Editar
          </Button>
        ) : (
          <Button asChild size="sm" variant="ghost">
            <Link to="/dashboard/entidad/contratos-nuevo" search={{ contrato: c.id }}>
              <Pencil className="h-4 w-4" /> Editar
            </Link>
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          disabled={!!motivo}
          onClick={() => onPedirEliminar(c)}
        >
          <Trash2 className="h-4 w-4" /> Eliminar
        </Button>
      </span>
      {motivo && gestion.listo && (
        <span className="max-w-[14rem] text-right text-[11px] leading-tight text-muted-foreground">
          {motivo}
        </span>
      )}
    </div>
  );
}

export function ContratosTable({
  rows, actividadMap, saldosMap, entidadNombreById, tdrNumeroById, preCorte, tcB, recepcion, gestion,
  culminadosF, culminadosCargando = false,
}: {
  // Mientras carga la consulta de culminados no se muestra ninguna etiqueta de
  // estado ni de vencimiento del contrato: aparecen cuando llega el dato.
  culminadosCargando?: boolean;
  // TABLERO-F-04: culminado según la regla F (v_tablero_productos). Cuando se
  // pasa, el contrato dice "Culminado" con su fecha, igual que el tablero de
  // productos. Sin él queda la regla del cliente ("Cumplido").
  culminadosF?: Map<string, CulminadoF>;
  rows: ContratoRow[];
  actividadMap: Map<string, ActividadOpt>;
  saldosMap: Map<string, SaldoRow>;
  // Correlativo del TDR de origen por `tdr_id`, para la etiqueta "Desde TDR n"
  // del Mec B. Sin él la etiqueta se muestra sin número; nunca desaparece.
  tdrNumeroById?: Map<string, number>;
  // Cuando se pasa, se muestra una columna "Entidad" (modo multi-entidad de
  // Administración). En el modo entidad se omite (una sola entidad).
  entidadNombreById?: Map<string, string>;
  // Cuando se pasa, cada producto muestra el interruptor de corrección de la
  // marca de ejecutado pre-corte. Sin él la tabla queda de solo lectura.
  preCorte?: PreCorteControl;
  // Mec B: TC guardado del contrato (texto, aviso de remesa agotada y, para
  // la entidad dueña, las acciones de cambio). Sin él no se dice nada.
  tcB?: TcContratoB;
  // Columna "En revisión": con `puedeMarcar` (entidad dueña) se opera; sin él, o
  // sin el prop, solo se ve la fecha.
  recepcion?: RecepcionControl;
  // Cuando se pasa, cada contrato muestra Editar / Eliminar.
  gestion?: GestionContratos;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const etiquetaTipo = useEtiquetaTipoGastoPorId();
  const toggle = (id: string) => setExpanded((s) => ({ ...s, [id]: !s[id] }));
  const showEntidad = !!entidadNombreById;
  const colSpan = (showEntidad ? 8 : 7) + (gestion ? 1 : 0);
  const [aEliminar, setAEliminar] = useState<ContratoRow | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const confirmarEliminar = async () => {
    if (!gestion || !aEliminar) return;
    setEliminando(true);
    try {
      await gestion.onEliminar(aEliminar);
      setAEliminar(null);
    } catch {
      // El error de la BD lo muestra quien elimina; el diálogo queda abierto.
    } finally {
      setEliminando(false);
    }
  };
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8"></TableHead>
            {showEntidad && <TableHead>Entidad</TableHead>}
            <TableHead>N° / Clase</TableHead>
            <TableHead>Proveedor</TableHead>
            <TableHead>Vigencia</TableHead>
            <TableHead className="text-right">Monto total</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Alertas</TableHead>
            {gestion && <TableHead className="text-right">Acciones</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c) => {
            const fin = c.vigencia_fin ?? c.fecha_fin;
            const cumplido = contratoCulminado(c, saldosMap, culminadosF);
            const culminadoF = culminadosF?.get(c.id);
            const isOpen = !!expanded[c.id];
            const esB = c.mecanismo === "B";
            const muestraTcB = !!tcB && esB && normMoneda(c.moneda) !== "USD";
            return (
              <>
                <TableRow key={c.id}>
                  <TableCell>
                    <button
                      onClick={() => toggle(c.id)}
                      className="rounded p-1 hover:bg-muted"
                      aria-label={isOpen ? "Agrupar" : "Expandir"}
                    >
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                  </TableCell>
                  {showEntidad && (
                    <TableCell className="text-sm font-medium">
                      {(c.entidad_id && entidadNombreById!.get(c.entidad_id)) ?? "—"}
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="font-medium">{c.num_contrato}</div>
                    <div className="text-xs text-muted-foreground capitalize">
                      {c.clase === "acuerdo_servicios" ? "Acuerdo de servicios" : "Contrato"}
                    </div>
                    <OrigenContrato contrato={c} tdrNumeroById={tdrNumeroById} />
                  </TableCell>
                  <TableCell className="text-sm">
                    <div className="font-medium">{c.proveedor_nombre}</div>
                    {c.proveedor_doc && (
                      <div className="text-xs text-muted-foreground">{c.proveedor_doc}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {formatFechaCorta(c.fecha_inicio)}<br />
                    <span className="text-muted-foreground">→ {formatFechaCorta(fin)}</span>
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {normMoneda(c.moneda) === "USD" ? (
                      fmtUSD(c.monto_total_usd)
                    ) : (
                      <>
                        {fmtPEN(c.monto_total_soles)}<br />
                        <span className="text-muted-foreground">{fmtUSD(c.monto_total_usd)}</span>
                      </>
                    )}
                  </TableCell>
                  <TableCell>
                    {culminadosCargando ? null : !cumplido ? (
                      <EstadoBadge estado={c.estado} />
                    ) : culminadoF ? (
                      <CulminadoBadge fecha={culminadoF.fecha} />
                    ) : (
                      <CumplidoBadge />
                    )}
                  </TableCell>
                  <TableCell>
                    {culminadosCargando || cumplido ? null : (
                      <AlertaVencimiento fechaVencimiento={fin} />
                    )}
                  </TableCell>
                  {gestion && (
                    <TableCell className="text-right">
                      <AccionesContrato contrato={c} gestion={gestion} onPedirEliminar={setAEliminar} />
                    </TableCell>
                  )}
                </TableRow>
                {isOpen && (
                  <TableRow key={`${c.id}-prods`}>
                    <TableCell colSpan={colSpan} className="bg-muted/30">
                      {c.productos.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2 px-4">Sin entregables registrados.</p>
                      ) : (
                        <div className="px-4 py-2">
                          {c.objetivo && (
                            <p className="text-xs text-muted-foreground mb-2">
                              <span className="font-medium">Objetivo:</span> {c.objetivo}
                            </p>
                          )}
                          {muestraTcB && <TcContratoDetalle contrato={c} tcB={tcB!} />}
                          {preCorte && preCorte.listo && preCorte.contratosConComprobante.has(c.id) && (
                            <p className="text-xs text-muted-foreground mb-2">{RAZON_MARCA_BLOQUEADA}</p>
                          )}
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="h-8">#</TableHead>
                                <TableHead className="h-8">Nombre</TableHead>
                                <TableHead className="h-8">Actividad</TableHead>
                                <TableHead className="h-8">Fuente</TableHead>
                                <TableHead className="h-8">{c.mecanismo === "A" ? "Tipo de recurso" : "Tipo de gasto"}</TableHead>
                                <TableHead className="h-8 text-right">Monto {simboloMoneda(c.moneda)}</TableHead>
                                <TableHead className="h-8 text-right">Registrado {simboloMoneda(c.moneda)}</TableHead>
                                <TableHead className="h-8 text-right">Saldo {simboloMoneda(c.moneda)}</TableHead>
                                <TableHead className="h-8 w-40">% Registrado</TableHead>
                                <TableHead className="h-8">Plazo</TableHead>
                                <TableHead className="h-8">Registro</TableHead>
                                <TableHead className="h-8">En revisión</TableHead>
                                {preCorte && <TableHead className="h-8">Pre-corte</TableHead>}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {c.productos.slice().sort((a, b) => a.num_producto - b.num_producto).map((p) => {
                                const act = actividadMap.get(p.actividad_id);
                                const s = saldosMap.get(p.id);
                                const pct = s ? Math.min(100, Math.max(0, Number(s.pct_pagado) || 0)) : 0;
                                // F4: montos en la moneda del contrato.
                                const enUsd = normMoneda(c.moneda) === "USD";
                                const monto = enUsd ? p.monto_usd : p.monto_soles;
                                const pagado = enUsd ? s?.pagado_usd : s?.pagado_soles;
                                // A9 — Razón por la que el interruptor de corrección
                                // queda inhabilitado, o null si se puede operar.
                                const razonBloqueo = !preCorte
                                  ? null
                                  : !preCorte.listo
                                    ? "Verificando comprobantes del contrato…"
                                    : preCorte.contratosConComprobante.has(c.id)
                                      ? RAZON_MARCA_BLOQUEADA
                                      : null;
                                return (
                                  // A9 — El producto marcado se atenúa; su monto sigue visible.
                                  <TableRow key={p.id} className={p.ejecutado_pre_corte ? "opacity-60" : undefined}>
                                    <TableCell className="text-xs">P{p.num_producto}</TableCell>
                                    <TableCell className="text-xs">
                                      <span className="inline-flex items-center gap-1">
                                        {p.nombre ?? "—"}
                                        {p.ejecutado_pre_corte && <PreCorteBadge />}
                                        {p.url_entregable && (
                                          <a
                                            href={hrefExterno(p.url_entregable)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="Ver entregable"
                                            className="inline-flex items-center text-primary hover:underline"
                                          >
                                            <ExternalLink className="h-3 w-3" />
                                          </a>
                                        )}
                                      </span>
                                    </TableCell>
                                    <TableCell className="text-xs">
                                      {act ? <><span className="font-mono">{act.codigo}</span></> : "—"}
                                    </TableCell>
                                    <TableCell className="text-xs">{p.fuente}</TableCell>
                                    <TableCell className="text-xs">{etiquetaTipo(p.tipo_gasto_cat_id) ?? "—"}</TableCell>
                                    <TableCell className="text-xs text-right">{fmtMontoMoneda(monto, c.moneda)}</TableCell>
                                    {/* Pre-corte: ya ejecutado antes del corte; no tiene
                                        registro ni saldo en la plataforma. */}
                                    <TableCell className="text-xs text-right">
                                      {p.ejecutado_pre_corte ? "—" : fmtMontoMoneda(pagado ?? 0, c.moneda)}
                                    </TableCell>
                                    <TableCell className="text-xs text-right">
                                      {p.ejecutado_pre_corte ? "—" : fmtMontoMoneda(s?.saldo_moneda ?? monto, c.moneda)}
                                    </TableCell>
                                    <TableCell className="text-xs">
                                      {p.ejecutado_pre_corte ? (
                                        <span className="text-muted-foreground">—</span>
                                      ) : (
                                        <div className="flex items-center gap-2">
                                          <Progress value={pct} className="h-1.5 w-20" />
                                          <span className="tabular-nums text-muted-foreground">{pct.toFixed(0)}%</span>
                                        </div>
                                      )}
                                    </TableCell>
                                    <TableCell className="text-xs">{formatFechaCorta(p.plazo_limite_entrega)}</TableCell>
                                    <TableCell className="text-xs"><PagoBadge estado={s?.estado_pago} montoSoles={monto} mecanismo={c.mecanismo} /></TableCell>
                                    <TableCell className="text-xs">
                                      <RecibidoCelda
                                        productoId={p.id}
                                        numProducto={p.num_producto}
                                        etapa={p.estado_producto}
                                        fechaRecepcion={p.fecha_recepcion}
                                        preCorte={p.ejecutado_pre_corte}
                                        control={recepcion}
                                      />
                                    </TableCell>
                                    {preCorte && (
                                      <TableCell className="text-xs">
                                        {/* El title va en el envoltorio: un control
                                            deshabilitado no recibe eventos de puntero,
                                            así que el tooltip no aparecería en el
                                            propio interruptor. */}
                                        <span className="inline-flex" title={razonBloqueo ?? undefined}>
                                          <Switch
                                            checked={p.ejecutado_pre_corte}
                                            disabled={!!razonBloqueo || preCorte.productoEnCurso === p.id}
                                            onCheckedChange={(v) => preCorte.onToggle(p, v)}
                                            aria-label={`Ejecutado antes del corte — producto P${p.num_producto}`}
                                          />
                                        </span>
                                      </TableCell>
                                    )}
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </>
            );
          })}
        </TableBody>
      </Table>
      {gestion && (
        <AlertDialog
          open={!!aEliminar}
          onOpenChange={(o) => {
            if (!o && !eliminando) setAEliminar(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar el contrato N° {aEliminar?.num_contrato}?</AlertDialogTitle>
              <AlertDialogDescription>
                Se eliminará el contrato y sus {aEliminar?.productos.length ?? 0} productos. No se
                puede deshacer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={eliminando}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={eliminando}
                onClick={(e) => {
                  e.preventDefault();
                  void confirmarEliminar();
                }}
              >
                {eliminando ? "Eliminando…" : "Eliminar"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
