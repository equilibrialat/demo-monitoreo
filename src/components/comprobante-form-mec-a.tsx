import { notaTipoCambio } from "@/lib/cnm-tipos";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { limpiarMonto, formatMontoDisplay } from "@/lib/monto-mask";
import { etiquetaClaseDoc, useClaseDocumento, type ClaseDocumento } from "@/lib/clase-documento";
import {
  etiquetaConSaldo,
  fuenteConSocio,
  useLineasCaptura,
  useSociosEntidad,
  useTiposConLinea,
} from "@/lib/use-socios-entidad";
import { ActividadLineaSelect, placeholderActividad } from "@/components/actividad-linea-select";
import {
  ReasignarEnlace,
  SinLineaAviso,
  SinPresupuestoAviso,
  SobregiroAviso,
} from "@/components/sin-linea-aviso";
import {
  fmtMontoMoneda,
  fuentesContrato,
  normMoneda,
  simboloMoneda,
  type MonedaContrato,
} from "@/lib/contrato-moneda-tipos";
import { hoyLima, periodoDesdeFecha } from "@/lib/fecha";
import {
  avisarPeriodoGuardado,
  NOTA_TRIMESTRE_CERRADO_FALTA,
  NOTA_TRIMESTRE_CERRADO_HINT,
  NOTA_TRIMESTRE_CERRADO_PLACEHOLDER,
  useTrimestreCerrado,
} from "@/lib/trimestre-cerrado";

type Fuente = "SECO" | "CM" | "CNM";
// F4: `moneda` aún no está en types.ts (ver contrato-moneda-tipos); la fuente
// del contrato sale de sus productos.
type ContratoOpt = {
  id: string;
  num_contrato: string;
  proveedor_nombre: string;
  proveedor_doc: string | null;
  moneda: string | null;
  contrato_producto: { fuente: string | null }[] | null;
};
type ProductoOpt = {
  id: string;
  num_producto: number;
  nombre: string | null;
  actividad_id: string;
  tipo_gasto_cat_id: string;
  fuente: Fuente;
  monto_soles: number | null;
  monto_usd: number | null;
  url_entregable: string | null;
  // SOCIOS-F1: socio de la línea CM del producto (columna nueva, aún no está
  // en types.ts; entra por el doble cast del select).
  nombre_socio: string | null;
};
type ActividadOpt = { id: string; codigo: string; descripcion: string };
// Fila de `comprobantes` para precargar el modo edición.
type ComprobanteEdit = {
  id: string;
  clasificacion: string | null;
  contrato_producto_id: string | null;
  actividad_id: string | null;
  fuente: Fuente | null;
  tipo_gasto: string | null;
  fecha: string | null;
  // Trimestre guardado: al editar se reenvía tal cual (no se recalcula).
  periodo: string | null;
  ruc: string | null;
  proveedor: string | null;
  cuentas: string | null;
  clase_doc: string | null;
  num_doc: string | null;
  tipo_cambio: number | null;
  importe_soles: number | null;
  igv_soles: number | null;
  exonerado_igv: boolean | null;
  motivo_exoneracion: string | null;
  importe_usd: number | null;
  moneda: string | null;
  socio: string | null;
  nota_regularizacion: string | null;
  concepto: string | null;
  url_documento: string | null;
};

type TipoGastoOpt = { id: string; codigo: string; etiqueta: string; orden: number | null };
// F4: `moneda` y `saldo_moneda` (al final de v_entregable_saldo) aún no están
// en types.ts. En contratos USD los *_soles no sirven: se usan los *_usd.
type EntregableSaldo = {
  monto_soles: number | null;
  pagado_soles: number | null;
  saldo_soles: number | null;
  monto_usd: number | null;
  pagado_usd: number | null;
  moneda: string | null;
  saldo_moneda: number | null;
  pct_pagado: number | null;
  estado_pago: "pendiente" | "parcial" | "pagado" | string;
};
// Etiqueta de la fuente heredada del producto de contrato (solo lectura).
// Etiquetas alineadas con el bloque "Destino del gasto" de Mec B. Un producto
// con fuente CNM no admite comprobante monetario (ver submit).
const FUENTE_LABEL_HEREDADA: Record<Fuente, string> = {
  SECO: "SECO",
  CM: "Contrapartida monetaria (CM)",
  CNM: "Contrapartida no monetaria (CNM)",
};

// Fuente / Contrapartida elegible en modo SIN-CONTRATO (clasificación
// gasto directo). Aquí el usuario SÍ
// elige, y la elección se persiste tal cual en comprobantes.fuente (enum
// fuente_tipo existente; no se toca el enum ni la BD).
// SOCIOS-F1c: sin CNM. La contrapartida no monetaria se registra SOLO en el
// formulario de valorización; los comprobantes CNM históricos se siguen
// listando con su fuente tal cual (este form solo crea).
const FUENTE_OPTIONS_SIN_CONTRATO: { value: Fuente; label: string }[] = [
  { value: "SECO", label: "SECO" },
  { value: "CM", label: "Contrapartida monetaria (CM)" },
];

// Tipo de registro de Mec A: lista propia (no se comparte con Mec B). Mismas
// etiquetas que Mec B para estas tres opciones. "Gasto directo" reemplaza a
// reembolso / declaración jurada / gasto interbancario, que siguen en el enum
// de la BD solo por los registros viejos.
export type ClasificacionMecA = "contrato" | "acuerdo_servicios" | "gasto_directo";

export const CLASIFICACION_OPTIONS_MEC_A: {
  value: ClasificacionMecA;
  label: string;
  conContrato: boolean;
}[] = [
  { value: "contrato", label: "Contrato", conContrato: true },
  { value: "acuerdo_servicios", label: "Acuerdo de servicios", conContrato: true },
  { value: "gasto_directo", label: "Gasto directo", conContrato: false },
];

// Valores viejos sin vínculo: se muestran y se guardan como "Gasto directo".
const CLASIFICACION_SIN_VINCULO_VIEJA = new Set(["reembolso", "declaracion_jurada", "gasto_interbancario"]);

// Clasificación guardada → la que muestra el formulario de Mec A. Defensa: una
// clasificación de contrato sin contrato_producto_id se abre como gasto
// directo, para que se vean su actividad, fuente y tipo de recurso guardados.
export function clasificacionMecA(
  v: string | null | undefined,
  conProducto = true,
): ClasificacionMecA | "" {
  if (!v) return "";
  if (CLASIFICACION_SIN_VINCULO_VIEJA.has(v)) return "gasto_directo";
  if (v === "contrato" || v === "acuerdo_servicios") return conProducto ? v : "gasto_directo";
  return v === "gasto_directo" ? v : "";
}

// Etiqueta legible de una clasificación guardada (vieja o nueva).
export function etiquetaClasificacionMecA(v: string | null | undefined): string {
  const c = clasificacionMecA(v);
  return CLASIFICACION_OPTIONS_MEC_A.find((o) => o.value === c)?.label ?? (v ?? "");
}

// Clase de documento: el catálogo usa "D/J"; un "DJ" guardado (lista vieja de
// este formulario) se abre como "D/J".
const normClaseDoc = (v: string | null | undefined) => (v === "DJ" ? "D/J" : (v ?? ""));

// USD-MECA: soles de un monto en dólares, redondeados a 2 decimales.
const aSoles = (usd: number, tc: number) => Math.round(usd * tc * 100) / 100;

