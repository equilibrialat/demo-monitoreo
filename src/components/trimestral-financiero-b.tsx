import { useCnmSolesTc } from "@/lib/cnm-tc";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, ExternalLink, Inbox, AlertTriangle, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  ClasificacionCascade,
  emptyCascade,
  isCascadeComplete,
  clasificacionMecB,
  CLASIFICACION_OPTIONS_MEC_B,
  type CascadeValue,
} from "@/components/clasificacion-cascade";
import { etiquetaClaseDoc, useClaseDocumento } from "@/lib/clase-documento";
import {
  calcularEtiquetas,
  coincideBusqueda,
  type FilaHistorial,
} from "@/lib/comprobantes-historial";
import { EtiquetasHistorial, FiltrosHistorial } from "@/components/historial-comprobantes-ui";
import { cn } from "@/lib/utils";
import {
  etiquetaConSaldo,
  useLineasCaptura,
  useSociosEntidad,
} from "@/lib/use-socios-entidad";
import { formatoEtiquetaTipo } from "@/lib/tipo-gasto-etiqueta";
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
  NOTA_TRIMESTRE_CERRADO_FALTA,
  NOTA_TRIMESTRE_CERRADO_HINT,
  NOTA_TRIMESTRE_CERRADO_PLACEHOLDER,
  useTrimestreCerrado,
} from "@/lib/trimestre-cerrado";

// Botón "Descargar detalle financiero (Excel)" del trimestral: oculto.
const VER_BOTON_DETALLE_FINANCIERO = false;

// ─── Constantes de programa ───────────────────────────────────────────────
// Tasa IGV configurable en el front (decisión del programa).
const IGV_RATE = 0.18;
// Tasa reducida (p. ej. régimen especial). Solo alimenta el prefill; no se persiste.
const IGV_RATE_REDUCIDO = 0.105;

// Enum tipo_gasto_categoria — 6 tipos Mec B.
const TIPO_GASTO_OPTIONS: { value: string; label: string }[] = [
  { value: "remuneracion_equipo", label: "Remuneración del equipo" },
  { value: "servicios_consultoria", label: "Servicios de consultoría" },
  { value: "servicios_terceros", label: "Servicios de terceros" },
  { value: "gastos_gestion", label: "Gastos de gestión" },
  { value: "bienes_consumo", label: "Bienes de consumo" },
  { value: "equipos", label: "Equipos" },
];
const TIPO_GASTO_LABELS: Record<string, string> = Object.fromEntries(
  TIPO_GASTO_OPTIONS.map((o) => [o.value, o.label]),
);

// Clases cuyo sustento suele ser un conjunto de documentos (rendición,
// declaración jurada, gasto bancario): solo cambia la ayuda del enlace.
const CLASES_SUSTENTO_CARPETA = new Set(["REN", "D/J", "GB"]);

// Etiqueta de la fuente heredada del producto de contrato (solo lectura).
const FUENTE_LABEL_HEREDADA: Record<"SECO" | "CM" | "CNM", string> = {
  SECO: "SECO",
  CM: "Contrapartida monetaria (CM)",
  CNM: "Contrapartida no monetaria (CNM)",
};

const FUENTE_OPTIONS = [
  { value: "SECO", label: "Cofinanciamiento SECO" },
  { value: "CM", label: "Contrapartida Monetaria" },
];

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

type SocioOpt = { nombre: string };

// Join de comprobantes a su entidad (comprobantes no tiene entidad_id): los
// CM se filtran por la entidad que se está viendo, no por la RLS. `!inner`
// deja fuera los que no tienen actividad (el formulario la exige).
const CM_DE_ENTIDAD = "actividades!inner(productos!inner(resultados!inner(entidad_id)))";
const CM_ENTIDAD_COL = "actividades.productos.resultados.entidad_id";

// Referencia estable para "sin pendientes" — evita disparar re-renders
// del padre por identidad nueva de array vacío.
const EMPTY_PENDIENTES: readonly unknown[] = Object.freeze([]);

type FiltroFuente = "TODOS" | "SECO" | "CM" | "CNM";
// Valor del filtro de remesa para los comprobantes sin remesa (CM).
const SIN_REMESA = "__sin_remesa__";

// Lecturas grandes. PostgREST devuelve como máximo 1000 filas por consulta y
// un filtro `.in()` viaja en la URL: con cientos de ids la URL supera el
// límite del servidor y la consulta falla (caso de una entidad, 722 comprobantes
// importados de una vez: la lista SECO quedaba vacía). Se lee paginado y las
// listas de ids se parten en lotes.
const PAGINA_FILAS = 1000;
const LOTE_IDS = 150;

type Lectura = PromiseLike<{ data: unknown; error: unknown }>;

async function leerPaginado<T>(armar: (desde: number, hasta: number) => Lectura): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; ; desde += PAGINA_FILAS) {
    const { data, error } = await armar(desde, desde + PAGINA_FILAS - 1);
    if (error) throw error;
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PAGINA_FILAS) return out;
  }
}

