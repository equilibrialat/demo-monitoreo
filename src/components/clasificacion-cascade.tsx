import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  etiquetaConSaldo,
  fuenteConSocio,
  useLineasCaptura,
  useSociosEntidad,
  useTiposConLinea,
} from "@/lib/use-socios-entidad";
import { formatoEtiquetaTipo } from "@/lib/tipo-gasto-etiqueta";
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

export type Clasificacion =
  | "contrato"
  | "acuerdo_servicios"
  | "reembolso"
  | "declaracion_jurada"
  | "gasto_interbancario";

export const CLASIFICACION_OPTIONS: { value: Clasificacion; label: string; conContrato: boolean }[] = [
  { value: "contrato", label: "Contrato", conContrato: true },
  { value: "acuerdo_servicios", label: "Acuerdo de servicios", conContrato: true },
  { value: "reembolso", label: "Reembolso", conContrato: false },
  { value: "declaracion_jurada", label: "Declaración jurada", conContrato: false },
  { value: "gasto_interbancario", label: "Gasto interbancario", conContrato: false },
];

// Mec B (fe/clase-documento): tres vínculos. "Gasto directo" reemplaza a
// reembolso / declaración jurada / gasto interbancario, que siguen en el enum
// y en CLASIFICACION_OPTIONS solo porque los usa el formulario de Mec A.
export type ClasificacionMecB = "contrato" | "acuerdo_servicios" | "gasto_directo";

export const CLASIFICACION_OPTIONS_MEC_B: { value: ClasificacionMecB; label: string; conContrato: boolean }[] = [
  { value: "contrato", label: "Contrato", conContrato: true },
  { value: "acuerdo_servicios", label: "Acuerdo de servicios", conContrato: true },
  { value: "gasto_directo", label: "Gasto directo", conContrato: false },
];

// Valores viejos sin vínculo: en Mec B se muestran y editan como "Gasto directo".
const CLASIFICACION_SIN_VINCULO_VIEJA = new Set(["reembolso", "declaracion_jurada", "gasto_interbancario"]);

export function clasificacionMecB(v: string | null | undefined): ClasificacionMecB | "" {
  if (!v) return "";
  if (CLASIFICACION_SIN_VINCULO_VIEJA.has(v)) return "gasto_directo";
  return v === "contrato" || v === "acuerdo_servicios" || v === "gasto_directo" ? v : "";
}

export type CascadeValue = {
  clasificacion: Clasificacion | ClasificacionMecB | "";
  contrato_id: string | null;
  contrato_producto_id: string | null;
  actividad_id: string | null;
  tipo_gasto: string | null;
  fuente: "SECO" | "CM" | "";
  // Saldo del entregable en soles. F4: solo se llena en contratos en soles
  // (en contratos USD saldo_soles no sirve y queda null).
  saldo_soles?: number | null;
  // F4: saldo del entregable en la moneda del contrato (v_entregable_saldo.
  // saldo_moneda) y esa moneda.
  saldo_moneda?: number | null;
  moneda?: MonedaContrato | null;
  // SOCIOS-F1 (solo modo porLinea): socio de la línea CM, tal cual viene de
  // v_socios_entidad. SECO no lleva socio.
  socio?: string | null;
};

export const emptyCascade: CascadeValue = {
  clasificacion: "",
  contrato_id: null,
  contrato_producto_id: null,
  actividad_id: null,
  tipo_gasto: null,
  fuente: "",
  saldo_soles: null,
  saldo_moneda: null,
  moneda: null,
  socio: null,
};

type ActividadOpt = { id: string; codigo: string; descripcion: string };
type TipoGastoOpt = { id: string; codigo: string; etiqueta: string; orden: number | null };
// F4: la fuente y el socio del contrato salen de sus productos (el contrato
// nuevo tiene una sola fuente; los antiguos podrían mezclar). `moneda` y
// `contrato_producto.nombre_socio` aún no están en types.ts
// (ver contrato-moneda-tipos).
type ContratoOpt = {
  id: string;
  num_contrato: string;
  proveedor_nombre: string;
  moneda: string | null;
  contrato_producto: { id: string; fuente: string | null; nombre_socio: string | null }[] | null;
};
type EntregableOpt = {
  contrato_producto_id: string;
  num_producto: number;
  nombre: string | null;
  actividad_id: string;
  fuente: "SECO" | "CM" | "CNM";
  tipo_gasto_cat_id: string;
  monto_soles: number | null;
  saldo_soles: number | null;
  pagado_soles: number | null;
  moneda: string | null;
  saldo_moneda: number | null;
};


