import { createFileRoute } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { useIsFetching, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Save, Send, Download, Plus, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useEntidadActiva, useSoloLectura } from "@/lib/ver-como-entidad";
import { enviarReporte, fetchCabecera } from "@/lib/no-objecion";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { IndicadoresSECOAnual } from "@/components/indicadores-programa/seco-anual";
import { Label } from "@/components/ui/label";
import { formatFechaNumerica } from "@/lib/fecha";
import { demoDocxBlob } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/anual")({
  component: AnualEntidadPage,
  head: () => ({ meta: [{ title: "Informe anual (Anexo 10) — Monitoreo demo" }] }),
});

type Estado = "no_iniciado" | "en_progreso" | "enviado" | "en_revision" | "observado" | "aprobado";
const ESTADO_LABEL: Record<Estado, string> = {
  no_iniciado: "Sin iniciar", en_progreso: "En elaboración", enviado: "Enviado",
  en_revision: "En revisión", observado: "Observado", aprobado: "Aprobado",
};
function estadoClasses(e: Estado) {
  switch (e) {
    case "aprobado": return "bg-emerald-100 text-emerald-800";
    case "enviado":
    case "en_revision": return "bg-sky-100 text-sky-800";
    case "observado": return "bg-red-100 text-red-800";
    case "en_progreso": return "bg-amber-100 text-amber-800";
    default: return "bg-muted text-muted-foreground";
  }
}

// Estructura de secciones — claves exactas según especificación
type Subcampo = { key: string; label: string };
type Seccion = { id: string; titulo: string; subcampos: Subcampo[] };

const SECCIONES: Seccion[] = [
  { id: "s2", titulo: "2. Resumen ejecutivo", subcampos: [
    { key: "s2_principales", label: "Principales puntos / mensajes clave" },
    { key: "s2_implicaciones", label: "Implicaciones para la dirección y la cooperación" },
  ]},
  { id: "s3", titulo: "3. Introducción", subcampos: [
    { key: "s3_estrategia", label: "Estrategia del proyecto" },
    { key: "s3_revision_seguimiento", label: "Revisiones y seguimiento del periodo" },
    { key: "s3_cambios_contexto", label: "Cambios en el contexto" },
  ]},
  { id: "s4", titulo: "4. Resultados", subcampos: [
    { key: "s4_comparacion", label: "Comparación con la planificación" },
    { key: "s4_matriz_indicadores", label: "Matriz de indicadores de resultado" },
    { key: "s4_indicadores_seco", label: "Indicadores SECO" },
    { key: "s4_efectos_no_planif", label: "Efectos no planificados" },
    { key: "s4_transversales", label: "Temas transversales (género, gobernanza, etc.)" },
    { key: "s4_visibilidad", label: "Comunicación y visibilidad" },
    { key: "s4_otro", label: "Otros aspectos relevantes" },
  ]},
  { id: "s5", titulo: "5. Sostenibilidad", subcampos: [
    { key: "s5_medidas_sosten", label: "Medidas de sostenibilidad" },
    { key: "s5_estrategia_salida", label: "Estrategia de salida" },
    { key: "s5_estado_salida", label: "Estado de la estrategia de salida" },
    { key: "s5_otro", label: "Otros" },
  ]},
  { id: "s6", titulo: "6. Riesgos", subcampos: [
    { key: "s6_desarrollo", label: "Desarrollo" },
    { key: "s6_seguridad", label: "Seguridad" },
    { key: "s6_fiduciario", label: "Fiduciario" },
    { key: "s6_financiero", label: "Financiero" },
    { key: "s6_ambiental", label: "Ambiental" },
    { key: "s6_social", label: "Social" },
  ]},
  { id: "s7", titulo: "7. Desarrollo institucional / organizacional y RR.HH.", subcampos: [
    { key: "s7_comentarios", label: "Comentarios generales" },
    { key: "s7_cambios_desafios", label: "Cambios y desafíos" },
    { key: "s7_otro", label: "Otros" },
  ]},
  { id: "s8", titulo: "8. Finanzas (comentario narrativo — sin cálculos)", subcampos: [
    { key: "s8_gasto_vs_plan", label: "Comentario sobre gasto vs. plan" },
    { key: "s8_desviaciones", label: "Desviaciones" },
    { key: "s8_eficacia", label: "Eficacia en el uso de recursos" },
    { key: "s8_otro", label: "Otros" },
  ]},
  { id: "s9", titulo: "9. Lecciones aprendidas", subcampos: [
    { key: "s9_lecciones", label: "Lecciones aprendidas" },
    { key: "s9_dificultades", label: "Dificultades enfrentadas" },
    { key: "s9_dialogo_politica", label: "Diálogo de política" },
    { key: "s9_hallazgos", label: "Hallazgos clave" },
    { key: "s9_otro", label: "Otros" },
  ]},
  { id: "s10", titulo: "10. Conclusiones para la dirección", subcampos: [
    { key: "s10_conclusiones", label: "Conclusiones" },
  ]},
];