async function leerEnLotes<T>(ids: string[], armar: (lote: string[]) => Lectura): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += LOTE_IDS) {
    const { data, error } = await armar(ids.slice(i, i + LOTE_IDS));
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

// ─── Formato ──────────────────────────────────────────────────────────────
function fmtPEN(n: number | null | undefined) {
  if (n == null || Number.isNaN(Number(n))) return "S/ 0.00";
  return "S/ " + new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}
function fmtUSD(n: number | null | undefined) {
  if (n == null || Number.isNaN(Number(n))) return "USD 0.00";
  return "USD " + new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}
function fmtTC(n: number | null | undefined) {
  if (n == null) return "—";
  return Number(n).toFixed(4);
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

// ─── Tipos ────────────────────────────────────────────────────────────────
type Remesa = {
  id: string;
  num_remesa: string;
  fecha: string | null;
  periodo: string | null;
  tipo_cambio: number | null;
  monto_soles: number | null;
};

type ActividadOpt = { id: string; codigo: string; descripcion: string };

type ComprobanteRow = {
  id: string;
  fecha: string | null;
  // Trimestre guardado: al editar se reenvía tal cual (no el del selector).
  periodo: string | null;
  clase_doc: string | null;
  num_doc: string | null;
  ruc: string | null;
  proveedor: string | null;
  concepto: string | null;
  socio: string | null;
  moneda: "PEN" | "USD";
  valor_venta_soles: number | null;
  igv_soles: number | null;
  importe_soles: number | null;
  exonerado_igv: boolean | null;
  motivo_exoneracion: string | null;
  url_documento: string | null;
  plataforma_doc: string | null;
  tipo_gasto: string | null;
  actividad_id: string | null;
  fuente: "SECO" | "CM" | "CNM" | null;
  tipo_cambio: number | null;
  importe_usd: number | null;
  clasificacion: string | null;
  contrato_producto_id: string | null;
  // Fecha y hora de registro: ordena las partes de un pago partido.
  created_at: string | null;
};

type ImputacionRow = {
  id: string;
  comprobante_id: string;
  desembolso_id: string;
  importe_soles_aplicado: number;
  tc_remesa: number | null;
  tc_pago: number | null;
  importe_usd: number | null;
};

// Fila de v_valorizaciones_cnm: tipo manual en lib/cnm-tipos.ts (retirar al
// regenerar types.ts).
type ValorizacionCnmRow = ValorizacionCnmVistaRow;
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
  plataforma_doc: string | null;
};

type TipoGastoCnmOpt = { codigo: string; etiqueta: string; orden: number | null };

// ─── Componente principal ────────────────────────────────────────────────
export function TrimestralFinancieroB({
  entidadId, entidadNombre, periodo, readOnly, onCompleteChange, onPendientesChange, onGuardado,
}: {
  entidadId: string;
  entidadNombre: string;
  periodo: string;
  readOnly: boolean;
  onCompleteChange?: (c: boolean) => void;
  onPendientesChange?: (p: unknown[]) => void;
  // La BD puede guardar el registro en el trimestre de su fecha: la pantalla
  // cambia el selector a ese trimestre.
  onGuardado?: (periodo: string) => void;
}) {
  const qc = useQueryClient();

  // FRANJA A — saldo global + avance acumulado entidad
  const saldoQ = useQuery({
    queryKey: ["fin-b-saldo", entidadId],
    queryFn: async () => {
      const { data } = await supabase
        .from("v_saldo_global" as never)
        .select("saldo_global_usd, remesas_usd, liquidado_neto_usd")
        .eq("entidad_id", entidadId)
        .maybeSingle();
      return (data as { saldo_global_usd: number; remesas_usd: number; liquidado_neto_usd: number } | null) ?? null;
    },
  });

  const avanceQ = useQuery({
    queryKey: ["fin-b-avance", entidadId],
    queryFn: async () => {
      const { data } = await supabase
        .from("v_avance_general" as never)
        .select("ppto_actualizado_usd, ejec_acum_usd, pct_ejecucion")
        .eq("entidad_id", entidadId)
        .eq("nivel", "entidad")
        .maybeSingle();
      return (data as { ppto_actualizado_usd: number; ejec_acum_usd: number; pct_ejecucion: number } | null) ?? null;
    },
  });

  // Remesas (desembolsos) de la entidad
  const remesasQ = useQuery({
    queryKey: ["fin-b-remesas", entidadId],
    queryFn: async (): Promise<Remesa[]> => {
      const { data, error } = await supabase
        .from("desembolsos")
        .select("id, num_remesa, fecha, periodo, tipo_cambio, monto_soles")
        .eq("entidad_id", entidadId)
        .order("fecha", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Remesa[];
    },
  });

  // Socios de la entidad (para selectores de CM y CNM).
  const sociosQ = useQuery({
    queryKey: ["fin-b-socios", entidadId],
    queryFn: async (): Promise<SocioOpt[]> => {
      const { data, error } = await supabase
        .from("socios")
        .select("nombre")
        .eq("entidad_id", entidadId)
        .eq("activo", true)
        .order("orden", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as SocioOpt[];
    },
  });

  // Actividades de la entidad (árbol Marco Lógico, plano)
  const actividadesQ = useQuery({
    queryKey: ["fin-b-actividades", entidadId],
    queryFn: async (): Promise<ActividadOpt[]> => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId);
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return [];
      const { data: prods } = await supabase.from("productos").select("id").in("resultado_id", rIds);
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return [];
      const { data } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion")
        .in("producto_id", pIds)
        .order("codigo");
      return (data ?? []) as ActividadOpt[];
    },
  });

  // Imputaciones del trimestre → identifica los comprobantes de la entidad en este periodo
  const desembolsoIds = useMemo(() => (remesasQ.data ?? []).map((r) => r.id), [remesasQ.data]);
  const desembolsoIdsKey = useMemo(() => desembolsoIds.join(","), [desembolsoIds]);
  const imputQ = useQuery({
    queryKey: ["fin-b-imput", desembolsoIdsKey],
    enabled: desembolsoIds.length > 0,
    // Todas las remesas, todos los periodos: paginado para no cortar en 1000.
    queryFn: async (): Promise<ImputacionRow[]> =>
      leerPaginado<ImputacionRow>((desde, hasta) =>
        supabase
          .from("comprobante_imputacion")
          .select("id, comprobante_id, desembolso_id, importe_soles_aplicado, tc_remesa, tc_pago, importe_usd")
          .in("desembolso_id", desembolsoIds)
          .order("id")
          .range(desde, hasta),
      ),
  });

  const comprobanteIds = useMemo(
    () => Array.from(new Set((imputQ.data ?? []).map((i) => i.comprobante_id))),
    [imputQ.data],
  );
  const comprobanteIdsKey = useMemo(() => comprobanteIds.join(","), [comprobanteIds]);

  const compsQ = useQuery({
    queryKey: ["fin-b-comps", comprobanteIdsKey, periodo],
    enabled: comprobanteIds.length > 0,
    // Ids en lotes (la URL no aguanta cientos de ids). El orden final lo pone
    // numerarPorPartida, así que el orden de cada lote no importa.
    queryFn: async (): Promise<ComprobanteRow[]> =>
      leerEnLotes<ComprobanteRow>(comprobanteIds, (lote) =>
        supabase
          .from("comprobantes")
          .select("id, fecha, periodo, clase_doc, num_doc, ruc, proveedor, concepto, socio, moneda, valor_venta_soles, igv_soles, importe_soles, exonerado_igv, motivo_exoneracion, url_documento, plataforma_doc, tipo_gasto, actividad_id, fuente, tipo_cambio, importe_usd, clasificacion, contrato_producto_id, created_at")
          .in("id", lote)
          .eq("periodo", periodo),
      ),
  });

  // Comprobantes de Contrapartida Monetaria (CM) del trimestre — NO tienen
  // imputación a remesa. Se cargan por periodo+fuente y por la entidad que se
  // está viendo (actividad → producto → resultado → entidad), sin depender de
  // la RLS: un perfil que ve varias entidades (CORE, administración, bandejas
  // de revisión) traería los CM de todas.
  const compsCMQ = useQuery({
    queryKey: ["fin-b-comps-cm", entidadId, periodo],
    queryFn: async (): Promise<ComprobanteRow[]> => {
      const { data, error } = await supabase
        .from("comprobantes")
        .select(`id, fecha, periodo, clase_doc, num_doc, ruc, proveedor, concepto, socio, moneda, valor_venta_soles, igv_soles, importe_soles, exonerado_igv, motivo_exoneracion, url_documento, plataforma_doc, tipo_gasto, actividad_id, fuente, tipo_cambio, importe_usd, clasificacion, contrato_producto_id, created_at, ${CM_DE_ENTIDAD}`)
        .eq("periodo", periodo)
        .eq("fuente", "CM")
        .eq(CM_ENTIDAD_COL, entidadId)
        .order("fecha", { ascending: false });
      if (error) throw error;
      return ((data ?? []) as unknown as Array<ComprobanteRow & { actividades?: unknown }>).map(
        ({ actividades: _ent, ...c }) => c,
      );
    },
  });

  // Acumulado CM (control) de la entidad — todos los periodos. Filtrado por
  // la entidad que se está viendo (mismo join que compsCMQ), no por la RLS.
  const cmAcumQ = useQuery({
    queryKey: ["fin-b-cm-acum", entidadId],
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase
        .from("comprobantes")
        .select(`importe_usd, ${CM_DE_ENTIDAD}`)
        .eq("fuente", "CM")
        .eq(CM_ENTIDAD_COL, entidadId);
      if (error) throw error;
      return (data ?? []).reduce(
        (s, r: { importe_usd: number | null }) => s + Number(r.importe_usd ?? 0),
        0,
      );
    },
  });

  // Presupuesto CM (convenio) de la entidad — suma total_ppto_usd en recursos_ppto con fuente='CM'.
  const cmPptoQ = useQuery({
    queryKey: ["fin-b-cm-ppto", entidadId],
    queryFn: async (): Promise<number> => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId);
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return 0;
      const { data: prods } = await supabase.from("productos").select("id").in("resultado_id", rIds);
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return 0;
      const { data: acts } = await supabase.from("actividades").select("id").in("producto_id", pIds);
      const aIds = (acts ?? []).map((a) => a.id);
      if (!aIds.length) return 0;
      const { data, error } = await supabase
        .from("recursos_ppto")
        .select("total_ppto_usd")
        .in("actividad_id", aIds)
        .eq("fuente", "CM");
      if (error) throw error;
      return (data ?? []).reduce((s, r: { total_ppto_usd: number | null }) => s + Number(r.total_ppto_usd ?? 0), 0);
    },
  });

  // CNM — valorizaciones del trimestre/entidad (lectura desde v_valorizaciones_cnm).
  const cnmQ = useQuery({
    queryKey: ["fin-b-cnm", entidadId, periodo],
    queryFn: async (): Promise<ValorizacionCnmRow[]> => {
      const { data, error } = await supabase
        .from("v_valorizaciones_cnm" as never)
        .select("id, entidad_id, actividad_id, periodo, fecha_inicio, fecha_fin, tipo_gasto, cargo, nombre_persona, descripcion, socio, unidad_medida, costo_unitario_soles, costo_unitario_usd, cantidad, importe_soles, desembolso_id, importe_usd, created_at")
        .eq("entidad_id", entidadId)
        .eq("periodo", periodo)
        .order("fecha_fin", { ascending: true });
      if (error) throw error;
      return (data ?? []) as ValorizacionCnmRow[];
    },
  });

  // Tipos de gasto CNM: catálogo POR MECANISMO (tipo_gasto_catalogo, mec B).
  // SOCIOS-F1: ya no la tabla vieja tipos_gasto. Se guarda el CÓDIGO.
  const tiposCnmQ = useQuery({
    queryKey: ["fin-b-tipos-cnm"],
    queryFn: async (): Promise<TipoGastoCnmOpt[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", "B")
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

  const imputByComp = useMemo(() => {
    const m = new Map<string, ImputacionRow>();
    (imputQ.data ?? []).forEach((i) => m.set(i.comprobante_id, i));
    return m;
  }, [imputQ.data]);

  const remesaById = useMemo(() => {
    const m = new Map<string, Remesa>();
    (remesasQ.data ?? []).forEach((r) => m.set(r.id, r));
    return m;
  }, [remesasQ.data]);

  const actById = useMemo(() => {
    const m = new Map<string, ActividadOpt>();
    (actividadesQ.data ?? []).forEach((a) => m.set(a.id, a));
    return m;
  }, [actividadesQ.data]);

  const comprobantes = useMemo(() => {
    const seco = compsQ.data ?? [];
    const cm = compsCMQ.data ?? [];
    const map = new Map<string, ComprobanteRow>();
    [...seco, ...cm].forEach((c) => map.set(c.id, c));
    // N° de ítem por partida (SECO 1..n, CM 1..n) sobre todo el trimestre,
    // antes de los filtros; las filas quedan en orden de ítem. Los
    // comprobantes viejos con fuente CNM no se numeran ("—"): el CNM se
    // numera en sus valorizaciones.
    return numerarPorPartida(
      Array.from(map.values()),
      (c) => {
        const f = c.fuente ?? "SECO";
        return f === "CNM" ? null : f;
      },
      (c) => ({ id: c.id, fecha: c.fecha, createdAt: c.created_at }),
    );
  }, [compsQ.data, compsCMQ.data]);

  // Subtotales del trimestre
  const subtotalPEN = useMemo(
    () => comprobantes.reduce((s, c) => s + Number(c.valor_venta_soles ?? 0), 0),
    [comprobantes],
  );
  const subtotalUSD = useMemo(
    () => comprobantes.reduce((s, c) => {
      const imp = imputByComp.get(c.id);
      const usd = imp?.importe_usd ?? c.importe_usd ?? 0;
      return s + Number(usd);
    }, 0),
    [comprobantes, imputByComp],
  );

  // % completado: % de comprobantes con clasificación (tipo_gasto y actividad)
  const pctCompleto = useMemo(() => {
    if (comprobantes.length === 0) return 0;
    const clasif = comprobantes.filter((c) => c.tipo_gasto && c.actividad_id).length;
    return Math.round((clasif / comprobantes.length) * 100);
  }, [comprobantes]);

  // Pantalla de captura no bloquea el envío técnico: siempre marcar completo.
  const lastCompleteRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (lastCompleteRef.current !== true) {
      lastCompleteRef.current = true;
      onCompleteChange?.(true);
    }
  }, [onCompleteChange]);

  // Pendientes financieros = comprobantes del trimestre SIN actividad.
  // Bloquean el ENVÍO del reporte (no el guardado del comprobante).
  const pendientesActividad = useMemo<unknown[]>(() => {
    const sin = comprobantes.filter((c) => !c.actividad_id);
    if (sin.length === 0) return EMPTY_PENDIENTES as unknown[];
    return sin.map((c) => ({
      recursoId: c.id,
      actividadId: "",
      actividadCodigo: c.num_doc ?? c.proveedor ?? "Comprobante",
      fuente: (c.fuente ?? "SECO") as "SECO" | "CM" | "CNM",
      motivo: "Sin actividad asignada",
    }));
  }, [comprobantes]);

  const lastPendientesRef = useRef<unknown[] | null>(null);
  useEffect(() => {
    const prev = lastPendientesRef.current;
    const next = pendientesActividad;
    const sameLen = !!prev && prev.length === next.length;
    const sameIds =
      sameLen &&
      prev!.every(
        (p, i) =>
          (p as { recursoId: string }).recursoId ===
          (next[i] as { recursoId: string }).recursoId,
      );
    if (!sameIds) {
      lastPendientesRef.current = next;
      onPendientesChange?.(next);
    }
  }, [pendientesActividad, onPendientesChange]);

  // Productos de contrato de los comprobantes cargados: solo para nombrar los
  // productos en la etiqueta "Comprobante compartido" (lectura).
  const productoIds = useMemo(
    () => Array.from(new Set(comprobantes.map((c) => c.contrato_producto_id).filter((x): x is string => !!x))).sort(),
    [comprobantes],
  );
  const productosQ = useQuery({
    queryKey: ["fin-b-hist-productos", productoIds.join(",")],
    enabled: productoIds.length > 0,
    queryFn: async (): Promise<Map<string, string>> => {
      const { data: cps, error } = await supabase
        .from("contrato_producto")
        .select("id, contrato_id, num_producto, nombre")
        .in("id", productoIds);
      if (error) throw error;
      const contratoIds = Array.from(new Set((cps ?? []).map((p) => p.contrato_id)));
      const { data: cts } = contratoIds.length
        ? await supabase.from("contrato").select("id, num_contrato").in("id", contratoIds)
        : { data: [] as { id: string; num_contrato: string }[] };
      const numPorContrato = new Map((cts ?? []).map((c) => [c.id, c.num_contrato]));
      return new Map(
        (cps ?? []).map((p) => {
          const contrato = numPorContrato.get(p.contrato_id);
          const base = `${contrato ? `${contrato} · ` : ""}Producto ${p.num_producto}`;
          return [p.id, p.nombre ? `${base} · ${p.nombre}` : base];
        }),
      );
    },
  });

  // Etiquetas de pago partido / comprobante compartido sobre TODO el
  // trimestre cargado (no solo lo filtrado): informativas, no validan.
  const filasHistorial = useMemo(() => {
    const fila = (c: ComprobanteRow): FilaHistorial => {
      const imp = imputByComp.get(c.id);
      const rem = imp ? remesaById.get(imp.desembolso_id) : null;
      return {
        id: c.id,
        numDoc: c.num_doc,
        proveedor: c.proveedor,
        productoKey: c.contrato_producto_id,
        productoLabel: c.contrato_producto_id
          ? productosQ.data?.get(c.contrato_producto_id) ?? "Producto de contrato"
          : null,
        createdAt: c.created_at,
        fecha: c.fecha,
        totalSoles: c.importe_soles,
        totalUsd: imp?.importe_usd ?? c.importe_usd ?? null,
        remesa: c.fuente === "CM" ? null : rem?.num_remesa ?? null,
      };
    };
    return new Map(comprobantes.map((c) => [c.id, fila(c)]));
  }, [comprobantes, imputByComp, remesaById, productosQ.data]);
  const etiquetas = useMemo(
    () => calcularEtiquetas(Array.from(filasHistorial.values())),
    [filasHistorial],
  );

  // Filtros de la tabla (solo visualización): fuente, buscador, clase de
  // documento y remesa. Todo el trimestre ya está cargado (sin paginación en
  // el servidor), así que se filtra en pantalla.
  const [filtroFuente, setFiltroFuente] = useState<FiltroFuente>("TODOS");
  const [busqueda, setBusqueda] = useState("");
  const [filtroClase, setFiltroClase] = useState("");
  const [filtroRemesa, setFiltroRemesa] = useState("");
  const filtrosActivos =
    filtroFuente !== "TODOS" || busqueda.trim() !== "" || filtroClase !== "" || filtroRemesa !== "";
  const limpiarFiltros = () => {
    setFiltroFuente("TODOS");
    setBusqueda("");
    setFiltroClase("");
    setFiltroRemesa("");
  };
  // Orden estricto por ítem (ya no se juntan las partes de un pago partido:
  // las etiquetas de cada fila siguen diciéndolo).
  const comprobantesVistos = useMemo(() => {
    return comprobantes.filter((c) => {
      if (filtroFuente !== "TODOS" && (c.fuente ?? "SECO") !== filtroFuente) return false;
      if (!coincideBusqueda(busqueda, c.num_doc, c.proveedor)) return false;
      if (filtroClase && (c.clase_doc ?? "") !== filtroClase) return false;
      if (filtroRemesa) {
        const desembolso = c.fuente === "CM" ? null : imputByComp.get(c.id)?.desembolso_id ?? null;
        if (filtroRemesa === SIN_REMESA ? desembolso !== null : desembolso !== filtroRemesa) return false;
      }
      return true;
    });
  }, [comprobantes, filtroFuente, busqueda, filtroClase, filtroRemesa, imputByComp]);

  // ─── Métricas CM de control ────────────────────────────────────────────
  const pptoCM = cmPptoQ.data ?? 0;
  const ejecutadoCM = cmAcumQ.data ?? 0;
  const porRendirCM = Math.max(pptoCM - ejecutadoCM, 0);
  const pctEjecCM = pptoCM > 0 ? (ejecutadoCM / pptoCM) * 100 : 0;

  // CNM registrado en el trimestre (USD).
  // N° de ítem CNM 1..n por fecha_fin (la fecha que decide el trimestre);
  // filas viejas sin fin cuentan como de un solo día (fecha_inicio). El
  // filtro de socio no lo cambia.
  // FE-B7: soles y TC digitado de cada valorización (de la tabla, por id).
  const cnmTcQ = useCnmSolesTc((cnmQ.data ?? []).map((r) => r.id));
  const cnmRows = useMemo(
    () =>
      numerarPorPartida(
        cnmQ.data ?? [],
        () => "CNM",
        (r) => ({ id: r.id, fecha: r.fecha_fin ?? r.fecha_inicio, createdAt: r.created_at ?? null }),
      ),
    [cnmQ.data],
  );
  const cnmTotalUSD = useMemo(
    () => cnmRows.reduce((s, r) => s + Number(r.importe_usd ?? 0), 0),
    [cnmRows],
  );
  const [socioCnmFiltro, setSocioCnmFiltro] = useState<string>("TODOS");
  const cnmRowsVistos = useMemo(
    () => cnmRows.filter((r) => socioCnmFiltro === "TODOS" ? true : (r.socio ?? "") === socioCnmFiltro),
    [cnmRows, socioCnmFiltro],
  );

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ComprobanteRow | null>(null);
  // Etiqueta de la clase de documento en el listado (catálogo clase_documento).
  const clasesDoc = useClaseDocumento();
  // Opciones del filtro de clase: el catálogo de captura (como el formulario)
  // más las clases guardadas en el trimestre que no estén en él.
  const opcionesClase = useMemo(() => {
    const ops = clasesDoc.captura.map((c) => ({ value: c.codigo, label: c.etiqueta }));
    const vistas = new Set(ops.map((o) => o.value));
    comprobantes.forEach((c) => {
      if (c.clase_doc && !vistas.has(c.clase_doc)) {
        vistas.add(c.clase_doc);
        ops.push({ value: c.clase_doc, label: etiquetaClaseDoc(c.clase_doc, clasesDoc.porCodigo) });
      }
    });
    return ops;
  }, [clasesDoc.captura, clasesDoc.porCodigo, comprobantes]);
  const opcionesRemesa = useMemo(() => {
    const ops = (remesasQ.data ?? []).map((r) => ({ value: r.id, label: r.num_remesa }));
    if (comprobantes.some((c) => c.fuente === "CM" || !imputByComp.get(c.id))) {
      ops.push({ value: SIN_REMESA, label: "Sin remesa (CM)" });
    }
    return ops;
  }, [remesasQ.data, comprobantes, imputByComp]);

  const openNew = () => { setEditing(null); setDialogOpen(true); };
  const openEdit = (c: ComprobanteRow) => { setEditing(c); setDialogOpen(true); };

  const [cnmDialogOpen, setCnmDialogOpen] = useState(false);
  // Valorización CNM en edición (null = alta).
  const [editCnmId, setEditCnmId] = useState<string | null>(null);

  const reload = () => {
    qc.invalidateQueries({ queryKey: ["fin-b-imput"] });
    qc.invalidateQueries({ queryKey: ["fin-b-comps"] });
    qc.invalidateQueries({ queryKey: ["fin-b-comps-cm"] });
    qc.invalidateQueries({ queryKey: ["fin-b-saldo"] });
    qc.invalidateQueries({ queryKey: ["fin-b-avance"] });
    qc.invalidateQueries({ queryKey: ["fin-b-cm-ppto"] });
    qc.invalidateQueries({ queryKey: ["fin-b-cnm"] });
    qc.invalidateQueries({ queryKey: ["meta-trimestral-cumplimiento"] });
  };

  // Fila que se está borrando (deshabilita su botón mientras tanto).
  const [borrandoId, setBorrandoId] = useState<string | null>(null);

  // Borrar un comprobante: la imputación SECO cae en cascada en BD.
  // Tras borrar, las mismas queries que el alta (reload).
  const eliminarComprobante = async (id: string) => {
    if (!confirm("¿Eliminar este comprobante? No se puede deshacer.")) return;
    setBorrandoId(id);
    const res = await supabase.from("comprobantes").delete().eq("id", id).select("id");
    setBorrandoId(null);
    if (!resultadoEliminar(res, true)) return;
    toast.success("Comprobante eliminado");
    reload();
  };

  const eliminarCnm = async (id: string) => {
    if (!confirm("¿Eliminar esta valorización CNM? No se puede deshacer.")) return;
    setBorrandoId(id);
    const res = await supabase.from("valorizaciones_cnm").delete().eq("id", id).select("id");
    setBorrandoId(null);
    if (!resultadoEliminar(res, false)) return;
    toast.success("Valorización CNM eliminada");
    reload();
  };

  // ─── Exportación: detalle financiero, UNA partida por archivo ─────────
  // Orden y nombres de columna compartidos con Mec A, el ZIP del admin y
  // Dirección (lib/detalle-financiero). Con "Total" no se descarga: hay que
  // elegir SECO, CM o CNM. El Excel trae el mismo ítem que la pantalla.
  const [downloading, setDownloading] = useState(false);

  const handleDownloadDetalle = async () => {
    if (filtroFuente === "TODOS") return;
    setDownloading(true);
    try {
      const itemPorId =
        filtroFuente === "CNM"
          ? new Map(cnmRows.map((r) => [r.id, r.item]))
          : new Map(comprobantes.map((c) => [c.id, c.item]));
      const n = await descargarDetalleFinanciero({
        entidadId,
        entidadNombre,
        mecanismo: "B",
        periodo,
        partida: filtroFuente,
        itemPorId,
      });
      if (n === 0) toast.info(`No hay registros ${filtroFuente} para exportar en este trimestre.`);
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar la descarga.");
    } finally {
      setDownloading(false);
    }
  };

  // Informe financiero trimestral: un solo Excel con todas las partidas
  // (resumen, avance, detalle, consolidado, comprobantes en USD y guías),
  // con el armado que pidió Administración (lib/informe-financiero-trimestral).
  // No depende del filtro de la pantalla.
  const [generandoInforme, setGenerandoInforme] = useState(false);
  const handleDownloadInforme = async () => {
    setGenerandoInforme(true);
    try {
      await descargarInformeFinancieroTrimestral({ entidadId, entidadNombre, mecanismo: "B", periodo });
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el informe.");
    } finally {
      setGenerandoInforme(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* FRANJA A — CONTEXTO SOLO LECTURA. SECO y CM nunca se suman. */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-3">
        <ContextCard
          label="Saldo SECO por rendir"
          value={fmtUSD(saldoQ.data?.saldo_global_usd ?? 0)}
          sub="Cascada acumulada · solo SECO"
        />
        <ContextCard
          label="Ejecutado SECO (acum.)"
          value={fmtUSD(avanceQ.data?.ejec_acum_usd ?? 0)}
          sub={avanceQ.data?.ppto_actualizado_usd
            ? `de ${fmtUSD(avanceQ.data.ppto_actualizado_usd)} · ${Number(avanceQ.data.pct_ejecucion ?? 0).toFixed(1)}%`
            : "Sin presupuesto cargado"}
        />
        <ContextCard
          label="Presupuesto CM (convenio)"
          value={fmtUSD(pptoCM)}
          sub="Suma de recursos CM en convenio"
        />
        <ContextCard
          label="Ejecutado CM (control)"
          value={fmtUSD(ejecutadoCM)}
          sub="Contrapartida monetaria · no toca remesa"
        />
        <ContextCard
          label="CM por rendir"
          value={fmtUSD(porRendirCM)}
          sub={pptoCM > 0 ? `${pctEjecCM.toFixed(1)}% ejecutado` : "Sin presupuesto CM cargado"}
        />
        <ContextCard
          label="CNM registrada (USD)"
          value={fmtUSD(cnmTotalUSD)}
          sub={`${cnmRows.length} valorización${cnmRows.length === 1 ? "" : "es"} · trimestre ${periodo}`}
        />
        <ContextCard
          label="Subtotal este trimestre"
          value={fmtPEN(subtotalPEN)}
          sub={`${fmtUSD(subtotalUSD)} · ${comprobantes.length} comprobante${comprobantes.length === 1 ? "" : "s"}`}
        />
      </section>
      {/* Meta trimestral (solo Mec B): cumplimiento del trimestre por partida. */}
      <LineaCumplimientoTrimestre entidadId={entidadId} periodo={periodo} />

      {/* BARRA DE PROGRESO / CLASIFICACIÓN */}
      <section className="rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between mb-2">
          <div>
            <div className="text-sm font-medium">Comprobantes del trimestre {periodo}</div>
            <div className="text-xs text-muted-foreground">
              {pctCompleto}% clasificados (tipo de gasto + actividad). Puedes guardar sin clasificar y completar luego.
            </div>
          </div>
          {!readOnly && (
            <div className="flex items-center gap-2">
              <Button onClick={openNew} size="sm">
                <Plus className="h-4 w-4 mr-1" /> Agregar comprobante
              </Button>
              <Button onClick={() => { setEditCnmId(null); setCnmDialogOpen(true); }} size="sm" variant="outline">
                <Plus className="h-4 w-4 mr-1" /> Registrar contrapartida no monetaria (CNM)
              </Button>
            </div>
          )}
        </div>
        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-foreground transition-all"
            style={{ width: `${pctCompleto}%` }}
          />
        </div>
      </section>

      {/* TABLA DE COMPROBANTES */}
      <section className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-border bg-muted/30">
          <div className="text-xs text-muted-foreground">
            {filtroFuente === "CNM"
              ? `Mostrando ${cnmRowsVistos.length} de ${cnmRows.length} valorización${cnmRows.length === 1 ? "" : "es"} CNM`
              : `Mostrando ${comprobantesVistos.length} de ${comprobantes.length} comprobante${comprobantes.length === 1 ? "" : "s"}`}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground mr-1">Fuente</span>
            {(["TODOS", "SECO", "CM", "CNM"] as FiltroFuente[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFiltroFuente(f)}
                className={`text-xs px-2 py-1 rounded-md border ${
                  filtroFuente === f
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
                onClick={handleDownloadDetalle}
                disabled={downloading || filtroFuente === "TODOS"}
                title={filtroFuente === "TODOS" ? "Elige SECO, CM o CNM para descargar" : undefined}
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
              disabled={generandoInforme}
              title="Un solo Excel con resumen, avance, detalle por partida, consolidado y comprobantes en USD"
            >
              <Download className="h-3.5 w-3.5 mr-1" />
              {generandoInforme ? "Generando…" : "Informe financiero trimestral (Excel)"}
            </Button>
          </div>
        </div>
        {filtroFuente !== "CNM" && (
          <FiltrosHistorial
            busqueda={busqueda}
            onBusqueda={setBusqueda}
            clase={filtroClase}
            onClase={setFiltroClase}
            clases={opcionesClase}
            remesa={filtroRemesa}
            onRemesa={setFiltroRemesa}
            remesas={opcionesRemesa}
            activos={filtrosActivos}
            onLimpiar={limpiarFiltros}
          />
        )}
        {filtroFuente === "CNM" ? (
          <div>
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-background">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Socio</span>
              {(["TODOS", ...(sociosQ.data ?? []).map((s) => s.nombre)] as string[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSocioCnmFiltro(s)}
                  className={`text-xs px-2 py-0.5 rounded-md border ${
                    socioCnmFiltro === s
                      ? "bg-foreground text-background border-foreground"
                      : "bg-background border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s === "TODOS" ? "Total" : s}
                </button>
              ))}
            </div>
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
                {cnmRowsVistos.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={14} className="text-center text-sm text-muted-foreground py-8">
                      <Inbox className="h-5 w-5 inline-block mr-1 opacity-50" />
                      Sin valorizaciones CNM en este trimestre.
                    </TableCell>
                  </TableRow>
                )}
                {cnmRowsVistos.map((r) => {
                  const a = r.actividad_id ? actById.get(r.actividad_id) : null;
                  const tipo = (tiposCnmQ.data ?? []).find((t) => t.codigo === r.tipo_gasto)?.etiqueta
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
                        ) : <span className="text-amber-700 italic">Sin clasificar</span>}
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
                      {/* fmtUSD pinta 0.00 con nulos: USD nulo (filas viejas) se muestra "—", sin recalcular. */}
                      <TableCell className="text-right text-xs tabular-nums">
                        {r.costo_unitario_usd != null ? fmtUSD(r.costo_unitario_usd) : "—"}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {r.cantidad != null ? Number(r.cantidad) : "—"}
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums">
                        {r.importe_usd != null ? fmtUSD(r.importe_usd) : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center gap-1 justify-end">
                          {/* Misma condición que "Agregar comprobante". */}
                          {!readOnly && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2"
                              aria-label="Editar"
                              title="Editar"
                              onClick={() => { setEditCnmId(r.id); setCnmDialogOpen(true); }}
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
          </div>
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
              <TableHead>Remesa</TableHead>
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
            {comprobantesVistos.length === 0 && (
              <TableRow>
                <TableCell colSpan={16} className="text-center text-sm text-muted-foreground py-8">
                  <Inbox className="h-5 w-5 inline-block mr-1 opacity-50" />
                  {comprobantes.length === 0
                    ? "Sin comprobantes cargados para este trimestre."
                    : busqueda.trim() || filtroClase || filtroRemesa
                      ? "Sin comprobantes que coincidan con los filtros."
                      : `Sin comprobantes de fuente ${filtroFuente} en este trimestre.`}
                </TableCell>
              </TableRow>
            )}
            {comprobantesVistos.map((c) => {
              const imp = imputByComp.get(c.id);
              const rem = imp ? remesaById.get(imp.desembolso_id) : null;
              const clasificado = !!c.tipo_gasto && !!c.actividad_id;
              const isCM = c.fuente === "CM";
              // SOCIOS-F1c: comprobantes CNM históricos se muestran tal cual.
              const isCNM = c.fuente === "CNM";
              const usdShown = imp?.importe_usd ?? c.importe_usd ?? null;
              const act = c.actividad_id ? actById.get(c.actividad_id) : null;
              return (
                <TableRow key={c.id}>
                  <TableCell className="w-12 text-right text-xs tabular-nums">{c.item ?? "—"}</TableCell>
                  <TableCell className="text-xs">{formatFechaCorta(c.fecha)}</TableCell>
                  <TableCell className="text-xs" title={c.clase_doc ?? ""}>
                    {etiquetaClaseDoc(c.clase_doc, clasesDoc.porCodigo)}
                  </TableCell>
                  <TableCell className="text-xs">
                    {isCM ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-800">CM</span>
                    ) : isCNM ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">CNM</span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">SECO</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs font-mono">
                    {c.num_doc ?? "—"}
                    <EtiquetasHistorial etiquetas={etiquetas.porId.get(c.id)} />
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-medium">{c.proveedor ?? "—"}</div>
                    {c.ruc && <div className="text-muted-foreground">{c.ruc}</div>}
                  </TableCell>
                  <TableCell className="text-xs max-w-[220px] truncate" title={c.concepto ?? ""}>
                    {c.concepto ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {isCM ? (
                      <span className="text-muted-foreground italic">— (CM)</span>
                    ) : rem ? (
                      <span title={`TC ${fmtTC(rem.tipo_cambio)}`}>
                        {rem.num_remesa}
                      </span>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="text-xs max-w-[200px]">
                    {act ? (
                      <div className="truncate" title={`${act.codigo} · ${act.descripcion}`}>
                        <span className="font-mono">{act.codigo}</span>{" "}
                        <span className="text-muted-foreground">· {act.descripcion}</span>
                      </div>
                    ) : (
                      <span className="text-amber-700 italic">Sin clasificar</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    {c.tipo_gasto ? (
                      TIPO_GASTO_LABELS[c.tipo_gasto] ?? c.tipo_gasto
                    ) : (
                      <span className="text-amber-700 italic">Sin clasificar</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtPEN(c.valor_venta_soles)}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums text-muted-foreground">
                    {c.exonerado_igv ? <span title={c.motivo_exoneracion ?? ""}>Exon.</span> : fmtPEN(c.igv_soles)}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtPEN(c.importe_soles)}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtUSD(usdShown)}</TableCell>
                  <TableCell>
                    {clasificado ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">OK</span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Sin clasificar</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center gap-1 justify-end">
                      {c.url_documento && (
                        <a href={c.url_documento} target="_blank" rel="noreferrer" title="Ver sustento" className="text-muted-foreground hover:text-foreground">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {/* El diálogo solo maneja SECO/CM: abrir un CNM lo
                          reescribiría como SECO. El CNM se corrige por
                          valorización. */}
                      {!readOnly && !isCNM && (
                        <Button variant="ghost" size="sm" onClick={() => openEdit(c)} className="h-7 px-2" aria-label="Editar" title="Editar">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {/* Misma condición que "Agregar comprobante". */}
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-destructive hover:text-destructive"
                          aria-label="Eliminar"
                          title="Eliminar"
                          disabled={borrandoId === c.id}
                          onClick={() => eliminarComprobante(c.id)}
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

      {dialogOpen && (
        <ComprobanteDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          editing={editing}
          editingImput={editing ? imputByComp.get(editing.id) ?? null : null}
          periodo={periodo}
          entidadId={entidadId}
          remesas={remesasQ.data ?? []}
          actividades={actividadesQ.data ?? []}
          onGuardado={onGuardado}
          onSaved={() => { reload(); setDialogOpen(false); }}
        />
      )}

      {cnmDialogOpen && (
        <CnmDialog
          open={cnmDialogOpen}
          onOpenChange={(o) => { setCnmDialogOpen(o); if (!o) setEditCnmId(null); }}
          entidadId={entidadId}
          periodo={periodo}
          tiposGasto={tiposCnmQ.data ?? []}
          editingId={editCnmId}
          onGuardado={onGuardado}
          onSaved={() => { reload(); setCnmDialogOpen(false); setEditCnmId(null); }}
        />
      )}
    </div>
  );
}

function ContextCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      </div>
      <div className="text-lg font-semibold mt-1 tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
    </div>
  );
}

// Fila mínima de contrato_producto para el enlace del entregable y para llegar
// al contrato del que cuelga. Los tipos generados de Supabase aún no incluyen
// url_entregable (columna existente en BD), así que el select se castea vía
// unknown (mismo idiom que Mec A).
type ContratoProductoUrl = {
  id: string;
  contrato_id: string;
  fuente: "SECO" | "CM" | "CNM";
  url_entregable: string | null;
};

// ─── Dialog de captura ───────────────────────────────────────────────────
function ComprobanteDialog({
  open, onOpenChange, editing, editingImput, periodo, entidadId, remesas, actividades, onSaved,
  onGuardado,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  editing: ComprobanteRow | null;
  editingImput: ImputacionRow | null;
  periodo: string;
  entidadId: string;
  remesas: Remesa[];
  actividades: ActividadOpt[];
  onSaved: () => void;
  // La BD guardó el comprobante en otro trimestre: la pantalla cambia a ese.
  onGuardado?: (periodo: string) => void;
}) {
  // Estado del formulario
  const [fecha, setFecha] = useState(editing?.fecha ?? "");
  const [fuente, setFuente] = useState<"SECO" | "CM">(
    (editing?.fuente === "CM" ? "CM" : "SECO"),
  );
  // Sin default: la entidad elige la clase (catálogo clase_documento).
  const [claseDoc, setClaseDoc] = useState(editing?.clase_doc ?? "");
  const [numDoc, setNumDoc] = useState(editing?.num_doc ?? "");
  const [ruc, setRuc] = useState(editing?.ruc ?? "");
  const [proveedor, setProveedor] = useState(editing?.proveedor ?? "");
  const [concepto, setConcepto] = useState(editing?.concepto ?? "");
  // SOCIOS-F1: el socio vive en la cascada (fuente → actividad → socio → tipo).
  // Nota de regularización: obligatoria si el trimestre de la fecha está
  // cerrado (anterior a 2026-Q3 o con el financiero enviado). Solo anticipa
  // a la BD, que decide igual.
  const [notaRegularizacion, setNotaRegularizacion] = useState("");
  const requiereNota = useTrimestreCerrado(entidadId, periodoDesdeFecha(fecha));
  const [moneda, setMoneda] = useState<"PEN" | "USD">(editing?.moneda ?? "PEN");
  // El usuario digita el TOTAL del documento (base + IGV). El valor de venta
  // (gasto) se DERIVA = total - IGV; nunca se inserta (columna generada en BD).
  const [totalRaw, setTotalRaw] = useState<string>(editing?.importe_soles?.toString() ?? "");
  const [igvRaw, setIgvRaw] = useState<string>(editing?.igv_soles?.toString() ?? "");
  // Modo USD: el documento viene en dólares. Se teclea valor_venta_usd, igv_usd y tc_pago.
  // Los soles se DERIVAN para guardarse (la BD espera importe_soles / igv_soles).
  const [vvUsdRaw, setVvUsdRaw] = useState<string>(() => {
    if (editing?.moneda === "USD" && editing.tipo_cambio) {
      const tc = Number(editing.tipo_cambio);
      const vv = (Number(editing.importe_soles ?? 0) - Number(editing.igv_soles ?? 0)) / tc;
      return tc > 0 && vv ? vv.toFixed(2) : "";
    }
    return "";
  });
  const [igvUsdRaw, setIgvUsdRaw] = useState<string>(() => {
    if (editing?.moneda === "USD" && editing.tipo_cambio) {
      const tc = Number(editing.tipo_cambio);
      const v = Number(editing.igv_soles ?? 0) / tc;
      return tc > 0 && v ? v.toFixed(2) : "";
    }
    return "";
  });
  const [exonerado, setExonerado] = useState<boolean>(editing?.exonerado_igv ?? false);
  const [motivoExon, setMotivoExon] = useState(editing?.motivo_exoneracion ?? "");
  // Tasa del selector de IGV. NO se persiste: solo gobierna el prefill del monto.
  const [igvTasa, setIgvTasa] = useState<"18" | "10.5" | "otro">("18");
  const [url, setUrl] = useState(editing?.url_documento ?? "");
  const [plataforma, setPlataforma] = useState(editing?.plataforma_doc ?? "");
  const [tipoGasto, setTipoGasto] = useState<string>(editing?.tipo_gasto ?? "");
  const [actividadId, setActividadId] = useState<string>(editing?.actividad_id ?? "");
  const [cascade, setCascade] = useState<CascadeValue>(() => {
    // Los valores viejos sin vínculo (reembolso / declaración jurada / gasto
    // interbancario) se abren como "Gasto directo".
    const cls = clasificacionMecB(editing?.clasificacion);
    const cpId = editing?.contrato_producto_id ?? null;
    return {
      clasificacion: cls,
      contrato_id: null,
      contrato_producto_id: cpId,
      actividad_id: editing?.actividad_id ?? null,
      tipo_gasto: editing?.tipo_gasto ?? null,
      fuente: (editing?.fuente === "CM" ? "CM" : editing?.fuente === "SECO" ? "SECO" : "") as "SECO" | "CM" | "",
      saldo_soles: null,
      // SECO no lleva socio; en CM se conserva el guardado tal cual.
      socio: editing?.fuente === "CM" ? (editing.socio ?? null) : null,
    };
  });

  // Al editar, precargar la nota de regularización guardada. Columna nueva, aún
  // no está en types.ts: lectura aparte con `as never`.
  const notaEditQ = useQuery({
    queryKey: ["fin-b-nota-regularizacion", editing?.id],
    enabled: !!editing?.id,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from("comprobantes" as never)
        .select("nota_regularizacion")
        .eq("id" as never, editing!.id as never)
        .maybeSingle();
      if (error) throw error;
      return (data as { nota_regularizacion: string | null } | null)?.nota_regularizacion ?? null;
    },
  });
  useEffect(() => {
    if (notaEditQ.data) setNotaRegularizacion(notaEditQ.data);
  }, [notaEditQ.data]);

  // Sync de fuente del cascade hacia el radio existente (que gobierna remesa/TC).
  useEffect(() => {
    if (cascade.fuente && cascade.fuente !== fuente) {
      setFuente(cascade.fuente);
    }
    if (cascade.actividad_id && cascade.actividad_id !== actividadId) {
      setActividadId(cascade.actividad_id);
    }
    if (cascade.tipo_gasto && cascade.tipo_gasto !== tipoGasto) {
      setTipoGasto(cascade.tipo_gasto);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cascade.fuente, cascade.actividad_id, cascade.tipo_gasto]);

  // ─── Enlace al entregable del producto (contrato_producto.url_entregable) ──
  // Espejo del patrón de Mec A: en comprobantes con-contrato de fuente monetaria
  // (SECO / CM) el enlace del entregable se captura acá, pre-rellenado con el
  // valor actual del producto y obligatorio a nivel de campo. La fuente CNM
  // (contrapartida no monetaria) se registra por valorización, no por este form,
  // así que el input NO aplica cuando el entregable elegido es CNM.
  const queryClient = useQueryClient();
  const conVinculo =
    cascade.clasificacion === "contrato" || cascade.clasificacion === "acuerdo_servicios";
  // ─── Clase de documento (catálogo clase_documento) ─────────────────────────
  // Se ofrecen las de captura (activo AND NOT es_sistema). Un clase_doc guardado
  // que no esté entre ellas (p. ej. RESUMEN_MENSUAL o texto viejo) se conserva
  // como opción extra al editar, sin forzar cambio. Las reglas (RUC, serie,
  // IGV) salen de la fila del catálogo; sin fila no se exige nada extra.
  const clases = useClaseDocumento();
  const claseSel = claseDoc ? (clases.porCodigo.get(claseDoc) ?? null) : null;
  const claseDocGuardada = editing?.clase_doc ?? "";
  const claseGuardadaFueraDeCaptura =
    !!claseDocGuardada && !clases.captura.some((c) => c.codigo === claseDocGuardada);
  const exigeRuc = !!claseSel?.exige_ruc;
  const exigeSerie = !!claseSel?.exige_serie;
  // Campos por clase: el catálogo decide si serie / RUC se ven y con qué
  // etiqueta. Sin clase elegida se ven los dos, como antes. Un campo exigido
  // nunca se oculta (no se puede pedir lo que no se ve). Ocultar no borra el
  // estado; al guardar, un registro nuevo manda NULL en el campo oculto y uno
  // existente conserva su serie / RUC (ver payload).
  const mostrarSerie = !claseSel || claseSel.mostrar_serie !== false || exigeSerie;
  const mostrarRuc = !claseSel || claseSel.mostrar_ruc !== false || exigeRuc;
  const etiquetaSerie = claseSel?.etiqueta_serie || "Serie y número";
  const etiquetaRuc = claseSel?.etiqueta_ruc || "RUC";
  const [urlEntregable, setUrlEntregable] = useState<string>("");
  const contratoProductoQ = useQuery({
    queryKey: ["fin-b-contrato-producto-url", cascade.contrato_producto_id],
    enabled: conVinculo && !!cascade.contrato_producto_id,
    queryFn: async (): Promise<ContratoProductoUrl | null> => {
      const { data, error } = await supabase
        .from("contrato_producto")
        .select("id, contrato_id, fuente, url_entregable")
        .eq("id", cascade.contrato_producto_id!)
        .maybeSingle();
      if (error) throw error;
      // Doble cast vía unknown: los tipos generados aún no incluyen url_entregable.
      return (data ?? null) as unknown as ContratoProductoUrl | null;
    },
  });
  const productoContrato = contratoProductoQ.data ?? null;
  // Pre-relleno con la url_entregable ACTUAL del producto. Deps = [id, producto]:
  // corre al cambiar de producto o cuando resuelve el fetch; NO al tipear (el
  // objeto producto mantiene identidad), así el usuario puede corregir el enlace
  // sin que se sobreescriba.
  useEffect(() => {
    setUrlEntregable(productoContrato?.url_entregable ?? "");
  }, [cascade.contrato_producto_id, productoContrato]);
  // Al EDITAR un comprobante con contrato/acuerdo, la cascada abre con el
  // contrato_producto_id guardado pero sin contrato_id (la fila no lo trae).
  // Se completa una sola vez con el contrato_id del producto (misma lectura de
  // arriba), así se puede guardar sin tocar la cascada y el comprobante
  // conserva su producto. No se toca si el usuario ya cambió la cascada.
  const contratoEditHidratado = useRef(false);
  useEffect(() => {
    if (contratoEditHidratado.current || !editing?.contrato_producto_id) return;
    if (!productoContrato || productoContrato.id !== editing.contrato_producto_id) return;
    contratoEditHidratado.current = true;
    setCascade((c) =>
      !c.contrato_id && c.contrato_producto_id === editing.contrato_producto_id
        ? { ...c, contrato_id: productoContrato.contrato_id }
        : c,
    );
  }, [editing, productoContrato]);
  // Fuente CRUDA del entregable (incluye CNM). El input solo aplica a fuentes
  // monetarias; CNM queda fuera (se registra por valorización).
  const fuenteEntregable = productoContrato?.fuente ?? null;
  // SOCIOS-F1e: fuente heredada que se muestra con contrato. Primero la de la
  // cascada, que se fija en el mismo cambio en que se elige el entregable; la
  // del producto (lectura aparte, llega después) cubre el caso CNM, que la
  // cascada deja en "".
  const fuenteHeredada = cascade.fuente || fuenteEntregable || "";
  const mostrarUrlEntregable =
    conVinculo && !!productoContrato && (fuenteEntregable === "SECO" || fuenteEntregable === "CM");

  // ─── RUC y proveedor propuestos desde el contrato ──────────────────────────
  // Mismo comportamiento y mismo criterio que comprobante-form-mec-a.tsx:356-366:
  // al vincular un producto de contrato se propone el proveedor del contrato,
  // pero el prellenado es EDITABLE, porque el pago puede ir a un tercero.
  //
  // La cascada se alimenta de `v_entregable_saldo`, que no trae proveedor, así
  // que el dato sale de una lectura aparte de `contrato` por el `contrato_id`
  // del producto elegido. Al EDITAR un comprobante ya guardado no se prellena
  // nada (ni se dispara la consulta): ahí manda lo que se grabó en su momento.
  const contratoIdProducto = productoContrato?.contrato_id ?? null;
  const contratoProveedorQ = useQuery({
    queryKey: ["fin-b-contrato-proveedor", contratoIdProducto],
    enabled: conVinculo && !!contratoIdProducto && !editing,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contrato")
        .select("id, proveedor_nombre, proveedor_doc")
        .eq("id", contratoIdProducto!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // Último par que puso el prellenado. Distingue "el campo tiene lo que
  // propusimos" (reemplazable al cambiar de contrato) de "el usuario lo tecleó"
  // (intocable). Sin esto, cambiar de entregable pisaría lo escrito a mano.
  const prellenadoProveedor = useRef<{ ruc: string; proveedor: string } | null>(null);
  useEffect(() => {
    if (editing) return;
    const c = contratoProveedorQ.data;
    if (!c) return;
    const rucContrato = c.proveedor_doc ?? "";
    const nombreContrato = c.proveedor_nombre ?? "";
    const previo = prellenadoProveedor.current;
    setRuc((actual) => (actual.trim() === "" || actual === previo?.ruc ? rucContrato : actual));
    setProveedor((actual) =>
      actual.trim() === "" || actual === previo?.proveedor ? nombreContrato : actual,
    );
    prellenadoProveedor.current = { ruc: rucContrato, proveedor: nombreContrato };
  }, [contratoProveedorQ.data, editing]);

  const [desembolsoId, setDesembolsoId] = useState<string>(editingImput?.desembolso_id ?? "");
  const [tcPagoRaw, setTcPagoRaw] = useState<string>(editingImput?.tc_pago?.toString() ?? "");
  // Para USD sin imputación previa (CM-USD o nuevo SECO-USD), precargar del comprobante.
  useEffect(() => {
    if (moneda === "USD" && !tcPagoRaw && editing?.tipo_cambio) {
      setTcPagoRaw(String(editing.tipo_cambio));
    }
  }, [moneda, tcPagoRaw, editing]);
  // Tipo de cambio de la CM: digitado por la entidad, obligatorio.
  const [tcCMRaw, setTcCMRaw] = useState<string>(editing?.tipo_cambio?.toString() ?? "");

  // Por defecto, preselecciona una remesa del trimestre de la FECHA del
  // documento (el del selector mientras no haya fecha). Si la elección sigue
  // siendo la automática, se rehace al cambiar la fecha; una remesa elegida a
  // mano, o la guardada al editar, no se toca. (El TC de CM lo digita la
  // entidad.)
  const periodoRemesa = periodoDesdeFecha(fecha) || periodo;
  const remesaAuto = useRef<string | null>(null);
  useEffect(() => {
    if (fuente !== "SECO" || !remesas.length) return;
    if (desembolsoId && desembolsoId !== remesaAuto.current) return;
    const match = remesas.find((r) => r.periodo === periodoRemesa);
    const id = match?.id ?? remesas[remesas.length - 1].id;
    remesaAuto.current = id;
    if (id !== desembolsoId) setDesembolsoId(id);
  }, [remesas, periodoRemesa, desembolsoId, fuente]);

  // FE-B5 (8-nov-2026): el TC de la CM lo digita la entidad; la plataforma ya
  // no lo propone desde la remesa (antes: v_saldo_remesa / v_tc_ultima_remesa).

  const remesaSel = remesas.find((r) => r.id === desembolsoId) ?? null;
  const tcRemesa = Number(remesaSel?.tipo_cambio ?? 0);

  const isUSD = moneda === "USD";

  // ─── PEN: usuario digita TOTAL en soles ──────────────────────────────
  const totalNum = Number(totalRaw) || 0;
  // Casos que fuerzan IGV = 0 y bloquean el campo/selector: exonerado, o una
  // clase que no admite IGV según el catálogo (clase_documento.admite_igv).
  const igvCero = exonerado || (!!claseSel && !claseSel.admite_igv);
  // Tasa elegida en el selector. null = "Otro" (digitación manual, sin prefill).
  const rateSel = igvTasa === "18" ? IGV_RATE : igvTasa === "10.5" ? IGV_RATE_REDUCIDO : null;

  // ─── PEN: prefill del IGV desde el total (convención existente) ───────
  // 18 / 10.5 → total × r/(1+r). "Otro" → sin prefill.
  const igvPrefillPEN = useMemo(() => {
    if (igvCero) return 0;
    if (rateSel == null) return null;
    return +(totalNum * rateSel / (1 + rateSel)).toFixed(2);
  }, [igvCero, rateSel, totalNum]);
  const igvNumPEN = igvCero ? 0 : (igvRaw === "" ? (igvPrefillPEN ?? 0) : Number(igvRaw) || 0);

  // ─── USD: usuario digita valor_venta_usd, igv_usd y tc_pago ──────────
  const vvUsdNum = Number(vvUsdRaw) || 0;
  const tcPagoNum = Number(tcPagoRaw) || 0;
  // USD: el usuario teclea el valor de venta (base sin IGV) → IGV = base × r.
  const igvPrefillUSD = useMemo(() => {
    if (igvCero) return 0;
    if (rateSel == null) return null;
    return +(vvUsdNum * rateSel).toFixed(2);
  }, [igvCero, rateSel, vvUsdNum]);
  const igvUsdNum = igvCero ? 0 : (igvUsdRaw === "" ? (igvPrefillUSD ?? 0) : Number(igvUsdRaw) || 0);

  // ─── Derivados finales (lo que se guarda en BD, todo en soles) ───────
  // PEN: importe_soles = total tecleado.  USD: importe_soles = (vv + igv) * tc_pago.
  const igvSolesFinal = isUSD ? +(igvUsdNum * tcPagoNum).toFixed(2) : (exonerado ? 0 : igvNumPEN);
  const importeSolesFinal = isUSD
    ? +((vvUsdNum + igvUsdNum) * tcPagoNum).toFixed(2)
    : totalNum;
  // Valor de venta en soles = total - IGV (lo que la BD calcula sola en valor_venta_soles).
  const valorVentaNum = +(importeSolesFinal - igvSolesFinal).toFixed(2);

  // TC efectivo para conversión USD informativa.
  const tcCMNum = Number(tcCMRaw) || 0;
  const tcEfectivo = fuente === "SECO" ? tcRemesa : tcCMNum;
  // IGV-CM: en CM el gasto en USD es el TOTAL con IGV (valor de venta + IGV),
  // con el mismo TC que se guarda en tipo_cambio (USD: tc_pago; PEN: TC de
  // referencia), igual que fn_importar_comprobantes. 4 decimales.
  const tcGuardadoCM = isUSD ? tcPagoNum : tcCMNum;
  const importeUsdCM =
    tcGuardadoCM > 0 ? Math.round((importeSolesFinal / tcGuardadoCM) * 10000) / 10000 : null;
  const gastoUSD =
    fuente === "CM"
      ? (importeUsdCM ?? 0)
      : tcEfectivo > 0 ? +(valorVentaNum / tcEfectivo).toFixed(2) : 0;

  // ─── Diferencial cambiario (solo USD + SECO) ─────────────────────────
  // valor_de_cara = lo que el proveedor cobró en USD (vv_usd).
  // gasto_contra_remesa = vv_soles / tc_remesa  → cuántos USD de remesa se consumen.
  // diferencial = gasto_contra_remesa − valor_de_cara.
  const valorDeCaraUSD = isUSD ? vvUsdNum : 0;
  const gastoContraRemesaUSD =
    isUSD && fuente === "SECO" && tcRemesa > 0
      ? +(valorVentaNum / tcRemesa).toFixed(2)
      : 0;
  const diferencialUSD = isUSD && fuente === "SECO"
    ? +(gastoContraRemesaUSD - valorDeCaraUSD).toFixed(2)
    : 0;

  // Saldo restante de la remesa seleccionada (solo SECO).
  const saldoRemQ = useQuery({
    queryKey: ["fin-b-saldo-remesa", desembolsoId],
    enabled: fuente === "SECO" && !!desembolsoId,
    queryFn: async () => {
      const { data } = await supabase
        .from("v_saldo_remesa" as never)
        .select("monto_usd, usd_liquidado, saldo_usd")
        .eq("desembolso_id", desembolsoId)
        .maybeSingle();
      return (data as { monto_usd: number; usd_liquidado: number; saldo_usd: number } | null) ?? null;
    },
  });
  const recibidoUSD = Number(saldoRemQ.data?.monto_usd ?? 0);
  const liquidadoUSD = Number(saldoRemQ.data?.usd_liquidado ?? 0);
  const saldoRemUSD = Number(saldoRemQ.data?.saldo_usd ?? Math.max(recibidoUSD - liquidadoUSD, 0));
  const pctConsumo = recibidoUSD > 0 ? Math.min((liquidadoUSD / recibidoUSD) * 100, 100) : 0;
  const excedeRemesa = fuente === "SECO" && gastoUSD > saldoRemUSD && saldoRemUSD >= 0;
  const exceso = excedeRemesa ? +(gastoUSD - saldoRemUSD).toFixed(2) : 0;

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!fecha) throw new Error("Falta la fecha del comprobante");
      // Un comprobante viejo guardado sin clase se puede editar sin forzarla.
      if (!claseDoc && (!editing || claseDocGuardada)) {
        throw new Error("Selecciona la clase de documento");
      }
      if (exigeRuc && !ruc.trim()) {
        throw new Error(`Falta el RUC (obligatorio para ${claseSel?.etiqueta ?? claseDoc})`);
      }
      if (exigeSerie && !numDoc.trim()) {
        throw new Error(`Falta la serie y número (obligatoria para ${claseSel?.etiqueta ?? claseDoc})`);
      }
      if (isUSD) {
        if (vvUsdNum <= 0) throw new Error("El valor de venta (USD) debe ser mayor a 0");
        if (tcPagoNum <= 0) throw new Error("Indica el TC del proveedor (obligatorio en USD)");
      } else {
        if (totalNum <= 0) throw new Error("El total del documento debe ser mayor a 0");
        if (valorVentaNum < 0) throw new Error("El IGV no puede ser mayor al total");
      }
      if (fuente === "SECO") {
        if (!desembolsoId) throw new Error("Selecciona la remesa que financia");
        if (!remesaSel || tcRemesa <= 0) throw new Error("La remesa seleccionada no tiene tipo de cambio");
      } else {
        if (tcCMNum <= 0) throw new Error("Indica el tipo de cambio de la Contrapartida Monetaria");
      }
      if (exonerado && !motivoExon.trim()) throw new Error("Indica el motivo de exoneración del IGV");
      if (!igvCero && igvTasa === "otro" && (isUSD ? igvUsdRaw.trim() === "" : igvRaw.trim() === "")) {
        throw new Error("Con tasa de IGV 'Otro', digita el IGV manualmente");
      }
      if (requiereNota && !notaRegularizacion.trim()) {
        throw new Error(NOTA_TRIMESTRE_CERRADO_FALTA);
      }
      if (!isCascadeComplete(cascade)) throw new Error("Completa la clasificación del comprobante (clasificación, contrato/actividad y tipo de gasto)");
      // Con contrato la fuente es la del producto: un producto CNM no admite
      // comprobante monetario (mismo criterio que Mec A).
      if (conVinculo && fuenteEntregable === "CNM") {
        throw new Error(
          "El producto del contrato tiene fuente CNM y no admite comprobantes monetarios.",
        );
      }
      if (fuente === "CM" && !cascade.socio) {
        throw new Error("Selecciona el socio que aporta la contrapartida");
      }
      // Enlace del entregable obligatorio a nivel de campo (con-contrato SECO/CM).
      // Como se pre-rellena con la URL actual del producto, en pagos siguientes ya
      // viene lleno. CNM queda fuera (mostrarUrlEntregable ya lo excluye).
      if (mostrarUrlEntregable && !urlEntregable.trim()) {
        throw new Error("Falta el enlace del entregable del producto");
      }

      // NO insertamos valor_venta_soles: es columna GENERADA = importe_soles - igv_soles.
      const payload = {
        fecha,
        clase_doc: claseDoc || null,
        // Campo oculto por la clase: en un registro NUEVO se guarda NULL
        // (aunque se haya llenado antes de cambiar de clase); al EDITAR se
        // conserva el valor guardado.
        num_doc: !editing && !mostrarSerie ? null : (numDoc || null),
        ruc: !editing && !mostrarRuc ? null : (ruc || null),
        proveedor: proveedor || null,
        concepto: concepto || null,
        // CM: socio tal cual viene de v_socios_entidad (el trigger lo compara
        // exacto con recursos_ppto.nombre_socio). SECO no lleva socio.
        socio: fuente === "CM" ? (cascade.socio ?? null) : null,
        nota_regularizacion: requiereNota ? notaRegularizacion.trim() : null,
        moneda,
        igv_soles: igvSolesFinal,
        importe_soles: importeSolesFinal,
        exonerado_igv: exonerado,
        motivo_exoneracion: exonerado ? motivoExon : null,
        url_documento: url || null,
        plataforma_doc: plataforma || null,
        tipo_gasto: (cascade.tipo_gasto || tipoGasto || null) as
          | "remuneracion_equipo" | "servicios_consultoria" | "servicios_terceros"
          | "gastos_gestion" | "bienes_consumo" | "equipos" | null,
        actividad_id: cascade.actividad_id ?? actividadId ?? null,
        clasificacion: cascade.clasificacion || null,
        contrato_producto_id: cascade.contrato_producto_id ?? null,
        fuente,
        // Alta: el periodo del selector; edición: el guardado del registro.
        // La BD lo mueve al trimestre de la fecha si ese está abierto.
        periodo: editing ? (editing.periodo ?? periodo) : periodo,
        // tipo_cambio del comprobante:
        //  · USD: SIEMPRE el tc_pago del proveedor (necesario para reconstruir USD desde soles).
        //  · PEN+CM: el TC de referencia.
        //  · PEN+SECO: no aplica (queda null; el USD sale de la imputación).
        tipo_cambio: isUSD ? tcPagoNum : (fuente === "CM" ? tcCMNum : null),
        // IGV-CM: CM = total con IGV ÷ tipo_cambio guardado. SECO: null (sale de la imputación).
        importe_usd: fuente === "CM" ? importeUsdCM : null,
      };

      let comprobanteId = editing?.id;
      // Trimestre donde quedó el comprobante, según la BD.
      let periodoFinal: string | null = null;
      if (editing) {
        // `as never`: nota_regularizacion aún no está en types.ts.
        const { data, error } = await supabase
          .from("comprobantes")
          .update(payload as never)
          .eq("id", editing.id)
          .select("periodo");
        if (error) throw error;
        // Una UPDATE que la RLS filtra vuelve con 0 filas y sin error.
        if ((data ?? []).length === 0) {
          throw new Error("No se pudo guardar: no tienes permiso sobre este registro.");
        }
        periodoFinal = (data![0] as { periodo: string | null }).periodo;
      } else {
        const { data, error } = await supabase
          .from("comprobantes")
          .insert(payload as never)
          .select("id, periodo")
          .single();
        if (error) throw error;
        comprobanteId = data.id;
        periodoFinal = (data as { periodo: string | null }).periodo;
      }
      if (!comprobanteId) throw new Error("No se pudo obtener el ID del comprobante");

      // Solo SECO descuenta saldo de remesa → crea/actualiza imputación.
      // CM nunca toca v_saldo_remesa / v_saldo_global.
      if (fuente === "SECO") {
        const impPayload = {
          comprobante_id: comprobanteId,
          desembolso_id: desembolsoId,
          // valor de venta en soles aplicado a la remesa (sin IGV).
          importe_soles_aplicado: valorVentaNum,
          tc_remesa: tcRemesa,
          // PEN: tc_pago = tc_remesa (no hay diferencial). USD: tc_pago del proveedor.
          tc_pago: isUSD ? tcPagoNum : tcRemesa,
        };
        if (editingImput) {
          const { error } = await supabase
            .from("comprobante_imputacion")
            .update(impPayload)
            .eq("id", editingImput.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("comprobante_imputacion").insert(impPayload);
          if (error) throw error;
        }
      } else if (editingImput) {
        // Pasó de SECO → CM al editar: borrar imputación previa.
        const { error } = await supabase
          .from("comprobante_imputacion")
          .delete()
          .eq("id", editingImput.id);
        if (error) throw error;
      }

      // Persistir el enlace del entregable SOLO si cambió respecto al valor actual
      // del producto (dirty-check): evita un write innecesario y no re-pide la URL
      // en pagos siguientes del mismo producto. Primer comprobante (producto sin
      // URL): actual = "" y la nueva difiere → UPDATE. Sin corregir el enlace: no
      // difiere → sin UPDATE. CNM queda fuera (mostrarUrlEntregable ya lo excluye).
      if (mostrarUrlEntregable && cascade.contrato_producto_id) {
        const urlNueva = urlEntregable.trim();
        const urlActual = (productoContrato?.url_entregable ?? "").trim();
        if (urlNueva && urlNueva !== urlActual) {
          const { error: upErr } = await supabase
            .from("contrato_producto")
            .update({ url_entregable: urlNueva } as never)
            .eq("id", cascade.contrato_producto_id);
          if (upErr) {
            throw new Error(
              "El comprobante se guardó, pero no se pudo actualizar el enlace del entregable. Vuelve a intentarlo desde otro pago.",
            );
          }
        }
      }
      return periodoFinal;
    },
    onSuccess: (periodoFinal) => {
      // Releer el enlace del entregable (mismo producto en el próximo comprobante)
      // y refrescar los entregables del cascade.
      queryClient.invalidateQueries({
        queryKey: ["fin-b-contrato-producto-url", cascade.contrato_producto_id],
      });
      queryClient.invalidateQueries({ queryKey: ["cascade-entregables"] });
      avisarPeriodoGuardado(
        periodoFinal,
        periodo,
        editing ? "Comprobante actualizado" : "Comprobante registrado",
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
          <DialogTitle>{editing ? "Editar comprobante" : "Nuevo comprobante"}</DialogTitle>
        </DialogHeader>

        <ClasificacionCascade
          entidadId={entidadId}
          mecanismo="B"
          value={cascade}
          onChange={setCascade}
          porLinea
          opciones={CLASIFICACION_OPTIONS_MEC_B}
        />

        {/* Enlace al entregable del producto del contrato. Solo con-contrato de
            fuente monetaria (SECO / CM); CNM se registra por valorización. */}
        {mostrarUrlEntregable && (
          <div className="rounded-md border border-border bg-muted/20 p-3 space-y-1">
            <div className="text-xs font-medium mb-1">Enlace al entregable *</div>
            <Input
              type="text"
              value={urlEntregable}
              onChange={(e) => setUrlEntregable(e.target.value)}
              placeholder="Pega aquí el enlace de Google Drive, OneDrive, etc."
            />
            {urlEntregable.trim() && !/^https?:\/\//i.test(urlEntregable.trim()) && (
              <span className="block text-[10px] text-amber-700">
                Aviso: el enlace debería empezar con http:// o https://
              </span>
            )}
            <span className="block text-[10px] text-muted-foreground">
              Obligatorio. Se guarda en el producto del contrato; en pagos siguientes
              del mismo producto ya viene pre-rellenado.
            </span>
          </div>
        )}

        {/* Selector de FUENTE — obligatorio, define el comportamiento.
            SOCIOS-F1d: con contrato la fuente viene FIJA del producto del
            contrato y se muestra como dato heredado, sin selector. */}
        <div className="rounded-md border border-border bg-muted/30 p-3">
          <div className="text-xs font-medium mb-2">Destino del gasto / Fuente *</div>
          {conVinculo ? (
            <div className="text-sm">
              {fuenteHeredada ? (
                <>
                  <span className="inline-flex items-center rounded-md border border-foreground/30 bg-background px-2.5 py-1 text-sm font-semibold">
                    {FUENTE_LABEL_HEREDADA[fuenteHeredada]}
                  </span>
                  <div className="text-[10px] text-muted-foreground mt-1">
                    Heredada del producto del contrato; no se puede cambiar.
                  </div>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">
                  Se define al elegir el producto del contrato.
                </span>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {FUENTE_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className={`flex items-center gap-2 rounded-md border p-2 text-sm cursor-pointer ${
                    fuente === opt.value ? "border-foreground bg-background" : "border-border"
                  }`}
                >
                  <input
                    type="radio"
                    name="fuente"
                    value={opt.value}
                    checked={fuente === opt.value}
                    onChange={() => {
                      const v = opt.value as "SECO" | "CM";
                      setFuente(v);
                      // SOCIOS-F1: sin contrato, la fuente encabeza la cascada
                      // (fuente → actividad → socio → tipo): cambiarla limpia el resto.
                      setCascade((c) =>
                        c.fuente === v
                          ? c
                          : { ...c, fuente: v, actividad_id: null, socio: null, tipo_gasto: null },
                      );
                    }}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          )}
          <div className="text-[10px] text-muted-foreground mt-2">
            {fuente === "SECO"
              ? "Descuenta el saldo de la remesa seleccionada."
              : "Captura para control del compromiso del convenio. NO descuenta remesa."}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Fecha *">
            <Input type="date" value={fecha} max={hoyLima()} onChange={(e) => setFecha(e.target.value)} />
          </Field>
          <Field label="Clase de documento *">
            <Select
              value={claseDoc}
              onChange={(v) => setClaseDoc(v)}
              placeholder={clases.isLoading ? "Cargando…" : "Selecciona…"}
              options={[
                ...clases.captura.map((c) => ({ value: c.codigo, label: c.etiqueta })),
                ...(claseGuardadaFueraDeCaptura
                  ? [{ value: claseDocGuardada, label: etiquetaClaseDoc(claseDocGuardada, clases.porCodigo) }]
                  : []),
              ]}
            />
            {claseSel?.ayuda && (
              <p className="mt-1 text-[10px] text-muted-foreground">{claseSel.ayuda}</p>
            )}
          </Field>
          {mostrarSerie && (
            <Field label={`${etiquetaSerie}${exigeSerie ? " *" : ""}`}>
              <Input
                value={numDoc}
                onChange={(e) => setNumDoc(e.target.value)}
                placeholder={exigeSerie || !claseSel ? "F001-00123" : "Opcional"}
              />
            </Field>
          )}
          {mostrarRuc && (
            <Field label={`${etiquetaRuc}${exigeRuc ? " *" : ""}`}>
              <Input
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
                placeholder={exigeRuc || !claseSel ? "20XXXXXXXXX" : "Opcional"}
              />
            </Field>
          )}
          <Field label="Proveedor">
            <Input value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
          </Field>
          {requiereNota && (
            <Field
              label="Nota de regularización *"
              hint={NOTA_TRIMESTRE_CERRADO_HINT}
              className="md:col-span-2"
            >
              <Textarea
                value={notaRegularizacion}
                onChange={(e) => setNotaRegularizacion(e.target.value)}
                rows={2}
                placeholder={NOTA_TRIMESTRE_CERRADO_PLACEHOLDER}
              />
            </Field>
          )}
          <Field label="Concepto" className="md:col-span-2">
            <Textarea value={concepto} onChange={(e) => setConcepto(e.target.value)} rows={2} />
          </Field>

          <Field label="Moneda *">
            <Select
              value={moneda}
              onChange={(v) => setMoneda(v as "PEN" | "USD")}
              options={[{ value: "PEN", label: "PEN" }, { value: "USD", label: "USD" }]}
            />
          </Field>
          {fuente === "SECO" ? (
            <Field label="Remesa que financia *"
                   hint={remesas.length === 0 ? "Sin remesas cargadas" : undefined}>
              <Select
                value={desembolsoId}
                onChange={setDesembolsoId}
                options={remesas.map((r) => ({
                  value: r.id,
                  label: `${r.num_remesa} · ${r.periodo ?? "—"} · TC ${fmtTC(r.tipo_cambio)}`,
                }))}
                placeholder="Seleccionar remesa"
              />
            </Field>
          ) : (
            <Field label="Tipo de cambio *">
              <Input
                type="number" step="0.0001" min="0"
                value={tcCMRaw}
                onChange={(e) => setTcCMRaw(e.target.value)}
              />
              {/* FE-B6: nota fija junto al campo (texto literal Mec B). */}
              <p className="mt-1 text-[11px] text-muted-foreground">{notaTipoCambio("B")}</p>
            </Field>
          )}

          {!isUSD ? (
            <>
              <Field label="Total del documento (S/) *" hint="Base + IGV (lo que dice el comprobante)">
                <Input
                  type="number" step="0.01" min="0"
                  value={totalRaw}
                  onChange={(e) => setTotalRaw(e.target.value)}
                />
              </Field>
              <Field
                label="IGV (S/)"
                hint={igvCero ? (exonerado ? "Exonerado = 0" : "No aplica (0)") : igvTasa === "otro" ? "Manual" : "Prefill editable"}
              >
                <Input
                  type="number" step="0.01" min="0"
                  value={igvCero ? "0.00" : (igvRaw === "" ? (igvPrefillPEN != null ? igvPrefillPEN.toFixed(2) : "") : igvRaw)}
                  placeholder={igvPrefillPEN != null ? igvPrefillPEN.toFixed(2) : "0.00"}
                  disabled={igvCero}
                  onChange={(e) => setIgvRaw(e.target.value)}
                />
              </Field>
            </>
          ) : (
            <>
              <Field label="Valor de venta (USD) *" hint="Base sin IGV (en dólares)">
                <Input
                  type="number" step="0.01" min="0"
                  value={vvUsdRaw}
                  onChange={(e) => setVvUsdRaw(e.target.value)}
                />
              </Field>
              <Field
                label="IGV (USD)"
                hint={igvCero ? (exonerado ? "Exonerado = 0" : "No aplica (0)") : igvTasa === "otro" ? "Manual" : "Prefill editable"}
              >
                <Input
                  type="number" step="0.01" min="0"
                  value={igvCero ? "0.00" : (igvUsdRaw === "" ? (igvPrefillUSD != null ? igvPrefillUSD.toFixed(2) : "") : igvUsdRaw)}
                  placeholder={igvPrefillUSD != null ? igvPrefillUSD.toFixed(2) : "0.00"}
                  disabled={igvCero}
                  onChange={(e) => setIgvUsdRaw(e.target.value)}
                />
              </Field>
            </>
          )}

          <Field
            label="Tasa de IGV"
            hint={igvCero ? "0 (bloqueado)" : "Prefill · editable"}
          >
            <div className="flex gap-1">
              {([
                ["18", "18 %"],
                ["10.5", "10.5 %"],
                ["otro", "Otro"],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  disabled={igvCero}
                  onClick={() => { setIgvTasa(val); setIgvRaw(""); setIgvUsdRaw(""); }}
                  className={cn(
                    "h-9 flex-1 rounded-md border text-xs",
                    igvTasa === val
                      ? "border-foreground bg-background font-medium"
                      : "border-border text-muted-foreground",
                    igvCero && "opacity-50 cursor-not-allowed",
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Exonerado de IGV">
            <label className="flex items-center gap-2 h-9 text-sm">
              <input type="checkbox" checked={exonerado} onChange={(e) => setExonerado(e.target.checked)} />
              Sí, exonerado (p. ej. selva)
            </label>
          </Field>
          <Field label={`Motivo de exoneración${exonerado ? " *" : ""}`} hint={exonerado ? "Obligatorio" : "Solo si exonerado"}>
            <Input
              value={motivoExon}
              onChange={(e) => setMotivoExon(e.target.value)}
              disabled={!exonerado}
              placeholder="Ej. Operación en zona de selva (Ley 27037)"
            />
          </Field>

          {isUSD && (
            <Field label="TC del proveedor (pago) *" hint="Obligatorio en USD · TC del comprobante">
              <Input
                type="number" step="0.0001" min="0"
                value={tcPagoRaw}
                onChange={(e) => setTcPagoRaw(e.target.value)}
                placeholder={fmtTC(fuente === "SECO" ? tcRemesa : tcCMNum)}
              />
            </Field>
          )}

          <Field label="Enlace al sustento (archivo o carpeta)" className="md:col-span-2">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/..." />
            {CLASES_SUSTENTO_CARPETA.has(claseDoc) && (
              <p className="mt-1 text-[10px] text-muted-foreground">
                Puede ser una carpeta de Drive con todos los documentos
              </p>
            )}
          </Field>
          <Field label="Plataforma del sustento">
            <Input value={plataforma} onChange={(e) => setPlataforma(e.target.value)} placeholder="Drive, SharePoint…" />
          </Field>

          {/* CLASIFICACIÓN OPCIONAL */}
          <Field label="Tipo de gasto (opcional)">
            <Select
              value={tipoGasto}
              onChange={setTipoGasto}
              options={[{ value: "", label: "— Sin clasificar —" }, ...TIPO_GASTO_OPTIONS]}
            />
          </Field>
          <Field
            label="Actividad (pendiente de clasificar)"
            hint="Obligatoria al ENVIAR el informe trimestral"
            className="md:col-span-2"
          >
            <Select
              value={actividadId}
              onChange={setActividadId}
              options={[
                { value: "", label: "— Sin clasificar —" },
                ...actividades.map((a) => ({ value: a.id, label: `${a.codigo} · ${a.descripcion}` })),
              ]}
            />
          </Field>
        </div>

        {/* Resumen calculado */}
        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs grid grid-cols-2 md:grid-cols-4 gap-3">
          <Calc label="Total documento" value={fmtPEN(importeSolesFinal)} />
          <Calc label="IGV" value={fmtPEN(igvSolesFinal)} />
          {fuente === "CM" ? (
            <Calc label="Gasto (total con IGV)" value={fmtPEN(importeSolesFinal)} />
          ) : (
            <Calc label="Gasto (valor venta)" value={fmtPEN(valorVentaNum)} />
          )}
          <Calc label="Gasto en USD" value={fmtUSD(gastoUSD)} />
          {fuente === "CM" && (
            <p className="col-span-2 md:col-span-4 text-[11px] text-violet-800">
              En contrapartida monetaria el gasto incluye IGV
            </p>
          )}
        </div>

        {/* DIFERENCIAL CAMBIARIO — solo USD + SECO */}
        {isUSD && fuente === "SECO" && (
          <div className="rounded-md border border-border bg-muted/20 p-3 text-xs grid grid-cols-1 md:grid-cols-3 gap-3">
            <Calc label="Valor de cara (USD)" value={fmtUSD(valorDeCaraUSD)} />
            <Calc label="Gasto contra remesa (USD)" value={fmtUSD(gastoContraRemesaUSD)} />
            <Calc
              label="Diferencial cambiario (USD)"
              value={`${diferencialUSD >= 0 ? "+" : ""}${fmtUSD(diferencialUSD)}`}
            />
          </div>
        )}

        {/* SALDO RESTANTE DE REMESA — solo SECO */}
        {fuente === "SECO" && desembolsoId && saldoRemQ.data && (
          <div className="rounded-md border border-border bg-card p-3 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium">
                Saldo restante de remesa {remesaSel?.num_remesa ?? ""}
              </span>
              <span className="tabular-nums">
                {fmtUSD(saldoRemUSD)} de {fmtUSD(recibidoUSD)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              {/* QW-01: barra de consumo en un solo color neutro (no es semáforo). */}
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${pctConsumo}%` }}
              />
            </div>
            <div className="text-[10px] text-muted-foreground">
              Liquidado {fmtUSD(liquidadoUSD)} · Consumo {pctConsumo.toFixed(1)}%
            </div>
            {excedeRemesa && (
              <div className="rounded-md border border-red-300 bg-red-50 p-2 text-red-800 flex items-start gap-2">
                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>
                  Esta remesa queda en {fmtUSD(saldoRemUSD)}. El gasto la supera por
                  {" "}{fmtUSD(exceso)}. Considera pasar a la siguiente remesa.
                </span>
              </div>
            )}
          </div>
        )}

        {fuente === "SECO" && tcRemesa <= 0 && desembolsoId && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5" />
            La remesa seleccionada no tiene tipo de cambio cargado. Edita la remesa antes de imputar.
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">
          Los campos marcados con * son obligatorios
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
            {saveMut.isPending ? "Guardando…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-medium text-foreground">{label}</label>
        {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Select({ value, onChange, options, placeholder }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function Calc({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="font-medium tabular-nums">{value}</div>
    </div>
  );
}

// ─── Dialog de valorización CNM ──────────────────────────────────────────
// Igual que el CNM de Mec A (decisión 24-sep): se valoriza en USD, sin remesa
// (desembolso_id = null). Costo unitario USD × cantidad → importe_usd. Soles es
// opcional: si se llena, se envía costo_unitario_soles; importe_soles nunca se
// envía (lo calcula la BD).
function CnmDialog({
  open, onOpenChange, entidadId, periodo, tiposGasto, onSaved, editingId = null, onGuardado,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  entidadId: string;
  periodo: string;
  tiposGasto: TipoGastoCnmOpt[];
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
  // Enlace opcional al sustento (valorizaciones_cnm.url_documento /
  // plataforma_doc), igual que en el comprobante de Mec B.
  const [urlSustento, setUrlSustento] = useState<string>("");
  const [plataformaSustento, setPlataformaSustento] = useState<string>("");

  // === EDICIÓN === fila completa desde valorizaciones_cnm. El diálogo se
  // monta al abrir, así que la precarga corre una vez por apertura.
  const editQ = useQuery({
    queryKey: ["fin-b-cnm-edit", editingId],
    enabled: open && !!editingId,
    gcTime: 0,
    // Sin refetch mientras se edita: la precarga no debe pisar lo tecleado.
    staleTime: Infinity,
    queryFn: async (): Promise<CnmEdit> => {
      const { data, error } = await supabase
        .from("valorizaciones_cnm")
        .select("id, actividad_id, periodo, fecha_inicio, fecha_fin, nota_regularizacion, tipo_gasto, cargo, nombre_persona, descripcion, socio, unidad_medida, costo_unitario_usd, costo_unitario_soles, tipo_cambio, cantidad, url_documento, plataforma_doc")
        .eq("id", editingId!)
        .single();
      if (error) throw error;
      return data as unknown as CnmEdit;
    },
  });
  const editListo = !editingId || !!editQ.data;
  // Precarga directa (sin onPick*, que limpian los campos dependientes).
  useEffect(() => {
    if (!editQ.data) return;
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
    setPlataformaSustento(r.plataforma_doc ?? "");
  }, [editQ.data]);

  // SOCIOS-F1: socios CNM desde v_socios_entidad (valor tal cual).
  // FE-LOTE1-MECA: socio → actividades del socio en CNM con saldo → tipos de
  // ese socio en esa actividad, con su saldo (como la reasignación).
  const socios = useSociosEntidad(entidadId, "CNM", open);
  const lineas = useLineasCaptura(entidadId, "CNM", socio, actividadId, open);
  // REAS-F3b-6: se ofrecen solo las líneas con presupuesto o movimiento.
  const tiposConLinea = useMemo(
    () => (lineas.ofrecibles ? tiposGasto.filter((t) => lineas.ofrecibles!.has(t.codigo)) : []),
    [tiposGasto, lineas.ofrecibles],
  );
  const tiposSinPpto = useMemo(
    () =>
      tiposGasto
        .filter((t) => lineas.sinPresupuesto.has(t.codigo))
        .map((t) => ({ codigo: t.codigo, etiqueta: formatoEtiquetaTipo("B", t.etiqueta, t.orden) })),
    [tiposGasto, lineas.sinPresupuesto],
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
      if (!tipoGasto) throw new Error("Selecciona el tipo de gasto");
      if (lineas.sinPresupuesto.has(tipoGasto)) {
        throw new Error("Sin presupuesto: primero reasigna");
      }
      if (lineas.codigos && !lineas.codigos.has(tipoGasto)) {
        throw new Error("No existe la línea: primero reasigna");
      }
      if (!fechaInicio) throw new Error(CNM_MSG_FECHA);
      if (!fechaFin) throw new Error(CNM_MSG_FECHA_FIN);
      if (fechaFin < fechaInicio) throw new Error(CNM_MSG_FIN_ANTES_INICIO);
      if (!editListo) throw new Error("Cargando la valorización…");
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
        // CÓDIGO de tipo_gasto_catalogo (mec B): el trigger lo compara con
        // recursos_ppto.tipo_gasto_cat.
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
        // Sin remesa: la columna es nullable en BD.
        desembolso_id: null,
        url_documento: textoONull(urlSustento),
        plataforma_doc: textoONull(plataformaSustento),
      };
      // `as never`: types.ts aún no trae nombre_persona (ver lib/cnm-tipos.ts,
      // retirar al regenerar types.ts).
      if (editingId) {
        // Edición: el S/ vacío se guarda como null (borra el anterior);
        // desembolso_id no se toca (filas históricas pueden traer remesa).
        // Una UPDATE que la RLS filtra vuelve con 0 filas y sin error.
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
          <DialogTitle>{editingId ? "Editar" : "Registrar"} valorización CNM · {periodo}</DialogTitle>
        </DialogHeader>

        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
          Registra la valorización directamente en dólares.
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* FE-LOTE1-MECA: Socio → Actividad → Tipo. Hasta elegir el socio,
              actividad y tipo quedan deshabilitados. */}
          <Field label="Socio que aporta *" className="md:col-span-2">
            <Select
              value={socio}
              onChange={onPickSocio}
              options={[
                {
                  value: "",
                  label: socios.isLoading
                    ? "Cargando…"
                    : socios.opciones.length === 0
                      ? "— Sin socios disponibles —"
                      : "— Selecciona —",
                },
                ...socios.opciones.map((s) => ({ value: s, label: s })),
              ]}
            />
          </Field>
          <Field label="Actividad *" className="md:col-span-2 min-w-0">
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
          </Field>
          <Field label="Tipo de gasto *" className="md:col-span-2">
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
                    : lineas.isLoading
                      ? "Cargando…"
                      : tiposConLinea.length === 0
                        ? "— Sin líneas disponibles —"
                        : "— Selecciona —"}
              </option>
              {tiposConLinea.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {etiquetaConSaldo(
                    formatoEtiquetaTipo("B", t.etiqueta, t.orden),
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
          </Field>

          <Field label="Fecha inicio *">
            <Input type="date" value={fechaInicio} max={hoyLima()} onChange={(e) => onPickFechaInicio(e.target.value)} />
          </Field>
          <Field label="Fecha fin *">
            <Input
              type="date"
              value={fechaFin}
              min={fechaInicio || undefined}
              max={hoyLima()}
              onChange={(e) => setFechaFin(e.target.value)}
            />
          </Field>
          {requiereNota && (
            <Field
              label="Nota de regularización *"
              hint={`${NOTA_TRIMESTRE_CERRADO_HINT} (según la fecha fin)`}
              className="md:col-span-2"
            >
              <Textarea
                value={notaRegularizacion}
                onChange={(e) => setNotaRegularizacion(e.target.value)}
                rows={2}
                placeholder={`${NOTA_TRIMESTRE_CERRADO_PLACEHOLDER} (mínimo 10 caracteres)`}
              />
            </Field>
          )}

          <Field label="Cargo">
            <Input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Cargo del personal que ejecutó" />
          </Field>
          <Field label="Nombre de la persona *">
            <Input value={nombrePersona} onChange={(e) => setNombrePersona(e.target.value)} placeholder="Nombre de quien ejecutó" />
          </Field>
          <Field label="Unidad de medida">
            <Select
              value={unidad}
              onChange={setUnidad}
              options={UNIDAD_MEDIDA_CNM_OPTIONS}
            />
          </Field>

          <Field label="Detalle del gasto (ej. motivo, tipo específico: viaje, etc.)" className="md:col-span-2">
            <Textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={2} />
          </Field>

          <Field label="Costo unitario S/ *">
            <Input type="number" step="0.01" min="0" value={cuSolesRaw} onChange={(e) => setCuSolesRaw(e.target.value)} />
          </Field>
          <Field label="Cantidad *">
            <Input type="number" step="0.01" min="0" value={cantRaw} onChange={(e) => setCantRaw(e.target.value)} />
          </Field>
          <Field label="Tipo de cambio *">
            <Input type="number" step="0.0001" min="0" value={tcRaw} onChange={(e) => setTcRaw(e.target.value)} />
            <p className="mt-1 text-[11px] text-muted-foreground">{notaTipoCambio("B")}</p>
          </Field>

          <Field label="Enlace al sustento (archivo o carpeta)" hint="Opcional" className="md:col-span-2">
            <Input value={urlSustento} onChange={(e) => setUrlSustento(e.target.value)} placeholder="https://drive.google.com/..." />
          </Field>
          <Field label="Plataforma del sustento" hint="Opcional">
            <Input value={plataformaSustento} onChange={(e) => setPlataformaSustento(e.target.value)} placeholder="Drive, SharePoint…" />
          </Field>
        </div>

        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
          <Calc label="Importe USD (vista previa: S/ × cantidad ÷ TC; lo calcula la base)" value={fmtUSD(importeUsd)} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending || !editListo}>
            {saveMut.isPending ? "Guardando…" : !editListo ? "Cargando…" : "Guardar valorización"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}