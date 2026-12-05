import { createFileRoute } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ContratosTable, contratoCulminado, daysUntil,
  type ActividadOpt, type ContratoRow, type GestionContratos, type PreCorteControl, type ProductoRow, type SaldoRow, SALDO_ENTREGABLE_SELECT,
} from "@/components/contratos-tablero";
import { hoyFechaBD } from "@/lib/fecha";
import { fetchTdrNumeros, QK_TDR_NUMEROS } from "@/lib/tdr";
import {
  actualizarTcContrato,
  invalidarTrasCambioTc,
  useContratoTcAvisos,
  useRemesasConSaldo,
  useRemesasPorId,
  useTcRemesaEnUso,
} from "@/lib/contrato-tc";
import type { TcContratoB } from "@/components/contrato-tc-detalle";
import { fetchCulminadosF, QK_TABLERO_F } from "@/lib/tablero-productos";
import type { RecepcionControl } from "@/components/recibido-celda";
import {
  fetchRecepcionProductos,
  marcarProductoRecibido,
  QK_KANBAN_RECEPCION,
} from "@/lib/contratos-kanban";
import { invalidarTrasCambioContrato } from "@/lib/contrato-invalidar";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/contratos")({
  component: ContratosEntidadPage,
  head: () => ({ meta: [{ title: "Contratos — Entidad Implementadora · Monitoreo demo" }] }),
});