function useActividadesEntidad(entidadId: string | null) {
  return useQuery({
    queryKey: ["cascade-actividades", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<ActividadOpt[]> => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId!);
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
}

function useTiposGasto(mecanismo: "A" | "B" | null) {
  return useQuery({
    queryKey: ["cascade-tipos-gasto", mecanismo],
    enabled: !!mecanismo,
    queryFn: async (): Promise<TipoGastoOpt[]> => {
      const { data } = await supabase
        .from("tipo_gasto_catalogo")
        .select("id, codigo, etiqueta, orden")
        .eq("mecanismo", mecanismo!)
        .order("etiqueta");
      return (data ?? []) as TipoGastoOpt[];
    },
  });
}

function useContratos(entidadId: string | null, clase: "contrato" | "acuerdo_servicios" | null) {
  return useQuery({
    queryKey: ["cascade-contratos", entidadId, clase],
    enabled: !!entidadId && !!clase,
    queryFn: async (): Promise<ContratoOpt[]> => {
      const { data } = await supabase
        .from("contrato")
        .select("id, num_contrato, proveedor_nombre, moneda, contrato_producto(id, fuente, nombre_socio)")
        .eq("entidad_id", entidadId!)
        .eq("clase", clase!)
        .order("created_at", { ascending: false });
      return (data ?? []) as unknown as ContratoOpt[];
    },
  });
}

// A9 — La lista sale de `v_entregable_saldo`, que ya excluye los productos
// marcados como ejecutados antes del corte de jun-2026: por eso acá no hace
// falta filtrarlos a mano. Si alguna vez esta query pasa a leer
// `contrato_producto` directo, hay que agregar `.eq("ejecutado_pre_corte", false)`
// como en comprobante-form-mec-a: esos productos no admiten comprobante.
function useEntregables(contratoId: string | null) {
  return useQuery({
    queryKey: ["cascade-entregables", contratoId],
    enabled: !!contratoId,
    queryFn: async (): Promise<EntregableOpt[]> => {
      const { data } = await supabase
        .from("v_entregable_saldo")
        .select("contrato_producto_id, num_producto, nombre, actividad_id, fuente, tipo_gasto_cat_id, monto_soles, saldo_soles, pagado_soles, moneda, saldo_moneda" as never)
        .eq("contrato_id", contratoId!)
        .order("num_producto");
      return (data ?? []) as unknown as EntregableOpt[];
    },
  });
}

export function ClasificacionCascade({
  entidadId,
  mecanismo,
  value,
  onChange,
  porLinea = false,
  opciones = CLASIFICACION_OPTIONS,
}: {
  entidadId: string | null;
  mecanismo: "A" | "B";
  value: CascadeValue;
  onChange: (next: CascadeValue) => void;
  /**
   * SOCIOS-F1: orden fuente → actividad → socio (CM) → tipo, socios desde
   * v_socios_entidad y tipos filtrados a los que tienen línea en
   * recursos_ppto. Sin la prop, el comportamiento anterior queda intacto.
   */
  porLinea?: boolean;
  /**
   * Opciones del selector de clasificación. Sin la prop, las de siempre
   * (CLASIFICACION_OPTIONS); Mec B pasa CLASIFICACION_OPTIONS_MEC_B.
   */
  opciones?: { value: Clasificacion | ClasificacionMecB; label: string }[];
}) {
  const conContrato = value.clasificacion === "contrato" || value.clasificacion === "acuerdo_servicios";
  const clase = conContrato ? (value.clasificacion as "contrato" | "acuerdo_servicios") : null;

  const actividadesQ = useActividadesEntidad(entidadId);
  const tiposQ = useTiposGasto(mecanismo);
  const contratosQ = useContratos(entidadId, clase);
  const entregablesQ = useEntregables(value.contrato_id);
  const contratoSel = (contratosQ.data ?? []).find((c) => c.id === value.contrato_id) ?? null;
  // F4: socio del producto del contrato CM. Se precarga y queda fijo.
  const socioProducto =
    conContrato && value.contrato_producto_id && value.fuente === "CM"
      ? ((contratoSel?.contrato_producto ?? []).find((p) => p.id === value.contrato_producto_id)
          ?.nombre_socio ?? null)
      : null;

  // ── Modo porLinea ──
  const socioVal = value.socio ?? "";
  // SOCIOS-F1d: con contrato la fuente es la del entregable (fija); sin
  // contrato, la que elige la entidad. En ambos casos es value.fuente.
  const llevaSocio = porLinea && fuenteConSocio(value.fuente);
  const socios = useSociosEntidad(entidadId, value.fuente, llevaSocio);
  const socioOpciones =
    socioProducto && !socios.opciones.includes(socioProducto)
      ? [socioProducto, ...socios.opciones]
      : socios.opciones;
  // Con contrato: la línea la fija el entregable (no cambia).
  const lineas = useTiposConLinea(value.actividad_id, value.fuente, socioVal, porLinea && conContrato);
  // FE-LOTE1-MECA — sin contrato: fuente → socio (CM) → actividades del socio
  // con saldo → tipos de ese socio en esa actividad, con su saldo.
  const lineasSin = useLineasCaptura(
    entidadId,
    value.fuente,
    llevaSocio ? socioVal : null,
    value.actividad_id,
    porLinea && !conContrato && !!value.clasificacion,
  );
  // REAS-F3e: lo elegido se precarga en la reasignación como destino.
  const cascadeDestino = {
    fuente: value.fuente,
    socio: socioVal,
    actividad: value.actividad_id,
    tipo: value.tipo_gasto,
  };
  // "Tipo de recurso" en Mec A; "Tipo de gasto" con número en Mec B.
  const rotuloTipo = mecanismo === "A" ? "Tipo de recurso" : "Tipo de gasto";
  const etiquetaTipo = (t: TipoGastoOpt) => formatoEtiquetaTipo(mecanismo, t.etiqueta, t.orden);
  // REAS-F3b-6: sin contrato se ofrecen solo las líneas con presupuesto o
  // movimiento (con contrato la línea la fija el entregable y no se filtra).
  const tiposConLinea = useMemo(
    () =>
      lineasSin.ofrecibles
        ? (tiposQ.data ?? []).filter((t) => lineasSin.ofrecibles!.has(t.codigo))
        : [],
    [tiposQ.data, lineasSin.ofrecibles],
  );
  const tiposSinPpto = useMemo(
    () =>
      (tiposQ.data ?? [])
        .filter((t) => lineasSin.sinPresupuesto.has(t.codigo))
        .map((t) => ({ codigo: t.codigo, etiqueta: formatoEtiquetaTipo(mecanismo, t.etiqueta, t.orden) })),
    [tiposQ.data, lineasSin.sinPresupuesto, mecanismo],
  );
  // Sin contrato: no hay ningún tipo con línea. Con contrato: el tipo lo fija
  // el entregable y la combinación (con el socio elegido) no tiene línea.
  const sinLinea =
    porLinea &&
    (conContrato
      ? !!lineas.codigos &&
        !!value.contrato_producto_id &&
        !!value.tipo_gasto &&
        !lineas.codigos.has(value.tipo_gasto)
      : !!lineasSin.codigos && tiposConLinea.length === 0 && tiposSinPpto.length === 0);

  const tipoById = useMemo(() => {
    const m = new Map<string, TipoGastoOpt>();
    for (const t of tiposQ.data ?? []) m.set(t.id, t);
    return m;
  }, [tiposQ.data]);

  // Reset when changing clasificación between con/sin contrato
  useEffect(() => {
    if (!conContrato && (value.contrato_id || value.contrato_producto_id)) {
      onChange({
        ...value,
        contrato_id: null,
        contrato_producto_id: null,
        actividad_id: null,
        tipo_gasto: null,
        fuente: "",
        saldo_soles: null,
        saldo_moneda: null,
        moneda: null,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.clasificacion]);

  const setClass = (c: Clasificacion | ClasificacionMecB | "") => {
    onChange({
      ...emptyCascade,
      clasificacion: c,
    });
  };

  const setContrato = (cid: string) => {
    onChange({
      ...value,
      contrato_id: cid || null,
      contrato_producto_id: null,
      actividad_id: null,
      tipo_gasto: null,
      fuente: "",
      saldo_soles: null,
      saldo_moneda: null,
      moneda: null,
    });
  };

  const setEntregable = (pid: string) => {
    const e = (entregablesQ.data ?? []).find((x) => x.contrato_producto_id === pid);
    if (!e) {
      onChange({
        ...value,
        contrato_producto_id: null,
        saldo_soles: null,
        saldo_moneda: null,
        moneda: null,
      });
      return;
    }
    const tg = tipoById.get(e.tipo_gasto_cat_id);
    const moneda = normMoneda(e.moneda);
    // F4: en CM el socio viene del producto (contrato_producto.nombre_socio).
    const socioCp =
      e.fuente === "CM"
        ? ((contratoSel?.contrato_producto ?? []).find((p) => p.id === e.contrato_producto_id)
            ?.nombre_socio ?? null)
        : null;
    onChange({
      ...value,
      contrato_producto_id: e.contrato_producto_id,
      actividad_id: e.actividad_id,
      tipo_gasto: tg?.codigo ?? null,
      fuente: e.fuente === "CNM" ? "" : (e.fuente as "SECO" | "CM"),
      saldo_soles: moneda === "PEN" && e.saldo_soles != null ? Number(e.saldo_soles) : null,
      saldo_moneda: e.saldo_moneda != null ? Number(e.saldo_moneda) : null,
      moneda,
      socio: socioCp,
    });
  };

  // Campos dependientes (porLinea, sin contrato): fuente → socio → actividad
  // → tipo. Al cambiar uno se limpian los que dependen de él.
  const setFuenteLinea = (f: "SECO" | "CM" | "") => {
    if (f === value.fuente) return;
    onChange({ ...value, fuente: f, actividad_id: null, socio: null, tipo_gasto: null });
  };
  const setActividadLinea = (id: string) => {
    if ((id || null) === value.actividad_id) return;
    onChange({ ...value, actividad_id: id || null, tipo_gasto: null });
  };
  const setSocioLinea = (s: string) => {
    // Con contrato la actividad y el tipo los fija el entregable.
    if (conContrato) {
      onChange({ ...value, socio: s || null });
      return;
    }
    if ((s || null) === (value.socio ?? null)) return;
    onChange({ ...value, socio: s || null, actividad_id: null, tipo_gasto: null });
  };

  const inputCls = "w-full h-8 rounded border border-border bg-background px-2 text-xs";
  const labelCls = "block text-[11px]";
  const helperCls = "text-[10px] text-muted-foreground block mb-0.5";

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
        Clasificación del comprobante
      </div>
      <label className={labelCls}>
        <span className={helperCls}>Clasificación *</span>
        <select
          className={inputCls}
          value={value.clasificacion}
          onChange={(e) => setClass(e.target.value as Clasificacion | ClasificacionMecB | "")}
        >
          <option value="">Selecciona…</option>
          {opciones.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>

      {conContrato && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <label className={labelCls}>
            <span className={helperCls}>Contrato *</span>
            <select
              className={inputCls}
              value={value.contrato_id ?? ""}
              onChange={(e) => setContrato(e.target.value)}
              disabled={(contratosQ.data ?? []).length === 0}
            >
              <option value="">
                {contratosQ.isLoading
                  ? "Cargando…"
                  : (contratosQ.data ?? []).length === 0
                    ? "Sin contratos registrados de esta clase"
                    : "Selecciona contrato…"}
              </option>
              {(contratosQ.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.num_contrato} · {fuentesContrato(c.contrato_producto)} · {simboloMoneda(c.moneda)} — {c.proveedor_nombre}
                </option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            <span className={helperCls}>Entregable (producto) *</span>
            <select
              className={inputCls}
              value={value.contrato_producto_id ?? ""}
              onChange={(e) => setEntregable(e.target.value)}
              disabled={!value.contrato_id}
            >
              <option value="">
                {!value.contrato_id
                  ? "Elige primero un contrato"
                  : entregablesQ.isLoading
                    ? "Cargando…"
                    : (entregablesQ.data ?? []).length === 0
                      ? "Sin entregables"
                      : "Selecciona entregable…"}
              </option>
              {(entregablesQ.data ?? []).map((e) => (
                <option key={e.contrato_producto_id} value={e.contrato_producto_id}>
                  P{e.num_producto} — {e.nombre ?? "(sin nombre)"} · saldo {fmtMontoMoneda(e.saldo_moneda, e.moneda)}
                </option>
              ))}
            </select>
          </label>

          {value.contrato_producto_id && (
            <div className="md:col-span-2 rounded bg-background border border-border p-2 text-[11px] space-y-0.5">
              <div className="text-muted-foreground text-[10px] uppercase tracking-wider">Heredado del entregable</div>
              <div>
                <span className="text-muted-foreground">Actividad:</span>{" "}
                <span className="font-mono">
                  {(actividadesQ.data ?? []).find((a) => a.id === value.actividad_id)?.codigo ?? "—"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Tipo de gasto:</span>{" "}
                {value.tipo_gasto ?? "—"}
              </div>
              <div>
                <span className="text-muted-foreground">Fuente:</span>{" "}
                {value.fuente || "—"}
              </div>
              {contratoSel && (
                <div>
                  <span className="text-muted-foreground">Contrato:</span>{" "}
                  {contratoSel.num_contrato} · {fuentesContrato(contratoSel.contrato_producto)} ·{" "}
                  {simboloMoneda(contratoSel.moneda)}
                </div>
              )}
              {typeof value.saldo_moneda === "number" && (
                <div>
                  <span className="text-muted-foreground">Saldo del entregable:</span>{" "}
                  <span className="font-medium">{fmtMontoMoneda(value.saldo_moneda, value.moneda)}</span>
                </div>
              )}
            </div>
          )}
          {/* Con contrato el socio se muestra cuando la fuente heredada del
              entregable es CM. F4: si el producto trae socio, se precarga y
              queda fijo; los productos antiguos sin socio se eligen a mano.
              La actividad la fija el entregable, por eso no se exige antes. */}
          {llevaSocio && (
            <div className="md:col-span-2 space-y-1">
              <label className={labelCls}>
                <span className={helperCls}>Socio que aporta *</span>
                <select
                  className={inputCls}
                  value={socioVal}
                  onChange={(e) => setSocioLinea(e.target.value)}
                  disabled={!!socioProducto}
                >
                  <option value="">
                    {socios.isLoading
                      ? "Cargando…"
                      : socioOpciones.length === 0
                        ? "Sin socios disponibles"
                        : "Selecciona…"}
                  </option>
                  {socioOpciones.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              {sinLinea && <SinLineaAviso destino={cascadeDestino} />}
            </div>
          )}
          {porLinea && value.contrato_producto_id && !sinLinea && (
            <div className="md:col-span-2">
              <ReasignarEnlace destino={cascadeDestino} />
            </div>
          )}
        </div>
      )}

      {value.clasificacion && !conContrato && porLinea && (
        <div className="space-y-2">
          {/* FE-LOTE1-MECA: Fuente → Socio (CM) → Actividad → Tipo. Hasta
              elegir el socio, actividad y tipo quedan deshabilitados. */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <label className={labelCls}>
              <span className={helperCls}>Fuente *</span>
              <select
                className={inputCls}
                value={value.fuente}
                onChange={(e) => setFuenteLinea(e.target.value as "SECO" | "CM" | "")}
              >
                <option value="">Selecciona…</option>
                <option value="SECO">SECO</option>
                <option value="CM">CM</option>
              </select>
            </label>
            {llevaSocio && (
              <label className={labelCls}>
                <span className={helperCls}>Socio que aporta *</span>
                <select
                  className={inputCls}
                  value={socioVal}
                  onChange={(e) => setSocioLinea(e.target.value)}
                >
                  <option value="">
                    {socios.isLoading
                      ? "Cargando…"
                      : socios.opciones.length === 0
                        ? "Sin socios disponibles"
                        : "Selecciona…"}
                  </option>
                  {socios.opciones.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className={`${labelCls} md:col-span-2 min-w-0`}>
              <span className={helperCls}>Actividad *</span>
              <ActividadLineaSelect
                size="sm"
                actividades={lineasSin.actividades ?? []}
                value={value.actividad_id ?? ""}
                onChange={setActividadLinea}
                disabled={!lineasSin.actividades || lineasSin.actividades.length === 0}
                fuera={
                  value.actividad_id &&
                  lineasSin.actividades &&
                  !lineasSin.actividades.some((a) => a.id === value.actividad_id)
                    ? ((actividadesQ.data ?? []).find((a) => a.id === value.actividad_id) ?? null)
                    : null
                }
                placeholder={placeholderActividad({
                  fuente: value.fuente,
                  llevaSocio,
                  socio: socioVal,
                  isLoading: lineasSin.isLoading,
                  isError: lineasSin.isError,
                  actividades: lineasSin.actividades,
                })}
              />
            </div>
            <label className={`${labelCls} md:col-span-2`}>
              <span className={helperCls}>{rotuloTipo} *</span>
              <select
                className={inputCls}
                value={value.tipo_gasto ?? ""}
                onChange={(e) => onChange({ ...value, tipo_gasto: e.target.value || null })}
                disabled={!lineasSin.ofrecibles || tiposConLinea.length === 0}
              >
                <option value="">
                  {!value.fuente
                    ? "Elige primero la fuente"
                    : llevaSocio && !socioVal
                      ? "Elige primero el socio"
                      : !value.actividad_id
                        ? "Elige primero la actividad"
                        : tiposQ.isLoading || lineasSin.isLoading
                          ? "Cargando…"
                          : tiposConLinea.length === 0
                            ? "Sin líneas disponibles"
                            : "Selecciona…"}
                </option>
                {tiposConLinea.map((t) => (
                  <option key={t.id} value={t.codigo}>
                    {etiquetaConSaldo(
                      etiquetaTipo(t),
                      lineasSin.saldoPorCodigo.get(t.codigo),
                      lineasSin.disponiblePorCodigo.get(t.codigo),
                    )}
                  </option>
                ))}
              </select>
              <SobregiroAviso
                className="mt-1"
                saldo={value.tipo_gasto ? lineasSin.saldoPorCodigo.get(value.tipo_gasto) : undefined}
              />
              <SinPresupuestoAviso className="mt-1" tipos={tiposSinPpto} destino={cascadeDestino} />
            </label>
          </div>
          {sinLinea && <SinLineaAviso destino={cascadeDestino} />}
          {/* Siempre visible, debajo de actividad y tipo. */}
          <ReasignarEnlace destino={cascadeDestino} />
        </div>
      )}

      {value.clasificacion && !conContrato && !porLinea && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <label className={labelCls}>
            <span className={helperCls}>Actividad *</span>
            <select
              className={inputCls}
              value={value.actividad_id ?? ""}
              onChange={(e) => onChange({ ...value, actividad_id: e.target.value || null })}
            >
              <option value="">Selecciona…</option>
              {(actividadesQ.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>{a.codigo} — {a.descripcion}</option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            <span className={helperCls}>Tipo de gasto *</span>
            <select
              className={inputCls}
              value={value.tipo_gasto ?? ""}
              onChange={(e) => onChange({ ...value, tipo_gasto: e.target.value || null })}
            >
              <option value="">Selecciona…</option>
              {(tiposQ.data ?? []).map((t) => (
                <option key={t.id} value={t.codigo}>{t.etiqueta}</option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            <span className={helperCls}>Fuente *</span>
            <select
              className={inputCls}
              value={value.fuente}
              onChange={(e) => onChange({ ...value, fuente: (e.target.value as "SECO" | "CM" | "") })}
            >
              <option value="">Selecciona…</option>
              <option value="SECO">SECO</option>
              <option value="CM">CM</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}

export function isCascadeComplete(v: CascadeValue): boolean {
  if (!v.clasificacion) return false;
  if (v.clasificacion === "contrato" || v.clasificacion === "acuerdo_servicios") {
    return !!(v.contrato_id && v.contrato_producto_id && v.actividad_id && v.tipo_gasto && v.fuente);
  }
  return !!(v.actividad_id && v.tipo_gasto && v.fuente);
}