import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  ContratosTable, contratoCulminado, daysUntil,
  type ActividadOpt, type ContratoRow, type SaldoRow, SALDO_ENTREGABLE_SELECT,
} from "@/components/contratos-tablero";
import { hoyFechaBD } from "@/lib/fecha";
import { fetchTdrNumeros, QK_TDR_NUMEROS } from "@/lib/tdr";
import { useContratoTcAvisos, useRemesasPorId } from "@/lib/contrato-tc";
import { fetchRecepcionProductos, QK_KANBAN_RECEPCION } from "@/lib/contratos-kanban";
import { fetchCulminadosF, QK_TABLERO_F } from "@/lib/tablero-productos";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/contratos-vigentes")({
  component: Page,
  head: () => ({ meta: [{ title: "Contratos vigentes — Administración" }] }),
});

// REC-09 — Tablero read-only multi-entidad de contratos vigentes para
// Administración (Administración). Reusa la presentación de dashboard.entidad.contratos
// (componente ContratosTable), pero sin ningún control de edición y abriendo la
// consulta a TODAS las entidades. La visibilidad efectiva la gobierna la RLS del
// rol responsable_administracion sobre `contrato` / `contrato_producto` /
// `v_entregable_saldo`; este PR no la crea ni la altera.

const ALL = "__all__";

type Mecanismo = "A" | "B";
type EntidadOpt = { id: string; nombre: string; mecanismo: Mecanismo | null };

function useEntidades() {
  return useQuery({
    queryKey: ["adm-contratos-entidades"],
    queryFn: async (): Promise<EntidadOpt[]> => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo")
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as EntidadOpt[];
    },
  });
}