const ANEXOS: Subcampo[] = [
  { key: "anexo1", label: "Anexo I. Marco lógico comparado (notas/refs)" },
  { key: "anexo2", label: "Anexo II. Lista de actividades por resultado/producto (notas/refs)" },
  { key: "anexo3", label: "Anexo III. Presupuesto ejecutado (notas/refs)" },
  { key: "anexo4", label: "Anexo IV. Materiales ilustrativos (opcional)" },
  { key: "anexo5", label: "Anexo V. Lista de abreviaturas" },
];

type ProxPaso = { paso: string; fecha: string };

type DatosClave = {
  institucion_nombre: string;
  proyecto_titulo: string;
  fase_actual: string;
  gerente_nombre: string;
  gerente_cargo: string;
  periodo_informe: string;
  fecha_inicio_conv: string;
  fecha_fin_conv: string;
  ppto_seco_periodo: string;
  ppto_seco_global: string;
  contrapartida_global: string;
  ppto_global: string;
};

const EMPTY_DC: DatosClave = {
  institucion_nombre: "", proyecto_titulo: "", fase_actual: "Fase III",
  gerente_nombre: "", gerente_cargo: "", periodo_informe: "",
  fecha_inicio_conv: "", fecha_fin_conv: "",
  ppto_seco_periodo: "", ppto_seco_global: "", contrapartida_global: "", ppto_global: "",
};

function listYears(count = 5) {
  const y = new Date().getFullYear();
  return Array.from({ length: count }, (_, i) => String(y - i));
}

type Nivel = "impacto" | "final" | "intermedio" | "producto";
const NIVEL_LABEL: Record<Nivel, string> = {
  impacto: "Resultado de impacto",
  final: "Resultado final",
  intermedio: "Resultados intermedios",
  producto: "Productos",
};
const NIVEL_ORDER: Nivel[] = ["impacto", "final", "intermedio", "producto"];

type MatrizRow = {
  indicador_id: string;
  entidad_id: string;
  nivel: Nivel;
  nivel_orden: number | null;
  resultado_id: string | null;
  producto_id: string | null;
  nivel_codigo: string | null;
  nivel_desc: string | null;
  codigo_indicador: string;
  descripcion: string;
  unidad_medida: string | null;
  linea_base: string | null;
  meta: string | null;
  medio_verificacion: string | null;
  supuesto: string | null;
};

type AvanceRow = {
  indicador_id: string;
  periodo: string;
  avance: string | null;
  acciones: string | null;
};

function useMatrizAnual(entidadId: string | null, anio: number) {
  const matrizQ = useQuery({
    queryKey: ["anual-matriz", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_matriz_indicadores")
        .select("*")
        .eq("entidad_id", entidadId!)
        .order("nivel_orden", { ascending: true })
        .order("nivel_codigo", { ascending: true, nullsFirst: false })
        .order("codigo_indicador", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MatrizRow[];
    },
  });
  const matriz = matrizQ.data ?? [];
  const indicadorIds = useMemo(() => matriz.map((m) => m.indicador_id), [matriz]);
  const periodos = useMemo(() => [`${anio}-S1`, `${anio}-S2`], [anio]);
  const avancesQ = useQuery({
    queryKey: ["anual-avances", indicadorIds, periodos],
    enabled: indicadorIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("avance_indicador")
        .select("indicador_id, periodo, avance, acciones")
        .in("indicador_id", indicadorIds)
        .in("periodo", periodos);
      if (error) throw error;
      return (data ?? []) as AvanceRow[];
    },
  });
  return { matriz, avances: avancesQ.data ?? [], loading: matrizQ.isLoading };
}

function pickAvanceAnual(avances: AvanceRow[], indicadorId: string, anio: number): { periodo: string; avance: string; acciones: string } | null {
  const rows = avances.filter((a) => a.indicador_id === indicadorId);
  if (!rows.length) return null;
  const s2 = rows.find((r) => r.periodo === `${anio}-S2`);
  const s1 = rows.find((r) => r.periodo === `${anio}-S1`);
  const pick = s2 ?? s1!;
  return { periodo: pick.periodo, avance: pick.avance ?? "", acciones: pick.acciones ?? "" };
}

