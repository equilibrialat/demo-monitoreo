import { useCnmSolesTc } from "@/lib/cnm-tc";
import { useMemo, useState, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Download, Inbox, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { ComprobanteFormMecA } from "@/components/comprobante-form-mec-a";
import { etiquetaClaseDoc, useClaseDocumento } from "@/lib/clase-documento";
import {
  calcularEtiquetas,
  coincideBusqueda,
  type FilaHistorial,
} from "@/lib/comprobantes-historial";
import { EtiquetasHistorial, FiltrosHistorial } from "@/components/historial-comprobantes-ui";
import {
  etiquetaConSaldo,
  useLineasCaptura,
  useSociosEntidad,
} from "@/lib/use-socios-entidad";
import { ActividadLineaSelect, placeholderActividad } from "@/components/actividad-linea-select";
import {
  ReasignarEnlace,
  SinLineaAviso,
  SinPresupuestoAviso,
  SobregiroAviso,
} from "@/components/sin-linea-aviso";
import type { ValorizacionCnmInsert, ValorizacionCnmVistaRow } from "@/lib/cnm-tipos";
import {
  CNM_MSG_FECHA,
  CNM_MSG_FECHA_FIN,
  CNM_MSG_FIN_ANTES_INICIO,
  CNM_MSG_NOMBRE,
  CNM_MSG_REGULARIZACION,
  CNM_MSG_SOLES_TC,
  LEYENDA_PREVIO_CAMBIO,
  esPrevioAlCambio,
  notaTipoCambio,
  nombrePersonaValido,
  notaRegularizacionValida,
  textoONull,
} from "@/lib/cnm-tipos";
import { descargarDetalleFinanciero } from "@/lib/detalle-financiero";
import { descargarInformeFinancieroTrimestral } from "@/lib/informe-financiero-trimestral";
import { LineaCumplimientoTrimestre } from "@/components/linea-cumplimiento-trimestre";
import { numerarPorPartida } from "@/lib/item-correlativo";
import { formatFechaCorta, formatRangoFechaCorta, hoyLima, periodoDesdeFecha } from "@/lib/fecha";
import {
  avisarPeriodoGuardado,
  NOTA_TRIMESTRE_CERRADO_HINT,
  NOTA_TRIMESTRE_CERRADO_PLACEHOLDER,
  useTrimestreCerrado,
} from "@/lib/trimestre-cerrado";

// Botón "Descargar detalle financiero (Excel)" del trimestral: oculto.
const VER_BOTON_DETALLE_FINANCIERO = false;

type Fuente = "SECO" | "CM" | "CNM";
type FiltroFuente = "TODOS" | Fuente;

// Etiquetas legibles de fuente para el badge del listado (el valor almacenado
// no cambia: solo se mapea a texto en UI).
const FUENTE_LABEL: Record<Fuente, string> = {
  SECO: "SECO",
  CM: "Contrapartida monetaria",
  CNM: "Contrapartida no monetaria",
};
const FUENTE_BADGE_CLS: Record<Fuente, string> = {
  SECO: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  CM: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  CNM: "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
};

type CompRow = {
  comprobante_id: string;
  entidad_id: string | null;
  entidad: string | null;
  clasificacion: string | null;
  actividad: string | null;
  actividad_desc: string | null;
  tipo_gasto: string | null;
  fuente: Fuente | null;
  periodo: string | null;
  fecha: string | null;
  clase_doc: string | null;
  num_doc: string | null;
  ruc: string | null;
  proveedor: string | null;
  glosa: string | null;
  url_documento: string | null;
  moneda: string | null;
  gasto_neto_soles: number | null;
  igv_soles: number | null;
  total_documento_soles: number | null;
  tipo_cambio: number | null;
  gasto_usd: number | null;
  // Producto de contrato (null = gasto directo) y fecha y hora de registro:
  // alimentan las etiquetas de pago partido / comprobante compartido.
  num_contrato: string | null;
  num_producto: number | null;
  producto: string | null;
  created_at: string | null;
};

function fmtPEN(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}
function fmtUSD(n: number | null | undefined) {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}

// Resultado de `.delete().eq("id", id).select("id")`: avisa y dice si borró.
// 0 filas sin error = la RLS no dejó borrar. 23503 = comprobante conciliado en
// auxiliar_bancos (FK). El resto (incluido el candado del trimestre) va tal cual.
function resultadoEliminar(
  res: { data: { id: string }[] | null; error: { code?: string; message: string } | null },
  conciliable: boolean,
): boolean {
  if (res.error) {
    if (conciliable && res.error.code === "23503") {
      toast.error("Este comprobante ya está conciliado en el auxiliar de bancos; no se puede eliminar.");
    } else {
      toast.error(res.error.message);
    }
    return false;
  }
  if ((res.data ?? []).length === 0) {
    toast.error("No se pudo eliminar: no tienes permiso sobre este registro.");
    return false;
  }
  return true;
}

// Referencia estable para evitar disparar re-renders del padre.
const EMPTY: readonly unknown[] = Object.freeze([]);
const EMPTY_CNM: ValorizacionCnmVistaRow[] = [];

// "Global" y "Servicio" describían la misma unidad (monto a suma alzada, sin
// cantidad por hora/jornal), así que iban indistintas. Quedan UNIFICADAS en una
// sola opción; el valor persistido es "Global" (unidad_medida es texto libre en
// BD, no hay enum ni catálogo). Los registros históricos guardados como
// "Servicio" se siguen mostrando tal cual: no se reescribe nada.
const UNIDAD_MEDIDA_CNM_OPTIONS = [
  { value: "Jornal", label: "Jornal" },
  { value: "Día", label: "Día" },
  { value: "Hora", label: "Hora" },
  { value: "Mes", label: "Mes" },
  { value: "Global", label: "Global / Servicio" },
];

type ActividadOpt = { id: string; codigo: string; descripcion: string };
// Fila de valorizaciones_cnm para precargar el modo edición del diálogo CNM.
type CnmEdit = {
  id: string;
  actividad_id: string | null;
  periodo: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  nota_regularizacion: string | null;
  tipo_gasto: string | null;
  cargo: string | null;
  nombre_persona: string | null;
  descripcion: string | null;
  socio: string | null;
  unidad_medida: string | null;
  costo_unitario_usd: number | null;
  costo_unitario_soles: number | null;
  cantidad: number | null;
  url_documento: string | null;
};
type TipoGastoCnmOpt = { codigo: string; etiqueta: string };

// Catálogo de tipo de gasto POR MECANISMO: tipo_gasto_catalogo con
// mecanismo='A' (el mismo del form de comprobante Mec A). Lo usan el diálogo
// CNM y el listado CNM, con la misma queryKey.
async function fetchTiposCnmMecA(): Promise<TipoGastoCnmOpt[]> {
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
  }));
}

