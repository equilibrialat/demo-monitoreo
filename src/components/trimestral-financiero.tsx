import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Plus, Save, AlertTriangle, Inbox, ExternalLink, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import {
  ClasificacionCascade,
  emptyCascade,
  isCascadeComplete,
  type CascadeValue,
} from "@/components/clasificacion-cascade";
import { ComprobanteFormMecA } from "@/components/comprobante-form-mec-a";
import { colorAvance } from "@/lib/semaforo";
import { demoWb } from "@/lib/demo-renombrar";

type Mecanismo = "A" | "B";
type Fuente = "SECO" | "CM" | "CNM";

export type PendienteFin = {
  recursoId: string;
  actividadId: string;
  actividadCodigo: string;
  fuente: Fuente;
  motivo: string;
};

type Recurso = {
  id: string;
  actividad_id: string;
  fuente: Fuente;
  tipo_gasto: string | null;
  recurso: string | null;
  desc_recurso: string | null;
  total_ppto_usd: number | null;
  actividades?: { codigo: string; descripcion: string } | null;
};

type Ejecucion = {
  id: string;
  recurso_ppto_id: string;
  fuente: Fuente;
  ppto_actualizado_usd: number | null;
  avance_acumulado_usd: number | null;
  saldo_usd: number | null;
  saldo_comprometido: number | null;
  saldo_pendiente: number | null;
};

type EjecTri = {
  id: string; ejecucion_id: string; fuente: Fuente;
  periodo: string; ejec_periodo: number | null;
};

type Comprobante = {
  id: string;
  actividad_id: string | null;
  fuente: Fuente;
  periodo: string;
  fecha: string | null;
  clase_doc: string | null;
  num_doc: string | null;
  ruc: string | null;
  proveedor: string | null;
  concepto: string | null;
  importe_soles: number | null;
  tipo_cambio: number | null;
  importe_usd: number | null;
  total_registro_usd: number | null;
  url_documento: string | null;
  plataforma_doc: string | null;
  tipo_gasto: string | null;
};

type VFin = {
  actividad_id: string;
  actividad_codigo: string | null;
  fuente: Fuente;
  ppto_actualizado_usd: number | null;
  ejec_acum_usd: number | null;
  pct_ejecucion: number | null;
  semaforo_financiero: string | null;
  saldo_comprometido: number | null;
  saldo_disponible_usd: number | null;
  alerta_sobrecompromiso: boolean | null;
  tipo_gasto: string | null;
  nombre_socio: string | null;
};

type EjecAnual = {
  ejecucion_id: string;
  anio: number;
  ppto_anual: number | null;
  ejec_acum: number | null;
  saldo_anual: number | null;
  saldo_comprometido: number | null;
  saldo_pendiente: number | null;
};

// QW-01: helper único de lib/semaforo. Sin presupuesto (pct null) → gris, nunca rojo.
function semColor(pct: number | null): "g" | "y" | "r" | null {
  const c = colorAvance(pct);
  return c === "verde" ? "g" : c === "amarillo" ? "y" : c === "rojo" ? "r" : null;
}
function dotClass(c: "g" | "y" | "r" | null) {
  return c === "g" ? "bg-emerald-500" : c === "y" ? "bg-amber-500" : c === "r" ? "bg-red-500" : "bg-muted-foreground/40";
}