export function ComprobanteFormMecA({
  open,
  onOpenChange,
  entidadId,
  onSaved,
  initialActividadId,
  initialFuente,
  initialTipoGastoCodigo,
  flatOnly = false,
  editingId = null,
  periodo: periodoSelector,
  onGuardado,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entidadId: string;
  onSaved?: () => void;
  initialActividadId?: string | null;
  initialFuente?: Fuente | null;
  initialTipoGastoCodigo?: string | null;
  /**
   * Forces flat classification (sin-vínculo): hides the contract cascade
   * entirely. Used by surfaces where the contract module lives elsewhere
   * (e.g. trimestral financiero Mec A).
   */
  flatOnly?: boolean;
  /**
   * Id del comprobante a editar. Con valor, el formulario se precarga con la
   * fila de `comprobantes` y guarda con UPDATE en vez de INSERT.
   */
  editingId?: string | null;
  /**
   * Trimestre del selector de la pantalla ('YYYY-QN'). Al crear se envía este:
   * la BD lo reemplaza por el de la fecha si ese trimestre está abierto.
   */
  periodo?: string;
  /** La BD guardó el registro en otro trimestre: la pantalla cambia a ese. */
  onGuardado?: (periodo: string) => void;
}) {
  // Tipo de registro: un solo desplegable con la lista propia de Mec A
  // (contrato / acuerdo de servicios / gasto directo). Default = "contrato"
  // (primario con-contrato) o "gasto_directo" en flatOnly.
  const [clasificacion, setClasificacion] = useState<ClasificacionMecA | "">(
    flatOnly ? "gasto_directo" : "contrato",
  );
  // Modo DERIVADO de la clasificación (antes un toggle; ahora la clasificación):
  // con-contrato ⇔ {contrato, acuerdo_servicios}. Nada de fuente/tipo_gasto/
  // socio cambia su semántica; solo cambia QUÉ dispara el modo.
  const conVinculo = clasificacion === "contrato" || clasificacion === "acuerdo_servicios";
  // En flatOnly no existe la cascada de contrato: el desplegable ofrece solo
  // las clasificaciones sin-vínculo (preserva el contrato de esa superficie).
  const clasifOptionsBase = flatOnly
    ? CLASIFICACION_OPTIONS_MEC_A.filter((o) => !o.conContrato)
    : CLASIFICACION_OPTIONS_MEC_A;

  // Comunes
  const [fecha, setFecha] = useState("");
  const [ruc, setRuc] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [cuentas, setCuentas] = useState("");
  const [claseDoc, setClaseDoc] = useState("");
  const [numDoc, setNumDoc] = useState("");
  const [tc, setTc] = useState("");
  const [pen, setPen] = useState("");
  const [igv, setIgv] = useState("");
  const [exonerado, setExonerado] = useState(false);
  const [motivoExon, setMotivoExon] = useState("");
  const [usd, setUsd] = useState("");
  // USD-MECA: moneda del comprobante. En USD se digitan DÓLARES, IGV (en
  // dólares) y T.C; los soles se calculan (USD × T.C). En PEN, como siempre.
  const [moneda, setMoneda] = useState<MonedaContrato>("PEN");
  const enUsd = moneda === "USD";
  const [glosa, setGlosa] = useState("");
  // Enlace de sustento del comprobante (carpeta Drive u otro). OPCIONAL, común a
  // ambos modos. Persiste en comprobantes.url_documento (nullable, ya existente).
  // Distinto de urlEntregable, que es del producto del contrato.
  const [urlDocumento, setUrlDocumento] = useState("");
  // Socio que aporta el gasto (CM/CNM). Lista desplegable obligatoria (nunca
  // texto libre), desde v_socios_entidad. Arranca vacío. FE-LOTE1-MECA: sin
  // contrato se elige justo después de la fuente y antes de la actividad.
  // SECO no lleva socio.
  const [socio, setSocio] = useState("");
  // Nota de regularización: visible y obligatoria si la fecha es anterior al
  // corte (comprobantes.nota_regularizacion).
  const [notaRegularizacion, setNotaRegularizacion] = useState("");

  // CON VINCULO
  const [contratoId, setContratoId] = useState<string>("");
  const [productoId, setProductoId] = useState<string>("");
  // Enlace al entregable del producto del contrato (contrato_producto.url_entregable).
  // Se pre-rellena con el valor actual del producto y es obligatorio en con-contrato.
  const [urlEntregable, setUrlEntregable] = useState<string>("");

  // SIN VINCULO
  const [actividadId, setActividadId] = useState<string>("");
  // Fuente del gasto en modo sin-contrato. Default SECO (comportamiento actual
  // intacto); CM habilita el registro de Contrapartida Monetaria.
  const [fuente, setFuente] = useState<Fuente | "">("SECO");
  const [tipoGastoCodigo, setTipoGastoCodigo] = useState<string>("");

  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open) {
      setClasificacion(flatOnly ? "gasto_directo" : "contrato");
      setFecha(""); setRuc(""); setProveedor(""); setCuentas("");
      setClaseDoc(""); setNumDoc(""); setTc(""); setPen(""); setIgv(""); setUsd("");
      setExonerado(false); setMotivoExon("");
      setMoneda("PEN");
      setGlosa("");
      setUrlDocumento("");
      setSocio("");
      setNotaRegularizacion("");
      setContratoId(""); setProductoId(""); setUrlEntregable("");
      setActividadId(""); setFuente("SECO"); setTipoGastoCodigo("");
    } else {
      // flatOnly=false → primario CON CONTRATO.
      // flatOnly=true  → solo clasificación plana (sin cascada).
      setClasificacion(flatOnly ? "gasto_directo" : "contrato");
      setActividadId(initialActividadId ?? "");
      // CNM ya no es fuente de comprobante: si llega como inicial, cae a SECO.
      setFuente(initialFuente && initialFuente !== "CNM" ? initialFuente : "SECO");
      setTipoGastoCodigo(initialTipoGastoCodigo ?? "");
    }
  }, [open, initialActividadId, initialFuente, initialTipoGastoCodigo, flatOnly]);

  // === EDICIÓN ===
  // Fila completa desde `comprobantes` (la lista lee una vista que no trae
  // todos los campos). Con contrato, el contrato se resuelve desde el producto.
  const editQ = useQuery({
    queryKey: ["mecA-comp-edit", editingId],
    enabled: open && !!editingId,
    gcTime: 0,
    // Sin refetch mientras se edita: la precarga no debe pisar lo tecleado.
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comprobantes")
        .select("id, clasificacion, contrato_producto_id, actividad_id, fuente, tipo_gasto, fecha, periodo, ruc, proveedor, cuentas, clase_doc, num_doc, tipo_cambio, importe_soles, igv_soles, exonerado_igv, motivo_exoneracion, importe_usd, moneda, socio, nota_regularizacion, concepto, url_documento")
        .eq("id", editingId!)
        .single();
      if (error) throw error;
      const row = data as unknown as ComprobanteEdit;
      let contrato_id: string | null = null;
      if (row.contrato_producto_id) {
        const { data: cp, error: cpErr } = await supabase
          .from("contrato_producto")
          .select("contrato_id")
          .eq("id", row.contrato_producto_id)
          .single();
        if (cpErr) throw cpErr;
        contrato_id = (cp as { contrato_id: string }).contrato_id;
      }
      return { ...row, contrato_id };
    },
  });
  const editando = !!editingId;
  const editListo = !editando || !!editQ.data;

  // Precarga. Va DESPUÉS del efecto de apertura (mismo commit: corre luego de
  // los valores por defecto). Se setea directo, sin los onPick* que limpian
  // los campos dependientes.
  useEffect(() => {
    if (!open || !editQ.data) return;
    const r = editQ.data;
    const str = (n: number | null) => (n == null ? "" : String(n));
    setClasificacion(clasificacionMecA(r.clasificacion, !!r.contrato_producto_id));
    setFecha(r.fecha ?? "");
    setRuc(r.ruc ?? "");
    setProveedor(r.proveedor ?? "");
    setCuentas(r.cuentas ?? "");
    setClaseDoc(normClaseDoc(r.clase_doc));
    setNumDoc(r.num_doc ?? "");
    setTc(str(r.tipo_cambio));
    setPen(str(r.importe_soles));
    // USD: el IGV se muestra en dólares (igv_soles ÷ T.C).
    const usdGuardado = normMoneda(r.moneda) === "USD";
    setMoneda(usdGuardado ? "USD" : "PEN");
    setIgv(
      usdGuardado && r.igv_soles != null && r.tipo_cambio
        ? String(Math.round((r.igv_soles / r.tipo_cambio) * 100) / 100)
        : str(r.igv_soles),
    );
    setExonerado(!!r.exonerado_igv);
    setMotivoExon(r.motivo_exoneracion ?? "");
    setUsd(str(r.importe_usd));
    setGlosa(r.concepto ?? "");
    setUrlDocumento(r.url_documento ?? "");
    setSocio(r.socio ?? "");
    setNotaRegularizacion(r.nota_regularizacion ?? "");
    if (r.contrato_producto_id) {
      setContratoId(r.contrato_id ?? "");
      setProductoId(r.contrato_producto_id);
    } else {
      setActividadId(r.actividad_id ?? "");
      setFuente((r.fuente ?? "") as Fuente | "");
      setTipoGastoCodigo(r.tipo_gasto ?? "");
    }
  }, [open, editQ.data]);

  // Al editar, la clasificación solo puede cambiar dentro de su familia
  // (con contrato / sin contrato): así un comprobante de contrato guarda el
  // mismo contrato_producto_id.
  const clasifOptions = editQ.data
    ? clasifOptionsBase.filter((o) => !!o.conContrato === !!editQ.data!.contrato_producto_id)
    : clasifOptionsBase;

  // === CLASE DE DOCUMENTO (catálogo clase_documento) ===
  // Mismas reglas que Mec B: se ofrecen las de captura (activo AND NOT
  // es_sistema). Una clase guardada fuera de captura se conserva como opción
  // extra al editar. RUC / serie / IGV salen de la fila del catálogo; sin fila
  // no se exige nada extra.
  const clases = useClaseDocumento();
  const claseSel = claseDoc ? (clases.porCodigo.get(claseDoc) ?? null) : null;
  const claseDocGuardada = normClaseDoc(editQ.data?.clase_doc);
  const claseGuardadaFueraDeCaptura =
    !!claseDocGuardada && !clases.captura.some((c: ClaseDocumento) => c.codigo === claseDocGuardada);
  const exigeRuc = !!claseSel?.exige_ruc;
  const exigeSerie = !!claseSel?.exige_serie;
  // El catálogo decide si número / RUC se ven y con qué etiqueta (por defecto,
  // las de Mec A). Un campo exigido nunca se oculta. Ocultar no borra el
  // estado: al guardar, un registro nuevo manda NULL en el campo oculto y uno
  // existente conserva el valor guardado (ver payload).
  const mostrarSerie = !claseSel || claseSel.mostrar_serie !== false || exigeSerie;
  const mostrarRuc = !claseSel || claseSel.mostrar_ruc !== false || exigeRuc;
  const etiquetaSerie = claseSel?.etiqueta_serie || "Número de comprobante";
  const etiquetaRuc = claseSel?.etiqueta_ruc || "RUC";
  // IGV forzado a 0 y bloqueado: exonerado, o clase que no admite IGV.
  const claseSinIgv = !!claseSel && !claseSel.admite_igv;
  const igvCero = exonerado || claseSinIgv;

  // === CON VINCULO ===
  const contratosQ = useQuery({
    queryKey: ["mecA-contratos", entidadId],
    enabled: open && conVinculo && !!entidadId,
    queryFn: async (): Promise<ContratoOpt[]> => {
      const { data, error } = await supabase
        .from("contrato")
        .select("id, num_contrato, proveedor_nombre, proveedor_doc, moneda, contrato_producto(fuente)")
        .eq("entidad_id", entidadId)
        .eq("mecanismo", "A")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ContratoOpt[];
    },
  });

  const productosQ = useQuery({
    queryKey: ["mecA-productos", contratoId],
    enabled: conVinculo && !!contratoId,
    queryFn: async (): Promise<ProductoOpt[]> => {
      const { data, error } = await supabase
        .from("contrato_producto")
        .select("id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, fuente, monto_soles, monto_usd, url_entregable, nombre_socio")
        .eq("contrato_id", contratoId)
        // A9 — Los productos ya ejecutados antes del corte de jun-2026 no
        // admiten comprobante: su pago ya está contado en la carga histórica.
        // No se ofrecen para que nadie llene el formulario en vano. El rechazo
        // de `fn_check_sobregiro_entregable` sigue siendo la red de seguridad:
        // esto no lo reemplaza. El selector de Mec B / trimestral
        // (clasificacion-cascade) lee `v_entregable_saldo`, que ya los excluye.
        .eq("ejecutado_pre_corte", false)
        .order("num_producto");
      if (error) throw error;
      // Doble cast vía unknown: los tipos generados de Supabase aún no incluyen
      // contrato_producto.url_entregable ni nombre_socio (columnas existentes en DB), así que el
      // select la tipa como SelectQueryError. Mismo idiom que usan los hosts del
      // tablero (`as unknown as ContratoRow[]`) para esta misma columna.
      return (data ?? []) as unknown as ProductoOpt[];
    },
  });

  const producto = useMemo(
    () => (productosQ.data ?? []).find((p) => p.id === productoId) ?? null,
    [productosQ.data, productoId],
  );

  // Pre-relleno del enlace con la url_entregable ACTUAL del producto elegido.
  // Deps = [productoId, producto]: se ejecuta al cambiar de producto o cuando el
  // fetch resuelve; NO al escribir en el input (producto mantiene su identidad),
  // así el usuario puede corregir el enlace sin que se sobreescriba.
  useEffect(() => {
    setUrlEntregable(producto?.url_entregable ?? "");
  }, [productoId, producto]);

  // Fuente RESUELTA del gasto: heredada del entregable en con-contrato; elegida
  // por el usuario en sin-contrato. Gobierna la visibilidad/obligatoriedad del
  // Socio y la línea de ayuda contextual. "" hasta que se resuelve.
  const fuenteResuelta: Fuente | "" = conVinculo ? (producto?.fuente ?? "") : fuente;

  const actividadInfoQ = useQuery({
    queryKey: ["mecA-act", producto?.actividad_id],
    enabled: !!producto?.actividad_id,
    queryFn: async () => {
      const { data } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion")
        .eq("id", producto!.actividad_id)
        .maybeSingle();
      return data as ActividadOpt | null;
    },
  });

  const tgFromProductoQ = useQuery({
    queryKey: ["mecA-tg-prod", producto?.tipo_gasto_cat_id],
    enabled: !!producto?.tipo_gasto_cat_id,
    queryFn: async () => {
      const { data } = await supabase
        .from("tipo_gasto_catalogo")
        .select("id, codigo, etiqueta")
        .eq("id", producto!.tipo_gasto_cat_id)
        .maybeSingle();
      return data as { id: string; codigo: string; etiqueta: string } | null;
    },
  });

  // Saldo VIVO del entregable seleccionado (v_entregable_saldo)
  const saldoQ = useQuery({
    queryKey: ["mecA-entregable-saldo", productoId],
    enabled: conVinculo && !!productoId,
    queryFn: async (): Promise<EntregableSaldo | null> => {
      const { data, error } = await supabase
        .from("v_entregable_saldo" as never)
        .select("monto_soles, pagado_soles, saldo_soles, monto_usd, pagado_usd, moneda, saldo_moneda, pct_pagado, estado_pago")
        .eq("contrato_producto_id", productoId)
        .maybeSingle();
      if (error) return null;
      return (data ?? null) as EntregableSaldo | null;
    },
  });

  // F4: montos del entregable en la moneda del contrato.
  const saldoUsd = normMoneda(saldoQ.data?.moneda) === "USD";

  // === SIN VINCULO ===
  const tgCatalogoQ = useQuery({
    queryKey: ["mecA-tg-catalogo"],
    enabled: open && !conVinculo,
    queryFn: async (): Promise<TipoGastoOpt[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("id, codigo, etiqueta, orden")
        .eq("mecanismo", "A")
        .eq("activo", true)
        .order("orden");
      if (error) throw error;
      return (data ?? []) as TipoGastoOpt[];
    },
  });

  // === SOCIO (desplegable obligatorio en CM/CNM) ===
  // SOCIOS-F1: v_socios_entidad por entidad y fuente. El valor se envía tal
  // cual viene de la vista (el trigger lo compara con recursos_ppto.nombre_socio).
  const llevaSocio = fuenteConSocio(fuenteResuelta);
  const { opciones: socioOpciones, isLoading: sociosLoading } = useSociosEntidad(
    entidadId,
    fuenteResuelta,
    open,
  );
  // Producto de contrato CM con socio definido: el socio se hereda y se bloquea.
  const socioBloqueado = conVinculo && producto?.fuente === "CM" && !!producto?.nombre_socio;
  useEffect(() => {
    if (socioBloqueado && producto?.nombre_socio) setSocio(producto.nombre_socio);
  }, [socioBloqueado, producto]);

  // === LÍNEAS (sin contrato) ===
  // FE-LOTE1-MECA: fuente → socio (CM) → actividades del socio con saldo →
  // tipos de ese socio en esa actividad, con su saldo (como la reasignación).
  const lineasSinVinculo = useLineasCaptura(
    entidadId,
    fuente,
    fuenteConSocio(fuente) ? socio : null,
    actividadId,
    open && !conVinculo,
  );
  // REAS-F3b-6: solo las líneas con presupuesto o movimiento (con contrato no
  // se filtra: la línea la fija el producto del contrato).
  const tiposConLinea = useMemo(
    () =>
      lineasSinVinculo.ofrecibles
        ? (tgCatalogoQ.data ?? []).filter((t) => lineasSinVinculo.ofrecibles!.has(t.codigo))
        : [],
    [tgCatalogoQ.data, lineasSinVinculo.ofrecibles],
  );
  const tiposSinPpto = useMemo(
    () => (tgCatalogoQ.data ?? []).filter((t) => lineasSinVinculo.sinPresupuesto.has(t.codigo)),
    [tgCatalogoQ.data, lineasSinVinculo.sinPresupuesto],
  );
  const sinLineaSinVinculo =
    !!lineasSinVinculo.codigos && tiposConLinea.length === 0 && tiposSinPpto.length === 0;

  // Con contrato: la línea la fija el producto; si el socio elegido no tiene
  // línea para ese tipo, se avisa (el trigger igual lo rechaza).
  const lineasConVinculo = useTiposConLinea(
    producto?.actividad_id,
    producto?.fuente,
    socio,
    open && conVinculo && !!producto && producto.fuente !== "CNM",
  );
  const sinLineaConVinculo =
    !!lineasConVinculo.codigos &&
    !!tgFromProductoQ.data?.codigo &&
    !lineasConVinculo.codigos.has(tgFromProductoQ.data.codigo);

  // REAS-F3e: lo elegido se precarga en la reasignación como destino.
  const destinoConVinculo = {
    fuente: producto?.fuente,
    socio,
    actividad: producto?.actividad_id,
    tipo: tgFromProductoQ.data?.codigo,
  };
  const destinoSinVinculo = { fuente, socio, actividad: actividadId, tipo: tipoGastoCodigo };

  // Nota de regularización: obligatoria si el trimestre de la fecha está
  // cerrado (anterior a 2026-Q3 o con el financiero enviado). Solo anticipa
  // a la BD, que decide igual.
  const requiereNota = useTrimestreCerrado(entidadId, periodoDesdeFecha(fecha));

  // Campos dependientes (sin contrato): fuente → socio (CM) → actividad →
  // tipo. Al cambiar uno se limpian los que dependen de él.
  const onPickFuente = (f: Fuente) => {
    if (f === fuente) return;
    setFuente(f);
    setSocio("");
    setActividadId("");
    setTipoGastoCodigo("");
  };
  const onPickSocio = (s: string) => {
    if (s === socio) return;
    setSocio(s);
    setActividadId("");
    setTipoGastoCodigo("");
  };
  const onPickActividad = (id: string) => {
    if (id === actividadId) return;
    setActividadId(id);
    setTipoGastoCodigo("");
  };
  const onPickProducto = (id: string) => {
    setProductoId(id);
    setSocio("");
  };

  const onPickContrato = (id: string) => {
    setContratoId(id);
    setProductoId("");
    setSocio("");
    // Prefill EDITABLE del pagador desde el contrato (contrato.proveedor_nombre /
    // proveedor_doc). El usuario puede sobrescribir: puede pagar un tercero.
    const c = (contratosQ.data ?? []).find((x) => x.id === id);
    if (c) {
      setProveedor(c.proveedor_nombre ?? "");
      setRuc(c.proveedor_doc ?? "");
      // Contrato en dólares: preselecciona Dólares (el usuario puede cambiarla).
      setMoneda(normMoneda(c.moneda));
    }
  };

  // USD-MECA: PEN e IGV (S/) calculados (solo lectura) cuando la moneda es USD.
  const penCalculado =
    enUsd && Number(usd) > 0 && Number(tc) > 0 ? aSoles(Number(usd), Number(tc)) : null;
  const igvSolesCalculado = !enUsd
    ? null
    : igvCero
      ? 0
      : igv.trim() !== "" && Number(tc) > 0
        ? aSoles(Number(igv), Number(tc))
        : null;

  const submit = async () => {
    if (!clasificacion) { toast.error("Selecciona la clasificación del comprobante"); return; }
    if (!fecha) { toast.error("Falta la fecha"); return; }
    // Un comprobante viejo guardado sin clase se puede editar sin forzarla.
    if (!claseDoc && (!editando || claseDocGuardada)) {
      toast.error("Falta el tipo de comprobante"); return;
    }
    if (exigeSerie && !numDoc.trim()) {
      toast.error(`Falta el campo «${etiquetaSerie}» (obligatorio para ${claseSel?.etiqueta ?? claseDoc})`);
      return;
    }
    if (exigeRuc && !ruc.trim()) {
      toast.error(`Falta el campo «${etiquetaRuc}» (obligatorio para ${claseSel?.etiqueta ?? claseDoc})`);
      return;
    }
    if (!tc || Number(tc) <= 0) { toast.error("Tipo de cambio inválido"); return; }
    if (!enUsd && (!pen || Number(pen) <= 0)) { toast.error("Importe PEN inválido"); return; }
    if (!usd || Number(usd) <= 0) { toast.error("Importe USD inválido (se digita a mano)"); return; }
    if (exonerado) {
      if (!motivoExon.trim()) { toast.error("Indica el motivo de exoneración del IGV"); return; }
    } else if (
      !claseSinIgv &&
      (igv.trim() === "" || Number.isNaN(Number(igv)) || Number(igv) < 0)
    ) {
      toast.error("Falta el IGV (digita 0 si no aplica)"); return;
    }
    if (enUsd && !igvCero && Number(igv) >= Number(usd)) {
      toast.error("El IGV (USD) debe ser menor que el total en DÓLARES"); return;
    }
    if (requiereNota && !notaRegularizacion.trim()) {
      toast.error(NOTA_TRIMESTRE_CERRADO_FALTA);
      return;
    }
    // Socio obligatorio en CM/CNM. En SECO no se exige (se guarda socio = null).
    if (llevaSocio && !socio) { toast.error("Selecciona el socio que aporta la contrapartida"); return; }

    if (!editListo) return;
    // Periodo que se envía: al crear, el del selector; al editar, el guardado
    // (recalcularlo rompería las regularizaciones). La BD lo mueve al trimestre
    // de la fecha si ese está abierto. Sin selector (otras superficies), el de
    // la fecha.
    const periodo =
      (editingId ? editQ.data?.periodo : periodoSelector) || periodoDesdeFecha(fecha);
    if (!periodo) { toast.error("Fecha inválida"); return; }

    let payload: Record<string, unknown>;

    if (conVinculo) {
      if (!contratoId) { toast.error("Selecciona el contrato"); return; }
      if (!productoId || !producto) { toast.error("Selecciona el producto del contrato"); return; }
      if (producto.fuente === "CNM") {
        toast.error("El producto del contrato tiene fuente CNM y no admite comprobantes monetarios.");
        return;
      }
      // Enlace del entregable obligatorio a nivel de campo (con-contrato). Como se
      // pre-rellena con la URL actual del producto, en pagos siguientes ya viene lleno.
      if (!urlEntregable.trim()) { toast.error("Falta el enlace del producto (entregable)"); return; }
      // Resolver tipo_gasto via tipo_gasto_cat_id → catálogo.codigo (NUNCA leer contrato_producto.tipo_gasto)
      const tipoGastoResuelto = tgFromProductoQ.data?.codigo;
      if (!tipoGastoResuelto) {
        toast.error("No se pudo resolver el tipo de gasto del producto del contrato.");
        return;
      }
      payload = {
        contrato_producto_id: productoId,
        actividad_id: producto.actividad_id,
        fuente: producto.fuente,
        tipo_gasto: tipoGastoResuelto,
        clasificacion,
      };
    } else {
      if (!actividadId) { toast.error("Selecciona la actividad"); return; }
      if (!fuente) { toast.error("Selecciona la fuente"); return; }
      if (!tipoGastoCodigo) { toast.error("Selecciona el tipo de recurso"); return; }
      if (lineasSinVinculo.sinPresupuesto.has(tipoGastoCodigo)) {
        toast.error("Sin presupuesto: primero reasigna");
        return;
      }
      if (lineasSinVinculo.codigos && !lineasSinVinculo.codigos.has(tipoGastoCodigo)) {
        toast.error("No existe la línea: primero reasigna");
        return;
      }
      payload = {
        contrato_producto_id: null,
        actividad_id: actividadId,
        fuente,
        tipo_gasto: tipoGastoCodigo,
        clasificacion,
      };
    }

    payload = {
      ...payload,
      fecha,
      // Campo oculto por la clase: en un registro NUEVO se guarda NULL; al
      // EDITAR se conserva el valor guardado.
      ruc: !editando && !mostrarRuc ? null : (ruc.trim() || null),
      proveedor: proveedor.trim() || null,
      cuentas: cuentas.trim() || null,
      clase_doc: claseDoc.trim() || null,
      num_doc: !editando && !mostrarSerie ? null : (numDoc.trim() || null),
      tipo_cambio: Number(tc),
      // USD: soles = round(USD × T.C, 2); el IGV digitado está en dólares.
      importe_soles: enUsd ? aSoles(Number(usd), Number(tc)) : Number(pen),
      igv_soles: igvCero ? 0 : enUsd ? aSoles(Number(igv), Number(tc)) : Number(igv),
      exonerado_igv: exonerado,
      motivo_exoneracion: exonerado ? motivoExon.trim() : null,
      importe_usd: Number(usd),
      // CM/CNM llevan socio, tal cual viene de v_socios_entidad (el trigger
      // compara exacto con recursos_ppto.nombre_socio). SECO → socio = null.
      socio: llevaSocio ? socio : null,
      // Obligatoria solo con fecha anterior al corte; si no aplica, NULL.
      nota_regularizacion: requiereNota ? notaRegularizacion.trim() : null,
      // No escribir valor_venta_soles ni total_registro_usd: son columnas generadas.
      concepto: glosa.trim() || null,
      // Opcional: vacío se guarda como NULL (nunca cadena vacía).
      url_documento: urlDocumento.trim() || null,
      periodo,
      moneda,
    };

    setSaving(true);
    // Edición: UPDATE de la misma fila (con contrato, el contrato_producto_id
    // es el mismo: contrato y producto quedan bloqueados). Alta: INSERT.
    // Una UPDATE que la RLS filtra no da error: vuelve con 0 filas.
    let sinFilas = false;
    let error: { message: string } | null = null;
    // Trimestre donde quedó el registro, según la BD.
    let periodoFinal: string | null = null;
    if (editingId) {
      const res = await supabase
        .from("comprobantes")
        .update(payload as never)
        .eq("id", editingId)
        .select("id, periodo");
      error = res.error;
      sinFilas = !res.error && (res.data ?? []).length === 0;
      periodoFinal = (res.data?.[0] as { periodo: string | null } | undefined)?.periodo ?? null;
    } else {
      const res = await supabase
        .from("comprobantes")
        .insert({ ...payload, is_demo: false } as never)
        .select("periodo")
        .single();
      error = res.error;
      periodoFinal = (res.data as { periodo: string | null } | null)?.periodo ?? null;
    }
    if (sinFilas) {
      setSaving(false);
      toast.error("No tienes permisos para registrar comprobantes en esta actividad.");
      return;
    }
    if (error) {
      setSaving(false);
      // P0001: sobregiro de entregable u otro raise() del backend. Mostrar limpio.
      const msg = error.message || "";
      if (/Sobregiro de entregable/i.test(msg)) {
        const m = msg.match(/S\/([\d.,]+).+?S\/([\d.,]+).+?S\/([\d.,]+).+?S\/([\d.,]+)/);
        if (m) {
          toast.error(`Este entregable ya no tiene saldo: contratado S/${m[4]}, ya pagado S/${m[1]}. No se puede registrar este gasto.`);
        } else {
          toast.error("Este entregable ya no tiene saldo para este pago.");
        }
      } else if (/row-level security|policy/i.test(msg)) {
        toast.error("No tienes permisos para registrar comprobantes en esta actividad.");
      } else {
        // Los triggers ya escriben el mensaje para la entidad: va tal cual.
        toast.error(msg);
      }
      return;
    }

    // Persistir el enlace del entregable SOLO si cambió respecto al valor actual
    // del producto (dirty-check): evita un write innecesario y un borrado accidental.
    // Primer comprobante (producto sin URL): actual = "" y la nueva difiere → UPDATE.
    // Segundo comprobante sin corregir el enlace: no difiere → no hay UPDATE.
    if (conVinculo && producto) {
      const urlNueva = urlEntregable.trim();
      const urlActual = (producto.url_entregable ?? "").trim();
      if (urlNueva && urlNueva !== urlActual) {
        const { error: upErr } = await supabase
          .from("contrato_producto")
          .update({ url_entregable: urlNueva } as never)
          .eq("id", productoId);
        if (upErr) {
          setSaving(false);
          toast.error("El comprobante se guardó, pero no se pudo actualizar el enlace del entregable. Vuelve a intentarlo desde otro pago.");
          if (periodoFinal && periodoFinal !== periodoSelector) onGuardado?.(periodoFinal);
          onSaved?.();
          onOpenChange(false);
          return;
        }
        // Refrescar los productos del contrato para que el enlace se relea bien
        // (pre-relleno correcto en el próximo comprobante del mismo producto).
        queryClient.invalidateQueries({ queryKey: ["mecA-productos", contratoId] });
      }
    }

    setSaving(false);
    avisarPeriodoGuardado(
      periodoFinal,
      periodoSelector,
      editingId ? "Comprobante actualizado" : "Comprobante registrado",
      onGuardado,
    );
    onSaved?.();
    onOpenChange(false);
  };

  const inputCls = "w-full h-9 rounded-md border border-input bg-background px-3 text-sm";
  const labelCls = "block text-xs space-y-1";

  // IGV digitado: en soles es IGV (S/); en dólares, IGV (USD).
  const igvEditable = (
    <label className={labelCls}>
      <span className="text-muted-foreground">IGV ({enUsd ? "USD" : "S/"}) *</span>
      <input
        type="text"
        inputMode="decimal"
        className={cn(inputCls, igvCero && "opacity-60")}
        value={igvCero ? "0.00" : formatMontoDisplay(igv)}
        disabled={igvCero}
        onChange={(e) => setIgv(limpiarMonto(e.target.value))}
      />
      <span className="block text-[10px] text-muted-foreground">
        {exonerado
          ? "Exonerado: IGV = 0."
          : claseSinIgv
            ? `${claseSel?.etiqueta ?? claseDoc} no admite IGV: IGV = 0.`
            : enUsd
              ? "En dólares, menor que DÓLARES (0 si no aplica)."
              : "Se digita a mano (0 si no aplica). El neto (valor de venta) = PEN − IGV."}
      </span>
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editando ? "Editar comprobante" : "Registrar comprobante"} (Detallado de Gastos · Mec A)
          </DialogTitle>
        </DialogHeader>

        {/* CLASIFICACIÓN DEL COMPROBANTE — un solo desplegable (estilo Mec B).
            La clasificación elegida DERIVA el modo: {Contrato, Acuerdo de
            servicios} → con-contrato (selector de contrato/producto + fuente
            heredada); Gasto directo → sin-contrato (fuente elegible). */}
        <div className="rounded-md border border-border bg-muted/30 p-3 space-y-1">
          <div className="text-xs font-medium mb-2">Clasificación del comprobante</div>
          <label className={labelCls}>
            <span className="text-muted-foreground">Clasificación *</span>
            <select
              className={inputCls}
              value={clasificacion}
              onChange={(e) => {
                setClasificacion(e.target.value as ClasificacionMecA | "");
                // Cambia de dónde sale la fuente (producto ↔ elección): el
                // socio depende de ella y se limpia.
                setSocio("");
              }}
            >
              <option value="">Selecciona…</option>
              {clasifOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <span className="block text-[10px] text-muted-foreground">
              {!clasificacion
                ? "Elige la clasificación para continuar."
                : conVinculo
                  ? "Pago contra entregable de contrato: selecciona el contrato/producto; la fuente se hereda del entregable."
                  : "Gasto sin contrato: elige la fuente: SECO o contrapartida monetaria (CM)."}
            </span>
          </label>
          {/* SOCIOS-F1e: con contrato, Contrato + Producto van aquí arriba
              (como Contrato + Entregable en Mec B), para que la fuente heredada
              se llene antes de bajar al resto del formulario. */}
          {conVinculo && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              <label className={labelCls}>
                <span className="text-muted-foreground">Número de contrato *</span>
                <select
                  className={inputCls}
                  value={contratoId}
                  onChange={(e) => onPickContrato(e.target.value)}
                  disabled={!!editQ.data?.contrato_producto_id}
                >
                  <option value="">
                    {contratosQ.isLoading
                      ? "Cargando…"
                      : (contratosQ.data ?? []).length === 0
                        ? "Sin contratos Mecanismo A registrados"
                        : "Selecciona contrato…"}
                  </option>
                  {(contratosQ.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.num_contrato} · {fuentesContrato(c.contrato_producto)} · {simboloMoneda(c.moneda)} —{" "}
                      {c.proveedor_nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelCls}>
                <span className="text-muted-foreground">Número de producto *</span>
                <select
                  className={inputCls}
                  value={productoId}
                  onChange={(e) => onPickProducto(e.target.value)}
                  disabled={!contratoId || !!editQ.data?.contrato_producto_id}
                >
                  <option value="">
                    {!contratoId
                      ? "Elige primero un contrato"
                      : productosQ.isLoading
                        ? "Cargando…"
                        : (productosQ.data ?? []).length === 0
                          ? "Sin productos disponibles para comprobante"
                          : "Selecciona producto…"}
                  </option>
                  {(productosQ.data ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      P{p.num_producto} — {p.nombre ?? "(sin nombre)"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>

        {/* Destino del gasto / Fuente — bloque prominente.
            sin-contrato: botones seleccionables SECO / CM (persiste `fuente`).
            con-contrato: fuente heredada del producto, como etiqueta. */}
        <div className="rounded-md border border-border bg-muted/30 p-3 mt-1">
          <div className="text-xs font-medium mb-2">
            {conVinculo ? "Destino del gasto / Fuente *" : "Fuente / Contrapartida *"}
          </div>
          {conVinculo ? (
            // SOCIOS-F1d: con contrato la fuente viene FIJA del contrato
            // (producto): se muestra como dato heredado, sin selector.
            <div className="text-sm">
              {producto ? (
                <>
                  <span className="inline-flex items-center rounded-md border border-foreground/30 bg-background px-2.5 py-1 text-sm font-semibold">
                    {FUENTE_LABEL_HEREDADA[producto.fuente] ?? producto.fuente}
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FUENTE_OPTIONS_SIN_CONTRATO.map((opt) => (
                <label
                  key={opt.value}
                  className={cn(
                    "flex items-center gap-2 rounded-md border p-2 text-sm cursor-pointer",
                    fuente === opt.value ? "border-foreground bg-background" : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="fuente-mec-a"
                    value={opt.value}
                    checked={fuente === opt.value}
                    onChange={() => onPickFuente(opt.value as Fuente)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          )}
          {/* Línea de ayuda contextual — reacciona a la fuente RESUELTA. */}
          {fuenteResuelta === "SECO" ? (
            <div className="text-[10px] text-muted-foreground mt-2">
              Gasto con cargo al financiamiento SECO. El USD se digita a mano (no se calcula como PEN ÷ TC).
            </div>
          ) : fuenteResuelta === "CM" ? (
            <div className="text-[10px] text-muted-foreground mt-2">
              Aporte de contrapartida monetaria. Indica el socio que cubre el gasto.
            </div>
          ) : fuenteResuelta === "CNM" ? (
            <div className="text-[10px] text-muted-foreground mt-2">
              Aporte de contrapartida no monetaria (valorizado), con cargo a la actividad elegida.
            </div>
          ) : null}
          {/* FE-LOTE1-MECA — sin contrato: socio (CM) → actividad → tipo, como
              en la reasignación. Hasta elegir el socio, actividad y tipo
              quedan deshabilitados. */}
          {!conVinculo && (
            <div className="grid grid-cols-1 gap-3 pt-3">
              {llevaSocio && (
                <label className={labelCls}>
                  <span className="text-muted-foreground">Socio *</span>
                  <select
                    className={inputCls}
                    value={socio}
                    onChange={(e) => onPickSocio(e.target.value)}
                  >
                    <option value="">
                      {sociosLoading
                        ? "Cargando…"
                        : socioOpciones.length === 0
                          ? "Sin socios disponibles"
                          : "Selecciona socio…"}
                    </option>
                    {socioOpciones.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className={cn(labelCls, "min-w-0")}>
                <span className="text-muted-foreground">Actividad *</span>
                <ActividadLineaSelect
                  actividades={lineasSinVinculo.actividades ?? []}
                  value={actividadId}
                  onChange={onPickActividad}
                  disabled={!lineasSinVinculo.actividades || lineasSinVinculo.actividades.length === 0}
                  placeholder={placeholderActividad({
                    fuente,
                    llevaSocio,
                    socio,
                    isLoading: lineasSinVinculo.isLoading,
                    isError: lineasSinVinculo.isError,
                    actividades: lineasSinVinculo.actividades,
                  })}
                />
              </div>
              {/* Tipo: solo los de ese socio en esa actividad, con su saldo. */}
              <label className={labelCls}>
                <span className="text-muted-foreground">Tipo de recurso *</span>
                <select
                  className={inputCls}
                  value={tipoGastoCodigo}
                  onChange={(e) => setTipoGastoCodigo(e.target.value)}
                  disabled={!lineasSinVinculo.ofrecibles || tiposConLinea.length === 0}
                >
                  <option value="">
                    {llevaSocio && !socio
                      ? "Elige primero el socio"
                      : !actividadId
                        ? "Elige primero la actividad"
                        : tgCatalogoQ.isLoading || lineasSinVinculo.isLoading
                          ? "Cargando…"
                          : tiposConLinea.length === 0
                            ? "Sin líneas disponibles"
                            : "Selecciona tipo de recurso…"}
                  </option>
                  {tiposConLinea.map((t) => (
                    <option key={t.id} value={t.codigo}>
                      {etiquetaConSaldo(
                        t.etiqueta,
                        lineasSinVinculo.saldoPorCodigo.get(t.codigo),
                        lineasSinVinculo.disponiblePorCodigo.get(t.codigo),
                      )}
                    </option>
                  ))}
                </select>
                <SobregiroAviso
                  className="mt-1"
                  saldo={lineasSinVinculo.saldoPorCodigo.get(tipoGastoCodigo)}
                />
                <SinPresupuestoAviso
                  className="mt-1"
                  tipos={tiposSinPpto}
                  destino={destinoSinVinculo}
                />
              </label>
              {sinLineaSinVinculo && <SinLineaAviso destino={destinoSinVinculo} />}
              {/* Siempre visible, debajo de actividad y tipo. */}
              <ReasignarEnlace destino={destinoSinVinculo} />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          <label className={labelCls}>
            <span className="text-muted-foreground">Fecha *</span>
            <input type="date" className={inputCls} value={fecha} max={hoyLima()} onChange={(e) => setFecha(e.target.value)} />
          </label>
          <label className={labelCls}>
            <span className="text-muted-foreground">Nombre del proveedor</span>
            <input className={inputCls} value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
          </label>
          <label className={labelCls}>
            <span className="text-muted-foreground">Cuentas</span>
            <input className={inputCls} value={cuentas} onChange={(e) => setCuentas(e.target.value)} />
          </label>

          {requiereNota && (
            <label className={`${labelCls} md:col-span-2`}>
              <span className="text-muted-foreground">Nota de regularización *</span>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[56px]"
                value={notaRegularizacion}
                onChange={(e) => setNotaRegularizacion(e.target.value)}
                placeholder={NOTA_TRIMESTRE_CERRADO_PLACEHOLDER}
              />
              <span className="block text-[10px] text-muted-foreground">
                {NOTA_TRIMESTRE_CERRADO_HINT}.
              </span>
            </label>
          )}

          {conVinculo ? (
            <>
              {/* Socio del producto CM: si el producto trae nombre_socio se
                  hereda y se bloquea; si no, se elige de v_socios_entidad. */}
              {producto?.fuente === "CM" && (
                <label className={`${labelCls} md:col-span-2`}>
                  <span className="text-muted-foreground">Socio *</span>
                  <select
                    className={cn(inputCls, socioBloqueado && "opacity-70 cursor-not-allowed")}
                    value={socio}
                    onChange={(e) => setSocio(e.target.value)}
                    disabled={socioBloqueado}
                  >
                    {socioBloqueado ? (
                      <option value={producto.nombre_socio ?? ""}>{producto.nombre_socio}</option>
                    ) : (
                      <>
                        <option value="">
                          {sociosLoading
                            ? "Cargando…"
                            : socioOpciones.length === 0
                              ? "Sin socios disponibles"
                              : "Selecciona socio…"}
                        </option>
                        {socioOpciones.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {socioBloqueado && (
                    <span className="block text-[10px] text-muted-foreground">
                      Socio definido en el producto del contrato.
                    </span>
                  )}
                  {sinLineaConVinculo && <SinLineaAviso className="mt-1" destino={destinoConVinculo} />}
                </label>
              )}

              {producto && (
                <label className={`${labelCls} md:col-span-2`}>
                  <span className="text-muted-foreground">Enlace del producto (entregable) *</span>
                  <input
                    type="text"
                    className={inputCls}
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
                    Obligatorio. Es el entregable del producto del contrato, no el sustento del
                    comprobante. Se guarda en el producto; en pagos siguientes del mismo producto
                    ya viene pre-rellenado.
                  </span>
                </label>
              )}

              {producto && (
                <div className="md:col-span-2 rounded-md border border-border bg-muted/30 p-3 text-xs space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    Heredado del producto del contrato (solo lectura)
                  </div>
                  <div>
                    <span className="text-muted-foreground">Actividad:</span>{" "}
                    <span className="font-mono">{actividadInfoQ.data?.codigo ?? "—"}</span>
                    {actividadInfoQ.data?.descripcion && (
                      <span className="text-muted-foreground"> · {actividadInfoQ.data.descripcion}</span>
                    )}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Tipo de gasto:</span>{" "}
                    {tgFromProductoQ.data?.etiqueta ?? tgFromProductoQ.data?.codigo ?? "—"}
                  </div>
                  {!sinLineaConVinculo && <ReasignarEnlace destino={destinoConVinculo} />}
                  {/* La fuente heredada se muestra (bloqueada) en el bloque
                      "Destino del gasto / Fuente" de arriba. */}
                </div>
              )}

              {producto && (
                <div className="md:col-span-2 rounded-md border border-sky-300 bg-sky-50 dark:bg-sky-950/20 p-3 text-xs space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-sky-800 dark:text-sky-300">
                    Saldo del entregable (v_entregable_saldo)
                  </div>
                  {saldoQ.isLoading ? (
                    <div className="text-muted-foreground">Cargando saldo…</div>
                  ) : saldoQ.data ? (
                    <>
                      <div className="flex flex-wrap gap-4">
                        <span><span className="text-muted-foreground">Contratado:</span> <span className="font-medium">{fmtMontoMoneda((saldoUsd ? saldoQ.data.monto_usd : saldoQ.data.monto_soles) ?? 0, saldoQ.data.moneda)}</span></span>
                        <span><span className="text-muted-foreground">Pagado:</span> <span className="font-medium">{fmtMontoMoneda((saldoUsd ? saldoQ.data.pagado_usd : saldoQ.data.pagado_soles) ?? 0, saldoQ.data.moneda)}</span></span>
                        <span><span className="text-muted-foreground">Saldo:</span> <span className={`font-semibold ${Number(saldoQ.data.saldo_moneda ?? 0) <= 0 ? "text-red-700" : "text-emerald-700"}`}>{fmtMontoMoneda(saldoQ.data.saldo_moneda ?? 0, saldoQ.data.moneda)}</span></span>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-muted-foreground">Estado de pago:</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          saldoQ.data.estado_pago === "pagado" ? "bg-emerald-100 text-emerald-800" :
                          saldoQ.data.estado_pago === "parcial" ? "bg-amber-100 text-amber-800" :
                          "bg-muted text-muted-foreground"
                        }`}>{saldoQ.data.estado_pago}</span>
                        {saldoQ.data.pct_pagado != null && (
                          <span className="text-muted-foreground text-[10px]">{Number(saldoQ.data.pct_pagado).toFixed(1)}%</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="text-muted-foreground">Sin información de saldo.</div>
                  )}
                </div>
              )}
            </>
          ) : null}

          {/* Tipo de comprobante desde el catálogo clase_documento: la clase
              decide si número y RUC se piden, se ocultan y con qué etiqueta. */}
          <label className={labelCls}>
            <span className="text-muted-foreground">Tipo de comprobante *</span>
            <select className={inputCls} value={claseDoc} onChange={(e) => setClaseDoc(e.target.value)}>
              <option value="">{clases.isLoading ? "Cargando…" : "Selecciona…"}</option>
              {clases.captura.map((c: ClaseDocumento) => (
                <option key={c.codigo} value={c.codigo}>{c.etiqueta}</option>
              ))}
              {claseGuardadaFueraDeCaptura && (
                <option value={claseDocGuardada}>
                  {etiquetaClaseDoc(claseDocGuardada, clases.porCodigo)}
                </option>
              )}
            </select>
            {claseSel?.ayuda && (
              <span className="block text-[10px] text-muted-foreground">{claseSel.ayuda}</span>
            )}
          </label>
          {mostrarSerie && (
            <label className={labelCls}>
              <span className="text-muted-foreground">
                {etiquetaSerie}{exigeSerie ? " *" : ""}
              </span>
              <input
                className={inputCls}
                value={numDoc}
                onChange={(e) => setNumDoc(e.target.value)}
                placeholder={exigeSerie || !claseSel ? "F001-00123" : "Opcional"}
              />
            </label>
          )}
          {mostrarRuc && (
            <label className={labelCls}>
              <span className="text-muted-foreground">
                {etiquetaRuc}{exigeRuc ? " *" : ""}
              </span>
              <input
                className={inputCls}
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
                placeholder={exigeRuc || !claseSel ? "20XXXXXXXXX" : "Opcional"}
              />
            </label>
          )}

          <label className={labelCls}>
            <span className="text-muted-foreground">Moneda *</span>
            <select
              className={inputCls}
              value={moneda}
              onChange={(e) => setMoneda(e.target.value as MonedaContrato)}
            >
              <option value="PEN">Soles</option>
              <option value="USD">Dólares</option>
            </select>
            <span className="block text-[10px] text-muted-foreground">
              {enUsd
                ? "En dólares: digita DÓLARES, IGV (USD) y T.C; los soles se calculan."
                : "En soles: digita PEN, IGV (S/), T.C y DÓLARES."}
            </span>
          </label>
          <label className={labelCls}>
            <span className="text-muted-foreground">T.C *</span>
            <input type="text" inputMode="decimal" className={inputCls} value={formatMontoDisplay(tc)} onChange={(e) => setTc(limpiarMonto(e.target.value))} />
            {/* FE-B6: nota fija junto al TC de la contrapartida (texto literal Mec A). */}
            {fuente === "CM" && (
              <span className="block text-[10px] text-muted-foreground">{notaTipoCambio("A")}</span>
            )}
          </label>
          <label className={labelCls}>
            <span className="text-muted-foreground">PEN total (importe S/){enUsd ? "" : " *"}</span>
            {enUsd ? (
              <>
                <input
                  type="text"
                  className={cn(inputCls, "opacity-60")}
                  value={penCalculado == null ? "" : formatMontoDisplay(penCalculado.toFixed(2))}
                  readOnly
                  disabled
                />
                <span className="block text-[10px] text-muted-foreground">
                  Calculado: DÓLARES × T.C (solo lectura).
                </span>
              </>
            ) : (
              <input type="text" inputMode="decimal" className={inputCls} value={formatMontoDisplay(pen)} onChange={(e) => setPen(limpiarMonto(e.target.value))} />
            )}
          </label>
          {/* IGV editable: en soles va aquí (IGV (S/)); en dólares va junto a
              DÓLARES (IGV (USD)) y aquí se muestra el IGV (S/) calculado. */}
          {enUsd ? (
            <label className={labelCls}>
              <span className="text-muted-foreground">IGV (S/)</span>
              <input
                type="text"
                className={cn(inputCls, "opacity-60")}
                value={igvSolesCalculado == null ? "" : formatMontoDisplay(igvSolesCalculado.toFixed(2))}
                readOnly
                disabled
              />
              <span className="block text-[10px] text-muted-foreground">
                Calculado: IGV (USD) × T.C (solo lectura).
              </span>
            </label>
          ) : (
            igvEditable
          )}
          <label className={labelCls}>
            <span className="text-muted-foreground">DÓLARES (USD) *</span>
            <input type="text" inputMode="decimal" className={inputCls} value={formatMontoDisplay(usd)} onChange={(e) => setUsd(limpiarMonto(e.target.value))} />
            <span className="block text-[10px] text-muted-foreground">
              {enUsd
                ? "Total del comprobante en dólares."
                : "Se digita a mano. No se calcula como PEN ÷ TC."}
            </span>
          </label>
          {enUsd && igvEditable}
          <label className={labelCls}>
            <span className="text-muted-foreground">Exonerado de IGV</span>
            <span className="flex items-center gap-2 h-9 text-sm">
              <input
                type="checkbox"
                checked={exonerado}
                onChange={(e) => setExonerado(e.target.checked)}
              />
              Sí, exonerado (p. ej. selva)
            </span>
          </label>
          <label className={labelCls}>
            <span className="text-muted-foreground">
              Motivo de exoneración {exonerado ? "*" : ""}
            </span>
            <input
              className={cn(inputCls, !exonerado && "opacity-60")}
              value={motivoExon}
              onChange={(e) => setMotivoExon(e.target.value)}
              disabled={!exonerado}
              placeholder="Ej. Operación en zona de selva (Ley 27037)"
            />
          </label>

          <label className={`${labelCls} md:col-span-2`}>
            <span className="text-muted-foreground">Enlace de sustento del comprobante</span>
            <input
              type="text"
              className={inputCls}
              value={urlDocumento}
              onChange={(e) => setUrlDocumento(e.target.value)}
              placeholder="Pega aquí el enlace a la carpeta o archivo de sustento (opcional)"
            />
            {urlDocumento.trim() && !/^https?:\/\//i.test(urlDocumento.trim()) && (
              <span className="block text-[10px] text-amber-700">
                Aviso: el enlace debería empezar con http:// o https://
              </span>
            )}
            <span className="block text-[10px] text-muted-foreground">
              Opcional. Es el sustento de ESTE comprobante
              {conVinculo ? " (distinto del enlace del producto (entregable))" : ""}.
            </span>
          </label>

          <label className={`${labelCls} md:col-span-2`}>
            <span className="text-muted-foreground">Glosa</span>
            <textarea
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[72px]"
              value={glosa}
              onChange={(e) => setGlosa(e.target.value)}
            />
          </label>
        </div>

        <p className="text-[11px] text-muted-foreground pt-1">
          Los campos marcados con * son obligatorios
        </p>

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-9 px-4 rounded-md border border-border text-sm hover:bg-muted"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || !editListo}
            onClick={submit}
            className="h-9 px-4 rounded-md bg-foreground text-background text-sm font-medium hover:bg-foreground/90 disabled:opacity-50"
          >
            {saving ? "Guardando…" : !editListo ? "Cargando…" : "Guardar comprobante"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