// Multi-entidad: sin filtro por entidad_id. La RLS decide qué filas ve Administración.
function useContratosMultiEntidad() {
  return useQuery({
    queryKey: ["adm-contratos-multi"],
    queryFn: async (): Promise<ContratoRow[]> => {
      // `tdr_id` NO está en los tipos generados de Supabase, igual que la tabla
      // `tdr`: la lectura va casteada como en src/lib/tdr.ts. Alimenta la
      // etiqueta de origen del Mec B ("Desde TDR n" / "Directo").
      const { data, error } = await supabase
        .from("contrato" as never)
        .select(
          "id, num_contrato, clase, proveedor_nombre, proveedor_doc, objetivo, fecha_inicio, fecha_fin, vigencia_fin, monto_total_soles, monto_total_usd, moneda, estado, mecanismo, entidad_id, tdr_id, tc_referencia, tc_remesa_id, tc_origen, tc_nota, productos:contrato_producto(id, contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, monto_soles, monto_usd, estado_producto, plazo_limite_entrega, fecha_no_objecion, medidas_correctivas, fuente, url_entregable, ejecutado_pre_corte, fecha_recepcion)"
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ContratoRow[];
    },
  });
}

// Contrato 176 / Producto 2 — Correlativo del TDR de origen, para la etiqueta
// "Desde TDR n" del Mec B. Lectura aparte de `tdr` (no anidada en la consulta de
// contratos): si la RLS del rol de administración no alcanza `tdr`, el tablero
// igual carga y la etiqueta cae a "Desde TDR" sin número.
function useTdrNumeros(tdrIds: string[]) {
  const key = tdrIds.slice().sort().join(",");
  return useQuery({
    queryKey: [QK_TDR_NUMEROS, key],
    enabled: tdrIds.length > 0,
    queryFn: () => fetchTdrNumeros(tdrIds),
  });
}

// Actividades de todos los contratos visibles (por id, no por entidad), para
// mapear actividad_id → código en el detalle de entregables.
function useActividadesPorIds(actIds: string[]) {
  const key = actIds.slice().sort().join(",");
  return useQuery({
    queryKey: ["adm-contratos-actividades", key],
    enabled: actIds.length > 0,
    queryFn: async (): Promise<ActividadOpt[]> => {
      const { data, error } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion")
        .in("id", actIds);
      if (error) throw error;
      return (data ?? []) as ActividadOpt[];
    },
  });
}

// Saldos de entregables de los contratos visibles (por contrato_producto_id, sin
// filtro por entidad). La RLS de la vista decide qué filas devuelve.
function useSaldosPorProductos(prodIds: string[]) {
  const key = prodIds.slice().sort().join(",");
  return useQuery({
    queryKey: ["adm-contratos-saldos", key],
    enabled: prodIds.length > 0,
    queryFn: async (): Promise<Map<string, SaldoRow>> => {
      const { data, error } = await supabase
        .from("v_entregable_saldo")
        .select(SALDO_ENTREGABLE_SELECT as never)
        .in("contrato_producto_id", prodIds);
      if (error) throw error;
      const m = new Map<string, SaldoRow>();
      for (const r of (data ?? []) as unknown as SaldoRow[]) m.set(r.contrato_producto_id, r);
      return m;
    },
  });
}

function Page() {
  // REC-09b — dos filtros de UI que operan en conjunto sobre el dato ya listado
  // (los contratos de Mec A y Mec B ya vienen en la vista): mecanismo (A/B/Ambos)
  // y entidad. Ninguno toca el origen; el mecanismo se lee de `contrato.mecanismo`.
  const [filtroMec, setFiltroMec] = useState<Mecanismo | typeof ALL>(ALL);
  const [filtroEnt, setFiltroEnt] = useState<string>(ALL);

  const entidadesQ = useEntidades();
  const contratosQ = useContratosMultiEntidad();
  const contratos = useMemo(() => contratosQ.data ?? [], [contratosQ.data]);
  // Mec B: TC guardado de cada contrato y aviso de remesa agotada. Solo
  // lectura: sin acciones de cambio de TC.
  const hayB = contratos.some((c) => c.mecanismo === "B");
  const remesasPorIdQ = useRemesasPorId(null, hayB);
  const idsB = useMemo(
    () => contratos.filter((c) => c.mecanismo === "B").map((c) => c.id),
    [contratos],
  );
  const tcAvisosQ = useContratoTcAvisos(idsB, hayB);
  const tcB = { remesaPorId: remesasPorIdQ.data, avisos: tcAvisosQ.data };
  // Columna "En revisión": solo lectura (fecha y días de atraso).
  const recepcionQ = useQuery({
    queryKey: [QK_KANBAN_RECEPCION, "todas"],
    queryFn: () => fetchRecepcionProductos(),
  });
  const recepcion = useMemo(() => {
    const diasAtraso = new Map<string, number | null>();
    for (const [id, r] of recepcionQ.data ?? []) diasAtraso.set(id, r.dias_atraso_recepcion);
    return { diasAtraso, puedeMarcar: false };
  }, [recepcionQ.data]);

  const entidadNombreById = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entidadesQ.data ?? []) m.set(e.id, e.nombre);
    return m;
  }, [entidadesQ.data]);

  // Solo vigentes: sin fecha de fin, o fin de vigencia >= hoy. `vigencia_fin` /
  // `fecha_fin` son columnas `date`: se comparan como texto 'YYYY-MM-DD' contra
  // el hoy LOCAL, cuyo orden lexicográfico ya es el cronológico. Así el corte no
  // depende de la zona — `new Date(f)` leía el literal como medianoche UTC.
  const hoy = hoyFechaBD();
  const endDate = (c: ContratoRow) => c.vigencia_fin ?? c.fecha_fin;
  const vigentes = useMemo(
    () => contratos.filter((c) => {
      const f = endDate(c);
      return !f || f >= hoy;
    }),
    [contratos, hoy],
  );

  // Alcance por mecanismo: base de trabajo para KPIs, desplegable y tabla. Con
  // "Ambos" (default) es idéntico al set vigente completo.
  const base = useMemo(
    () => (filtroMec === ALL ? vigentes : vigentes.filter((c) => c.mecanismo === filtroMec)),
    [vigentes, filtroMec],
  );

  // Entidades presentes en el alcance de mecanismo actual, agrupadas por su
  // mecanismo para poder distinguir Mec A de Mec B en el desplegable.
  const entidadesConContratos = useMemo(() => {
    const ids = new Set(base.map((c) => c.entidad_id).filter(Boolean) as string[]);
    return (entidadesQ.data ?? []).filter((e) => ids.has(e.id));
  }, [base, entidadesQ.data]);

  // Mecanismo por entidad: preferimos el del registro de la entidad y, si falta,
  // lo derivamos de sus contratos en el alcance (para no ocultar ninguna entidad
  // con contratos del desplegable agrupado).
  const mecPorEntidadEnContratos = useMemo(() => {
    const m = new Map<string, Mecanismo>();
    for (const c of base) if (c.entidad_id && !m.has(c.entidad_id)) m.set(c.entidad_id, c.mecanismo);
    return m;
  }, [base]);

  const entidadesPorMecanismo = useMemo(() => {
    const grupos: Record<Mecanismo, EntidadOpt[]> = { A: [], B: [] };
    for (const e of entidadesConContratos) {
      const mec = e.mecanismo ?? mecPorEntidadEnContratos.get(e.id) ?? null;
      if (mec === "A" || mec === "B") grupos[mec].push(e);
    }
    return grupos;
  }, [entidadesConContratos, mecPorEntidadEnContratos]);

  const rows = useMemo(
    () => (filtroEnt === ALL ? base : base.filter((c) => c.entidad_id === filtroEnt)),
    [base, filtroEnt],
  );

  // Al cambiar el mecanismo, si la entidad elegida ya no pertenece al nuevo
  // alcance, se vuelve a "Todas" para que ambos filtros sigan siendo coherentes.
  const onMecChange = (v: string) => {
    const mec = v as Mecanismo | typeof ALL;
    setFiltroMec(mec);
    if (filtroEnt !== ALL) {
      const nuevoAlcance = mec === ALL ? vigentes : vigentes.filter((c) => c.mecanismo === mec);
      if (!nuevoAlcance.some((c) => c.entidad_id === filtroEnt)) setFiltroEnt(ALL);
    }
  };

  const actIds = useMemo(
    () => Array.from(new Set(rows.flatMap((c) => c.productos.map((p) => p.actividad_id)).filter(Boolean))),
    [rows],
  );
  const prodIds = useMemo(
    () => Array.from(new Set(rows.flatMap((c) => c.productos.map((p) => p.id)))),
    [rows],
  );
  // Solo los del Mec B: en Mec A no hay TDR y la etiqueta no se pinta.
  const tdrIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of rows) if (c.mecanismo === "B" && c.tdr_id) ids.add(c.tdr_id);
    return Array.from(ids);
  }, [rows]);

  const actividadesQ = useActividadesPorIds(actIds);
  const saldosQ = useSaldosPorProductos(prodIds);
  const tdrNumerosQ = useTdrNumeros(tdrIds);

  const actividadMap = useMemo(() => {
    const m = new Map<string, ActividadOpt>();
    for (const a of actividadesQ.data ?? []) m.set(a.id, a);
    return m;
  }, [actividadesQ.data]);
  const saldosMap = saldosQ.data ?? new Map<string, SaldoRow>();
  const tdrNumeroById = tdrNumerosQ.data ?? new Map<string, number>();

  // TABLERO-F-04: culminado según la regla F, la misma del tablero de productos.
  const culminadosQ = useQuery({
    queryKey: [QK_TABLERO_F, "culminados"],
    queryFn: fetchCulminadosF,
  });
  const culminadosF = culminadosQ.data;

  // Los contratos culminados no cuentan como alerta.
  const alertas = rows.filter(
    (c) => daysUntil(endDate(c)) <= 30 && !contratoCulminado(c, saldosMap, culminadosF),
  ).length;
  const numEntidades = new Set(base.map((c) => c.entidad_id).filter(Boolean)).size;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold flex items-center gap-2">
          Contratos vigentes
          <span className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
            <Lock className="h-3 w-3" /> Solo lectura
          </span>
        </h1>
        <p className="text-sm text-muted-foreground">
          Vista consolidada de administración · contratos y acuerdos vigentes de todas las entidades
          supervisadas · alertas de vencimiento · estado de entregables.
        </p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KPI label="Contratos vigentes" value={base.length} />
        <KPI label="Entidades con contratos" value={numEntidades} />
        <KPI label="Vencen ≤ 30 días o vencidos" value={alertas} color={alertas > 0 ? "text-orange-700" : undefined} />
      </div>

      {alertas > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900">
          <AlertTriangle className="h-4 w-4" />
          <span>{alertas} contrato(s) próximo(s) a vencer (≤ 30 días) o vencido(s) en la vista actual.</span>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col items-start gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Contratos vigentes ({rows.length})</CardTitle>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="min-w-[160px]">
              <Select value={filtroMec} onValueChange={onMecChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Ambos mecanismos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Ambos mecanismos</SelectItem>
                  <SelectItem value="A">Mecanismo A</SelectItem>
                  <SelectItem value="B">Mecanismo B</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-[240px]">
              <Select value={filtroEnt} onValueChange={setFiltroEnt}>
                <SelectTrigger>
                  <SelectValue placeholder="Todas las entidades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Todas las entidades</SelectItem>
                  {(["A", "B"] as const).map((mec) =>
                    entidadesPorMecanismo[mec].length > 0 ? (
                      <SelectGroup key={mec}>
                        <SelectLabel>Mecanismo {mec}</SelectLabel>
                        {entidadesPorMecanismo[mec].map((e) => (
                          <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>
                        ))}
                      </SelectGroup>
                    ) : null,
                  )}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {contratosQ.isLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : contratosQ.isError ? (
            <p className="text-sm text-red-700">
              No se pudieron cargar los contratos. Si el problema persiste, puede tratarse de un
              permiso de lectura (RLS) del rol de administración sobre las entidades supervisadas.
            </p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Sin contratos vigentes visibles para tu rol.
            </p>
          ) : (
            <ContratosTable
              rows={rows}
              actividadMap={actividadMap}
              saldosMap={saldosMap}
              entidadNombreById={entidadNombreById}
              tdrNumeroById={tdrNumeroById}
              tcB={tcB}
              recepcion={recepcion}
              culminadosF={culminadosF}
              culminadosCargando={culminadosQ.isLoading}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function KPI({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`mt-2 text-2xl font-semibold ${color ?? ""}`}>{value}</div>
      </CardContent>
    </Card>
  );
}
