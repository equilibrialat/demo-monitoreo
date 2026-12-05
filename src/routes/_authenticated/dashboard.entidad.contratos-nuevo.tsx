import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { limpiarMonto, formatMontoDisplay } from "@/lib/monto-mask";
import { useParamsContratos } from "@/lib/system-config";
import {
  fetchTdrDetalle,
  QK_TDR,
  QK_TDR_CAMPANA,
  QK_TDR_CONTRATOS,
  QK_TDR_DETALLE,
} from "@/lib/tdr";
import { formatFechaCorta } from "@/lib/fecha";
import {
  seleccionTcCompleta,
  tcDeSeleccion,
  useRemesasConSaldo,
  useTcRemesaEnUso,
  type SeleccionTc,
} from "@/lib/contrato-tc";
import { ContratoTcSelector } from "@/components/contrato-tc-selector";
import { FechaDmaInput } from "@/components/fecha-dma-input";
import {
  evaluarLineas,
  llaveLinea,
  QK_SALDO_LINEAS_CONTRATO,
  SaldoLineasPanel,
  useSaldoLineasContrato,
  type LineaUso,
} from "@/components/saldo-lineas-panel";
import {
  etiquetaConSaldo,
  textoSobregiro,
  useLineasCaptura,
  useSociosEntidad,
} from "@/lib/use-socios-entidad";
import { ActividadLineaSelect, placeholderActividad } from "@/components/actividad-linea-select";
import {
  ReasignarEnlace,
  SinLineaAviso,
  SinPresupuestoAviso,
} from "@/components/sin-linea-aviso";
import { formatoEtiquetaTipo } from "@/lib/tipo-gasto-etiqueta";
import { invalidarTrasCambioContrato } from "@/lib/contrato-invalidar";
import { MOTIVO_CONTRATO_CON_COMPROBANTES } from "@/components/contratos-tablero";
import {
  fmtMontoMoneda,
  normMoneda,
  type EditarContratoCabecera,
  type EditarContratoProducto,
  type MonedaContrato,
  type RegistrarContratoCabecera,
  type RegistrarContratoProducto,
} from "@/lib/contrato-moneda-tipos";

export const Route = createFileRoute(
  "/_authenticated/dashboard/entidad/contratos-nuevo",
)({
  component: Page,
  head: () => ({ meta: [{ title: "Registrar contrato / acuerdo · Monitoreo demo" }] }),
  // El contrato del Mec B nace de un TDR aprobado: `?tdr=<uuid>` trae el TDR de
  // origen y prellena el formulario. Mismo precedente de lectura de search que
  // dashboard.entidad.reasignaciones.nueva.tsx:21.
  //
  // Edición: `?contrato=<uuid>` abre el mismo formulario cargado con el
  // contrato y guarda con fn_editar_contrato (misma pantalla, sin ruta nueva).
  validateSearch: (s: Record<string, unknown>): { tdr?: string; contrato?: string } => ({
    tdr: typeof s.tdr === "string" ? s.tdr : undefined,
    contrato: typeof s.contrato === "string" ? s.contrato : undefined,
  }),
});

type Clase = "contrato" | "acuerdo_servicios";
type Mecanismo = "A" | "B";
// F4: la fuente va una sola vez, en la cabecera. Un contrato es SECO o CM,
// nunca CNM, y no se parte entre partidas.
type FuenteContrato = "SECO" | "CM";

type TipoGastoOpt = { id: string; codigo: string; etiqueta: string; orden: number | null };
type ActividadOpt = { id: string; codigo: string; descripcion: string };

type Producto = {
  // Clave estable de la fila en pantalla (el id del producto o uno temporal):
  // quitar una fila no debe pasarle el estado de otra.
  key: string;
  // contrato_producto.id: solo en edición, en los productos que ya existen.
  id?: string;
  // En edición, los productos nuevos no tienen número: lo asigna la BD.
  num_producto: number | null;
  nombre: string;
  actividad_id: string;
  // Código de tipo_gasto_catalogo: es la llave de la línea (recursos_ppto.
  // tipo_gasto_cat). El uuid del catálogo se resuelve al enviar.
  tipo_codigo: string;
  // Monto en la moneda del contrato.
  monto: string;
  plazo_limite_entrega: string;
  // A9 — Producto ya pagado antes del corte de jun-2026 (carga histórica).
  ejecutado_pre_corte: boolean;
};

let secuenciaFila = 0;
function claveTemporal(): string {
  secuenciaFila += 1;
  return `nuevo-${secuenciaFila}`;
}

function nuevoProducto(num: number | null): Producto {
  return {
    key: claveTemporal(),
    num_producto: num,
    nombre: "",
    actividad_id: "",
    tipo_codigo: "",
    monto: "",
    plazo_limite_entrega: "",
    ejecutado_pre_corte: false,
  };
}

function fmtPEN(n: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n);
}