function MatrizIndicadoresReadOnly({ matriz, avances, anio }: { matriz: MatrizRow[]; avances: AvanceRow[]; anio: number }) {
  // ML-02: en "Ver como entidad" los enlaces van a la ruta de lectura.
  const { base } = useEntidadActiva();
  const grouped = useMemo(() => {
    const by: Record<Nivel, MatrizRow[]> = { impacto: [], final: [], intermedio: [], producto: [] };
    matriz.forEach((m) => { by[m.nivel]?.push(m); });
    return by;
  }, [matriz]);

  const bucketsFor = (nivel: Nivel): { codigo: string; desc: string; rows: MatrizRow[] }[] => {
    const rows = grouped[nivel];
    if (!rows.length) return [];
    if (nivel === "intermedio" || nivel === "producto") {
      const keyOf = (m: MatrizRow) => (nivel === "intermedio" ? m.resultado_id : m.producto_id) ?? "_";
      const map = new Map<string, { codigo: string; desc: string; rows: MatrizRow[] }>();
      rows.forEach((m) => {
        const k = keyOf(m);
        const prev = map.get(k) ?? { codigo: m.nivel_codigo ?? "", desc: m.nivel_desc ?? "", rows: [] };
        prev.rows.push(m);
        map.set(k, prev);
      });
      return Array.from(map.values());
    }
    return [{ codigo: rows[0].nivel_codigo ?? "", desc: rows[0].nivel_desc ?? "", rows }];
  };

  if (matriz.length === 0) {
    return (
      <div className="text-sm text-muted-foreground p-4 border border-dashed rounded-md">
        Aún no hay indicadores de resultado cargados para esta entidad. Se cargan desde el reporte semestral.{" "}
        <Link to={`${base}/semestral` as string} className="underline text-primary">Ir al reporte semestral</Link>.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Vista de solo lectura. Para agregar o editar indicadores, usa el{" "}
        <Link to={`${base}/semestral` as string} className="underline">reporte semestral</Link>.
      </p>
      {NIVEL_ORDER.map((nivel) => {
        const buckets = bucketsFor(nivel);
        if (!buckets.length) return null;
        return (
          <div key={nivel} className="space-y-2">
            <h4 className="text-sm font-semibold">{NIVEL_LABEL[nivel]}</h4>
            {buckets.map((b, bi) => (
              <div key={bi} className="space-y-1">
                {(b.codigo || b.desc) && (
                  <div className="text-xs font-medium text-muted-foreground">
                    {[b.codigo, b.desc].filter(Boolean).join(" — ")}
                  </div>
                )}
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40">
                      <tr>
                        {["Indicador", "Unidad", "L. base", "Meta", "Medio verif.", "Avance", "Acciones", "Supuestos"].map((h) => (
                          <th key={h} className="text-left px-2 py-1.5 font-medium">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {b.rows.map((m) => {
                        const av = pickAvanceAnual(avances, m.indicador_id, anio);
                        return (
                          <tr key={m.indicador_id} className="border-t border-border align-top">
                            <td className="px-2 py-1.5">
                              <div className="font-medium">{m.codigo_indicador}</div>
                              <div className="text-muted-foreground">{m.descripcion}</div>
                            </td>
                            <td className="px-2 py-1.5">{m.unidad_medida ?? "—"}</td>
                            <td className="px-2 py-1.5">{m.linea_base ?? "—"}</td>
                            <td className="px-2 py-1.5">{m.meta ?? "—"}</td>
                            <td className="px-2 py-1.5">{m.medio_verificacion ?? "—"}</td>
                            <td className="px-2 py-1.5 whitespace-pre-wrap">
                              {av ? (
                                <>
                                  <div className="text-[10px] text-muted-foreground">{av.periodo}</div>
                                  {av.avance || "—"}
                                </>
                              ) : "—"}
                            </td>
                            <td className="px-2 py-1.5 whitespace-pre-wrap">{av?.acciones || "—"}</td>
                            <td className="px-2 py-1.5">{m.supuesto ?? "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ML-02: exportada para "Ver como entidad". La entidad sale de useEntidadActiva()
// y en modo lectura la vista va con soloLectura.
export function AnualEntidadPage() {
  const { entidadId, soloLectura } = useEntidadActiva();
  return <AnualView entidadId={entidadId} soloLectura={soloLectura} />;
}

/**
 * ASESORA-16NOV fila 72: la misma vista del informe anual de la entidad. Con
 * `soloLectura` (pestaña "Informe anual" de la asesora) todo queda bloqueado y se
 * ocultan Guardar y Enviar; se ve como esté, con su selector de año.
 */
export function AnualView({
  entidadId,
  soloLectura = false,
  initialAnio,
  autoDescargarWord,
  onAutoDescarga,
  onAnioChange,
}: {
  entidadId: string | null;
  soloLectura?: boolean;
  /** INFORMES-1B: avisa el año que se está viendo (marco del informe abierto). */
  onAnioChange?: (anio: number) => void;
  /** INFORMES-1B: año con el que abre. */
  initialAnio?: number;
  /** INFORMES-1B: monta la vista solo para generar el mismo Word del botón
   *  "Descargar Word" y avisa al terminar (descarga desde la pantalla Informes). */
  autoDescargarWord?: boolean;
  onAutoDescarga?: (ok: boolean) => void;
}) {
  const { usuario: usuarioAuth } = useAuth();
  // En solo lectura no se prellena nada con el usuario que mira (no es el autor).
  const usuario = soloLectura ? null : usuarioAuth;
  // ML-02: en "Ver como entidad" se OCULTAN (no solo se deshabilitan) los
  // controles del cronograma. Las demás vistas de solo lectura no cambian.
  const modoLectura = useSoloLectura();
  const qc = useQueryClient();
  const years = useMemo(() => listYears(), []);
  const [anioStr, setAnioStr] = useState(initialAnio ? String(initialAnio) : years[0]);
  useEffect(() => {
    if (initialAnio) setAnioStr(String(initialAnio));
  }, [initialAnio]);
  useEffect(() => {
    onAnioChange?.(Number(anioStr));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anioStr]);
  const anio = Number(anioStr);

  const entidadQ = useQuery({
    queryKey: ["entidad", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data } = await supabase.from("entidades").select("id, nombre").eq("id", entidadId!).maybeSingle();
      return data;
    },
  });

  const { matriz: matrizAnual, avances: avancesAnual } = useMatrizAnual(entidadId, anio);

  const informeQ = useQuery({
    queryKey: ["informe-anual", entidadId, anio],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("informe_anual")
        .select("*")
        .eq("entidad_id", entidadId!)
        .eq("anio", anio)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const informe = informeQ.data;
  // FE-A3: el estado del informe sale del motor (reporte_cabecera, período
  // 'AAAA'); el de informe_anual lo sincroniza el trigger y queda de respaldo.
  const cabeceraQ = useQuery({
    queryKey: ["anual-cab", entidadId, anio],
    enabled: !!entidadId,
    queryFn: () => fetchCabecera(entidadId!, "anual", String(anio)),
  });
  const estado = (cabeceraQ.data?.estado ?? informe?.estado ?? "no_iniciado") as Estado;
  const readOnly = soloLectura || estado === "enviado" || estado === "en_revision" || estado === "aprobado";

  const [dc, setDc] = useState<DatosClave>(EMPTY_DC);
  const [secs, setSecs] = useState<Record<string, string>>({});
  const [pasos, setPasos] = useState<ProxPaso[]>([]);
  const [openSec, setOpenSec] = useState<Record<string, boolean>>({ s2: true });

  // Hidratar desde DB cuando cambia el informe
  useEffect(() => {
    if (!informe) {
      setDc({ ...EMPTY_DC, gerente_nombre: usuario?.nombre ?? "", periodo_informe: `Enero–Diciembre ${anio}` });
      setSecs({});
      setPasos([]);
      return;
    }
    setDc({
      institucion_nombre: informe.institucion_nombre ?? "",
      proyecto_titulo: informe.proyecto_titulo ?? "",
      fase_actual: informe.fase_actual ?? "Fase III",
      gerente_nombre: informe.gerente_nombre ?? (usuario?.nombre ?? ""),
      gerente_cargo: informe.gerente_cargo ?? "",
      periodo_informe: informe.periodo_informe ?? `Enero–Diciembre ${anio}`,
      fecha_inicio_conv: informe.fecha_inicio_conv ?? "",
      fecha_fin_conv: informe.fecha_fin_conv ?? "",
      ppto_seco_periodo: informe.ppto_seco_periodo != null ? String(informe.ppto_seco_periodo) : "",
      ppto_seco_global: informe.ppto_seco_global != null ? String(informe.ppto_seco_global) : "",
      contrapartida_global: informe.contrapartida_global != null ? String(informe.contrapartida_global) : "",
      ppto_global: informe.ppto_global != null ? String(informe.ppto_global) : "",
    });
    setSecs((informe.secciones as Record<string, string>) ?? {});
    setPasos(Array.isArray(informe.proximos_pasos) ? (informe.proximos_pasos as ProxPaso[]) : []);
  }, [informe?.id, anio, usuario?.nombre]); // eslint-disable-line react-hooks/exhaustive-deps

  const autocompletar = useMutation({
    mutationFn: async () => {
      if (!entidadId) throw new Error("Sin entidad");
      const { data, error } = await supabase.rpc("fn_datos_clave_informe", {
        p_entidad_id: entidadId, p_anio: anio,
      });
      if (error) throw error;
      const r = (data ?? [])[0];
      if (!r) throw new Error("La RPC no devolvió datos");
      setDc((prev) => ({
        ...prev,
        institucion_nombre: r.institucion_nombre ?? prev.institucion_nombre,
        proyecto_titulo: r.titulo_sugerido ?? prev.proyecto_titulo,
        fecha_inicio_conv: r.fecha_inicio_conv ?? prev.fecha_inicio_conv,
        fecha_fin_conv: r.fecha_fin_conv ?? prev.fecha_fin_conv,
        ppto_seco_global: r.ppto_seco_global != null ? String(r.ppto_seco_global) : prev.ppto_seco_global,
        contrapartida_global: r.contrapartida_global != null ? String(r.contrapartida_global) : prev.contrapartida_global,
        ppto_global: r.ppto_global != null ? String(r.ppto_global) : prev.ppto_global,
        ppto_seco_periodo: r.ppto_seco_periodo != null ? String(r.ppto_seco_periodo) : prev.ppto_seco_periodo,
      }));
      return r;
    },
    onSuccess: (r) => {
      toast.success("§1 autocompletado");
      if (r?.ppto_seco_periodo == null) {
        toast.info("Presupuesto SECO del periodo no disponible: ingrésalo a mano.");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveMut = useMutation({
    mutationFn: async ({ enviar }: { enviar: boolean }) => {
      if (!entidadId) throw new Error("Sin entidad");
      const toNum = (s: string) => {
        if (!s.trim()) return null;
        const n = Number(s);
        return Number.isFinite(n) ? n : null;
      };
      const toDate = (s: string) => (s.trim() ? s : null);
      const payload: Record<string, unknown> = {
        entidad_id: entidadId,
        anio,
        institucion_nombre: dc.institucion_nombre || null,
        proyecto_titulo: dc.proyecto_titulo || null,
        fase_actual: dc.fase_actual || null,
        gerente_nombre: dc.gerente_nombre || null,
        gerente_cargo: dc.gerente_cargo || null,
        periodo_informe: dc.periodo_informe || null,
        fecha_inicio_conv: toDate(dc.fecha_inicio_conv),
        fecha_fin_conv: toDate(dc.fecha_fin_conv),
        ppto_seco_periodo: toNum(dc.ppto_seco_periodo),
        ppto_seco_global: toNum(dc.ppto_seco_global),
        contrapartida_global: toNum(dc.contrapartida_global),
        ppto_global: toNum(dc.ppto_global),
        secciones: secs,
        proximos_pasos: pasos.filter((p) => p.paso.trim() || p.fecha.trim()),
        // FE-A3: estado, enviado_at y nivel_aprobacion los escribe el trigger
        // del motor, no el front.
        autor_id: usuario?.id ?? null,
        autor_nombre: usuario?.nombre ?? null,
      };
      const { error } = await supabase
        .from("informe_anual")
        .upsert(payload as never, { onConflict: "entidad_id,anio" });
      if (error) throw error;
      // Envío por el motor; el error de la base se muestra tal cual.
      if (enviar) await enviarReporte(entidadId, "anual", String(anio));
    },
    onSuccess: (_, vars) => {
      toast.success(vars.enviar ? "Informe anual enviado" : "Borrador guardado");
      qc.invalidateQueries({ queryKey: ["informe-anual", entidadId, anio] });
      qc.invalidateQueries({ queryKey: ["anual-cab", entidadId, anio] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updPaso = (i: number, k: keyof ProxPaso, v: string) => {
    setPasos((arr) => arr.map((p, idx) => (idx === i ? { ...p, [k]: v } : p)));
  };
  const addPaso = () => setPasos((arr) => [...arr, { paso: "", fecha: "" }]);
  const delPaso = (i: number) => setPasos((arr) => arr.filter((_, idx) => idx !== i));

  const descargarWord = async () => {
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel, WidthType, BorderStyle } =
      await import("docx");
    const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
    const borders = { top: border, bottom: border, left: border, right: border };
    const P = (t: string, opts: { bold?: boolean; size?: number } = {}) =>
      new Paragraph({ children: [new TextRun({ text: t, bold: opts.bold, size: opts.size ?? 20 })] });

    const children: any[] = [];
    children.push(new Paragraph({ text: `Informe Anual (Anexo 10) — ${entidadQ.data?.nombre ?? ""}`, heading: HeadingLevel.HEADING_1 }));
    children.push(P(`Año: ${anio}`, { bold: true }));

    // §1 tabla
    children.push(new Paragraph({ text: "1. Datos clave del proyecto", heading: HeadingLevel.HEADING_2 }));
    const dcRows: [string, string][] = [
      ["Institución", dc.institucion_nombre],
      ["Proyecto", dc.proyecto_titulo],
      ["Fase actual", dc.fase_actual],
      ["Gerente", `${dc.gerente_nombre}${dc.gerente_cargo ? " — " + dc.gerente_cargo : ""}`],
      ["Periodo del informe", dc.periodo_informe],
      ["Inicio convenio", formatFechaNumerica(dc.fecha_inicio_conv, dc.fecha_inicio_conv)],
      ["Fin convenio", formatFechaNumerica(dc.fecha_fin_conv, dc.fecha_fin_conv)],
      ["Ppto SECO (periodo)", dc.ppto_seco_periodo],
      ["Ppto SECO (global)", dc.ppto_seco_global],
      ["Contrapartida (global)", dc.contrapartida_global],
      ["Ppto global", dc.ppto_global],
    ];
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: dcRows.map(([k, v]) => new TableRow({
        children: [
          new TableCell({ borders, children: [P(k, { bold: true, size: 18 })] }),
          new TableCell({ borders, children: [P(v || "—", { size: 18 })] }),
        ],
      })),
    }));
    children.push(new Paragraph({ text: "" }));

    // §2-§10
    for (const s of SECCIONES) {
      children.push(new Paragraph({ text: s.titulo, heading: HeadingLevel.HEADING_2 }));
      for (const sf of s.subcampos) {
        children.push(P(sf.label, { bold: true, size: 18 }));
        if (sf.key === "s4_matriz_indicadores") {
          if (matrizAnual.length === 0) {
            children.push(P("Aún no hay indicadores de resultado cargados para esta entidad. Se cargan desde el reporte semestral."));
          } else {
            const headers = ["Indicador", "Unidad", "L. base", "Meta", "Medio verif.", "Avance", "Acciones", "Supuestos"];
            const headerRow = new TableRow({
              tableHeader: true,
              children: headers.map((h) => new TableCell({ borders, children: [P(h, { bold: true, size: 16 })] })),
            });
            const grouped: Record<Nivel, MatrizRow[]> = { impacto: [], final: [], intermedio: [], producto: [] };
            matrizAnual.forEach((m) => { grouped[m.nivel]?.push(m); });
            for (const nivel of NIVEL_ORDER) {
              const rows = grouped[nivel];
              if (!rows.length) continue;
              children.push(P(NIVEL_LABEL[nivel], { bold: true, size: 18 }));
              type Bucket = { codigo: string; desc: string; rows: MatrizRow[] };
              let buckets: Bucket[];
              if (nivel === "intermedio" || nivel === "producto") {
                const keyOf = (m: MatrizRow) => (nivel === "intermedio" ? m.resultado_id : m.producto_id) ?? "_";
                const map = new Map<string, Bucket>();
                rows.forEach((m) => {
                  const k = keyOf(m);
                  const prev = map.get(k) ?? { codigo: m.nivel_codigo ?? "", desc: m.nivel_desc ?? "", rows: [] };
                  prev.rows.push(m);
                  map.set(k, prev);
                });
                buckets = Array.from(map.values());
              } else {
                buckets = [{ codigo: rows[0].nivel_codigo ?? "", desc: rows[0].nivel_desc ?? "", rows }];
              }
              for (const b of buckets) {
                if (b.codigo || b.desc) children.push(P(`${b.codigo}${b.codigo && b.desc ? " — " : ""}${b.desc}`, { bold: true, size: 16 }));
                const trs: any[] = [headerRow];
                for (const m of b.rows) {
                  const av = pickAvanceAnual(avancesAnual, m.indicador_id, anio);
                  const cells = [
                    `${m.codigo_indicador} — ${m.descripcion}`,
                    m.unidad_medida ?? "",
                    m.linea_base ?? "",
                    m.meta ?? "",
                    m.medio_verificacion ?? "",
                    av ? `${av.periodo}\n${av.avance}` : "",
                    av?.acciones ?? "",
                    m.supuesto ?? "",
                  ];
                  trs.push(new TableRow({
                    children: cells.map((t) => new TableCell({ borders, children: [P(t, { size: 16 })] })),
                  }));
                }
                children.push(new Table({ rows: trs, width: { size: 100, type: WidthType.PERCENTAGE } }));
                children.push(new Paragraph({ text: "" }));
              }
            }
            if (secs["s4_descripcion_resultados"]?.trim()) {
              children.push(P("Comentario cualitativo", { bold: true, size: 16 }));
              children.push(P(secs["s4_descripcion_resultados"]));
            }
          }
        } else {
          children.push(P(secs[sf.key] || "—"));
        }
      }
    }

    // Cronograma
    children.push(new Paragraph({ text: "Cronograma de próximos pasos", heading: HeadingLevel.HEADING_3 }));
    if (pasos.length === 0) {
      children.push(P("—"));
    } else {
      children.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            tableHeader: true,
            children: ["Próximos pasos", "Fecha"].map((h) =>
              new TableCell({ borders, children: [P(h, { bold: true, size: 18 })] }),
            ),
          }),
          ...pasos.map((p) => new TableRow({
            children: [
              new TableCell({ borders, children: [P(p.paso || "—", { size: 18 })] }),
              new TableCell({ borders, children: [P(formatFechaNumerica(p.fecha, p.fecha || "—"), { size: 18 })] }),
            ],
          })),
        ],
      }));
    }
    children.push(new Paragraph({ text: "" }));

    // Anexos
    children.push(new Paragraph({ text: "Anexos", heading: HeadingLevel.HEADING_2 }));
    for (const a of ANEXOS) {
      children.push(P(a.label, { bold: true, size: 18 }));
      children.push(P(secs[a.key] || "—"));
    }

    const doc = new Document({ sections: [{ children }] });
    const blob = await demoDocxBlob(await Packer.toBlob(doc));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `informe-anual-${(entidadQ.data?.nombre ?? "entidad").replace(/\s+/g, "-")}-${anio}.docx`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // INFORMES-1B: descarga directa del Word (pantalla Informes). El panel se
  // monta oculto y genera el mismo Word del botón cuando ya no queda ninguna
  // consulta en curso. Se dispara una sola vez. Sin `autoDescargarWord` no hace nada.
  const consultasEnCurso = useIsFetching();
  const [autoLista, setAutoLista] = useState(false);
  const autoDescargaHecha = useRef(false);
  useEffect(() => {
    if (autoDescargarWord && !autoLista && informeQ.isFetched && cabeceraQ.isFetched && consultasEnCurso === 0) setAutoLista(true);
  }, [autoDescargarWord, autoLista, informeQ.isFetched, cabeceraQ.isFetched, consultasEnCurso]);
  useEffect(() => {
    if (!autoDescargarWord || !autoLista || autoDescargaHecha.current) return;
    autoDescargaHecha.current = true;
    descargarWord()
      .then(() => onAutoDescarga?.(true))
      .catch((e) => {
        console.error(e);
        onAutoDescarga?.(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDescargarWord, autoLista]);

  const setSec = (k: string, v: string) => setSecs((p) => ({ ...p, [k]: v }));

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Informe anual (Anexo 10)</h1>
          <p className="text-sm text-muted-foreground">
            {entidadQ.data?.nombre ?? "Entidad"} — informe narrativo único por año.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Label className="text-xs">Año</Label>
          <select
            value={anioStr}
            onChange={(e) => setAnioStr(e.target.value)}
            className="h-9 rounded-md border border-border bg-card px-3 text-sm"
          >
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <span className={`text-xs px-2.5 py-1 rounded-md font-medium ${estadoClasses(estado)}`}>
            {ESTADO_LABEL[estado]}
          </span>
          <Button variant="outline" size="sm" onClick={descargarWord}>
            <Download className="h-3.5 w-3.5" /> Word
          </Button>
        </div>
      </header>

      {/* §1 Datos clave */}
      <section className="rounded-lg border border-border bg-card p-4">
        {/* LOTE E1 ítem 16: se retira el botón "Autocompletar §1 (IA)" del Informe
            anual (Anexo 10). El módulo de IA está diferido; la mutación queda en el
            código pero desmontada de la vista. */}
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-medium">1. Datos clave del proyecto</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Institución">
            <Input value={dc.institucion_nombre} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, institucion_nombre: e.target.value })} />
          </Field>
          <Field label="Título del proyecto">
            <Input value={dc.proyecto_titulo} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, proyecto_titulo: e.target.value })} />
          </Field>
          <Field label="Fase actual">
            <Input value={dc.fase_actual} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, fase_actual: e.target.value })} />
          </Field>
          <Field label="Periodo del informe">
            <Input value={dc.periodo_informe} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, periodo_informe: e.target.value })}
              placeholder={`Enero–Diciembre ${anio}`} />
          </Field>
          <Field label="Gerente — nombre">
            <Input value={dc.gerente_nombre} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, gerente_nombre: e.target.value })} />
          </Field>
          <Field label="Gerente — cargo">
            <Input value={dc.gerente_cargo} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, gerente_cargo: e.target.value })} />
          </Field>
          <Field label="Inicio convenio">
            <Input type="date" value={dc.fecha_inicio_conv} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, fecha_inicio_conv: e.target.value })} />
          </Field>
          <Field label="Fin convenio">
            <Input type="date" value={dc.fecha_fin_conv} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, fecha_fin_conv: e.target.value })} />
          </Field>
          <Field label="Ppto SECO (periodo, USD)">
            <Input type="number" step="0.01" value={dc.ppto_seco_periodo} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, ppto_seco_periodo: e.target.value })} />
          </Field>
          <Field label="Ppto SECO (global, USD)">
            <Input type="number" step="0.01" value={dc.ppto_seco_global} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, ppto_seco_global: e.target.value })} />
          </Field>
          <Field label="Contrapartida (global, USD)">
            <Input type="number" step="0.01" value={dc.contrapartida_global} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, contrapartida_global: e.target.value })} />
          </Field>
          <Field label="Ppto global (USD)">
            <Input type="number" step="0.01" value={dc.ppto_global} disabled={readOnly}
              onChange={(e) => setDc({ ...dc, ppto_global: e.target.value })} />
          </Field>
        </div>
      </section>

      {/* §2-§10 */}
      {SECCIONES.map((s) => {
        const open = !!openSec[s.id];
        return (
          <section key={s.id} className="rounded-lg border border-border bg-card">
            <button
              type="button"
              onClick={() => setOpenSec((p) => ({ ...p, [s.id]: !open }))}
              className="w-full flex items-center justify-between px-4 py-3 text-left"
            >
              <h2 className="font-medium">{s.titulo}</h2>
              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {open && (
              <div className="px-4 pb-4 space-y-3 border-t border-border">
                {s.subcampos.map((sf) => (
                  <Field key={sf.key} label={sf.label}>
                    {sf.key === "s4_indicadores_seco" ? (
                      <IndicadoresSECOAnual entidadId={entidadId} anio={anio} />
                    ) : sf.key === "s4_matriz_indicadores" ? (
                      <div className="space-y-3">
                        <MatrizIndicadoresReadOnly matriz={matrizAnual} avances={avancesAnual} anio={anio} />
                        <div>
                          <Label className="text-xs text-muted-foreground">Comentario cualitativo (opcional)</Label>
                          <Textarea
                            rows={2}
                            disabled={readOnly}
                            value={secs["s4_descripcion_resultados"] ?? ""}
                            onChange={(e) => setSec("s4_descripcion_resultados", e.target.value)}
                            placeholder="Comentario corto sobre la matriz (opcional)"
                          />
                        </div>
                      </div>
                    ) : (
                      <Textarea
                        rows={3}
                        disabled={readOnly}
                        value={secs[sf.key] ?? ""}
                        onChange={(e) => setSec(sf.key, e.target.value)}
                      />
                    )}
                  </Field>
                ))}

                {/* Cronograma dentro de §10 */}
                {s.id === "s10" && (
                  <div className="pt-2">
                    <div className="flex items-center justify-between mb-2">
                      <Label className="text-sm font-medium">Cronograma de próximos pasos</Label>
                      {!modoLectura && (
                        <Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={addPaso}>
                          <Plus className="h-3.5 w-3.5" /> Agregar
                        </Button>
                      )}
                    </div>
                    <div className="rounded-md border border-border overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                          <tr>
                            <th className="text-left px-3 py-2">Próximos pasos</th>
                            <th className="text-left px-3 py-2 w-44">Fecha</th>
                            <th className="w-10"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {pasos.length === 0 && (
                            <tr><td colSpan={3} className="px-3 py-4 text-center text-muted-foreground">Sin pasos.</td></tr>
                          )}
                          {pasos.map((p, i) => (
                            <tr key={i} className="border-t border-border">
                              <td className="px-2 py-1">
                                <Input value={p.paso} disabled={readOnly}
                                  onChange={(e) => updPaso(i, "paso", e.target.value)} />
                              </td>
                              <td className="px-2 py-1">
                                <Input type="date" value={p.fecha} disabled={readOnly}
                                  onChange={(e) => updPaso(i, "fecha", e.target.value)} />
                              </td>
                              <td className="px-2 py-1 text-right">
                                {!modoLectura && (
                                  <Button type="button" variant="ghost" size="icon"
                                    disabled={readOnly} onClick={() => delPaso(i)}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}

      {/* Anexos */}
      <section className="rounded-lg border border-border bg-card">
        <button
          type="button"
          onClick={() => setOpenSec((p) => ({ ...p, anexos: !p.anexos }))}
          className="w-full flex items-center justify-between px-4 py-3 text-left"
        >
          <h2 className="font-medium">Anexos (I–V) — notas y referencias</h2>
          {openSec.anexos ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        {openSec.anexos && (
          <div className="px-4 pb-4 space-y-3 border-t border-border">
            {ANEXOS.map((a) => (
              <Field key={a.key} label={a.label}>
                <Textarea rows={2} disabled={readOnly}
                  value={secs[a.key] ?? ""}
                  onChange={(e) => setSec(a.key, e.target.value)} />
              </Field>
            ))}
          </div>
        )}
      </section>

      {/* Acciones */}
      {!soloLectura && (
      <div className="sticky bottom-0 bg-background/95 backdrop-blur border-t border-border py-3 -mx-6 px-6 flex items-center justify-end gap-2">
        <Button
          type="button" variant="outline"
          disabled={readOnly || saveMut.isPending}
          onClick={() => saveMut.mutate({ enviar: false })}
        >
          <Save className="h-3.5 w-3.5" /> Guardar borrador
        </Button>
        <Button
          type="button"
          disabled={readOnly || saveMut.isPending}
          onClick={() => {
            if (!confirm("¿Enviar el informe anual? Después no podrás editarlo.")) return;
            saveMut.mutate({ enviar: true });
          }}
        >
          <Send className="h-3.5 w-3.5" /> Enviar
        </Button>
      </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
