import { createFileRoute } from "@tanstack/react-router";
import { useIsFetching, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Save, Send, Download } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatFechaHora } from "@/lib/fecha";
import { enviarReporte, fetchCabecera } from "@/lib/no-objecion";
import { demoDocxBlob } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/semestral")({
  component: SemestralEntidadPage,
  head: () => ({ meta: [{ title: "Reporte semestral técnico — Socio implementador · Monitoreo demo" }] }),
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

type Nivel = "impacto" | "final" | "intermedio" | "producto";
const NIVEL_LABEL: Record<Nivel, string> = {
  impacto: "Resultado de impacto",
  final: "Resultado final",
  intermedio: "Resultados intermedios",
  producto: "Productos",
};
const NIVEL_ORDER: Nivel[] = ["impacto", "final", "intermedio", "producto"];

// Formato de presentación del % de avance (MEC-A-51). Solo display.
const fmtPct = (n: number | null | undefined) => {
  if (n === null || n === undefined) return "—";
  return `${Number(n).toFixed(1)}%`;
};
// % avance = reportado / planificado. Guard de denominador: meta debe ser
// numérica pura (finita y > 0); cualquier otro caso (texto libre, 0, null,
// ausente, o reportado vacío) → null → "—". Nunca NaN/Infinity, sin clamp a 100.
function pctAvance(metaStr: string | null | undefined, valorStr: string): number | null {
  if (valorStr == null || valorStr.trim() === "") return null;
  const valor = Number(valorStr);
  if (!Number.isFinite(valor)) return null;
  const meta = Number(metaStr);
  if (!Number.isFinite(meta) || meta <= 0) return null;
  return (valor / meta) * 100;
}