export function TrimestralFinanciero({
  entidadId, entidadNombre, mecanismo, periodo, readOnly, onCompleteChange, onPendientesChange,
}: {
  entidadId: string;
  entidadNombre?: string;
  mecanismo: Mecanismo;
  periodo: string; // "YYYY-QN"
  readOnly: boolean;
  onCompleteChange?: (complete: boolean) => void;
  onPendientesChange?: (p: PendienteFin[]) => void;
}) {
  const qc = useQueryClient();
  const [fuenteFiltro, setFuenteFiltro] = useState<"todas" | Fuente>("todas");
  const [mecAFormOpen, setMecAFormOpen] = useState(false);
  const [mecAInitial, setMecAInitial] = useState<{ actividadId?: string | null; fuente?: Fuente | null; tipoGastoCodigo?: string | null }>({});
  const [downloading, setDownloading] = useState(false);

  const openMecAForm = (init?: { actividadId?: string | null; fuente?: Fuente | null; tipoGastoCodigo?: string | null }) => {
    setMecAInitial(init ?? {});
    setMecAFormOpen(true);
  };

  const descargarComprobantesMecA = async () => {
    try {
      setDownloading(true);
      const { data, error } = await supabase
        .from("v_descarga_comprobantes_mec_a" as never)
        .select("*")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      if (!rows.length) {
        toast.info("No hay comprobantes Mecanismo A para exportar.");
        return;
      }
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Detallado Gastos");
      const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60);
      const entidadNombre = String((rows[0] as { entidad?: string }).entidad ?? "entidad");
      XLSX.writeFile(demoWb(wb), `detallado_gastos_mecA_${safe(entidadNombre)}.xlsx`);
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar la descarga.");
    } finally {
      setDownloading(false);
    }
  };

  // 1. Recursos de la entidad
  const recursosQ = useQuery({
    queryKey: ["fin-recursos", entidadId],
    queryFn: async () => {
      const { data: res } = await supabase.from("resultados").select("id").eq("entidad_id", entidadId);
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return [] as Recurso[];
      const { data: prods } = await supabase.from("productos").select("id").in("resultado_id", rIds);
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return [] as Recurso[];
      const { data: acts } = await supabase.from("actividades").select("id, codigo, descripcion").in("producto_id", pIds);
      const actMap = new Map((acts ?? []).map((a) => [a.id, a]));
      const aIds = (acts ?? []).map((a) => a.id);
      if (!aIds.length) return [] as Recurso[];
      const { data, error } = await supabase
        .from("recursos_ppto")
        .select("id, actividad_id, fuente, tipo_gasto, recurso, desc_recurso, total_ppto_usd")
        .in("actividad_id", aIds);
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...r, actividades: actMap.get(r.actividad_id) ?? null })) as Recurso[];
    },
  });
  const recursosAll = recursosQ.data ?? [];
  const recursoIdsAll = useMemo(() => recursosAll.map((r) => r.id), [recursosAll]);

  // 1b. Planificación trimestral — filtra recursos al trimestre activo
  const pptoTriQ = useQuery({
    queryKey: ["fin-ppto-tri", recursoIdsAll, periodo],
    enabled: recursoIdsAll.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ppto_trimestral")
        .select("recurso_ppto_id, ppto_usd")
        .in("recurso_ppto_id", recursoIdsAll).eq("periodo", periodo);
      if (error) throw error;
      return data ?? [];
    },
  });
  const recursosPlanificados = useMemo(() => {
    const planMap = new Map<string, number>();
    (pptoTriQ.data ?? []).forEach((p) => {
      planMap.set(p.recurso_ppto_id, (planMap.get(p.recurso_ppto_id) ?? 0) + Number(p.ppto_usd ?? 0));
    });
    return new Set(
      Array.from(planMap.entries()).filter(([, v]) => v > 0).map(([k]) => k),
    );
  }, [pptoTriQ.data]);
  const recursos = useMemo(
    () => recursosAll.filter((r) => recursosPlanificados.has(r.id)),
    [recursosAll, recursosPlanificados],
  );
  const recursoIds = useMemo(() => recursos.map((r) => r.id), [recursos]);

  // 2. Ejecucion (1 por recurso+fuente)
  const ejecQ = useQuery({
    queryKey: ["fin-ejec", recursoIds],
    enabled: recursoIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ejecucion")
        .select("id, recurso_ppto_id, fuente, ppto_actualizado_usd, avance_acumulado_usd, saldo_usd, saldo_comprometido, saldo_pendiente")
        .in("recurso_ppto_id", recursoIds);
      if (error) throw error;
      return (data ?? []) as Ejecucion[];
    },
  });
  const ejecRows = ejecQ.data ?? [];
  const ejecByRecurso = useMemo(() => {
    const m = new Map<string, Ejecucion>();
    ejecRows.forEach((e) => m.set(`${e.recurso_ppto_id}|${e.fuente}`, e));
    return m;
  }, [ejecRows]);
  const ejecIds = useMemo(() => ejecRows.map((e) => e.id), [ejecRows]);

  // 3. ejec_trimestral (todos los periodos para calcular acumulado previo)
  const triQ = useQuery({
    queryKey: ["fin-ejec-tri", ejecIds],
    enabled: ejecIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ejec_trimestral")
        .select("id, ejecucion_id, fuente, periodo, ejec_periodo")
        .in("ejecucion_id", ejecIds);
      if (error) throw error;
      return (data ?? []) as EjecTri[];
    },
  });

  // 4. Vista de avance financiero (semáforo)
  const vfinQ = useQuery({
    queryKey: ["fin-vista", entidadId, entidadNombre ?? null],
    queryFn: async () => {
      const base = supabase
        .from("v_avance_financiero" as never)
        .select("actividad_id, actividad_codigo, fuente, tipo_gasto, nombre_socio, ppto_actualizado_usd, ejec_acum_usd, saldo_comprometido, saldo_disponible_usd, pct_ejecucion, semaforo_financiero, alerta_sobrecompromiso");
      const { data, error } = await (entidadNombre
        ? (base as unknown as { eq: (k: string, v: string) => Promise<{ data: VFin[] | null; error: unknown }> }).eq("entidad", entidadNombre)
        : base);
      if (error) return [] as VFin[];
      return (data ?? []) as VFin[];
    },
  });

  // 5. Comprobantes del periodo
  const actividadIds = useMemo(() => Array.from(new Set(recursos.map((r) => r.actividad_id))), [recursos]);
  const compQ = useQuery({
    queryKey: ["fin-comp", actividadIds, periodo],
    enabled: actividadIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comprobantes")
        .select("id, actividad_id, fuente, periodo, fecha, clase_doc, num_doc, ruc, proveedor, concepto, importe_soles, tipo_cambio, importe_usd, total_registro_usd, url_documento, plataforma_doc, tipo_gasto")
        .in("actividad_id", actividadIds).eq("periodo", periodo);
      if (error) throw error;
      return (data ?? []) as Comprobante[];
    },
  });

  // 6. ejec_anual (saldos Mec A)
  const anualQ = useQuery({
    queryKey: ["fin-anual", ejecIds],
    enabled: ejecIds.length > 0 && mecanismo === "A",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ejec_anual")
        .select("ejecucion_id, anio, ppto_anual, ejec_acum, saldo_anual, saldo_comprometido, saldo_pendiente")
        .in("ejecucion_id", ejecIds);
      if (error) throw error;
      return (data ?? []) as EjecAnual[];
    },
  });

  // Cálculos derivados
  const acumPrevPorRecurso = useMemo(() => {
    const m = new Map<string, number>();
    recursos.forEach((r) => {
      const ej = ejecByRecurso.get(`${r.id}|${r.fuente}`);
      if (!ej) return;
      const prev = (triQ.data ?? [])
        .filter((t) => t.ejecucion_id === ej.id && t.periodo < periodo)
        .reduce((s, t) => s + Number(t.ejec_periodo ?? 0), 0);
      m.set(r.id, prev);
    });
    return m;
  }, [recursos, ejecByRecurso, triQ.data, periodo]);

  const compsPorRecurso = useMemo(() => {
    const m = new Map<string, Comprobante[]>();
    recursos.forEach((r) => {
      const list = (compQ.data ?? []).filter(
        (c) => c.actividad_id === r.actividad_id && c.fuente === r.fuente,
      );
      m.set(r.id, list);
    });
    return m;
  }, [recursos, compQ.data]);

  // Ejec. este Q calculado desde comprobantes (no editable)
  // Mec A + CNM usa total_registro_usd (incluye retenciones / valorización),
  // resto usa importe_usd.
  const estaQPorRecurso = useMemo(() => {
    const m = new Map<string, { value: number; hasComps: boolean }>();
    recursos.forEach((r) => {
      const comps = compsPorRecurso.get(r.id) ?? [];
      const useTotalReg = mecanismo === "A" && r.fuente === "CNM";
      const value = comps.reduce(
        (s, c) => s + Number((useTotalReg ? c.total_registro_usd : c.importe_usd) ?? 0),
        0,
      );
      m.set(r.id, { value, hasComps: comps.length > 0 });
    });
    return m;
  }, [recursos, compsPorRecurso, mecanismo]);

  const actividadInfo = useMemo(() => {
    const m = new Map<string, { codigo: string; descripcion: string }>();
    recursos.forEach((r) => {
      if (r.actividades && !m.has(r.actividad_id)) {
        m.set(r.actividad_id, { codigo: r.actividades.codigo, descripcion: r.actividades.descripcion });
      }
    });
    return m;
  }, [recursos]);

  // Validación: partidas con presupuesto > 0 deben tener al menos 1 comprobante
  const allComplete = useMemo(() => {
    if (recursos.length === 0) return false;
    return recursos.every((r) => {
      const ppto = Number(r.total_ppto_usd ?? 0);
      if (ppto <= 0) return true;
      return (estaQPorRecurso.get(r.id)?.hasComps ?? false);
    });
  }, [recursos, estaQPorRecurso]);

  useEffect(() => { onCompleteChange?.(allComplete); }, [allComplete, onCompleteChange]);

  // Pendientes financieros para el panel del padre
  useEffect(() => {
    if (!onPendientesChange) return;
    const pend: PendienteFin[] = [];
    recursos.forEach((r) => {
      const ppto = Number(r.total_ppto_usd ?? 0);
      const hasComps = estaQPorRecurso.get(r.id)?.hasComps ?? false;
      if (ppto > 0 && !hasComps) {
        const motivo =
          r.fuente === "CM" ? "Falta contrapartida CM"
          : r.fuente === "CNM" ? "Falta valorización CNM"
          : "Sin comprobantes cargados";
        pend.push({
          recursoId: r.id,
          actividadId: r.actividad_id,
          actividadCodigo: r.actividades?.codigo ?? "—",
          fuente: r.fuente,
          motivo,
        });
      }
    });
    onPendientesChange(pend);
  }, [recursos, estaQPorRecurso, onPendientesChange]);

  // Guardar ejecución del trimestre
  const saveMut = useMutation({
    mutationFn: async () => {
      // 1) upsert ejec_trimestral
      const tRows = recursos
        .map((r) => {
          const ej = ejecByRecurso.get(`${r.id}|${r.fuente}`);
          if (!ej) return null;
          const calc = estaQPorRecurso.get(r.id);
          if (!calc || !calc.hasComps) return null;
          return {
            ejecucion_id: ej.id,
            fuente: r.fuente,
            periodo,
            ejec_periodo: calc.value,
          };
        })
        .filter(Boolean) as Array<{ ejecucion_id: string; fuente: Fuente; periodo: string; ejec_periodo: number }>;
      if (tRows.length === 0) throw new Error("No hay registros de ejecución para guardar");
      const { error: e1 } = await supabase
        .from("ejec_trimestral")
        .upsert(tRows, { onConflict: "ejecucion_id,fuente,periodo" });
      if (e1) throw e1;
      // 2) actualizar avance_acumulado_usd en ejecucion
      const { data: allTri, error: e2 } = await supabase
        .from("ejec_trimestral")
        .select("ejecucion_id, ejec_periodo")
        .in("ejecucion_id", ejecIds);
      if (e2) throw e2;
      const acumMap = new Map<string, number>();
      (allTri ?? []).forEach((t) => {
        acumMap.set(t.ejecucion_id, (acumMap.get(t.ejecucion_id) ?? 0) + Number(t.ejec_periodo ?? 0));
      });
      for (const [ejecId, acum] of acumMap) {
        await supabase.from("ejecucion").update({ avance_acumulado_usd: acum }).eq("id", ejecId);
      }
    },
    onSuccess: () => {
      toast.success("Ejecución financiera guardada");
      qc.invalidateQueries({ queryKey: ["fin-ejec-tri"] });
      qc.invalidateQueries({ queryKey: ["fin-ejec"] });
      qc.invalidateQueries({ queryKey: ["fin-vista"] });
    },
    onError: (e: Error) => toast.error("Error al guardar: " + e.message),
  });

  if (recursosQ.isLoading) return <div className="text-sm text-muted-foreground p-6">Cargando…</div>;
  if (recursosAll.length === 0 && mecanismo !== "A") {
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
        <Inbox className="h-5 w-5 opacity-60" />
        No hay recursos presupuestales cargados para esta entidad.
      </div>
    );
  }
  if (recursos.length === 0 && mecanismo !== "A") {
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
        <Inbox className="h-5 w-5 opacity-60" />
        No hay partidas planificadas para este trimestre.
      </div>
    );
  }

  // Totales por fuente
  const totalsByFuente = new Map<Fuente, { ppto: number; acumPrev: number; estaQ: number }>();
  recursos.forEach((r) => {
    const t = totalsByFuente.get(r.fuente) ?? { ppto: 0, acumPrev: 0, estaQ: 0 };
    t.ppto += Number(r.total_ppto_usd ?? 0);
    t.acumPrev += acumPrevPorRecurso.get(r.id) ?? 0;
    t.estaQ += estaQPorRecurso.get(r.id)?.value ?? 0;
    totalsByFuente.set(r.fuente, t);
  });


  return (
    <div className="space-y-6">
      {mecanismo === "A" && (
        <ComprobanteFormMecA
          open={mecAFormOpen}
          onOpenChange={setMecAFormOpen}
          entidadId={entidadId}
          initialActividadId={mecAInitial.actividadId ?? null}
          initialFuente={mecAInitial.fuente ?? null}
          initialTipoGastoCodigo={mecAInitial.tipoGastoCodigo ?? null}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["fin-comp"] });
            qc.invalidateQueries({ queryKey: ["fin-vista"] });
          }}
        />
      )}

      {/* Vista financiera con semáforo desde view */}
      <section>
          <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
            <h2 className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Avance financiero por partida (actividad × tipo de gasto × fuente)
            </h2>
            <div className="flex items-center gap-2 text-[10px] flex-wrap">
              <span className="text-muted-foreground">Fuente:</span>
              {(["todas", "SECO", "CM", "CNM"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFuenteFiltro(f)}
                  className={`px-2 py-0.5 rounded border ${fuenteFiltro === f ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted"}`}
                >
                  {f === "todas" ? "Todas" : f}
                </button>
              ))}
              {mecanismo === "A" && (
                <button
                  type="button"
                  disabled={downloading}
                  onClick={descargarComprobantesMecA}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border hover:bg-muted disabled:opacity-50"
                  title="Descargar Detallado de Gastos (Mec A) a Excel"
                >
                  <Download className="h-3 w-3" />
                  {downloading ? "Generando…" : "Descargar comprobantes (Excel)"}
                </button>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-border overflow-hidden bg-card">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="text-left px-3 py-2">Actividad</th>
                  <th className="text-left px-3 py-2">Tipo de gasto</th>
                  <th className="text-left px-3 py-2">Fuente</th>
                  <th className="text-right px-3 py-2" title="ppto_actualizado_usd">Planificado (vigente)</th>
                  <th className="text-right px-3 py-2" title="ejec_acum_usd">Ejecutado</th>
                  <th className="text-right px-3 py-2" title="saldo_comprometido">Comprometido</th>
                  <th className="text-right px-3 py-2" title="saldo_disponible_usd">Saldo disponible</th>
                  <th className="px-3 py-2">Semáforo</th>
                  <th className="text-right px-3 py-2">N° comp.</th>
                  {mecanismo === "A" && !readOnly && <th className="px-3 py-2"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(() => {
                  type Agg = {
                    actividad_id: string;
                    actividad_codigo: string | null;
                    fuente: Fuente;
                    tipo_gasto: string | null;
                    ppto: number;
                    ejec: number;
                    comp: number;
                    saldo: number;
                    alerta: boolean;
                  };
                  const agg = new Map<string, Agg>();
                  for (const v of vfinQ.data ?? []) {
                    if (fuenteFiltro !== "todas" && v.fuente !== fuenteFiltro) continue;
                    const k = `${v.actividad_id}|${v.fuente}|${v.tipo_gasto ?? ""}`;
                    const cur = agg.get(k) ?? {
                      actividad_id: v.actividad_id,
                      actividad_codigo: v.actividad_codigo,
                      fuente: v.fuente,
                      tipo_gasto: v.tipo_gasto,
                      ppto: 0, ejec: 0, comp: 0, saldo: 0, alerta: false,
                    };
                    cur.ppto += Number(v.ppto_actualizado_usd ?? 0);
                    cur.ejec += Number(v.ejec_acum_usd ?? 0);
                    cur.comp += Number(v.saldo_comprometido ?? 0);
                    cur.saldo += Number(v.saldo_disponible_usd ?? 0);
                    cur.alerta = cur.alerta || !!v.alerta_sobrecompromiso;
                    agg.set(k, cur);
                  }
                  const rows = Array.from(agg.values()).sort((a, b) =>
                    (a.actividad_codigo ?? "").localeCompare(b.actividad_codigo ?? "")
                    || (a.tipo_gasto ?? "").localeCompare(b.tipo_gasto ?? "")
                    || a.fuente.localeCompare(b.fuente)
                  );
                  if (!rows.length) {
                    return (
                      <tr><td colSpan={mecanismo === "A" && !readOnly ? 10 : 9} className="px-3 py-4 text-center text-muted-foreground">Sin datos para la fuente seleccionada.</td></tr>
                    );
                  }
                  return rows.map((r, i) => {
                    const pct = r.ppto > 0 ? (r.ejec / r.ppto) * 100 : null;
                    const c = semColor(pct);
                    const info = actividadInfo.get(r.actividad_id);
                    const codigo = r.actividad_codigo ?? info?.codigo ?? "—";
                    const desc = info?.descripcion ?? "";
                    const nComp = (compQ.data ?? []).filter(
                      (cp) => cp.actividad_id === r.actividad_id
                        && cp.fuente === r.fuente
                        && (cp.tipo_gasto ?? null) === (r.tipo_gasto ?? null)
                    ).length;
                    return (
                      <tr key={i} className={r.alerta ? "bg-red-50 dark:bg-red-950/30" : undefined}>
                        <td className="px-3 py-2">
                          <div className="font-mono text-[10px]">{codigo}</div>
                          {desc && <div className="text-[10px] text-muted-foreground">{desc}</div>}
                        </td>
                        <td className="px-3 py-2">{r.tipo_gasto ?? "—"}</td>
                        <td className="px-3 py-2">{r.fuente}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.ppto.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.ejec.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.comp.toFixed(2)}</td>
                        <td className={`px-3 py-2 text-right tabular-nums ${r.alerta ? "text-red-700 font-semibold" : ""}`}>
                          {r.saldo.toFixed(2)}
                          {r.alerta && <span className="ml-1 text-[9px] uppercase">sobre-compromiso</span>}
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span className={`inline-block h-2.5 w-2.5 rounded-full ${dotClass(c)}`} />
                            <span className="text-[10px] text-muted-foreground">{pct === null ? "—" : `${pct.toFixed(1)}%`}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{nComp}</td>
                        {mecanismo === "A" && !readOnly && (
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => openMecAForm({
                                actividadId: r.actividad_id,
                                fuente: r.fuente,
                                tipoGastoCodigo: r.tipo_gasto,
                              })}
                              className="inline-flex items-center gap-1 h-7 px-2 rounded border border-border text-[11px] hover:bg-muted"
                              title="Agregar gasto en esta partida"
                            >
                              <Plus className="h-3 w-3" /> Agregar gasto
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
      </section>
    </div>
  );
}

function RecursoComprobantes({
  recurso, periodo, mecanismo, entidadId, comprobantes, readOnly, onChange,
}: {
  recurso: Recurso;
  periodo: string;
  mecanismo: Mecanismo;
  entidadId: string;
  comprobantes: Comprobante[];
  readOnly: boolean;
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [cascade, setCascade] = useState<CascadeValue>(emptyCascade);
  const update = (k: string, v: string) => setForm((s) => ({ ...s, [k]: v }));

  const importeSoles = Number(form.importe_soles || 0);
  const tc = Number(form.tipo_cambio || 0);
  const importeUsd = tc > 0 ? importeSoles / tc : 0;

  const sobregiroAviso =
    cascade.contrato_producto_id &&
    typeof cascade.saldo_soles === "number" &&
    importeSoles > 0 &&
    importeSoles > cascade.saldo_soles;

  const submit = async () => {
    if (!isCascadeComplete(cascade)) {
      toast.error("Completa la clasificación del comprobante");
      return;
    }
    if (!form.fecha || !form.clase_doc || !form.num_doc || !form.importe_soles || !form.tipo_cambio) {
      toast.error("Completa fecha, clase, número, importe y tipo de cambio");
      return;
    }
    const payload: Record<string, unknown> = {
      actividad_id: cascade.actividad_id ?? recurso.actividad_id,
      fuente: cascade.fuente || recurso.fuente,
      tipo_gasto: cascade.tipo_gasto,
      clasificacion: cascade.clasificacion,
      contrato_producto_id: cascade.contrato_producto_id,
      periodo,
      fecha: form.fecha,
      clase_doc: form.clase_doc,
      num_doc: form.num_doc,
      ruc: form.ruc || null,
      proveedor: form.proveedor || null,
      concepto: form.concepto || null,
      importe_soles: importeSoles,
      tipo_cambio: tc,
      importe_usd: importeUsd,
      total_registro_usd: importeUsd,
      url_documento: form.url_documento?.trim() || null,
      plataforma_doc: form.url_documento?.trim() ? (form.plataforma_doc || null) : null,
    };
    if (mecanismo === "A") {
      if (form.retencion_soles) payload.retencion_soles = Number(form.retencion_soles);
      if (form.tipo_retencion) payload.tipo_retencion = form.tipo_retencion;
      if (form.fecha_inicio_servicio) payload.fecha_inicio_servicio = form.fecha_inicio_servicio;
      if (form.fecha_fin_servicio) payload.fecha_fin_servicio = form.fecha_fin_servicio;
      if (form.costo_unitario_soles) payload.costo_unitario_soles = Number(form.costo_unitario_soles);
      if (form.cantidad_um) payload.cantidad_um = Number(form.cantidad_um);
      if (form.unidad_medida) payload.unidad_medida = form.unidad_medida;
    }
    const { error } = await supabase.from("comprobantes").insert(payload as never);
    if (error) {
      const msg = /row-level security|policy/i.test(error.message)
        ? "No tienes permisos para registrar comprobantes en esta actividad. Contacta al administrador."
        : `Error al guardar: ${error.message}`;
      toast.error(msg);
      return;
    }
    toast.success("Comprobante registrado");
    setForm({}); setCascade(emptyCascade); setAdding(false); onChange();
  };

  const total = comprobantes.reduce((s, c) => s + Number(c.importe_usd ?? 0), 0);

  return (
    <div className="rounded-md border border-border bg-card">
      <button type="button" onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/40">
        <span className="flex items-center gap-2">
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          <span className="font-mono text-[10px] text-muted-foreground">{recurso.actividades?.codigo}</span>
          <span>{recurso.tipo_gasto || "—"} · {recurso.recurso || recurso.desc_recurso || "—"}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/60">{recurso.fuente}</span>
        </span>
        <span className="text-muted-foreground">
          {comprobantes.length} comp · USD {total.toFixed(2)}
        </span>
      </button>
      {open && (
        <div className="border-t border-border p-3 space-y-3">
          {comprobantes.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="text-left px-2 py-1">Fecha</th>
                    <th className="text-left px-2 py-1">Clase</th>
                    <th className="text-left px-2 py-1">N°</th>
                    <th className="text-left px-2 py-1">{mecanismo === "B" ? "RUC" : "Comprobante"}</th>
                    <th className="text-left px-2 py-1">Proveedor</th>
                    <th className="text-right px-2 py-1">S/.</th>
                    <th className="text-right px-2 py-1">TC</th>
                    <th className="text-right px-2 py-1">USD</th>
                    <th className="text-center px-2 py-1">Documento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {comprobantes.map((c) => (
                    <tr key={c.id}>
                      <td className="px-2 py-1">{c.fecha}</td>
                      <td className="px-2 py-1">{c.clase_doc}</td>
                      <td className="px-2 py-1">{c.num_doc}</td>
                      <td className="px-2 py-1">{mecanismo === "B" ? c.ruc : c.num_doc}</td>
                      <td className="px-2 py-1">{c.proveedor}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{Number(c.importe_soles ?? 0).toFixed(2)}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{Number(c.tipo_cambio ?? 0).toFixed(3)}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{Number(c.importe_usd ?? 0).toFixed(2)}</td>
                      <td className="px-2 py-1 text-center">
                        {c.url_documento ? (
                          <a href={c.url_documento} target="_blank" rel="noopener noreferrer"
                            title={c.plataforma_doc ? `Ver en ${c.plataforma_doc}` : "Ver documento"}
                            className="inline-flex items-center justify-center text-primary hover:underline">
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-muted-foreground text-[10px]">Sin enlace</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!readOnly && !adding && (
            <button type="button" onClick={() => setAdding(true)}
              className="inline-flex items-center gap-1 h-7 px-2 rounded border border-border text-[11px] hover:bg-muted">
              <Plus className="h-3 w-3" /> Agregar comprobante
            </button>
          )}

          {adding && (
            <div className="rounded-md border border-border bg-muted/20 p-3 space-y-2">
              <ClasificacionCascade
                entidadId={entidadId}
                mecanismo={mecanismo}
                value={cascade}
                onChange={setCascade}
              />
              {sobregiroAviso && (
                <div className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>
                    El importe S/ {importeSoles.toFixed(2)} supera el saldo del entregable
                    (S/ {cascade.saldo_soles?.toFixed(2)}). La base bloqueará el guardado salvo que sea un pago parcial dentro del saldo.
                  </span>
                </div>
              )}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
                <FieldIn label="Fecha *" type="date" value={form.fecha} onChange={(v) => update("fecha", v)} />
                <FieldIn label="Tipo doc. SUNAT *" placeholder="FAC / BV / RHP / DJ" value={form.clase_doc} onChange={(v) => update("clase_doc", v)} />
                <FieldIn label="N° documento *" value={form.num_doc} onChange={(v) => update("num_doc", v)} />
                <FieldIn label={mecanismo === "B" ? "RUC" : "N° comprobante"} value={form.ruc} onChange={(v) => update("ruc", v)} />
                <FieldIn label="Proveedor" value={form.proveedor} onChange={(v) => update("proveedor", v)} />
                <FieldIn label="Concepto" value={form.concepto} onChange={(v) => update("concepto", v)} />
                <FieldIn label="Importe S/. *" type="number" value={form.importe_soles} onChange={(v) => update("importe_soles", v)} />
                <FieldIn label="Tipo de cambio *" type="number" value={form.tipo_cambio} onChange={(v) => update("tipo_cambio", v)} />
              </div>
              <div className="text-[10px] text-muted-foreground">
                {mecanismo === "A"
                  ? <>Importe USD (transcripción): <span className="font-medium text-foreground">{importeUsd.toFixed(2)}</span> · digitado tal cual, sin diferencial cambiario.</>
                  : <>Importe USD calculado: <span className="font-medium text-foreground">{importeUsd.toFixed(2)}</span></>}
              </div>

              {mecanismo === "A" && (
                <>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground pt-2">
                    Mec A · Retención
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
                    <FieldIn label="Tipo retención" value={form.tipo_retencion} onChange={(v) => update("tipo_retencion", v)} />
                    <FieldIn label="Retención S/." type="number" value={form.retencion_soles} onChange={(v) => update("retencion_soles", v)} />
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground pt-2">
                    Valorización CNM
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
                    <FieldIn label="Inicio servicio" type="date" value={form.fecha_inicio_servicio} onChange={(v) => update("fecha_inicio_servicio", v)} />
                    <FieldIn label="Fin servicio" type="date" value={form.fecha_fin_servicio} onChange={(v) => update("fecha_fin_servicio", v)} />
                    <FieldIn label="Costo unitario S/." type="number" value={form.costo_unitario_soles} onChange={(v) => update("costo_unitario_soles", v)} />
                    <FieldIn label="Cantidad" type="number" value={form.cantidad_um} onChange={(v) => update("cantidad_um", v)} />
                    <FieldIn label="Unidad medida" value={form.unidad_medida} onChange={(v) => update("unidad_medida", v)} />
                  </div>
                </>
              )}

              <div className="pt-2 border-t border-border space-y-2">
                <label className="block text-[11px]">
                  <span className="text-muted-foreground block mb-0.5">Enlace al comprobante</span>
                  <input
                    type="text"
                    value={form.url_documento ?? ""}
                    onChange={(e) => update("url_documento", e.target.value)}
                    placeholder="Pega aquí el enlace de Google Drive, OneDrive, etc."
                    className="w-full h-7 rounded border border-border bg-background px-2 text-[11px]"
                  />
                  {form.url_documento && !/^https?:\/\//i.test(form.url_documento.trim()) && (
                    <span className="block mt-1 text-[10px] text-amber-700">
                      Aviso: el enlace debería empezar con http:// o https://
                    </span>
                  )}
                </label>
                {form.url_documento?.trim() && (
                  <label className="block text-[11px]">
                    <span className="text-muted-foreground block mb-0.5">Plataforma</span>
                    <select
                      value={form.plataforma_doc ?? ""}
                      onChange={(e) => update("plataforma_doc", e.target.value)}
                      className="w-full h-7 rounded border border-border bg-background px-2 text-[11px]"
                    >
                      <option value="">Selecciona…</option>
                      <option value="Google Drive">Google Drive</option>
                      <option value="OneDrive">OneDrive</option>
                      <option value="SharePoint">SharePoint</option>
                      <option value="Dropbox">Dropbox</option>
                      <option value="Otro">Otro</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => { setAdding(false); setForm({}); }}
                  className="h-7 px-3 rounded border border-border text-[11px] hover:bg-muted">Cancelar</button>
                <button type="button" onClick={submit}
                  className="h-7 px-3 rounded bg-foreground text-background text-[11px] font-medium hover:bg-foreground/90">
                  Guardar comprobante
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FieldIn({ label, value, onChange, type, placeholder }: {
  label: string; value?: string; onChange: (v: string) => void;
  type?: string; placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-muted-foreground block mb-0.5">{label}</span>
      <input type={type ?? "text"} value={value ?? ""} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-7 rounded border border-border bg-background px-2 text-[11px]" />
    </label>
  );
}