export function TrimestralFinancieroMecA({
  entidadId,
  periodo,
  readOnly,
  onCompleteChange,
  onPendientesChange,
  onGuardado,
}: {
  entidadId: string;
  entidadNombre?: string;
  periodo?: string;
  readOnly: boolean;
  onCompleteChange?: (c: boolean) => void;
  onPendientesChange?: (p: unknown[]) => void;
  // La BD puede guardar el registro en el trimestre de su fecha: la pantalla
  // cambia el selector a ese trimestre.
  onGuardado?: (periodo: string) => void;
}) {
  const qc = useQueryClient();
  // Etiquetas de clase de documento (catálogo clase_documento).
  const { porCodigo: clasesPorCodigo, captura: clasesCaptura } = useClaseDocumento();
  const [filtro, setFiltro] = useState<FiltroFuente>("TODOS");
  const [formOpen, setFormOpen] = useState(false);
  // Comprobante en edición (null = alta). Se limpia al cerrar el formulario.
  const [editCompId, setEditCompId] = useState<string | null>(null);
  const [cnmOpen, setCnmOpen] = useState(false);
  // Valorización CNM en edición (null = alta). Se limpia al cerrar.
  const [editCnmId, setEditCnmId] = useState<string | null>(null);
  // Fila que se está borrando (deshabilita su botón mientras tanto).
  const [borrandoId, setBorrandoId] = useState<string | null>(null);

  // Borrar un comprobante (la imputación SECO cae en cascada en BD).
  const eliminarComprobante = async (id: string) => {
    if (!confirm("¿Eliminar este comprobante? No se puede deshacer.")) return;
    setBorrandoId(id);
    const res = await supabase.from("comprobantes").delete().eq("id", id).select("id");
    setBorrandoId(null);
    if (!resultadoEliminar(res, true)) return;
    toast.success("Comprobante eliminado");
    // Mismas queries que invalida el alta.
    qc.invalidateQueries({ queryKey: ["mecA-comps-flat", entidadId] }); qc.invalidateQueries({ queryKey: ["meta-trimestral-cumplimiento"] });
  };

  const eliminarCnm = async (id: string) => {
    if (!confirm("¿Eliminar esta valorización CNM? No se puede deshacer.")) return;
    setBorrandoId(id);
    const res = await supabase.from("valorizaciones_cnm").delete().eq("id", id).select("id");
    setBorrandoId(null);
    if (!resultadoEliminar(res, false)) return;
    toast.success("Valorización CNM eliminada");
    // Mismas queries que invalida el alta CNM.
    qc.invalidateQueries({ queryKey: ["mecA-comps-flat", entidadId] }); qc.invalidateQueries({ queryKey: ["meta-trimestral-cumplimiento"] });
    qc.invalidateQueries({ queryKey: ["mecA-cnm", entidadId] });
  };
  const [downloading, setDownloading] = useState(false);

  // La lista muestra SOLO el trimestre seleccionado en el selector de la
  // pantalla (`periodo`, formato 'YYYY-QN'). Mismo patrón que Mec B
  // (trimestral-financiero-b.tsx): el periodo va en el queryKey — si no, React
  // Query sirve la misma entrada de caché para todos los Q — y como filtro
  // .eq("periodo", periodo) sobre la vista. `comprobantes.periodo` se graba en
  // 'YYYY-QN' (lo fija la BD desde la fecha, o el del selector si el trimestre
  // de la fecha está cerrado), así que los dos lados comparan el mismo formato.
  const compsQ = useQuery({
    queryKey: ["mecA-comps-flat", entidadId, periodo],
    enabled: !!entidadId && !!periodo,
    queryFn: async (): Promise<CompRow[]> => {
      const { data, error } = await supabase
        .from("v_descarga_comprobantes_mec_a" as never)
        .select(
          "comprobante_id, entidad_id, entidad, clasificacion, actividad, actividad_desc, tipo_gasto, fuente, periodo, fecha, clase_doc, num_doc, ruc, proveedor, glosa, url_documento, moneda, gasto_neto_soles, igv_soles, total_documento_soles, tipo_cambio, gasto_usd, num_contrato, num_producto, producto, created_at",
        )
        .eq("entidad_id", entidadId)
        .eq("periodo", periodo!)
        .order("fecha", { ascending: true });
      if (error) throw error;
      return (data ?? []) as CompRow[];
    },
  });

  // N° de ítem por partida (SECO 1..n, CM 1..n) sobre todo el trimestre,
  // antes de los filtros; las filas quedan en orden de ítem. Los comprobantes
  // viejos con fuente CNM no se numeran ("—"): el CNM se numera en sus
  // valorizaciones.
  const rows = useMemo(
    () =>
      numerarPorPartida(
        compsQ.data ?? [],
        (r) => {
          const f = r.fuente ?? "SECO";
          return f === "CNM" ? null : f;
        },
        (r) => ({ id: r.comprobante_id, fecha: r.fecha, createdAt: r.created_at }),
      ),
    [compsQ.data],
  );

  // Etiquetas de pago partido / comprobante compartido sobre TODO el
  // trimestre cargado (no solo lo filtrado): informativas, no validan. La
  // vista no trae contrato_producto_id; contrato + N° de producto identifican
  // el mismo producto dentro de la entidad.
  const filasHistorial = useMemo(
    () =>
      new Map(
        rows.map((r): [string, FilaHistorial] => {
          const conProducto = r.num_producto != null;
          const base = `${r.num_contrato ? `${r.num_contrato} · ` : ""}Producto ${r.num_producto}`;
          return [
            r.comprobante_id,
            {
              id: r.comprobante_id,
              numDoc: r.num_doc,
              proveedor: r.proveedor,
              productoKey: conProducto ? `${r.num_contrato ?? ""}|${r.num_producto}` : null,
              productoLabel: conProducto ? (r.producto ? `${base} · ${r.producto}` : base) : null,
              createdAt: r.created_at,
              fecha: r.fecha,
              totalSoles: r.total_documento_soles,
              totalUsd: r.gasto_usd,
            },
          ];
        }),
      ),
    [rows],
  );
  const etiquetas = useMemo(
    () => calcularEtiquetas(Array.from(filasHistorial.values())),
    [filasHistorial],
  );

  // Filtros de la tabla (solo visualización): fuente, buscador y clase de
  // documento. Todo el trimestre ya está cargado (sin paginación en el
  // servidor), así que se filtra en pantalla.
  const [busqueda, setBusqueda] = useState("");
  const [filtroClase, setFiltroClase] = useState("");
  const filtrosActivos = filtro !== "TODOS" || busqueda.trim() !== "" || filtroClase !== "";
  const limpiarFiltros = () => {
    setFiltro("TODOS");
    setBusqueda("");
    setFiltroClase("");
  };
  // Filas de la fuente elegida, sin búsqueda ni clase: lo que exporta el Excel.
  const rowsFuente = useMemo(
    () => rows.filter((r) => filtro === "TODOS" || (r.fuente ?? "SECO") === filtro),
    [rows, filtro],
  );
  // Orden estricto por ítem (ya no se juntan las partes de un pago partido:
  // las etiquetas de cada fila siguen diciéndolo).
  const rowsVistos = useMemo(
    () =>
      rowsFuente.filter((r) => {
        if (!coincideBusqueda(busqueda, r.num_doc, r.proveedor)) return false;
        if (filtroClase && (r.clase_doc ?? "") !== filtroClase) return false;
        return true;
      }),
    [rowsFuente, busqueda, filtroClase],
  );
  // Opciones del filtro de clase: el catálogo de captura (como el formulario)
  // más las clases guardadas en el trimestre que no estén en él.
  const opcionesClase = useMemo(() => {
    const ops = clasesCaptura.map((c) => ({ value: c.codigo, label: c.etiqueta }));
    const vistas = new Set(ops.map((o) => o.value));
    rows.forEach((r) => {
      if (r.clase_doc && !vistas.has(r.clase_doc)) {
        vistas.add(r.clase_doc);
        ops.push({ value: r.clase_doc, label: etiquetaClaseDoc(r.clase_doc, clasesPorCodigo) });
      }
    });
    return ops;
  }, [clasesCaptura, clasesPorCodigo, rows]);

  // CNM — valorizaciones del trimestre (v_valorizaciones_cnm), SOLO LECTURA.
  // Se muestran al elegir el filtro CNM. Mec A no tiene remesa: sin remesa ni
  // TC; el USD sale de importe_usd tal cual (nulo → "—", sin recalcular).
  const verCnm = filtro === "CNM";
  const cnmQ = useQuery({
    queryKey: ["mecA-cnm", entidadId, periodo],
    enabled: verCnm && !!entidadId && !!periodo,
    queryFn: async (): Promise<ValorizacionCnmVistaRow[]> => {
      const { data, error } = await supabase
        .from("v_valorizaciones_cnm" as never)
        .select("id, entidad_id, actividad_id, periodo, tipo_gasto, cargo, nombre_persona, socio, costo_unitario_usd, cantidad, importe_usd, fecha_inicio, fecha_fin, created_at")
        .eq("entidad_id", entidadId)
        .eq("periodo", periodo!)
        .order("fecha_fin", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ValorizacionCnmVistaRow[];
    },
  });
  // N° de ítem CNM 1..n por fecha_fin (la fecha que decide el trimestre);
  // filas viejas sin fin cuentan como de un solo día (fecha_inicio).
  // FE-B7: soles y TC digitado de cada valorización (de la tabla, por id).
  const cnmTcQ = useCnmSolesTc((cnmQ.data ?? []).map((r) => r.id));
  const cnmRows = useMemo(
    () =>
      numerarPorPartida(
        cnmQ.data ?? EMPTY_CNM,
        () => "CNM",
        (r) => ({ id: r.id, fecha: r.fecha_fin ?? r.fecha_inicio, createdAt: r.created_at ?? null }),
      ),
    [cnmQ.data],
  );
  const cnmActIds = useMemo(
    () => Array.from(new Set(cnmRows.map((r) => r.actividad_id).filter((x): x is string => !!x))),
    [cnmRows],
  );
  const cnmActsQ = useQuery({
    queryKey: ["mecA-cnm-acts", cnmActIds],
    enabled: verCnm && cnmActIds.length > 0,
    queryFn: async (): Promise<ActividadOpt[]> => {
      const { data, error } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion")
        .in("id", cnmActIds);
      if (error) throw error;
      return (data ?? []) as ActividadOpt[];
    },
  });
  const cnmActById = useMemo(() => {
    const m = new Map<string, ActividadOpt>();
    (cnmActsQ.data ?? []).forEach((a) => m.set(a.id, a));
    return m;
  }, [cnmActsQ.data]);
  const tiposCnmListQ = useQuery({
    queryKey: ["mecA-cnm-tipos"],
    enabled: verCnm,
    queryFn: fetchTiposCnmMecA,
  });

  // Esta vista no bloquea el envío técnico: marcar completo siempre.
  const lastCompleteRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (lastCompleteRef.current !== true) {
      lastCompleteRef.current = true;
      onCompleteChange?.(true);
    }
  }, [onCompleteChange]);

  // Sin pendientes financieros bloqueantes (la clasificación es obligatoria al guardar).
  const lastPendRef = useRef<unknown[] | null>(null);
  useEffect(() => {
    if (lastPendRef.current !== EMPTY) {
      lastPendRef.current = EMPTY as unknown[];
      onPendientesChange?.(EMPTY as unknown[]);
    }
  }, [onPendientesChange]);

  // Detalle financiero, UNA partida por archivo: orden y nombres compartidos
  // con Mec B, el ZIP del admin y Dirección (lib/detalle-financiero). Con
  // "Total" no se descarga; el Excel trae el mismo ítem que la pantalla.
  const handleDownload = async () => {
    if (filtro === "TODOS" || !periodo) return;
    setDownloading(true);
    try {
      const itemPorId =
        filtro === "CNM"
          ? new Map(cnmRows.map((r) => [r.id, r.item]))
          : new Map(rows.map((r) => [r.comprobante_id, r.item]));
      const n = await descargarDetalleFinanciero({
        entidadId,
        // Vacío: el módulo toma el nombre de la vista (como antes).
        entidadNombre: String(rows[0]?.entidad ?? ""),
        mecanismo: "A",
        periodo,
        partida: filtro,
        itemPorId,
      });
      if (n === 0) toast.info(`No hay registros ${filtro} para exportar en este trimestre.`);
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar la descarga.");
    } finally {
      setDownloading(false);
    }
  };

  // Informe financiero trimestral (mismo armado que Mec B, sin la hoja de
  // comprobantes en USD: Mec A no tiene diferencial de TC).
  const [generandoInforme, setGenerandoInforme] = useState(false);
  const handleDownloadInforme = async () => {
    if (!periodo) return;
    setGenerandoInforme(true);
    try {
      await descargarInformeFinancieroTrimestral({
        entidadId,
        entidadNombre: String(rows[0]?.entidad ?? ""),
        mecanismo: "A",
        periodo,
      });
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el informe.");
    } finally {
      setGenerandoInforme(false);
    }
  };

  return (
    <div className="space-y-4">
      <ComprobanteFormMecA
        open={formOpen}
        onOpenChange={(o) => {
          setFormOpen(o);
          if (!o) setEditCompId(null);
        }}
        entidadId={entidadId}
        editingId={editCompId}
        periodo={periodo}
        onGuardado={onGuardado}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ["mecA-comps-flat", entidadId] }); qc.invalidateQueries({ queryKey: ["meta-trimestral-cumplimiento"] });
        }}
      />

      <CnmDialogMecA
        open={cnmOpen}
        onOpenChange={(o) => {
          setCnmOpen(o);
          if (!o) setEditCnmId(null);
        }}
        entidadId={entidadId}
        periodo={periodo ?? ""}
        editingId={editCnmId}
        onGuardado={onGuardado}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ["mecA-comps-flat", entidadId] }); qc.invalidateQueries({ queryKey: ["meta-trimestral-cumplimiento"] });
          qc.invalidateQueries({ queryKey: ["mecA-cnm", entidadId] });
          setCnmOpen(false);
          setEditCnmId(null);
        }}
      />

      {/* Meta trimestral: cumplimiento del trimestre por partida (igual que Mec B). */}
      {periodo && <LineaCumplimientoTrimestre entidadId={entidadId} periodo={periodo} />}

      <section className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-sm font-medium">Comprobantes registrados (Mecanismo A)</div>
            <div className="text-xs text-muted-foreground">
              Pago contra entregable de contrato (eliges el contrato y luego el producto) o gasto directo, sin contrato.
            </div>
          </div>
          {!readOnly && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button size="sm" onClick={() => { setEditCompId(null); setFormOpen(true); }}>
                <Plus className="h-4 w-4 mr-1" /> Agregar comprobante
              </Button>
              <Button size="sm" variant="outline" onClick={() => { setEditCnmId(null); setCnmOpen(true); }}>
                <Plus className="h-4 w-4 mr-1" /> Registrar contrapartida no monetaria (CNM)
              </Button>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-border bg-muted/30 flex-wrap">
          <div className="text-xs text-muted-foreground">
            {verCnm
              ? `${cnmRows.length} valorización${cnmRows.length === 1 ? "" : "es"} CNM en el trimestre`
              : `Mostrando ${rowsVistos.length} de ${rows.length} comprobante${rows.length === 1 ? "" : "s"}`}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground mr-1">Fuente</span>
            {(["TODOS", "SECO", "CM", "CNM"] as FiltroFuente[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFiltro(f)}
                className={`text-xs px-2 py-1 rounded-md border ${
                  filtro === f
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {f === "TODOS" ? "Total" : f}
              </button>
            ))}
            {/* Oculto (pedido de Luva): queda el Informe financiero trimestral.
                Las funciones de lib/detalle-financiero se mantienen: las usan
                el informe, el ZIP del admin y Dirección. */}
            {VER_BOTON_DETALLE_FINANCIERO && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-2 h-7"
                onClick={handleDownload}
                disabled={downloading || filtro === "TODOS" || (verCnm ? cnmRows.length === 0 : rowsFuente.length === 0)}
                title={filtro === "TODOS" ? "Elige SECO, CM o CNM para descargar" : undefined}
              >
                <Download className="h-3.5 w-3.5 mr-1" />
                {downloading ? "Generando…" : "Descargar detalle financiero (Excel)"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-2 h-7"
              onClick={handleDownloadInforme}
              disabled={generandoInforme || !periodo}
              title="Un solo Excel con resumen, avance, detalle por partida y consolidado"
            >
              <Download className="h-3.5 w-3.5 mr-1" />
              {generandoInforme ? "Generando…" : "Informe financiero trimestral (Excel)"}
            </Button>
          </div>
        </div>

        {!verCnm && (
          <FiltrosHistorial
            busqueda={busqueda}
            onBusqueda={setBusqueda}
            clase={filtroClase}
            onClase={setFiltroClase}
            clases={opcionesClase}
            activos={filtrosActivos}
            onLimpiar={limpiarFiltros}
          />
        )}
        {verCnm ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-right">Ítem</TableHead>
                <TableHead>Periodo</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Actividad</TableHead>
                <TableHead>Tipo de gasto</TableHead>
                <TableHead>Socio</TableHead>
                <TableHead>Cargo</TableHead>
                <TableHead>Nombre</TableHead>
                {/* FE-B7: soles y TC digitado; sin ellos, leyenda de registro previo. */}
                <TableHead className="text-right">C.U. S/</TableHead>
                <TableHead className="text-right">TC</TableHead>
                <TableHead className="text-right">C.U. USD</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead className="text-right">Importe USD</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cnmQ.isLoading && (
                <TableRow>
                  <TableCell colSpan={14} className="text-center text-sm text-muted-foreground py-8">
                    Cargando valorizaciones…
                  </TableCell>
                </TableRow>
              )}
              {cnmQ.isError && (
                <TableRow>
                  <TableCell colSpan={14} className="text-center text-sm text-destructive py-8">
                    No se pudieron cargar las valorizaciones CNM.
                  </TableCell>
                </TableRow>
              )}
              {!cnmQ.isLoading && !cnmQ.isError && cnmRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={14} className="text-center text-sm text-muted-foreground py-8">
                    <Inbox className="h-5 w-5 inline-block mr-1 opacity-50" />
                    Sin valorizaciones CNM en este trimestre.
                  </TableCell>
                </TableRow>
              )}
              {cnmRows.map((r) => {
                const a = r.actividad_id ? cnmActById.get(r.actividad_id) : null;
                const tipo = (tiposCnmListQ.data ?? []).find((t) => t.codigo === r.tipo_gasto)?.etiqueta
                  ?? r.tipo_gasto ?? "—";
                return (
                  <TableRow key={r.id}>
                    <TableCell className="w-12 text-right text-xs tabular-nums">{r.item ?? "—"}</TableCell>
                    <TableCell className="text-xs whitespace-nowrap">{r.periodo ?? "—"}</TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {formatRangoFechaCorta(r.fecha_inicio, r.fecha_fin)}
                    </TableCell>
                    <TableCell className="text-xs max-w-[200px]">
                      {a ? (
                        <div className="truncate" title={`${a.codigo} · ${a.descripcion}`}>
                          <span className="font-mono">{a.codigo}</span>{" "}
                          <span className="text-muted-foreground">· {a.descripcion}</span>
                        </div>
                      ) : "—"}
                    </TableCell>
                    <TableCell className="text-xs">{tipo}</TableCell>
                    <TableCell className="text-xs">{textoONull(r.socio ?? "") ?? "—"}</TableCell>
                    <TableCell className="text-xs">{textoONull(r.cargo ?? "") ?? "—"}</TableCell>
                    <TableCell className="text-xs">{textoONull(r.nombre_persona ?? "") ?? "—"}</TableCell>
                    {(() => {
                      const st = cnmTcQ.data?.get(r.id);
                      const previo = cnmTcQ.isSuccess && esPrevioAlCambio(st?.soles, st?.tc);
                      return previo ? (
                        <TableCell colSpan={2} className="text-xs italic text-muted-foreground">{LEYENDA_PREVIO_CAMBIO}</TableCell>
                      ) : (
                        <>
                          <TableCell className="text-right text-xs tabular-nums">{st?.soles != null ? Number(st.soles).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{st?.tc != null ? Number(st.tc).toFixed(4) : "—"}</TableCell>
                        </>
                      );
                    })()}
                    <TableCell className="text-right text-xs tabular-nums">{fmtUSD(r.costo_unitario_usd)}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {r.cantidad != null ? Number(r.cantidad) : "—"}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{fmtUSD(r.importe_usd)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 justify-end">
                        {/* Misma condición que "Agregar comprobante". */}
                        {!readOnly && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2"
                            aria-label="Editar"
                            title="Editar"
                            onClick={() => { setEditCnmId(r.id); setCnmOpen(true); }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {!readOnly && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-destructive hover:text-destructive"
                            aria-label="Eliminar"
                            title="Eliminar"
                            disabled={borrandoId === r.id}
                            onClick={() => eliminarCnm(r.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12 text-right">Ítem</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Doc.</TableHead>
              <TableHead>Fuente</TableHead>
              <TableHead>N°</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>Concepto</TableHead>
              <TableHead>Actividad</TableHead>
              <TableHead>Tipo de gasto</TableHead>
              <TableHead className="text-right">Gasto S/</TableHead>
              <TableHead className="text-right">IGV S/</TableHead>
              <TableHead className="text-right">Total S/</TableHead>
              <TableHead className="text-right">Gasto USD</TableHead>
              <TableHead>Clasif.</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {compsQ.isLoading && (
              <TableRow>
                <TableCell colSpan={15} className="text-center text-sm text-muted-foreground py-8">
                  Cargando comprobantes…
                </TableCell>
              </TableRow>
            )}
            {!compsQ.isLoading && rowsVistos.length === 0 && (
              <TableRow>
                <TableCell colSpan={15} className="text-center text-sm text-muted-foreground py-8">
                  <Inbox className="h-5 w-5 inline-block mr-1 opacity-50" />
                  {rows.length === 0
                    ? "Sin comprobantes registrados todavía."
                    : busqueda.trim() || filtroClase
                      ? "Sin comprobantes que coincidan con los filtros."
                      : "Sin comprobantes para esta fuente."}
                </TableCell>
              </TableRow>
            )}
            {rowsVistos.map((r) => {
              const clasifOk = !!r.actividad && !!r.tipo_gasto;
              return (
                <TableRow key={r.comprobante_id}>
                  <TableCell className="w-12 text-right text-xs tabular-nums">{r.item ?? "—"}</TableCell>
                  <TableCell className="text-xs whitespace-nowrap">{formatFechaCorta(r.fecha)}</TableCell>
                  <TableCell className="text-xs">{etiquetaClaseDoc(r.clase_doc, clasesPorCodigo)}</TableCell>
                  <TableCell className="text-xs">
                    {r.fuente ? (
                      <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${FUENTE_BADGE_CLS[r.fuente]}`}>
                        {FUENTE_LABEL[r.fuente]}
                      </span>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="text-xs font-mono">
                    {r.num_doc ?? "—"}
                    <EtiquetasHistorial etiquetas={etiquetas.porId.get(r.comprobante_id)} />
                  </TableCell>
                  <TableCell className="text-xs max-w-[180px] truncate" title={r.proveedor ?? ""}>
                    {r.proveedor ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs max-w-[200px] truncate" title={r.glosa ?? ""}>
                    {r.glosa ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs max-w-[160px]">
                    {r.actividad ? (
                      <div className="truncate" title={`${r.actividad} · ${r.actividad_desc ?? ""}`}>
                        <span className="font-mono">{r.actividad}</span>
                        {r.actividad_desc && (
                          <span className="text-muted-foreground"> · {r.actividad_desc}</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-amber-700 italic">Sin clasificar</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{r.tipo_gasto ?? "—"}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtPEN(r.gasto_neto_soles)}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtPEN(r.igv_soles)}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtPEN(r.total_documento_soles)}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtUSD(r.gasto_usd)}</TableCell>
                  <TableCell className="text-xs">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        clasifOk
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {clasifOk ? "OK" : "Pendiente"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1 justify-end">
                      {r.url_documento ? (
                        <a
                          href={r.url_documento}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center text-primary hover:underline"
                          title="Ver sustento"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-muted-foreground text-[10px]">—</span>
                      )}
                      {/* Misma condición que "Agregar comprobante". */}
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          aria-label="Editar"
                          title="Editar"
                          onClick={() => { setEditCompId(r.comprobante_id); setFormOpen(true); }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-destructive hover:text-destructive"
                          aria-label="Eliminar"
                          title="Eliminar"
                          disabled={borrandoId === r.comprobante_id}
                          onClick={() => eliminarComprobante(r.comprobante_id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        )}
      </section>
    </div>
  );
}

// ─── Dialog de valorización CNM (Mec A) ──────────────────────────────────
// CLON del CNM de Mec B SIN selector de remesa: Mec A no tiene desembolso
// (desembolso_id = null). Mec A valoriza en USD: costo unitario USD × cantidad
// → importe_usd. Soles es opcional: si se llena, se envía costo_unitario_soles;
// importe_soles nunca se envía (lo calcula la BD).
function CnmDialogMecA({
  open,
  onOpenChange,
  entidadId,
  periodo,
  onSaved,
  editingId = null,
  onGuardado,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  entidadId: string;
  periodo: string;
  onSaved: () => void;
  // Id de la valorización a editar: precarga y guarda con UPDATE.
  editingId?: string | null;
  // La BD guardó la valorización en otro trimestre: la pantalla cambia a ese.
  onGuardado?: (periodo: string) => void;
}) {
  const [actividadId, setActividadId] = useState<string>("");
  const [fechaInicio, setFechaInicio] = useState<string>("");
  const [fechaFin, setFechaFin] = useState<string>("");
  // Fecha fin obligatoria: al elegir el inicio se precarga con el mismo día
  // (editable) mientras siga vacía o igual al inicio anterior.
  const onPickFechaInicio = (v: string) => {
    setFechaFin((fin) => (!fin || fin === fechaInicio ? v : fin));
    setFechaInicio(v);
  };
  // Nota de regularización: obligatoria si el trimestre de fecha_fin está
  // cerrado (la BD evalúa la nota CNM con fecha_fin; ≥ 10 caracteres).
  const [notaRegularizacion, setNotaRegularizacion] = useState<string>("");
  const requiereNota = useTrimestreCerrado(entidadId, periodoDesdeFecha(fechaFin));
  const [tipoGasto, setTipoGasto] = useState<string>("");
  const [cargo, setCargo] = useState<string>("");
  const [nombrePersona, setNombrePersona] = useState<string>("");
  const [descripcion, setDescripcion] = useState<string>("");
  const [socio, setSocio] = useState<string>("");
  const [unidad, setUnidad] = useState<string>("Hora");
  // FE-B4: tipo de cambio digitado (obligatorio). El USD lo deriva la base.
  const [tcRaw, setTcRaw] = useState<string>("");
  const [cuSolesRaw, setCuSolesRaw] = useState<string>("");
  const [cantRaw, setCantRaw] = useState<string>("");
  // Enlace opcional al sustento (valorizaciones_cnm.url_documento). Sin
  // plataforma: el comprobante de Mec A tampoco la pide.
  const [urlSustento, setUrlSustento] = useState<string>("");

  useEffect(() => {
    if (!open) {
      setActividadId(""); setFechaInicio(""); setFechaFin(""); setNotaRegularizacion("");
      setTipoGasto(""); setCargo(""); setNombrePersona(""); setDescripcion(""); setSocio("");
      setUnidad("Hora"); setTcRaw(""); setCuSolesRaw(""); setCantRaw(""); setUrlSustento("");
    }
  }, [open]);

  // === EDICIÓN === fila completa desde valorizaciones_cnm.
  const editQ = useQuery({
    queryKey: ["mecA-cnm-edit", editingId],
    enabled: open && !!editingId,
    gcTime: 0,
    // Sin refetch mientras se edita: la precarga no debe pisar lo tecleado.
    staleTime: Infinity,
    queryFn: async (): Promise<CnmEdit> => {
      const { data, error } = await supabase
        .from("valorizaciones_cnm")
        .select("id, actividad_id, periodo, fecha_inicio, fecha_fin, nota_regularizacion, tipo_gasto, cargo, nombre_persona, descripcion, socio, unidad_medida, costo_unitario_usd, costo_unitario_soles, tipo_cambio, cantidad, url_documento")
        .eq("id", editingId!)
        .single();
      if (error) throw error;
      return data as unknown as CnmEdit;
    },
  });
  const editListo = !editingId || !!editQ.data;
  // Precarga directa (sin onPick*, que limpian los campos dependientes).
  useEffect(() => {
    if (!open || !editQ.data) return;
    const r = editQ.data;
    const str = (n: number | null) => (n == null ? "" : String(n));
    setSocio(r.socio ?? "");
    setActividadId(r.actividad_id ?? "");
    setTipoGasto(r.tipo_gasto ?? "");
    setFechaInicio(r.fecha_inicio ?? "");
    // Filas viejas sin fin: la BD las trata como de un solo día.
    setFechaFin(r.fecha_fin ?? r.fecha_inicio ?? "");
    setNotaRegularizacion(r.nota_regularizacion ?? "");
    setCargo(r.cargo ?? "");
    setNombrePersona(r.nombre_persona ?? "");
    setDescripcion(r.descripcion ?? "");
    setUnidad(r.unidad_medida ?? "Hora");
    setTcRaw(str((r as { tipo_cambio?: number | null }).tipo_cambio ?? null));
    setCuSolesRaw(str(r.costo_unitario_soles));
    setCantRaw(str(r.cantidad));
    setUrlSustento(r.url_documento ?? "");
  }, [open, editQ.data]);

  // SOCIOS-F1: socios CNM de la entidad desde v_socios_entidad (misma fuente
  // que el comprobante). El valor va tal cual viene de la vista.
  const { opciones: socioOpciones, isLoading: sociosLoading } = useSociosEntidad(
    entidadId,
    "CNM",
    open,
  );

  // Catálogo de tipo de gasto POR MECANISMO (el mismo que usa el form de
  // comprobante Mec A): tipo_gasto_catalogo filtrado por mecanismo='A'.
  // Antes leía `tipos_gasto` con aplica_cnm=true, que no tiene columna
  // mecanismo y traía las 6 categorías de Mec B. El CNM de Mec B también lee
  // tipo_gasto_catalogo, con mecanismo='B'.
  const tiposCnmQ = useQuery({
    queryKey: ["mecA-cnm-tipos"],
    enabled: open,
    queryFn: fetchTiposCnmMecA,
  });

  // FE-LOTE1-MECA: socio → actividades del socio en CNM con saldo → tipos de
  // ese socio en esa actividad, con su saldo (como la reasignación).
  const lineas = useLineasCaptura(entidadId, "CNM", socio, actividadId, open);
  // REAS-F3b-6: se ofrecen solo las líneas con presupuesto o movimiento.
  const tiposConLinea = useMemo(
    () =>
      lineas.ofrecibles
        ? (tiposCnmQ.data ?? []).filter((t) => lineas.ofrecibles!.has(t.codigo))
        : [],
    [tiposCnmQ.data, lineas.ofrecibles],
  );
  const tiposSinPpto = useMemo(
    () => (tiposCnmQ.data ?? []).filter((t) => lineas.sinPresupuesto.has(t.codigo)),
    [tiposCnmQ.data, lineas.sinPresupuesto],
  );
  const sinLinea = !!lineas.codigos && tiposConLinea.length === 0 && tiposSinPpto.length === 0;
  // REAS-F3e: lo elegido se precarga en la reasignación como destino.
  const destinoCnm = { fuente: "CNM", socio, actividad: actividadId, tipo: tipoGasto };

  // Campos dependientes: socio → actividad → tipo. Cambiar el socio limpia
  // la actividad y el tipo.
  const onPickSocio = (s: string) => {
    if (s === socio) return;
    setSocio(s);
    setActividadId("");
    setTipoGasto("");
  };
  const onPickActividad = (id: string) => {
    if (id === actividadId) return;
    setActividadId(id);
    setTipoGasto("");
  };

  const cant = Number(cantRaw) || 0;
  // FE-B4 (P78): costo unitario S/, cantidad y TC obligatorios; la base deriva
  // el USD (costo_unitario_usd e importe_usd). Acá solo la vista previa:
  // S/ × cantidad ÷ TC, redondeada a 2 decimales.
  const cuSoles = cuSolesRaw.trim() === "" ? null : Number(cuSolesRaw);
  const tc = tcRaw.trim() === "" ? null : Number(tcRaw);
  const importeUsd =
    cuSoles != null && cuSoles > 0 && tc != null && tc > 0 ? Math.round(((cuSoles * cant) / tc) * 100) / 100 : 0;

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!socio) throw new Error("Selecciona el socio que aporta");
      if (!actividadId) throw new Error("Selecciona la actividad");
      if (!tipoGasto) throw new Error("Selecciona el tipo de recurso");
      if (lineas.sinPresupuesto.has(tipoGasto)) {
        throw new Error("Sin presupuesto: primero reasigna");
      }
      if (lineas.codigos && !lineas.codigos.has(tipoGasto)) {
        throw new Error("No existe la línea: primero reasigna");
      }
      if (!editListo) throw new Error("Cargando la valorización…");
      if (!periodo) throw new Error("No hay periodo activo para registrar la valorización");
      if (!fechaInicio) throw new Error(CNM_MSG_FECHA);
      if (!fechaFin) throw new Error(CNM_MSG_FECHA_FIN);
      if (fechaFin < fechaInicio) throw new Error(CNM_MSG_FIN_ANTES_INICIO);
      const nota = requiereNota ? notaRegularizacionValida(notaRegularizacion) : null;
      if (requiereNota && !nota) throw new Error(CNM_MSG_REGULARIZACION);
      const nombre = nombrePersonaValido(nombrePersona);
      if (!nombre) throw new Error(CNM_MSG_NOMBRE);
      if (cuSoles == null || !(cuSoles > 0) || !(cant > 0) || tc == null || !(tc > 0)) {
        throw new Error(CNM_MSG_SOLES_TC);
      }
      const payload: ValorizacionCnmInsert = {
        entidad_id: entidadId,
        actividad_id: actividadId,
        // Alta: el periodo del selector; edición: el de la fila. La BD lo
        // mueve al trimestre de fecha_fin si ese está abierto.
        periodo: editQ.data?.periodo ?? periodo,
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        nota_regularizacion: nota,
        // Se persiste el CÓDIGO del catálogo Mec A (honorarios /
        // viajes_viaticos / servicios_terceros / materiales), igual que el
        // form de comprobante Mec A. El CNM de Mec B guarda el código de su
        // propio catálogo: son catálogos por mecanismo, no un enum único.
        tipo_gasto: tipoGasto,
        cargo: textoONull(cargo),
        nombre_persona: nombre,
        descripcion: textoONull(descripcion),
        socio,
        unidad_medida: unidad,
        cantidad: cant,
        // FE-B4: soles + TC; el USD lo calcula el trigger. NO enviar
        // importe_soles: es columna GENERADA.
        costo_unitario_soles: cuSoles,
        tipo_cambio: tc,
        // Mec A no tiene remesa: la columna es nullable en BD.
        desembolso_id: null,
        url_documento: textoONull(urlSustento),
      };
      // `as never`: types.ts va por detrás del esquema (ver lib/cnm-tipos.ts,
      // retirar al regenerar types.ts).
      if (editingId) {
        // Edición: el S/ vacío se guarda como null (borra el anterior);
        // desembolso_id no se toca. Una UPDATE que la RLS filtra vuelve con
        // 0 filas y sin error.
        const upd: Partial<ValorizacionCnmInsert> = { ...payload };
        delete upd.desembolso_id;
        const { data, error } = await supabase
          .from("valorizaciones_cnm")
          .update(upd as never)
          .eq("id", editingId)
          .select("id, periodo");
        if (error) throw error;
        if ((data ?? []).length === 0) {
          throw new Error("No se pudo guardar: no tienes permiso sobre este registro.");
        }
        return (data![0] as { periodo: string | null }).periodo;
      }
      const { data, error } = await supabase
        .from("valorizaciones_cnm")
        .insert(payload as never)
        .select("periodo")
        .single();
      if (error) throw error;
      return (data as { periodo: string | null } | null)?.periodo ?? null;
    },
    onSuccess: (periodoFinal) => {
      avisarPeriodoGuardado(
        periodoFinal,
        periodo,
        editingId ? "Valorización CNM actualizada" : "Valorización CNM registrada",
        onGuardado,
      );
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editingId ? "Editar" : "Registrar"} valorización CNM (Mecanismo A)
          </DialogTitle>
        </DialogHeader>

        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
          Contrapartida No Monetaria. Valorización en USD (cantidad × costo unitario USD). No
          requiere documento y, a diferencia de Mec B, no se referencia contra una remesa.
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* FE-LOTE1-MECA: Socio → Actividad → Tipo. Hasta elegir el socio,
              actividad y tipo quedan deshabilitados. */}
          <div className="md:col-span-2">
            <label className="text-xs font-medium mb-1 block">Socio que aporta *</label>
            <select
              value={socio}
              onChange={(e) => onPickSocio(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">
                {sociosLoading
                  ? "Cargando…"
                  : socioOpciones.length === 0
                    ? "— Sin socios disponibles —"
                    : "— Selecciona —"}
              </option>
              {socioOpciones.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 min-w-0">
            <label className="text-xs font-medium mb-1 block">Actividad *</label>
            <ActividadLineaSelect
              actividades={lineas.actividades ?? []}
              value={actividadId}
              onChange={onPickActividad}
              disabled={!lineas.actividades || lineas.actividades.length === 0}
              placeholder={placeholderActividad({
                fuente: "CNM",
                llevaSocio: true,
                socio,
                isLoading: lineas.isLoading,
                isError: lineas.isError,
                actividades: lineas.actividades,
              })}
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium mb-1 block">Tipo de recurso *</label>
            <select
              value={tipoGasto}
              onChange={(e) => setTipoGasto(e.target.value)}
              disabled={!lineas.ofrecibles || tiposConLinea.length === 0}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">
                {!socio
                  ? "— Elige primero el socio —"
                  : !actividadId
                    ? "— Elige primero la actividad —"
                    : tiposCnmQ.isLoading || lineas.isLoading
                      ? "Cargando…"
                      : tiposConLinea.length === 0
                        ? "— Sin líneas disponibles —"
                        : "— Selecciona —"}
              </option>
              {tiposConLinea.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {etiquetaConSaldo(
                    t.etiqueta,
                    lineas.saldoPorCodigo.get(t.codigo),
                    lineas.disponiblePorCodigo.get(t.codigo),
                  )}
                </option>
              ))}
            </select>
            <SobregiroAviso className="mt-1" saldo={lineas.saldoPorCodigo.get(tipoGasto)} />
            <SinPresupuestoAviso className="mt-1" tipos={tiposSinPpto} destino={destinoCnm} />
            {sinLinea && <SinLineaAviso className="mt-1" destino={destinoCnm} />}
            {/* Siempre visible, debajo de actividad y tipo. */}
            <ReasignarEnlace className="mt-1" destino={destinoCnm} />
          </div>

          <div>
            <label className="text-xs font-medium mb-1 block">Fecha inicio *</label>
            <Input type="date" value={fechaInicio} max={hoyLima()} onChange={(e) => onPickFechaInicio(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Fecha fin *</label>
            <Input
              type="date"
              value={fechaFin}
              min={fechaInicio || undefined}
              max={hoyLima()}
              onChange={(e) => setFechaFin(e.target.value)}
            />
          </div>
          {requiereNota && (
            <div className="md:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium">Nota de regularización *</label>
                <span className="text-[10px] text-muted-foreground">
                  {NOTA_TRIMESTRE_CERRADO_HINT} (según la fecha fin)
                </span>
              </div>
              <Textarea
                value={notaRegularizacion}
                onChange={(e) => setNotaRegularizacion(e.target.value)}
                rows={2}
                placeholder={`${NOTA_TRIMESTRE_CERRADO_PLACEHOLDER} (mínimo 10 caracteres)`}
              />
            </div>
          )}

          <div>
            <label className="text-xs font-medium mb-1 block">Cargo</label>
            <Input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Cargo del personal que ejecutó" />
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Nombre de la persona *</label>
            <Input value={nombrePersona} onChange={(e) => setNombrePersona(e.target.value)} placeholder="Nombre de quien ejecutó" />
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Unidad de medida</label>
            <select
              value={unidad}
              onChange={(e) => setUnidad(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {UNIDAD_MEDIDA_CNM_OPTIONS.map((u) => (
                <option key={u.value} value={u.value}>{u.label}</option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="text-xs font-medium mb-1 block">
              Detalle del gasto (ej. motivo, tipo específico: viaje, etc.)
            </label>
            <Textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={2} />
          </div>

          <div>
            <label className="text-xs font-medium mb-1 block">Costo unitario S/ *</label>
            <Input type="number" step="0.01" min="0" value={cuSolesRaw} onChange={(e) => setCuSolesRaw(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Cantidad *</label>
            <Input type="number" step="0.01" min="0" value={cantRaw} onChange={(e) => setCantRaw(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Tipo de cambio *</label>
            <Input type="number" step="0.0001" min="0" value={tcRaw} onChange={(e) => setTcRaw(e.target.value)} />
            <p className="mt-1 text-[11px] text-muted-foreground">{notaTipoCambio("A")}</p>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium mb-1 block">
              Enlace al sustento (archivo o carpeta, opcional)
            </label>
            <Input value={urlSustento} onChange={(e) => setUrlSustento(e.target.value)} placeholder="https://drive.google.com/..." />
          </div>
        </div>

        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Importe USD (vista previa: S/ × cantidad ÷ TC; lo calcula la base)</div>
          <div className="font-medium tabular-nums">USD {fmtUSD(importeUsd)}</div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={saveMut.isPending || !editListo} onClick={() => saveMut.mutate()}>
            {saveMut.isPending ? "Guardando…" : !editListo ? "Cargando…" : "Guardar valorización"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}