function currentSemester() {
  const d = new Date();
  return `${d.getFullYear()}-S${d.getMonth() < 6 ? 1 : 2}`;
}
function listSemesters(count = 6): string[] {
  const cur = currentSemester();
  const [yStr, sStr] = cur.split("-S");
  let y = Number(yStr); let s = Number(sStr);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${y}-S${s}`);
    s -= 1; if (s < 1) { s = 2; y -= 1; }
  }
  return out;
}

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
  id?: string;
  indicador_id: string;
  periodo: string;
  avance: string | null;
  acciones: string | null;
  avance_valor: number | null;
  estado: Estado;
  enviado_at: string | null;
};

type AvanceEdit = { avance?: string; acciones?: string; avance_valor?: string };

// Nota 8 (prueba 8-nov): la entidad edita también la definición del indicador
// mientras el semestre esté abierto (RLS gestionar_indicador_resultado). La no
// objeción de la cadena valida lo que la entidad escribió.
const CAMPOS_DEF = ["descripcion", "unidad_medida", "linea_base", "meta", "medio_verificacion", "supuesto"] as const;
type CampoDef = (typeof CAMPOS_DEF)[number];
type DefEdit = Partial<Record<CampoDef, string>>;

// ML-02: exportada para "Ver como entidad". La entidad sale de useEntidadActiva();
// en modo lectura el panel va con soloLectura (sin Guardar/Enviar y la
// definición del indicador como texto, no editable).
export function SemestralEntidadPage() {
  const { entidadId, soloLectura } = useEntidadActiva();
  const [periodo, setPeriodo] = useState(currentSemester());
  if (!entidadId) {
    return <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>;
  }
  return (
    <Panel entidadId={entidadId} periodo={periodo} setPeriodo={setPeriodo} soloLectura={soloLectura} />
  );
}

/**
 * ASESORA-16NOV fila 72: la misma vista del semestral de la entidad, en solo
 * lectura, para la pestaña "Informe semestral" de la asesora. Se ve como esté
 * (lleno, a medio llenar o vacío), con su selector de semestre.
 */
export function SemestralEntidadView({
  entidadId,
  initialPeriodo,
  autoDescargarWord,
  onAutoDescarga,
  onPeriodoChange,
}: {
  entidadId: string;
  /** INFORMES-1B: avisa el periodo que se está viendo (marco del informe abierto). */
  onPeriodoChange?: (periodo: string) => void;
  /** INFORMES-1B: semestre con el que abre (p. ej. "2026-S1"). */
  initialPeriodo?: string;
  /** INFORMES-1B: monta el panel solo para generar el mismo Word del botón
   *  "Descargar Word" y avisa al terminar (descarga desde la pantalla Informes). */
  autoDescargarWord?: boolean;
  onAutoDescarga?: (ok: boolean) => void;
}) {
  const [periodo, setPeriodo] = useState(initialPeriodo ?? currentSemester());
  useEffect(() => {
    if (initialPeriodo) setPeriodo(initialPeriodo);
  }, [initialPeriodo]);
  useEffect(() => {
    onPeriodoChange?.(periodo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo]);
  return (
    <Panel
      entidadId={entidadId}
      periodo={periodo}
      setPeriodo={setPeriodo}
      soloLectura
      autoDescargarWord={autoDescargarWord}
      onAutoDescarga={onAutoDescarga}
    />
  );
}

function Panel({
  entidadId,
  periodo,
  setPeriodo,
  soloLectura = false,
  autoDescargarWord,
  onAutoDescarga,
}: {
  entidadId: string;
  periodo: string;
  setPeriodo: (p: string) => void;
  soloLectura?: boolean;
  autoDescargarWord?: boolean;
  onAutoDescarga?: (ok: boolean) => void;
}) {
  const qc = useQueryClient();
  const { usuario } = useAuth();

  const { data: entidad } = useQuery({
    queryKey: ["sem-entidad", entidadId],
    queryFn: async () => {
      const { data } = await supabase.from("entidades").select("id, nombre, mecanismo").eq("id", entidadId).single();
      return data;
    },
  });

  const { data: matriz = [] } = useQuery({
    queryKey: ["sem-matriz", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_matriz_indicadores")
        .select("*")
        .eq("entidad_id", entidadId)
        .order("nivel_orden", { ascending: true })
        .order("nivel_codigo", { ascending: true, nullsFirst: false })
        .order("codigo_indicador", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MatrizRow[];
    },
  });

  const indicadorIds = useMemo(() => matriz.map((m) => m.indicador_id), [matriz]);

  const { data: avances = [] } = useQuery({
    queryKey: ["sem-avances", indicadorIds, periodo],
    enabled: indicadorIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("avance_indicador")
        .select("id, indicador_id, periodo, avance, acciones, avance_valor, estado, enviado_at")
        .in("indicador_id", indicadorIds)
        .eq("periodo", periodo);
      if (error) throw error;
      return (data ?? []) as AvanceRow[];
    },
  });

  const { data: periodosExist = [] } = useQuery({
    queryKey: ["sem-periodos-existentes", entidadId],
    queryFn: async () => {
      const { data } = await supabase
        .from("avance_indicador")
        .select("periodo, indicador_resultado!inner(entidad_id)")
        .eq("indicador_resultado.entidad_id", entidadId);
      const set = new Set<string>();
      (data ?? []).forEach((r: any) => set.add(r.periodo));
      return Array.from(set);
    },
  });

  const periodoOptions = useMemo(() => {
    const set = new Set<string>([...listSemesters(6), ...periodosExist.filter((p) => /^\d{4}-S[12]$/.test(p))]);
    return Array.from(set).sort().reverse();
  }, [periodosExist]);

  // Edits locales — B1-02: la entidad quedó en SOLO AVANCE. La definición del
  // indicador (unidad, línea base, meta, medio de verificación, supuesto,
  // descripción) es de solo lectura; ya no hay edits de definición ni escritura
  // a indicador_resultado desde esta pantalla. El alta la hace el supervisor.
  const [avEdits, setAvEdits] = useState<Record<string, AvanceEdit>>({});
  const [defEdits, setDefEdits] = useState<Record<string, DefEdit>>({});
  const setDef = (id: string, campo: CampoDef, v: string) =>
    setDefEdits((s) => ({ ...s, [id]: { ...s[id], [campo]: v } }));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ impacto: true, final: true, intermedio: true, producto: true });

  useEffect(() => { setAvEdits({}); setDefEdits({}); }, [periodo]);

  const setAv = (id: string, patch: AvanceEdit) => setAvEdits((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const getAv = (id: string): { avance: string; acciones: string; avance_valor: string } => {
    const e = avEdits[id];
    if (e !== undefined) {
      return {
        avance: e.avance ?? "",
        acciones: e.acciones ?? "",
        avance_valor: e.avance_valor ?? "",
      };
    }
    const r = avances.find((a) => a.indicador_id === id);
    return {
      avance: r?.avance ?? "",
      acciones: r?.acciones ?? "",
      avance_valor: r?.avance_valor != null ? String(r.avance_valor) : "",
    };
  };

  // FE-A2: el estado del semestre sale del motor (reporte_cabecera), igual que
  // mensual y trimestral. La entidad edita mientras esté no_iniciado,
  // en_progreso u observado; en enviado, en_revision o aprobado, lectura.
  const { data: cabecera } = useQuery({
    queryKey: ["sem-cab", entidadId, periodo],
    queryFn: () => fetchCabecera(entidadId, "semestral", periodo),
  });
  const estadoGlobal: Estado =
    (cabecera?.estado as Estado | undefined) ?? (avances.length > 0 ? "en_progreso" : "no_iniciado");
  const bloqueado =
    soloLectura || estadoGlobal === "enviado" || estadoGlobal === "en_revision" || estadoGlobal === "aprobado";
  const enviadoAt = cabecera?.enviado_at ?? null;

  const grouped = useMemo(() => {
    const by: Record<Nivel, MatrizRow[]> = { impacto: [], final: [], intermedio: [], producto: [] };
    matriz.forEach((m) => { by[m.nivel].push(m); });
    return by;
  }, [matriz]);

  const intermedioBuckets = useMemo(() => {
    const map = new Map<string, { codigo: string; desc: string; rows: MatrizRow[] }>();
    grouped.intermedio.forEach((m) => {
      const key = m.resultado_id ?? "_";
      const prev = map.get(key) ?? { codigo: m.nivel_codigo ?? "", desc: m.nivel_desc ?? "", rows: [] };
      prev.rows.push(m);
      map.set(key, prev);
    });
    return Array.from(map.values());
  }, [grouped.intermedio]);

  const productoBuckets = useMemo(() => {
    const map = new Map<string, { codigo: string; desc: string; rows: MatrizRow[] }>();
    grouped.producto.forEach((m) => {
      const key = m.producto_id ?? "_";
      const prev = map.get(key) ?? { codigo: m.nivel_codigo ?? "", desc: m.nivel_desc ?? "", rows: [] };
      prev.rows.push(m);
      map.set(key, prev);
    });
    return Array.from(map.values());
  }, [grouped.producto]);

  const saveMut = useMutation({
    mutationFn: async ({ enviar }: { enviar: boolean }) => {
      // B1-02: la entidad NO escribe la definición (indicador_resultado). Solo
      // valida (contra la definición existente, de solo lectura) y guarda avance.

      // 0) Definición editada por la entidad (nota 8)
      for (const [id, cambios] of Object.entries(defEdits)) {
        const patch: Record<string, string | null> = {};
        for (const c of CAMPOS_DEF) {
          if (cambios[c] !== undefined) {
            const v = (cambios[c] ?? "").trim();
            if (c === "descripcion" && !v) throw new Error("La descripción del indicador no puede quedar vacía.");
            patch[c] = v || null;
          }
        }
        if (Object.keys(patch).length) {
          const { error } = await supabase.from("indicador_resultado").update(patch as never).eq("id", id);
          if (error) throw error;
        }
      }

      // 1) Validar al enviar
      if (enviar) {
        for (const m of matriz) {
          const def = { ...m, ...defEdits[m.indicador_id] };
          const missing: string[] = [];
          if (!def.unidad_medida?.trim()) missing.push("unidad");
          if (!def.linea_base?.trim()) missing.push("línea de base");
          if (!def.meta?.trim()) missing.push("meta");
          if (!def.medio_verificacion?.trim()) missing.push("medio de verificación");
          if (missing.length) {
            throw new Error(`Indicador ${def.codigo_indicador}: falta ${missing.join(", ")}.`);
          }
          const av = getAv(m.indicador_id);
          if (!av.avance.trim()) {
            throw new Error(`Indicador ${def.codigo_indicador}: falta el avance del periodo.`);
          }
        }
      }

      // 3) Upsert avances
      const payload = matriz
        .map((m) => {
          const av = getAv(m.indicador_id);
          const existing = avances.find((a) => a.indicador_id === m.indicador_id);
          if (!enviar && !avEdits[m.indicador_id] && !existing) return null;
          const valor = av.avance_valor.trim() === "" ? null : Number(av.avance_valor);
          return {
            indicador_id: m.indicador_id,
            periodo,
            avance: av.avance || null,
            acciones: av.acciones || null,
            avance_valor: valor != null && !Number.isNaN(valor) ? valor : null,
            // FE-A3: estado, enviado_at y nivel_aprobacion los escribe el
            // trigger del motor (trg_sync_semestral_anual), no el front.
            autor_id: usuario?.id ?? null,
            autor_nombre: usuario?.nombre ?? null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => !!x);

      if (payload.length) {
        const { error } = await supabase.from("avance_indicador").upsert(payload, { onConflict: "indicador_id,periodo" });
        if (error) throw error;
      }

      // FE-A3: el envío va por el motor; si la base lo rechaza, su mensaje se
      // muestra tal cual.
      if (enviar) await enviarReporte(entidadId, "semestral", periodo);
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.enviar ? "Reporte semestral enviado" : "Borrador guardado");
      setAvEdits({});
      setDefEdits({});
      qc.invalidateQueries({ queryKey: ["sem-matriz", entidadId] });
      qc.invalidateQueries({ queryKey: ["sem-avances"] });
      qc.invalidateQueries({ queryKey: ["sem-periodos-existentes", entidadId] });
      qc.invalidateQueries({ queryKey: ["sem-cab", entidadId] });
    },
    onError: (e: any) => toast.error(e?.message ?? String(e)),
  });

  const descargarWord = async () => {
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel, AlignmentType, WidthType, BorderStyle } = await import("docx");
    const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
    const borders = { top: border, bottom: border, left: border, right: border };
    const headers = ["Indicador / Resultado", "Unidad", "L. base", "Meta", "Medio verif.", "Avance", "Acciones", "Supuestos"];
    const headerRow = new TableRow({
      tableHeader: true,
      children: headers.map((h) => new TableCell({
        borders,
        shading: { fill: "E5E7EB", type: "clear" as any, color: "auto" },
        children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 16 })] })],
      })),
    });

    const sections: any[] = [];
    sections.push(new Paragraph({ text: `Reporte semestral técnico — ${entidad?.nombre ?? ""}`, heading: HeadingLevel.HEADING_1 }));
    sections.push(new Paragraph({ children: [new TextRun({ text: `Periodo: ${periodo}`, bold: true })] }));

    for (const nivel of NIVEL_ORDER) {
      const rows = grouped[nivel];
      if (!rows.length) continue;
      sections.push(new Paragraph({ text: NIVEL_LABEL[nivel], heading: HeadingLevel.HEADING_2 }));
      const buckets = nivel === "intermedio" ? intermedioBuckets : nivel === "producto" ? productoBuckets
        : [{ codigo: rows[0].nivel_codigo ?? "", desc: rows[0].nivel_desc ?? "", rows }];
      for (const b of buckets) {
        sections.push(new Paragraph({ children: [new TextRun({ text: `${b.codigo} — ${b.desc}`, bold: true, size: 20 })] }));
        const trs: any[] = [headerRow];
        for (const m of b.rows) {
          const d = m;
          const a = getAv(m.indicador_id);
          const cells = [
            `${d.codigo_indicador} — ${d.descripcion}`,
            d.unidad_medida ?? "",
            d.linea_base ?? "",
            d.meta ?? "",
            d.medio_verificacion ?? "",
            a.avance,
            a.acciones,
            d.supuesto ?? "",
          ];
          trs.push(new TableRow({
            children: cells.map((t) => new TableCell({
              borders,
              children: [new Paragraph({ children: [new TextRun({ text: t, size: 16 })] })],
            })),
          }));
        }
        sections.push(new Table({ rows: trs, width: { size: 100, type: WidthType.PERCENTAGE } }));
        sections.push(new Paragraph({ text: "" }));
      }
    }

    const doc = new Document({ sections: [{ children: sections }] });
    const blob = await demoDocxBlob(await Packer.toBlob(doc));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `reporte-semestral-${(entidad?.nombre ?? "entidad").replace(/\s+/g, "-")}-${periodo}.docx`;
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
    if (autoDescargarWord && !autoLista && !!entidad && consultasEnCurso === 0) setAutoLista(true);
  }, [autoDescargarWord, autoLista, entidad, consultasEnCurso]);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Reporte semestral técnico</h1>
          <p className="text-sm text-muted-foreground max-w-3xl">
            Reporte de avance de los indicadores de resultado (impacto, final e intermedios) y de producto.
            La definición de cada indicador se registra una vez y se conserva; en cada periodo solo se actualizan
            el avance y las acciones que lo justifican.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn("text-xs px-2 py-1 rounded-md", estadoClasses(estadoGlobal))}>
            {ESTADO_LABEL[estadoGlobal]}
          </span>
          {enviadoAt && (
            <span className="text-xs text-muted-foreground">
              Enviado: {formatFechaHora(enviadoAt)}
            </span>
          )}
          <Select value={periodo} onValueChange={setPeriodo}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {periodoOptions.map((q) => <SelectItem key={q} value={q}>{q}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {!soloLectura && (
          <>
            <Button onClick={() => saveMut.mutate({ enviar: false })} disabled={bloqueado || saveMut.isPending} variant="outline" size="sm">
              <Save className="h-4 w-4 mr-1.5" /> Guardar borrador
            </Button>
            <Button onClick={() => saveMut.mutate({ enviar: true })} disabled={bloqueado || saveMut.isPending || matriz.length === 0} size="sm">
              <Send className="h-4 w-4 mr-1.5" /> Enviar
            </Button>
          </>
        )}
        <Button onClick={descargarWord} variant="outline" size="sm" disabled={matriz.length === 0}>
          <Download className="h-4 w-4 mr-1.5" /> Descargar Word
        </Button>
      </div>

      {matriz.length === 0 && (
        <div className="text-sm text-muted-foreground p-6 border rounded-md text-center">
          {soloLectura
            ? "Esta entidad aún no tiene indicadores de resultado registrados."
            : "Tu entidad aún no tiene indicadores de resultado registrados. La definición de los indicadores la registra el supervisor del programa; cuando existan, aquí podrás reportar su avance."}
        </div>
      )}

      {NIVEL_ORDER.map((nivel) => {
        const rows = grouped[nivel];
        const open = expanded[nivel] ?? true;
        const buckets = nivel === "intermedio" ? intermedioBuckets
          : nivel === "producto" ? productoBuckets
          : rows.length ? [{ codigo: rows[0].nivel_codigo ?? "", desc: rows[0].nivel_desc ?? "", rows }] : [];

        return (
          <Card key={nivel}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <button onClick={() => setExpanded((s) => ({ ...s, [nivel]: !open }))}
                  className="flex items-center gap-2 text-left">
                  {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  <span className="font-semibold text-sm uppercase tracking-wide">{NIVEL_LABEL[nivel]}</span>
                  <span className="text-xs text-muted-foreground">({rows.length})</span>
                </button>
              </div>
            </CardHeader>
            {open && rows.length > 0 && (
              <CardContent className="space-y-4">
                {buckets.map((b, bi) => (
                  <div key={bi} className="space-y-2">
                    {(nivel === "intermedio" || nivel === "producto" || nivel === "impacto" || nivel === "final") && (
                      <div className="text-xs font-semibold bg-muted/40 px-2 py-1 rounded">
                        {b.codigo}{b.desc ? ` — ${b.desc}` : ""}
                      </div>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-muted/30 text-left">
                            <th className="border p-1 min-w-[180px]">Indicador</th>
                            <th className="border p-1 w-20">Unidad</th>
                            <th className="border p-1 w-20">L. base</th>
                            <th className="border p-1 w-20">Meta</th>
                            <th className="border p-1 min-w-[140px]">Medio verif.</th>
                            <th className="border p-1 min-w-[180px]">Avance ({periodo})</th>
                            <th className="border p-1 w-20 text-right">% avance</th>
                            <th className="border p-1 min-w-[180px]">Acciones</th>
                            <th className="border p-1 min-w-[120px]">Supuestos</th>
                          </tr>
                        </thead>
                        <tbody>
                          {b.rows.map((m) => {
                            const d = { ...m, ...defEdits[m.indicador_id] };
                            const a = getAv(m.indicador_id);
                            // Nota 8: definición editable mientras el semestre esté abierto.
                            const celdaDef = (campo: CampoDef, multilinea = false) =>
                              bloqueado ? (
                                <span className="whitespace-pre-wrap">{d[campo] || "—"}</span>
                              ) : multilinea ? (
                                <Textarea rows={3} className="text-xs min-h-[60px]" value={d[campo] ?? ""}
                                  onChange={(e) => setDef(m.indicador_id, campo, e.target.value)} />
                              ) : (
                                <Input className="text-xs h-7" value={d[campo] ?? ""}
                                  onChange={(e) => setDef(m.indicador_id, campo, e.target.value)} />
                              );
                            return (
                              <tr key={m.indicador_id} className="align-top">
                                <td className="border p-1">
                                  <div className="font-medium">{d.codigo_indicador}</div>
                                  <div className="text-muted-foreground">{celdaDef("descripcion", true)}</div>
                                </td>
                                <td className="border p-1">{celdaDef("unidad_medida")}</td>
                                <td className="border p-1">{celdaDef("linea_base")}</td>
                                <td className="border p-1">{celdaDef("meta")}</td>
                                <td className="border p-1">{celdaDef("medio_verificacion", true)}</td>
                                <td className="border p-1 space-y-1">
                                  <Textarea rows={3} className="text-xs min-h-[60px]" disabled={bloqueado}
                                    value={a.avance}
                                    onChange={(e) => setAv(m.indicador_id, { avance: e.target.value })} />
                                  <Input className="text-xs h-7" type="number" placeholder="valor numérico (opcional)"
                                    disabled={bloqueado} value={a.avance_valor}
                                    onChange={(e) => setAv(m.indicador_id, { avance_valor: e.target.value })} />
                                </td>
                                <td className="border p-1 text-right align-top">
                                  <span className="text-xs tabular-nums">{fmtPct(pctAvance(d.meta, a.avance_valor))}</span>
                                </td>
                                <td className="border p-1">
                                  <Textarea rows={3} className="text-xs min-h-[60px]" disabled={bloqueado}
                                    value={a.acciones}
                                    onChange={(e) => setAv(m.indicador_id, { acciones: e.target.value })} />
                                </td>
                                <td className="border p-1">{celdaDef("supuesto", true)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </CardContent>
            )}
          </Card>
        );
      })}
    </div>
  );
}