function useActividadesEntidad(entidadId: string | null) {
  return useQuery({
    queryKey: ["entidad-actividades", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<ActividadOpt[]> => {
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

function useContratos(entidadId: string | null) {
  return useQuery({
    queryKey: ["contratos-entidad-v2", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<ContratoRow[]> => {
      // `tdr_id` NO está en los tipos generados de Supabase (la columna se creó
      // por el otro canal, igual que la tabla `tdr`), así que la lectura va
      // casteada como en src/lib/tdr.ts. Alimenta la etiqueta de origen del
      // Mec B ("Desde TDR n" / "Directo") en el tablero.
      const { data, error } = await supabase
        .from("contrato" as never)
        .select(
          "id, num_contrato, clase, proveedor_nombre, proveedor_doc, objetivo, fecha_inicio, fecha_fin, vigencia_fin, monto_total_soles, monto_total_usd, moneda, estado, mecanismo, tdr_id, tc_referencia, tc_remesa_id, tc_origen, tc_nota, productos:contrato_producto(id, contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, monto_soles, monto_usd, estado_producto, plazo_limite_entrega, fecha_no_objecion, medidas_correctivas, fuente, url_entregable, ejecutado_pre_corte, fecha_recepcion)"
        )
        .eq("entidad_id", entidadId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ContratoRow[];
    },
  });
}

// Contrato 176 / Producto 2 — Correlativo del TDR de origen de cada contrato,
// para la etiqueta "Desde TDR n" del Mec B. Va como lectura aparte y no anidada
// en la consulta de contratos: la relación `contrato → tdr` no se creó por este
// canal y, si la RLS no dejara leer `tdr`, el tablero tiene que seguir cargando.
function useTdrNumeros(tdrIds: string[]) {
  const key = tdrIds.slice().sort().join(",");
  return useQuery({
    queryKey: [QK_TDR_NUMEROS, key],
    enabled: tdrIds.length > 0,
    queryFn: () => fetchTdrNumeros(tdrIds),
  });
}

function useSaldosEntregables(entidadId: string | null) {
  return useQuery({
    queryKey: ["entregable-saldos", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<Map<string, SaldoRow>> => {
      const { data, error } = await supabase
        .from("v_entregable_saldo")
        .select(SALDO_ENTREGABLE_SELECT as never)
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      const m = new Map<string, SaldoRow>();
      for (const r of (data ?? []) as unknown as SaldoRow[]) m.set(r.contrato_producto_id, r);
      return m;
    },
  });
}

// A9 — Qué contratos ya tienen comprobantes registrados contra alguno de sus
// productos. Solo decide si el interruptor de corrección se ve habilitado: la
// regla real la impone el disparador `trg_bloquea_marca_pre_corte`, y si el
// update igual se rechaza se muestra el mensaje de la base tal cual.
function useProductosConComprobante(prodIds: string[]) {
  const key = prodIds.slice().sort().join(",");
  return useQuery({
    queryKey: ["contrato-productos-con-comprobante", key],
    enabled: prodIds.length > 0,
    queryFn: async (): Promise<Set<string>> => {
      const { data, error } = await supabase
        .from("comprobantes")
        .select("contrato_producto_id")
        .in("contrato_producto_id", prodIds);
      if (error) throw error;
      const s = new Set<string>();
      for (const r of data ?? []) if (r.contrato_producto_id) s.add(r.contrato_producto_id);
      return s;
    },
  });
}

// ML-02: exportada para "Ver como entidad". La entidad sale de useEntidadActiva();
// en modo lectura no se registra, edita ni elimina contrato, no se toca el
// pre-corte ni el TC y no se marca "En revisión" (como Administración en
// contratos vigentes).
export function ContratosEntidadPage() {
  const { usuario } = useAuth();
  const { entidadId, soloLectura } = useEntidadActiva();
  const actividadesQ = useActividadesEntidad(entidadId);
  const actividades = useMemo(() => actividadesQ.data ?? [], [actividadesQ.data]);
  const contratosQ = useContratos(entidadId);
  const saldosQ = useSaldosEntregables(entidadId);
  const saldosMap = saldosQ.data ?? new Map<string, SaldoRow>();
  // Mec B: TC guardado de cada contrato, aviso de remesa agotada y, para la
  // entidad dueña, las acciones de cambio de TC (fn_actualizar_tc_contrato).
  const hayContratosB = (contratosQ.data ?? []).some((c) => c.mecanismo === "B");
  const esEntidad = usuario?.perfil === "entidad_implementadora" && !soloLectura;
  const remesasPorIdQ = useRemesasPorId(entidadId, hayContratosB && !!entidadId);
  const idsContratosB = useMemo(
    () => (contratosQ.data ?? []).filter((c) => c.mecanismo === "B").map((c) => c.id),
    [contratosQ.data],
  );
  const tcAvisosQ = useContratoTcAvisos(idsContratosB, hayContratosB);
  const remesasSelQ = useRemesasConSaldo(entidadId, hayContratosB && esEntidad);
  const tcEnUsoQ = useTcRemesaEnUso(entidadId, hayContratosB && esEntidad);
  const actividadMap = useMemo(() => {
    const m = new Map<string, ActividadOpt>();
    for (const a of actividades) m.set(a.id, a);
    return m;
  }, [actividades]);

  const contratos = useMemo(() => contratosQ.data ?? [], [contratosQ.data]);
  // Solo Mec B: en Mec A no hay flujo de TDR y la etiqueta no se pinta, así que
  // no se pide ningún correlativo.
  const tdrIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of contratos) if (c.mecanismo === "B" && c.tdr_id) ids.add(c.tdr_id);
    return Array.from(ids);
  }, [contratos]);
  const tdrNumerosQ = useTdrNumeros(tdrIds);
  const tdrNumeroById = tdrNumerosQ.data ?? new Map<string, number>();
  // `vigencia_fin` / `fecha_fin` son columnas `date`: se comparan como texto
  // 'YYYY-MM-DD' contra el hoy LOCAL. El orden lexicográfico de ese formato ES
  // el cronológico, y así no interviene ninguna zona horaria — `new Date(f)`
  // leía el literal como medianoche UTC y corría el corte un día.
  const hoy = hoyFechaBD();
  const endDate = (c: ContratoRow) => c.vigencia_fin ?? c.fecha_fin;
  const activos = contratos.filter((c) => {
    const f = endDate(c);
    return !f || f >= hoy;
  });
  const historicos = contratos.filter((c) => {
    const f = endDate(c);
    return !!f && f < hoy;
  });
  // TABLERO-F-07: culminado según la regla F, la misma del tablero de productos
  // y de Contratos vigentes de Administración. La vista ya entrega solo lo de
  // la entidad.
  const culminadosQ = useQuery({
    queryKey: [QK_TABLERO_F, "culminados"],
    queryFn: fetchCulminadosF,
  });
  const culminadosF = culminadosQ.data;

  // Los contratos culminados no cuentan como alerta.
  const alertas = activos.filter(
    (c) => daysUntil(endDate(c)) <= 30 && !contratoCulminado(c, saldosMap, culminadosF),
  ).length;

  // A9 — Interruptor de corrección de la marca de ejecutado pre-corte.
  const qc = useQueryClient();
  const prodIds = useMemo(
    () => Array.from(new Set(contratos.flatMap((c) => c.productos.map((p) => p.id)))),
    [contratos],
  );
  const conComprobanteQ = useProductosConComprobante(prodIds);
  const contratosConComprobante = useMemo(() => {
    const conComprobante = conComprobanteQ.data;
    const s = new Set<string>();
    if (!conComprobante) return s;
    for (const c of contratos) {
      if (c.productos.some((p) => conComprobante.has(p.id))) s.add(c.id);
    }
    return s;
  }, [contratos, conComprobanteQ.data]);

  const marcaMut = useMutation({
    mutationFn: async ({ producto, siguiente }: { producto: ProductoRow; siguiente: boolean }) => {
      const { error } = await supabase
        .from("contrato_producto")
        .update({ ejecutado_pre_corte: siguiente })
        .eq("id", producto.id);
      // El rechazo lo produce el disparador `trg_bloquea_marca_pre_corte` (o la
      // RLS): se propaga su mensaje tal cual, sin texto propio encima.
      if (error) throw new Error(error.message);
      return siguiente;
    },
    onSuccess: (siguiente) => {
      toast.success(
        siguiente
          ? "Producto marcado como ejecutado antes del corte."
          : "Marca de ejecutado antes del corte retirada.",
      );
      // La marca cambia el comprometido (la vista excluye los marcados): hay que
      // refrescar contratos y saldos juntos.
      qc.invalidateQueries({ queryKey: ["contratos-entidad-v2"] });
      qc.invalidateQueries({ queryKey: ["entregable-saldos"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const preCorte: PreCorteControl = {
    contratosConComprobante,
    // Sin productos no hay nada que consultar: la query queda deshabilitada y
    // igual se puede operar (no hay comprobantes posibles).
    listo: prodIds.length === 0 || conComprobanteQ.isSuccess,
    onToggle: (producto, siguiente) => marcaMut.mutate({ producto, siguiente }),
    productoEnCurso: marcaMut.isPending ? marcaMut.variables?.producto.id ?? null : null,
  };

  // Editar / eliminar contrato. La regla (sin comprobantes) es de la BD; el
  // Set de comprobantes solo habilita o no los botones.
  const eliminarMut = useMutation({
    mutationFn: async (contrato: ContratoRow) => {
      // fn_eliminar_contrato aún no está en types.ts (ver contrato-moneda-tipos).
      const { data, error } = await supabase.rpc("fn_eliminar_contrato" as never, {
        p_contrato_id: contrato.id,
      } as never);
      if (error) throw new Error(error.message);
      return data as unknown as { ok: boolean; eliminado: string };
    },
    onSuccess: () => {
      toast.success("Contrato eliminado");
      invalidarTrasCambioContrato(qc);
    },
    // El error de la BD se muestra tal cual.
    onError: (e: Error) => toast.error(e.message),
  });

  const tcB: TcContratoB = {
    remesaPorId: remesasPorIdQ.data,
    avisos: tcAvisosQ.data,
    gestion: esEntidad
      ? {
          remesas: remesasSelQ.data ?? [],
          enUso: tcEnUsoQ.data,
          cargando: remesasSelQ.isLoading || tcEnUsoQ.isLoading,
          onActualizar: async (args) => {
            try {
              return await actualizarTcContrato(args);
            } finally {
              // También si falla: la vista puede haber quedado desfasada.
              invalidarTrasCambioTc(qc);
            }
          },
        }
      : undefined,
  };

  // Marca "En revisión" (antes "Recibido"). Las reglas son de
  // fn_marcar_producto_recibido; acá se refleja el resultado al instante (fecha y, si estaba en Planificado / En
  // ejecución, la etapa "En revisión por la entidad") y se vuelve a leer todo.
  const recepcionQ = useQuery({
    queryKey: [QK_KANBAN_RECEPCION, entidadId],
    enabled: !!entidadId,
    queryFn: () => fetchRecepcionProductos({ entidadId }),
  });
  const diasAtraso = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const [id, r] of recepcionQ.data ?? []) m.set(id, r.dias_atraso_recepcion);
    return m;
  }, [recepcionQ.data]);
  const recibidoMut = useMutation({
    mutationFn: (v: { productoId: string; recibido: boolean; fecha: string | null }) =>
      marcarProductoRecibido(v.productoId, v.recibido, v.fecha),
    onSuccess: (_d, v) => {
      qc.setQueryData<ContratoRow[]>(["contratos-entidad-v2", entidadId], (prev) =>
        prev?.map((c) => ({
          ...c,
          productos: c.productos.map((p) => {
            if (p.id !== v.productoId) return p;
            if (!v.recibido) return { ...p, fecha_recepcion: null };
            const avanza = p.estado_producto === "planificado" || p.estado_producto === "en_ejecucion";
            return {
              ...p,
              fecha_recepcion: v.fecha,
              estado_producto: avanza ? "en_revision_entidad" : p.estado_producto,
            };
          }),
        })),
      );
      toast.success(v.recibido ? "Producto marcado en revisión" : "Marca de revisión retirada");
    },
    // El mensaje de la BD tal cual.
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => invalidarTrasCambioContrato(qc),
  });
  const recepcion: RecepcionControl = {
    diasAtraso,
    puedeMarcar: esEntidad,
    onMarcar: (productoId, recibido, fecha) =>
      recibidoMut.mutateAsync({ productoId, recibido, fecha }),
    productoEnCurso: recibidoMut.isPending ? (recibidoMut.variables?.productoId ?? null) : null,
  };

  const gestion: GestionContratos = {
    contratosConComprobante,
    listo: preCorte.listo,
    onEliminar: (contrato) => eliminarMut.mutateAsync(contrato),
  };

  const [showHist, setShowHist] = useState(false);

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold">Seguimiento de contratos</h1>
          <p className="text-sm text-muted-foreground">
            Consultores y proveedores · alertas de vencimiento · estado de entregables
          </p>
        </div>
        <div className="flex gap-2">
          {!soloLectura && (
            <Button asChild disabled={actividades.length === 0}>
              <Link to="/dashboard/entidad/contratos-nuevo">
                <Plus className="h-4 w-4" /> Registrar contrato / acuerdo
              </Link>
            </Button>
          )}
        </div>
      </header>

      {alertas > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900">
          <AlertTriangle className="h-4 w-4" />
          <span>{alertas} contrato(s) próximo(s) a vencer (≤ 30 días) o vencido(s).</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contratos activos ({activos.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {contratosQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : activos.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin contratos activos.</p>
          ) : (
            <ContratosTable
              rows={activos}
              actividadMap={actividadMap}
              saldosMap={saldosMap}
              tdrNumeroById={tdrNumeroById}
              preCorte={soloLectura ? undefined : preCorte}
              tcB={tcB}
              recepcion={recepcion}
              gestion={soloLectura ? undefined : gestion}
              culminadosF={culminadosF}
              culminadosCargando={culminadosQ.isLoading}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="cursor-pointer" onClick={() => setShowHist((s) => !s)}>
          <CardTitle className="text-base flex items-center gap-2">
            {showHist ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Historial de contratos ({historicos.length})
          </CardTitle>
        </CardHeader>
        {showHist && (
          <CardContent>
            {historicos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin contratos en historial.</p>
            ) : (
              <ContratosTable
                rows={historicos}
                actividadMap={actividadMap}
                saldosMap={saldosMap}
                tdrNumeroById={tdrNumeroById}
                preCorte={soloLectura ? undefined : preCorte}
                tcB={tcB}
                recepcion={recepcion}
                gestion={soloLectura ? undefined : gestion}
                culminadosF={culminadosF}
                culminadosCargando={culminadosQ.isLoading}
              />
            )}
          </CardContent>
        )}
      </Card>

    </div>
  );
}