function fmtUsd(n: number) {
  return `USD ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Monto de producto: OBLIGATORIO pero admite 0 explícito. Hay productos que
// legítimamente no se pagan (plan de trabajo, diagnóstico), así que el piso es
// >= 0. Vacío, no numérico o negativo siguen siendo inválidos.
function montoValido(v: string): boolean {
  if (v.trim() === "") return false;
  const n = parseFloat(v);
  return Number.isFinite(n) && n >= 0;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function useEntidad(entidadId: string | null) {
  return useQuery({
    queryKey: ["entidad-mec-nombre", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo")
        .eq("id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; nombre: string; mecanismo: Mecanismo } | null;
    },
  });
}

function useActividadesEntidad(entidadId: string | null) {
  return useQuery({
    queryKey: ["entidad-actividades-form", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: res, error: e1 } = await supabase
        .from("resultados").select("id").eq("entidad_id", entidadId!);
      if (e1) throw e1;
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return [];
      const { data: prods, error: e2 } = await supabase
        .from("productos").select("id").in("resultado_id", rIds);
      if (e2) throw e2;
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return [];
      const { data, error } = await supabase
        .from("actividades").select("id, codigo, descripcion").in("producto_id", pIds).order("codigo");
      if (error) throw error;
      return (data ?? []) as ActividadOpt[];
    },
  });
}

function useTipoGasto(mecanismo: Mecanismo | undefined) {
  return useQuery({
    queryKey: ["tipo-gasto-cat", mecanismo],
    enabled: !!mecanismo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("id, codigo, etiqueta, mecanismo, activo, orden")
        .eq("mecanismo", mecanismo!)
        .eq("activo", true)
        .order("orden");
      if (error) throw error;
      return (data ?? []) as TipoGastoOpt[];
    },
  });
}

// MEC-A-42: herencia read-only del último contrato de la entidad. UNA query,
// solo lectura, sin DDL/DML. Trae la `clase` de cabecera y las líneas para
// derivar la `fuente` de la primera. Si la entidad no tiene historial → null.
// En edición no se hereda nada: la query ni corre.
function useUltimoContrato(entidadId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["ultimo-contrato-herencia", entidadId],
    enabled: enabled && !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contrato")
        .select("clase, contrato_producto(fuente, num_producto)")
        .eq("entidad_id", entidadId!)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as {
        clase: Clase;
        contrato_producto: { fuente: string; num_producto: number }[] | null;
      } | null;
    },
    staleTime: 5 * 60_000,
  });
}

// ── Edición ────────────────────────────────────────────────────────────────
// Contrato a editar, con sus productos. `moneda`, `tc_referencia`, `tdr_id`
// y `contrato_producto.nombre_socio` no están en types.ts: la lectura va
// casteada. El filtro por entidad va además de la RLS.
type ProductoEdicion = {
  id: string;
  num_producto: number;
  nombre: string | null;
  actividad_id: string;
  tipo_gasto_cat_id: string;
  monto_soles: number | null;
  monto_usd: number | null;
  plazo_limite_entrega: string | null;
  ejecutado_pre_corte: boolean;
  fuente: string | null;
  nombre_socio: string | null;
};

type ContratoEdicion = {
  id: string;
  num_contrato: string;
  clase: Clase;
  proveedor_nombre: string;
  proveedor_doc: string | null;
  proveedor_doc_tipo: string | null;
  objetivo: string | null;
  fecha_inicio: string | null;
  vigencia_fin: string | null;
  moneda: string | null;
  tc_referencia: number | null;
  // TC del contrato (Mec B): remesa o manual con nota.
  tc_remesa_id: string | null;
  tc_origen: string | null;
  tc_nota: string | null;
  tdr_id: string | null;
  productos: ProductoEdicion[] | null;
};

function useContratoEdicion(contratoId: string | undefined, entidadId: string | null) {
  return useQuery({
    queryKey: ["contrato-edicion", contratoId ?? null, entidadId],
    enabled: !!contratoId && !!entidadId,
    // Se carga una sola vez en el formulario: no hace falta refrescarla
    // mientras se edita.
    staleTime: Infinity,
    queryFn: async (): Promise<ContratoEdicion | null> => {
      const { data, error } = await supabase
        .from("contrato" as never)
        .select(
          "id, num_contrato, clase, proveedor_nombre, proveedor_doc, proveedor_doc_tipo, objetivo, fecha_inicio, vigencia_fin, moneda, tc_referencia, tc_remesa_id, tc_origen, tc_nota, tdr_id, productos:contrato_producto(id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, monto_soles, monto_usd, plazo_limite_entrega, ejecutado_pre_corte, fuente, nombre_socio)",
        )
        .eq("id" as never, contratoId as never)
        .eq("entidad_id" as never, entidadId as never)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as unknown as ContratoEdicion | null;
    },
  });
}

// Si algún producto del contrato ya tiene comprobantes, la BD rechaza la
// edición: la pantalla lo dice antes y no deja guardar.
function useProductosConComprobante(prodIds: string[]) {
  const key = prodIds.slice().sort().join(",");
  return useQuery({
    // Clave propia: la del tablero guarda un Set con otra forma.
    queryKey: ["contrato-edicion-con-comprobante", key],
    enabled: prodIds.length > 0,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase
        .from("comprobantes")
        .select("contrato_producto_id")
        .in("contrato_producto_id", prodIds)
        .limit(1);
      if (error) throw error;
      return (data ?? []).length > 0;
    },
  });
}

// Lo que la línea tenía del producto original (para no perder el tipo al
// cargar).
type ProductoOriginal = {
  actividad_id: string;
  tipo_codigo: string;
};

function Page() {
  const { usuario } = useAuth();
  const entidadId = usuario?.entidad_id ?? null;
  const { tdr: tdrSearch, contrato: contratoParam } = Route.useSearch();
  const modoEdicion = !!contratoParam;
  // En edición el TDR de origen no se toca: se ignora un `?tdr=` que venga.
  const tdrParam = modoEdicion ? undefined : tdrSearch;
  const navigate = useNavigate();
  // Interruptor de puerta directa del Mec B. Se lee de su propio grupo, no del
  // de los topes: si la llave existe y es `false` la puerta se cierra aunque
  // falte algún tope. Si el parámetro no está disponible la puerta queda
  // ABIERTA: la base valida igual, y cerrarla por un parámetro que no se pudo
  // leer dejaría a la entidad sin poder registrar nada.
  const { puertaDirectaB, estadoPuerta } = useParamsContratos();
  const entQ = useEntidad(entidadId);
  const mecanismo = entQ.data?.mecanismo;
  const actsQ = useActividadesEntidad(entidadId);
  const tipoGastoQ = useTipoGasto(mecanismo);
  const qc = useQueryClient();

  // La RPC recibe el uuid del catálogo; el formulario trabaja con el código.
  const tgIdByCodigo = useMemo(() => {
    const m: Record<string, string> = {};
    (tipoGastoQ.data ?? []).forEach((t) => { m[t.codigo] = t.id; });
    return m;
  }, [tipoGastoQ.data]);

  const [clase, setClase] = useState<Clase>("contrato");
  const [numContrato, setNumContrato] = useState("");
  const [proveedorNombre, setProveedorNombre] = useState("");
  const [proveedorDocTipo, setProveedorDocTipo] = useState<string>("");
  const [proveedorDoc, setProveedorDoc] = useState("");
  const [objetivo, setObjetivo] = useState("");
  const [fechaInicio, setFechaInicio] = useState("");
  // A2: "Fecha fin" se retira del formulario por decisión de producto. El
  // vencimiento del contrato lo da `vigencia_fin`; el de cada entregable, su
  // propio `plazo_limite_entrega`. La columna `contrato.fecha_fin` NO se
  // elimina: sigue en base, y el fallback `vigencia_fin ?? fecha_fin` de las
  // pantallas de seguimiento se mantiene para los contratos ya cargados.
  const [vigenciaFin, setVigenciaFin] = useState("");
  // Marcado de campo "tocado" para las dos fechas obligatorias: el aviso se
  // muestra al salir del campo vacío, específico por campo.
  const [fechaInicioTocada, setFechaInicioTocada] = useState(false);
  const [vigenciaFinTocada, setVigenciaFinTocada] = useState(false);
  // F4: fuente, socio y moneda van una sola vez, en la cabecera.
  const [fuente, setFuente] = useState<FuenteContrato | "">("");
  const [socio, setSocio] = useState("");
  const [moneda, setMoneda] = useState<MonedaContrato>("PEN");
  // TC de referencia: solo contrato en soles del Mec A. Lo guarda la función,
  // que calcula con él el USD de cada producto.
  const [tcReferencia, setTcReferencia] = useState("");
  // Mec B: TC de referencia del contrato (remesa o manual con nota). En
  // registro se preselecciona la remesa en uso; en edición se precarga lo
  // guardado y solo se envía si la entidad lo cambia (si no, la BD conserva).
  const [selTc, setSelTc] = useState<SeleccionTc>({ modo: "" });
  const [tcTocado, setTcTocado] = useState(false);
  const cambiarSelTc = (v: SeleccionTc) => {
    setSelTc(v);
    setTcTocado(true);
  };
  const [productos, setProductos] = useState<Producto[]>([nuevoProducto(1)]);
  // Error de la función tal cual ("Contrato: …" o "Producto N: …").
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  // Dólares solo en el Mec A. En el Mec B el contrato es siempre en soles y
  // se convierte con la remesa (sin TC).
  const monedaEfectiva: MonedaContrato = mecanismo === "A" ? moneda : "PEN";
  const pideTc = mecanismo === "A" && monedaEfectiva === "PEN";
  const tcNum = parseFloat(tcReferencia);
  const tcValido = Number.isFinite(tcNum) && tcNum > 0;
  const llevaSocio = fuente === "CM";

  const socios = useSociosEntidad(entidadId, fuente, llevaSocio);

  // MEC-A-42: sembrar defaults heredados (clase + fuente del último contrato).
  // Se aplican una sola vez y solo si el campo sigue en su valor inicial. La
  // fuente heredada solo se usa si es SECO o CM.
  const ultimoContratoQ = useUltimoContrato(entidadId, !modoEdicion);
  const herenciaAplicada = useRef(false);
  useEffect(() => {
    if (herenciaAplicada.current) return;
    // Edición: los valores salen del contrato, no del último registrado.
    if (modoEdicion) {
      herenciaAplicada.current = true;
      return;
    }
    if (!entidadId) return;
    if (!ultimoContratoQ.isFetched) return; // espera a que la query realmente corra
    herenciaAplicada.current = true; // intento único (haya o no historial / error)
    const ult = ultimoContratoQ.data;
    if (!ult) return; // entidad sin contrato previo → form arranca vacío
    if (ult.clase) {
      setClase((prev) => (prev === "contrato" ? ult.clase : prev));
    }
    const lineas = ult.contrato_producto ?? [];
    const primera = lineas.length
      ? [...lineas].sort((a, b) => (a.num_producto ?? 0) - (b.num_producto ?? 0))[0]
      : null;
    const f = primera?.fuente;
    if (f === "SECO" || f === "CM") setFuente((prev) => (prev === "" ? f : prev));
  }, [entidadId, modoEdicion, ultimoContratoQ.isFetched, ultimoContratoQ.data]);

  // ── Edición: carga del contrato ────────────────────────────────────────────
  const contratoQ = useContratoEdicion(contratoParam, entidadId);
  const contratoEd = contratoQ.data ?? null;

  // Mec B: opciones del TC (remesas con saldo + la del contrato en edición) y
  // la remesa en uso como sugerencia.
  const remesasQ = useRemesasConSaldo(
    entidadId,
    mecanismo === "B",
    contratoEd?.tc_origen === "remesa" ? contratoEd.tc_remesa_id : null,
  );
  const tcEnUsoQ = useTcRemesaEnUso(entidadId, mecanismo === "B");
  // Saldo en vivo: una sola lectura al abrir (en edición, con el id del
  // contrato); el recálculo es en el navegador.
  const saldoLineasQ = useSaldoLineasContrato(entidadId, modoEdicion ? (contratoParam ?? null) : null);
  const tcSugerido = useRef(false);
  useEffect(() => {
    if (tcSugerido.current || modoEdicion || mecanismo !== "B") return;
    if (!tcEnUsoQ.isFetched) return;
    tcSugerido.current = true;
    const enUso = tcEnUsoQ.data;
    if (enUso) setSelTc((prev) => (prev.modo === "" ? { modo: "remesa", remesaId: enUso.desembolso_id } : prev));
  }, [modoEdicion, mecanismo, tcEnUsoQ.isFetched, tcEnUsoQ.data]);
  const prodIdsEd = useMemo(
    () => (contratoEd?.productos ?? []).map((p) => p.id),
    [contratoEd],
  );
  const comprobQ = useProductosConComprobante(prodIdsEd);
  const conComprobantes = modoEdicion && comprobQ.data === true;
  // Mientras no se sepa si hay comprobantes no se deja guardar.
  const comprobantesListo = !modoEdicion || prodIdsEd.length === 0 || comprobQ.isSuccess;

  // Fuente, socio y productos tal como estaban, para conservar el tipo de una
  // línea que quedó en cero.
  const [original, setOriginal] = useState<{
    fuente: string;
    socio: string;
    productos: Map<string, ProductoOriginal>;
  } | null>(null);

  // Se carga una sola vez por contrato (mismo patrón que el prellenado del
  // TDR). Espera el catálogo: el formulario trabaja con el código del tipo.
  const cargadoContrato = useRef<string | null>(null);
  useEffect(() => {
    const d = contratoQ.data;
    const cat = tipoGastoQ.data;
    if (!d || !cat) return;
    if (cargadoContrato.current === d.id) return;
    cargadoContrato.current = d.id;
    const codigoPorId = new Map(cat.map((t) => [t.id, t.codigo]));
    const enUsd = normMoneda(d.moneda) === "USD";
    const prods = [...(d.productos ?? [])].sort((a, b) => a.num_producto - b.num_producto);
    // F4: la fuente y el socio van en la cabecera; en BD viven en cada producto.
    const f = prods[0]?.fuente;
    const fuenteCargada: FuenteContrato | "" = f === "SECO" || f === "CM" ? f : "";
    const socioCargado = fuenteCargada === "CM" ? (prods[0]?.nombre_socio ?? "") : "";

    setClase(d.clase);
    setNumContrato(d.num_contrato ?? "");
    setProveedorNombre(d.proveedor_nombre ?? "");
    setProveedorDocTipo(d.proveedor_doc_tipo ?? "");
    setProveedorDoc(d.proveedor_doc ?? "");
    setObjetivo(d.objetivo ?? "");
    setFechaInicio(d.fecha_inicio ?? "");
    setVigenciaFin(d.vigencia_fin ?? "");
    setFuente(fuenteCargada);
    setSocio(socioCargado);
    setMoneda(normMoneda(d.moneda));
    setTcReferencia(d.tc_referencia == null ? "" : String(d.tc_referencia));
    // Mec B: TC guardado del contrato.
    if (d.tc_origen === "remesa" && d.tc_remesa_id) {
      setSelTc({ modo: "remesa", remesaId: d.tc_remesa_id });
    } else if (d.tc_origen === "manual" && d.tc_referencia != null) {
      setSelTc({ modo: "manual", tc: String(d.tc_referencia), nota: d.tc_nota ?? "" });
    } else {
      setSelTc({ modo: "" });
    }
    setTcTocado(false);
    const origMap = new Map<string, ProductoOriginal>();
    const filas: Producto[] = prods.map((p) => {
      const tipo = codigoPorId.get(p.tipo_gasto_cat_id) ?? "";
      const monto = enUsd ? p.monto_usd : p.monto_soles;
      origMap.set(p.id, {
        actividad_id: p.actividad_id,
        tipo_codigo: tipo,
      });
      return {
        key: p.id,
        id: p.id,
        num_producto: p.num_producto,
        nombre: p.nombre ?? "",
        actividad_id: p.actividad_id,
        tipo_codigo: tipo,
        monto: monto == null ? "" : String(monto),
        plazo_limite_entrega: p.plazo_limite_entrega ?? "",
        ejecutado_pre_corte: !!p.ejecutado_pre_corte,
      };
    });
    setProductos(filas.length > 0 ? filas : [nuevoProducto(null)]);
    setOriginal({ fuente: fuenteCargada, socio: socioCargado, productos: origMap });
  }, [contratoQ.data, tipoGastoQ.data]);

  // ── Contrato que nace de un TDR aprobado ───────────────────────────────────
  // El TDR trae productos (número, monto en soles y actividad) y el enlace al
  // documento. Todo lo prellenado es EDITABLE.
  const tdrQ = useQuery({
    queryKey: [QK_TDR_DETALLE, tdrParam ?? null],
    enabled: !!tdrParam,
    queryFn: () => fetchTdrDetalle(tdrParam!),
  });
  const tdrOrigen = tdrQ.data?.tdr ?? null;
  const tdrAprobado = tdrOrigen?.estado === "aprobado";

  // Prellenado: una sola vez por TDR cargado y solo si está aprobado.
  const prellenadoTdr = useRef<string | null>(null);
  useEffect(() => {
    const d = tdrQ.data;
    if (!d || d.tdr.estado !== "aprobado") return;
    if (prellenadoTdr.current === d.tdr.id) return;
    prellenadoTdr.current = d.tdr.id;
    if (d.productos.length > 0) {
      setProductos(
        d.productos.map((tp) => ({
          ...nuevoProducto(tp.num_producto),
          num_producto: tp.num_producto,
          // El TDR está en soles; el contrato en soles usa el mismo monto.
          monto: tp.monto_soles == null ? "" : String(tp.monto_soles),
          // La actividad sale del producto del TDR; la de cabecera queda de
          // respaldo si la del producto viene nula.
          actividad_id: tp.actividad_id ?? d.tdr.actividad_id ?? "",
        })),
      );
    }
  }, [tdrQ.data]);

  const total = useMemo(
    () => productos.reduce((acc, p) => acc + (parseFloat(p.monto) || 0), 0),
    [productos],
  );

  const rotulo = clase === "contrato" ? "contrato" : "acuerdo de servicios";
  // "Tipo de recurso" en Mec A, "Tipo de gasto" en Mec B.
  const rotuloTipo = mecanismo === "A" ? "Tipo de recurso" : "Tipo de gasto";

  const updateProd = (key: string, patch: Partial<Producto>) =>
    setProductos((arr) => arr.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  // Registro: el siguiente número en orden. Edición: sin número (la BD le da
  // el siguiente al guardar).
  const addProd = () =>
    setProductos((arr) => [
      ...arr,
      nuevoProducto(
        modoEdicion
          ? null
          : Math.max(0, ...arr.map((p) => p.num_producto ?? 0)) + 1,
      ),
    ]);

  // Plazo con texto que no es fecha válida y completa, por `key` de fila.
  const [plazoInvalido, setPlazoInvalido] = useState<Record<string, boolean>>({});
  const marcarPlazoInvalido = (key: string, invalido: boolean) =>
    setPlazoInvalido((m) => (!!m[key] === invalido ? m : { ...m, [key]: invalido }));

  const removeProd = (key: string) =>
    setProductos((arr) => (arr.length <= 1 ? arr : arr.filter((p) => p.key !== key)));

  // Cambiar fuente o socio cambia las líneas disponibles: el tipo elegido en
  // cada producto deja de valer.
  const limpiarTipos = () =>
    setProductos((arr) => arr.map((p) => (p.tipo_codigo ? { ...p, tipo_codigo: "" } : p)));
  const cambiarFuente = (f: FuenteContrato) => {
    if (f === fuente) return;
    setFuente(f);
    setSocio("");
    limpiarTipos();
  };
  const cambiarSocio = (s: string) => {
    if (s === socio) return;
    setSocio(s);
    limpiarTipos();
  };

  // El número puede faltar solo en un producto nuevo de la edición.
  const numValido = (p: Producto) =>
    p.num_producto == null
      ? modoEdicion && !p.id
      : Number.isFinite(p.num_producto) && p.num_producto > 0;
  const productosValidos = productos.every(
    (p) =>
      p.actividad_id &&
      p.tipo_codigo &&
      !!tgIdByCodigo[p.tipo_codigo] &&
      montoValido(p.monto) &&
      numValido(p),
  );
  const numsConValor = productos.map((p) => p.num_producto).filter((n) => n != null);
  const numsUnicos = new Set(numsConValor).size === numsConValor.length;
  // Regla 4: al menos un producto con monto > 0 (los de 0 van al lado).
  const hayMontoPositivo = productos.some((p) => (parseFloat(p.monto) || 0) > 0);

  // ── Saldo en vivo por línea ────────────────────────────────────────────────
  // TC de conversión: Mec B → el TC elegido (remesa o manual); Mec A en soles →
  // el TC SUNAT; Mec A en dólares → sin conversión (el monto ya es USD).
  const tcLineas: number | null =
    mecanismo === "B"
      ? (tcDeSeleccion(selTc, remesasQ.data ?? [], tcEnUsoQ.data) ??
        (selTc.modo === "" && Number(contratoEd?.tc_referencia) > 0
          ? Number(contratoEd!.tc_referencia)
          : null))
      : mecanismo === "A" && monedaEfectiva === "PEN" && tcValido
        ? tcNum
        : null;
  // Devuelve además la línea de cada producto (por su `key` de fila), para
  // marcar en rojo los productos cuya línea está en rojo sin otra cuenta.
  const { lineasEvaluadas, lineaDeProducto } = useMemo(() => {
    const lineaDeProducto = new Map<string, string>();
    if (!fuente || (fuente === "CM" && !socio)) return { lineasEvaluadas: [], lineaDeProducto };
    const actPorId = new Map<string, ActividadOpt>(
      (actsQ.data ?? []).map((a: ActividadOpt) => [a.id, a] as const),
    );
    const tipoPorCodigo = new Map<string, TipoGastoOpt>(
      (tipoGastoQ.data ?? []).map((t: TipoGastoOpt) => [t.codigo, t] as const),
    );
    const usos = new Map<string, LineaUso>();
    for (const p of productos) {
      // Los productos pre-corte no comprometen saldo.
      if (p.ejecutado_pre_corte) continue;
      const tgId = p.tipo_codigo ? tgIdByCodigo[p.tipo_codigo] : undefined;
      if (!p.actividad_id || !tgId) continue;
      const key = llaveLinea(p.actividad_id, fuente, tgId, socio);
      lineaDeProducto.set(p.key, key);
      const m = parseFloat(p.monto);
      const monto = Number.isFinite(m) ? m : 0;
      const usd =
        mecanismo === "A" && monedaEfectiva === "USD"
          ? monto
          : tcLineas
            ? round2(monto / tcLineas)
            : null;
      const prev = usos.get(key);
      if (prev) {
        prev.esteContratoUsd =
          prev.esteContratoUsd == null || usd == null ? null : round2(prev.esteContratoUsd + usd);
        continue;
      }
      const t = tipoPorCodigo.get(p.tipo_codigo);
      const etiqueta = [
        actPorId.get(p.actividad_id)?.codigo ?? "Actividad",
        t ? formatoEtiquetaTipo(mecanismo ?? null, t.etiqueta, t.orden) : p.tipo_codigo,
        fuente === "CM" ? `CM · ${socio}` : fuente,
      ].join(" · ");
      usos.set(key, { key, etiqueta, esteContratoUsd: usd });
    }
    return {
      lineasEvaluadas: evaluarLineas([...usos.values()], saldoLineasQ.data),
      lineaDeProducto,
    };
  }, [
    productos, fuente, socio, mecanismo, monedaEfectiva, tcLineas, tgIdByCodigo,
    actsQ.data, tipoGastoQ.data, saldoLineasQ.data,
  ]);
  const lineasRojas = new Set(
    lineasEvaluadas.filter((l) => l.estado.tono === "rojo").map((l) => l.key),
  );
  const hayLineaRoja = lineasRojas.size > 0;
  // Plazo con texto que no es una fecha válida y completa (vacío es válido).
  const hayPlazoInvalido = productos.some((p) => plazoInvalido[p.key]);
  // Saldo del selector de tipo: el mismo `disponible_usd` que usa el panel
  // (fn_saldo_lineas_contrato, misma llave de línea). En edición ya incluye lo
  // que este contrato reserva. Sin dato (cargando o sin línea): sin saldo.
  const disponibleLinea = (actividadId: string, tipoCodigo: string): number | undefined => {
    const tgId = tgIdByCodigo[tipoCodigo];
    if (!fuente || !actividadId || !tgId || !saldoLineasQ.data) return undefined;
    const fila = saldoLineasQ.data.get(llaveLinea(actividadId, fuente, tgId, socio));
    return fila ? Number(fila.disponible_usd ?? 0) : undefined;
  };
  const productoEnRojo = (p: Producto) => {
    const k = lineaDeProducto.get(p.key);
    return !!k && lineasRojas.has(k);
  };

  // A2: fecha de inicio y vigencia obligatorias. La vigencia es la fecha con
  // la que la plataforma avisa que un contrato está por vencer.
  const faltaFechaInicio = fechaInicio.trim().length === 0;
  const faltaVigenciaFin = vigenciaFin.trim().length === 0;

  // Mec B: el TC manual exige TC > 0 y nota. Una remesa elegida basta. Sin
  // elección: en registro la BD pone la remesa en uso; en edición conserva.
  const tcBValido =
    mecanismo !== "B" || selTc.modo === "" || seleccionTcCompleta(selTc);
  // Qué claves de TC lleva p_contrato (Mec B). En edición, solo si se tocó.
  const clavesTcB = (): { tc_remesa_id?: string; tc_referencia?: number; tc_nota?: string } => {
    if (mecanismo !== "B") return {};
    if (modoEdicion && !tcTocado) return {};
    if (selTc.modo === "remesa") return { tc_remesa_id: selTc.remesaId };
    if (selTc.modo === "manual")
      return { tc_referencia: Number(selTc.tc), tc_nota: selTc.nota.trim() };
    return {};
  };

  const puedeGuardar =
    !!entidadId &&
    !!mecanismo &&
    numContrato.trim().length > 0 &&
    proveedorNombre.trim().length > 0 &&
    !faltaFechaInicio &&
    !faltaVigenciaFin &&
    !!fuente &&
    (!llevaSocio || !!socio) &&
    (!pideTc || tcValido) &&
    tcBValido &&
    productos.length >= 1 &&
    productosValidos &&
    numsUnicos &&
    hayMontoPositivo &&
    // Saldo en vivo: ninguna línea sin presupuesto ni excedida (la BD sigue
    // siendo la guardia final al guardar).
    !hayLineaRoja &&
    !hayPlazoInvalido &&
    // Edición: el contrato cargado, sin comprobantes.
    (!modoEdicion || (!!original && comprobantesListo && !conComprobantes));

  // ── Edición: tipo conservado ───────────────────────────────────────────────
  // Solo si la fuente y el socio siguen siendo los del contrato (si no, es
  // otra línea). El saldo por línea lo da únicamente el panel de saldo en vivo.
  const mismaLinea =
    !!original && fuente === original.fuente && (fuente !== "CM" || socio === original.socio);
  const tipoOriginalDe = (p: Producto): string | undefined => {
    if (!p.id || !original || !mismaLinea) return undefined;
    const o = original.productos.get(p.id);
    return o && o.actividad_id === p.actividad_id ? o.tipo_codigo : undefined;
  };

  const mut = useMutation({
    mutationFn: async () => {
      if (!entidadId || !mecanismo || !fuente) throw new Error("Falta contexto de entidad.");

      if (modoEdicion && contratoParam) {
        // Mismo armado que el registro, sin entidad, sin TDR y sin fecha_fin
        // (la BD los conserva). Cada producto existente lleva su `id`; el
        // número de los nuevos lo asigna la BD.
        const cab: EditarContratoCabecera = {
          num_contrato: numContrato.trim(),
          proveedor_nombre: proveedorNombre.trim(),
          fuente,
          clase,
        };
        if (llevaSocio) cab.nombre_socio = socio;
        if (mecanismo === "A") cab.moneda = monedaEfectiva;
        if (pideTc) cab.tc_referencia = tcNum;
        Object.assign(cab, clavesTcB());
        if (proveedorDoc.trim()) cab.proveedor_doc = proveedorDoc.trim();
        if (proveedorDocTipo) cab.proveedor_doc_tipo = proveedorDocTipo;
        if (objetivo.trim()) cab.objetivo = objetivo.trim();
        if (fechaInicio) cab.fecha_inicio = fechaInicio;
        if (vigenciaFin) cab.vigencia_fin = vigenciaFin;

        const prods: EditarContratoProducto[] = productos.map((p) => {
          const o: EditarContratoProducto = {
            actividad_id: p.actividad_id,
            tipo_gasto_cat_id: tgIdByCodigo[p.tipo_codigo],
            monto: parseFloat(p.monto),
            ejecutado_pre_corte: p.ejecutado_pre_corte,
          };
          if (p.id) o.id = p.id;
          if (p.num_producto != null) o.num_producto = p.num_producto;
          if (p.nombre.trim()) o.nombre = p.nombre.trim();
          if (p.plazo_limite_entrega) o.plazo_limite_entrega = p.plazo_limite_entrega;
          return o;
        });

        // fn_editar_contrato aún no está en types.ts (ver contrato-moneda-tipos).
        const { data, error } = await supabase.rpc("fn_editar_contrato" as never, {
          p_contrato_id: contratoParam,
          p_contrato: cab,
          p_productos: prods,
        } as never);
        if (error) throw new Error(error.message);
        return data as unknown as string;
      }

      // El mecanismo NO se envía: la función lo toma de la entidad. Los
      // campos vacíos tampoco (un campo no reconocido es error).
      const cab: RegistrarContratoCabecera = {
        entidad_id: entidadId,
        num_contrato: numContrato.trim(),
        proveedor_nombre: proveedorNombre.trim(),
        fuente,
        clase,
      };
      if (llevaSocio) cab.nombre_socio = socio;
      if (mecanismo === "A") cab.moneda = monedaEfectiva;
      if (pideTc) cab.tc_referencia = tcNum;
      Object.assign(cab, clavesTcB());
      if (proveedorDoc.trim()) cab.proveedor_doc = proveedorDoc.trim();
      if (proveedorDocTipo) cab.proveedor_doc_tipo = proveedorDocTipo;
      if (objetivo.trim()) cab.objetivo = objetivo.trim();
      if (fechaInicio) cab.fecha_inicio = fechaInicio;
      if (vigenciaFin) cab.vigencia_fin = vigenciaFin;
      if (tdrParam) cab.tdr_id = tdrParam;

      const prods: RegistrarContratoProducto[] = productos.map((p) => {
        const o: RegistrarContratoProducto = {
          num_producto: p.num_producto ?? undefined,
          actividad_id: p.actividad_id,
          tipo_gasto_cat_id: tgIdByCodigo[p.tipo_codigo],
          monto: parseFloat(p.monto),
          ejecutado_pre_corte: p.ejecutado_pre_corte,
        };
        if (p.nombre.trim()) o.nombre = p.nombre.trim();
        if (p.plazo_limite_entrega) o.plazo_limite_entrega = p.plazo_limite_entrega;
        return o;
      });

      // fn_registrar_contrato aún no está en types.ts (ver contrato-moneda-tipos).
      const { data, error } = await supabase.rpc("fn_registrar_contrato" as never, {
        p_contrato: cab,
        p_productos: prods,
      } as never);
      if (error) throw new Error(error.message);
      return data as unknown as string;
    },
    onMutate: () => setErrorServidor(null),
    onSuccess: () => {
      if (modoEdicion) {
        toast.success("Contrato actualizado");
        invalidarTrasCambioContrato(qc);
        navigate({ to: "/dashboard/entidad/contratos" });
        return;
      }
      toast.success(`${clase === "contrato" ? "Contrato" : "Acuerdo"} registrado`);
      qc.invalidateQueries({ queryKey: ["contratos-entidad-v2"] });
      qc.invalidateQueries({ queryKey: ["lineas-captura"] });
      qc.invalidateQueries({ queryKey: [QK_SALDO_LINEAS_CONTRATO] });
      // Contrato nacido de un TDR: el TDR queda convertido, así que se refresca
      // lo que lo mira y se vuelve a la pantalla de TDR.
      if (tdrParam) {
        qc.invalidateQueries({ queryKey: [QK_TDR] });
        qc.invalidateQueries({ queryKey: [QK_TDR_CONTRATOS] });
        qc.invalidateQueries({ queryKey: [QK_TDR_CAMPANA] });
        navigate({ to: "/dashboard/entidad/tdr" });
        return;
      }
      // reset (la fuente, el socio, la moneda y el TC se conservan: suelen
      // repetirse en el contrato siguiente).
      setNumContrato("");
      setProveedorNombre("");
      setProveedorDoc("");
      setProveedorDocTipo("");
      setObjetivo("");
      setFechaInicio("");
      setVigenciaFin("");
      setFechaInicioTocada(false);
      setVigenciaFinTocada(false);
      setProductos([nuevoProducto(1)]);
    },
    // Regla 8: el error del servidor se muestra tal cual, para que se vea en
    // qué producto está el problema.
    onError: (e: Error) => {
      setErrorServidor(e.message);
      toast.error(e.message);
    },
  });

  // ── Estados de pantalla del camino TDR → contrato ──────────────────────────
  // Van acá, después de todos los hooks, para no cambiar el orden de ninguno.
  // En edición la puerta no aplica: el contrato ya existe.
  const puertaCerrada =
    !modoEdicion &&
    mecanismo === "B" &&
    !tdrParam &&
    estadoPuerta === "ok" &&
    puertaDirectaB === false;

  if (puertaCerrada) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Los contratos nuevos nacen desde un TDR aprobado
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              Para registrar un contrato, primero haz aprobar su TDR y después usa el botón
              "Convertir a contrato".
            </p>
            <a href="/dashboard/entidad/tdr">
              <Button variant="outline">Ir a TDR</Button>
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (modoEdicion && (contratoQ.isError || (contratoQ.isFetched && !contratoEd))) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No se pudo leer el contrato</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              {(contratoQ.error as Error)?.message ?? "El contrato no está disponible para tu entidad."}
            </p>
            <a href="/dashboard/entidad/contratos">
              <Button variant="outline">Volver a Contratos</Button>
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (modoEdicion && !original) {
    return (
      <div className="max-w-5xl mx-auto p-6 text-sm text-muted-foreground">Cargando el contrato…</div>
    );
  }

  if (tdrParam && tdrQ.isLoading) {
    return (
      <div className="max-w-5xl mx-auto p-6 text-sm text-muted-foreground">Cargando el TDR…</div>
    );
  }

  if (tdrParam && (tdrQ.isError || (tdrQ.isFetched && !tdrOrigen))) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No se pudo leer el TDR de origen</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>{(tdrQ.error as Error)?.message ?? "El TDR no está disponible para tu entidad."}</p>
            <a href="/dashboard/entidad/tdr">
              <Button variant="outline">Volver a TDR</Button>
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Verificación en pantalla: solo un TDR aprobado puede convertirse. La base lo
  // valida también, pero el formulario no debería ni abrirse.
  if (tdrParam && tdrOrigen && !tdrAprobado) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ese TDR todavía no está aprobado</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              El TDR {tdrOrigen.numero} está en estado "{tdrOrigen.estado}". Solo un TDR aprobado se
              convierte en contrato.
            </p>
            <a href="/dashboard/entidad/tdr">
              <Button variant="outline">Volver a TDR</Button>
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      {tdrOrigen && tdrAprobado && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <div>
            <span className="font-medium">Contrato desde TDR {tdrOrigen.numero}</span>, aprobado por{" "}
            {tdrOrigen.aprobador_nombre ?? "—"} el{" "}
            {formatFechaCorta(tdrOrigen.aprobado_at)}
            , por{" "}
            {fmtPEN(Number(tdrOrigen.monto_aprobado_soles ?? tdrOrigen.monto_total_soles ?? 0))}.
          </div>
          {tdrOrigen.url_documento && (
            <a
              href={tdrOrigen.url_documento}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-xs underline"
            >
              Ver el documento TDR
            </a>
          )}
          <div className="mt-1 text-xs text-emerald-800">
            Los montos y las actividades vienen del TDR y son editables. Completa número de
            contrato, proveedor, documento, fechas, la fuente (y el socio si es contrapartida) y,
            por producto, el tipo.
          </div>
        </div>
      )}

      {conComprobantes && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {MOTIVO_CONTRATO_CON_COMPROBANTES}
        </div>
      )}

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <a
            href="/dashboard/entidad/contratos"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Volver
          </a>
          <h1 className="text-lg font-semibold mt-1">
            {modoEdicion
              ? `Editar contrato N° ${contratoEd?.num_contrato ?? ""}`
              : `Registrar ${rotulo}`}
          </h1>
          <p className="text-sm text-muted-foreground">
            Entidad: {entQ.data?.nombre ?? "—"} · Mecanismo {mecanismo ?? "—"}
          </p>
        </div>
        <div className="w-64">
          <Label>Clase<Asterisco /></Label>
          <Select value={clase} onValueChange={(v) => setClase(v as Clase)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="contrato">Contrato</SelectItem>
              <SelectItem value="acuerdo_servicios">Acuerdo de servicios</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </header>

      <Card>
        <CardContent className="grid grid-cols-2 gap-3 pt-6">
          <Field label="Número de contrato, acuerdo o documento de sustento" required>
            <Input value={numContrato} onChange={(e) => setNumContrato(e.target.value)} />
          </Field>
          <Field label="Proveedor / consultor" required>
            <Input value={proveedorNombre} onChange={(e) => setProveedorNombre(e.target.value)} />
          </Field>
          <Field label="Tipo de documento">
            <Select value={proveedorDocTipo} onValueChange={setProveedorDocTipo}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="RUC">RUC</SelectItem>
                <SelectItem value="DNI">DNI</SelectItem>
                <SelectItem value="CE">Carné de extranjería</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="N° documento">
            <Input value={proveedorDoc} onChange={(e) => setProveedorDoc(e.target.value)} />
          </Field>
          <Field label="Objetivo" full>
            <Input value={objetivo} onChange={(e) => setObjetivo(e.target.value)} />
          </Field>
          <Field label="Fecha inicio" required>
            <Input
              type="date"
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              onBlur={() => setFechaInicioTocada(true)}
            />
            <p className="text-xs text-muted-foreground mt-1">Inicio del contrato.</p>
            {fechaInicioTocada && faltaFechaInicio && (
              <p className="text-xs text-destructive mt-1">
                Indica la fecha de inicio del contrato.
              </p>
            )}
          </Field>
          <Field label="Vigencia (vencimiento contractual)" required>
            <Input
              type="date"
              value={vigenciaFin}
              onChange={(e) => setVigenciaFin(e.target.value)}
              onBlur={() => setVigenciaFinTocada(true)}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Fecha de finalización del contrato. Es la fecha que usa la plataforma para avisar que
              un contrato está por vencer.
            </p>
            {vigenciaFinTocada && faltaVigenciaFin && (
              <p className="text-xs text-destructive mt-1">
                Indica la vigencia: sin ella el contrato no genera alerta de vencimiento.
              </p>
            )}
          </Field>
          <Field label="Fuente" required>
            <Select value={fuente} onValueChange={(v) => cambiarFuente(v as FuenteContrato)}>
              <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="SECO">SECO</SelectItem>
                <SelectItem value="CM">Contrapartida monetaria (CM)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-1">
              Un contrato se paga con una sola fuente, para todos sus productos.
            </p>
          </Field>
          {llevaSocio ? (
            <Field label="Socio que aporta la contrapartida" required>
              <Select value={socio} onValueChange={cambiarSocio}>
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      socios.isLoading
                        ? "Cargando…"
                        : socios.opciones.length === 0
                          ? "Sin socios con líneas de CM"
                          : "Selecciona"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {socios.opciones.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : (
            <div />
          )}
          {mecanismo === "A" && (
            <Field label="Moneda del contrato" required>
              <Select value={moneda} onValueChange={(v) => setMoneda(v as MonedaContrato)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PEN">Soles (S/)</SelectItem>
                  <SelectItem value="USD">Dólares (USD)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                {moneda === "USD"
                  ? "Los montos de los productos se ingresan en dólares."
                  : "Los montos de los productos se ingresan en soles."}
              </p>
            </Field>
          )}
          {pideTc && (
            <Field label="Tipo de cambio venta SUNAT a la fecha de aprobación del TdR" required>
              <Input
                type="text"
                inputMode="decimal"
                placeholder="3.75"
                value={formatMontoDisplay(tcReferencia)}
                onChange={(e) => setTcReferencia(limpiarMonto(e.target.value))}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Guía de Procedimientos Administrativos, pág. 8. Solo sirve para calcular el
                comprometido en dólares; cada pago se convierte con el tipo de cambio de su
                comprobante.
              </p>
              {tcReferencia.trim() !== "" && !tcValido && (
                <p className="text-xs text-destructive mt-1">El tipo de cambio debe ser mayor que 0.</p>
              )}
            </Field>
          )}
          {mecanismo === "B" && (
            <Field label="Tipo de cambio de referencia" full>
              <ContratoTcSelector
                idPrefix="contrato-tc"
                remesas={remesasQ.data ?? []}
                enUso={tcEnUsoQ.data}
                value={selTc}
                onChange={cambiarSelTc}
                cargando={remesasQ.isLoading || tcEnUsoQ.isLoading}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Contrato en soles. Con este tipo de cambio la plataforma calcula y reserva el monto
                en dólares de los productos pendientes; cada comprobante se registra con su remesa.
                {modoEdicion && !tcTocado && " Si no lo cambias, el contrato conserva su tipo de cambio."}
              </p>
            </Field>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Productos / entregables</CardTitle>
          <Button size="sm" variant="outline" onClick={addProd}>
            <Plus className="h-4 w-4" /> Agregar producto
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {productos.map((p, i) => (
            <ProductoFila
              key={p.key}
              index={i}
              entidadId={entidadId}
              producto={p}
              mecanismo={mecanismo}
              fuente={fuente}
              socio={socio}
              moneda={monedaEfectiva}
              tc={pideTc && tcValido ? tcNum : null}
              rotuloTipo={rotuloTipo}
              actividades={actsQ.data ?? []}
              catalogo={tipoGastoQ.data ?? []}
              catalogoCargando={tipoGastoQ.isLoading}
              puedeQuitar={productos.length > 1}
              lineaEnRojo={productoEnRojo(p)}
              disponibleDe={(codigo) => disponibleLinea(p.actividad_id, codigo)}
              onPlazoInvalido={(inv) => marcarPlazoInvalido(p.key, inv)}
              tipoOriginal={tipoOriginalDe(p)}
              onChange={(patch) => updateProd(p.key, patch)}
              onQuitar={() => removeProd(p.key)}
            />
          ))}
          {!numsUnicos && (
            <p className="text-sm text-destructive">Los N° de producto deben ser únicos dentro del contrato.</p>
          )}
          {!hayMontoPositivo && (
            <p className="text-sm text-destructive">
              El contrato necesita al menos un producto con monto mayor que 0. Los productos en 0
              (plan de trabajo, diagnóstico) van al lado de uno con monto.
            </p>
          )}
          <div className="flex items-center justify-between border-t pt-3">
            <div className="text-sm text-muted-foreground">Total productos: {productos.length}</div>
            <div className="text-sm font-medium">
              Total del contrato: {fmtMontoMoneda(total, monedaEfectiva)}
            </div>
          </div>
          <div className="border-t pt-3">
            <SaldoLineasPanel
              lineas={lineasEvaluadas}
              tc={tcLineas}
              cargando={saldoLineasQ.isLoading}
              error={saldoLineasQ.isError ? (saldoLineasQ.error as Error).message : null}
              sinTcMotivo={
                mecanismo === "B"
                  ? "elige el tipo de cambio de referencia para calcular"
                  : "indica el tipo de cambio para calcular"
              }
            />
          </div>
        </CardContent>
      </Card>

      {errorServidor && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive whitespace-pre-wrap">
          {errorServidor}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Los campos marcados con * son obligatorios
      </p>

      {hayPlazoInvalido && (
        <p className="text-right text-xs text-destructive">
          No se puede guardar: hay un plazo límite de entrega con fecha incompleta o inválida
          (dd/mm/aaaa). Corrígelo o déjalo vacío.
        </p>
      )}

      {hayLineaRoja && (
        <p className="text-right text-xs text-destructive">
          No se puede guardar: hay líneas de presupuesto inexistentes o excedidas (ver "Saldo de las
          líneas de presupuesto"). Reasigna primero o ajusta los montos.
        </p>
      )}

      <div className="flex justify-end gap-2">
        <a href="/dashboard/entidad/contratos">
          <Button variant="outline">Cancelar</Button>
        </a>
        <Button disabled={!puedeGuardar || mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? "Guardando…" : modoEdicion ? "Guardar cambios" : `Registrar ${rotulo}`}
        </Button>
      </div>
    </div>
  );
}

/**
 * Un producto del contrato: actividad → tipo (solo tipos con línea para la
 * fuente y el socio de la cabecera) → saldo de la línea → monto. Es un
 * componente aparte porque cada producto consulta sus propias líneas.
 *
 * FE-LOTE1-MECA: la cabecera fija fuente y socio; la actividad ofrece solo
 * las que ese socio tiene en esa fuente, con su saldo (las líneas se
 * comparten entre productos: misma consulta por entidad + fuente).
 */
function ProductoFila({
  index,
  entidadId,
  producto: p,
  mecanismo,
  fuente,
  socio,
  moneda,
  tc,
  rotuloTipo,
  actividades,
  catalogo,
  catalogoCargando,
  puedeQuitar,
  lineaEnRojo,
  disponibleDe,
  onPlazoInvalido,
  tipoOriginal,
  onChange,
  onQuitar,
}: {
  index: number;
  entidadId: string | null;
  producto: Producto;
  mecanismo?: Mecanismo;
  fuente: FuenteContrato | "";
  socio: string;
  moneda: MonedaContrato;
  tc: number | null;
  rotuloTipo: string;
  actividades: ActividadOpt[];
  catalogo: TipoGastoOpt[];
  catalogoCargando: boolean;
  puedeQuitar: boolean;
  // La línea de este producto está en rojo en el panel de saldo en vivo
  // (inexistente o excedida). Se deriva del mismo cálculo del panel.
  lineaEnRojo: boolean;
  // Disponible USD de la línea para un tipo (mismo número que el panel).
  disponibleDe: (tipoCodigo: string) => number | undefined;
  // Avisa si el plazo tiene texto que no es una fecha válida y completa.
  onPlazoInvalido: (invalido: boolean) => void;
  // Edición: tipo con el que el producto ya existe en esta actividad. No se
  // borra al cargar aunque su línea ya no se ofrezca (p. ej. quedó en cero).
  tipoOriginal?: string;
  onChange: (patch: Partial<Producto>) => void;
  onQuitar: () => void;
}) {
  const llevaSocio = fuente === "CM";
  const lineas = useLineasCaptura(
    entidadId,
    fuente || null,
    llevaSocio ? socio : null,
    p.actividad_id || null,
  );
  // Actividad ya elegida (p. ej. la que trae el TDR) que el socio no tiene en
  // esta fuente: se muestra marcada "sin línea para este socio".
  const actividadFuera =
    p.actividad_id && lineas.actividades && !lineas.actividades.some((a) => a.id === p.actividad_id)
      ? (actividades.find((a) => a.id === p.actividad_id) ?? null)
      : null;

  const conservaTipo = !!tipoOriginal && p.tipo_codigo === tipoOriginal;
  const tiposOfrecidos = useMemo(
    () =>
      lineas.ofrecibles
        ? catalogo.filter(
            (t) => lineas.ofrecibles!.has(t.codigo) || (!!tipoOriginal && t.codigo === tipoOriginal),
          )
        : [],
    [catalogo, lineas.ofrecibles, tipoOriginal],
  );
  const tiposSinPpto = useMemo(
    () =>
      catalogo
        .filter((t) => lineas.sinPresupuesto.has(t.codigo))
        .map((t) => ({ codigo: t.codigo, etiqueta: formatoEtiquetaTipo(mecanismo ?? null, t.etiqueta, t.orden) })),
    [catalogo, lineas.sinPresupuesto, mecanismo],
  );
  const sinLinea = !!lineas.codigos && tiposOfrecidos.length === 0 && tiposSinPpto.length === 0;

  // El tipo elegido deja de valer si ya no se ofrece (cambió la actividad o
  // las líneas). En edición, el tipo con el que el producto ya existe se
  // conserva.
  useEffect(() => {
    if (conservaTipo) return;
    if (p.tipo_codigo && lineas.ofrecibles && !lineas.ofrecibles.has(p.tipo_codigo)) {
      onChange({ tipo_codigo: "" });
    }
  }, [conservaTipo, p.tipo_codigo, lineas.ofrecibles, onChange]);

  const destino = {
    fuente: fuente || null,
    socio: llevaSocio ? socio : null,
    actividad: p.actividad_id || null,
    tipo: p.tipo_codigo || null,
  };

  // Sobregiro de la línea elegida: disponible_usd < 0 en fn_saldo_lineas_contrato
  // (mismo dato que el panel). Redondeado a centavos para no marcar -0.00.
  const sobregiroDe = (codigo: string): number | null => {
    const d = disponibleDe(codigo);
    if (d == null) return null;
    const r = Math.round(d * 100) / 100;
    return r < 0 ? r : null;
  };
  const sobregiro = p.tipo_codigo ? sobregiroDe(p.tipo_codigo) : null;
  const montoNum = parseFloat(p.monto);
  // USD que compromete el producto: en dólares el monto; en soles del Mec A,
  // monto / TC (lo mismo que calcula y guarda la función). En el Mec B se
  // convierte con la remesa: no hay equivalente acá.
  const usdEquiv =
    !Number.isFinite(montoNum)
      ? null
      : moneda === "USD"
        ? montoNum
        : mecanismo === "A" && tc
          ? round2(montoNum / tc)
          : null;

  const placeholderTipo = !fuente
    ? "Elige primero la fuente"
    : llevaSocio && !socio
      ? "Elige primero el socio"
      : !p.actividad_id
        ? "Elige primero la actividad"
        : catalogoCargando || lineas.isLoading || !lineas.ofrecibles
          ? "Cargando…"
          : tiposOfrecidos.length === 0
            ? "Sin líneas disponibles"
            : "Selecciona";

  return (
    <div
      className={`border rounded-md p-3 space-y-3 ${lineaEnRojo ? "border-red-300 bg-red-50/40" : ""}`}
    >
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium">
          {p.num_producto != null ? `Producto ${p.num_producto}` : "Producto nuevo"}
          {lineaEnRojo && (
            <span className="ml-2 text-xs font-normal text-destructive">
              Su línea está en rojo (ver el saldo de las líneas, debajo de los productos).
            </span>
          )}
        </div>
        <Button size="sm" variant="ghost" disabled={!puedeQuitar} onClick={onQuitar}>
          <Trash2 className="h-4 w-4" /> Quitar
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {/* El N° se ve pero no se escribe. Registro: en orden (1, 2, 3…).
            Edición: el existente conserva el suyo; el nuevo lo asigna la BD
            al guardar. Quitar un producto no renumera los demás. */}
        <Field label="N° producto">
          <Input
            type="text"
            readOnly
            tabIndex={-1}
            aria-readonly
            className="bg-muted/50 text-muted-foreground cursor-default"
            value={p.num_producto != null ? String(p.num_producto) : "Nuevo"}
          />
          {p.num_producto == null && (
            <p className="text-xs text-muted-foreground mt-1">
              El número lo asigna la plataforma al guardar.
            </p>
          )}
        </Field>
        <Field label="Nombre">
          <Input value={p.nombre} onChange={(e) => onChange({ nombre: e.target.value })} />
        </Field>
        <Field label="Actividad" required full>
          <ActividadLineaSelect
            actividades={lineas.actividades ?? []}
            value={p.actividad_id}
            onChange={(v) => onChange({ actividad_id: v, tipo_codigo: "" })}
            disabled={!lineas.actividades || lineas.actividades.length === 0}
            fuera={actividadFuera}
            placeholder={placeholderActividad({
              fuente,
              llevaSocio,
              socio,
              isLoading: lineas.isLoading,
              isError: lineas.isError,
              actividades: lineas.actividades,
            })}
          />
        </Field>
        <Field label={rotuloTipo} required full>
          <Select
            value={p.tipo_codigo}
            onValueChange={(v) => onChange({ tipo_codigo: v })}
            disabled={tiposOfrecidos.length === 0}
          >
            <SelectTrigger><SelectValue placeholder={placeholderTipo} /></SelectTrigger>
            <SelectContent>
              {tiposOfrecidos.map((t) => (
                <SelectItem key={t.id} value={t.codigo}>
                  {/* Sobregiro y disponible salen de fn_saldo_lineas_contrato:
                      useLineasCaptura solo arma la lista. */}
                  {sobregiroDe(t.codigo) != null
                    ? `${formatoEtiquetaTipo(mecanismo ?? null, t.etiqueta, t.orden)} — ${textoSobregiro(sobregiroDe(t.codigo)!)}`
                    : etiquetaConSaldo(
                        formatoEtiquetaTipo(mecanismo ?? null, t.etiqueta, t.orden),
                        undefined,
                        disponibleDe(t.codigo),
                      )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SinPresupuestoAviso className="mt-1" tipos={tiposSinPpto} destino={destino} />
          {sinLinea && <SinLineaAviso className="mt-1" destino={destino} />}
          {/* Siempre visible, debajo de actividad y tipo. */}
          <ReasignarEnlace className="mt-1" destino={destino} />
        </Field>
        {/* El saldo por línea lo da solo el panel de saldo en vivo; acá queda
            únicamente el aviso de sobregiro de la línea. */}
        {sobregiro != null && (
          <div className="col-span-2 text-xs font-medium text-destructive">
            {textoSobregiro(sobregiro)}
          </div>
        )}
        <Field label={`Monto ${moneda === "USD" ? "USD" : "S/"}`} required>
          <Input
            type="text"
            inputMode="decimal"
            value={formatMontoDisplay(p.monto)}
            onChange={(e) => onChange({ monto: limpiarMonto(e.target.value) })}
          />
          <p className="text-xs text-muted-foreground mt-1">
            0 = producto sin pago (ej. plan de trabajo, diagnóstico).
          </p>
          {mecanismo === "A" && moneda === "PEN" && (
            <p className="text-xs text-muted-foreground mt-1">
              Referencia en dólares:{" "}
              <span className="font-medium text-foreground">
                {usdEquiv != null ? fmtUsd(usdEquiv) : "— (indica monto y TC)"}
              </span>
              . Lo calcula y guarda la plataforma.
            </p>
          )}
          {p.ejecutado_pre_corte && (
            <p className="text-xs text-muted-foreground mt-1">
              Ya ejecutado antes del corte: no compromete el saldo de la línea.
            </p>
          )}
        </Field>
        <Field label="Plazo límite de entrega">
          <FechaDmaInput
            value={p.plazo_limite_entrega}
            onChange={(iso) => onChange({ plazo_limite_entrega: iso })}
            onInvalidoChange={onPlazoInvalido}
          />
        </Field>
        {/* A9 — Marca de producto ya ejecutado antes del corte de jun-2026. El
            efecto financiero lo aplica el backend: `v_entregable_saldo` excluye
            los marcados (no hay comprometido) y `fn_check_sobregiro_entregable`
            rechaza comprobantes contra ellos. Acá solo se captura el dato. */}
        <div className="col-span-2 rounded-md border bg-muted/30 p-3">
          <label className="flex items-start gap-2 cursor-pointer">
            <Checkbox
              className="mt-0.5"
              checked={p.ejecutado_pre_corte}
              onCheckedChange={(v) => onChange({ ejecutado_pre_corte: v === true })}
            />
            <span className="text-xs">
              <span className="font-medium text-foreground">
                Ya ejecutado antes del corte (jun-2026)
              </span>
              <span className="mt-0.5 block text-muted-foreground">
                Marca los productos que ya se pagaron antes del corte. Quedan registrados
                con su monto, pero no suman al comprometido ni admiten comprobante, porque
                ese pago ya está contado en la carga histórica.
              </span>
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="text-xs font-medium text-muted-foreground mb-1 block">{children}</label>;
}

// El asterisco de obligatorio se pasa por `required` en vez de escribirlo
// dentro del texto de `label`: así queda siempre en rojo y con el mismo
// tratamiento en todo el formulario.
function Field({
  label,
  full,
  required,
  children,
}: {
  label: string;
  full?: boolean;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={full ? "col-span-2" : ""}>
      <Label>
        {label}
        {required && <Asterisco />}
      </Label>
      {children}
    </div>
  );
}

function Asterisco() {
  return <span className="text-destructive"> *</span>;
}
