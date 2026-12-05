import { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Save, CheckCircle2, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { parseMeta, metaProgramadaLabel, logroIndicador, logroLabel, logroBadgeClass } from "./use-avance-programa";
import { formatFechaNumerica } from "@/lib/fecha";

export type TipoPeriodo = "trimestral" | "semestral" | "anual";
type Nivel = "impacto" | "resultado" | "producto";
const NIVEL_ORDER: Nivel[] = ["impacto", "resultado", "producto"];
const NIVEL_LABEL: Record<Nivel, string> = {
  impacto: "Impacto",
  resultado: "Resultado",
  producto: "Producto",
};

type EstadoEnt = "borrador" | "enviado" | "en_revision" | "observado" | "aprobado";
const ESTADO_LABEL: Record<EstadoEnt | "pendiente", string> = {
  pendiente: "Pendiente",
  borrador: "En progreso",
  enviado: "Enviado",
  en_revision: "En revisión",
  observado: "Observado",
  aprobado: "Aprobado",
};
function estadoClasses(e: EstadoEnt | "pendiente") {
  switch (e) {
    case "aprobado": return "bg-emerald-100 text-emerald-800";
    case "enviado":
    case "en_revision": return "bg-sky-100 text-sky-800";
    case "observado": return "bg-red-100 text-red-800";
    case "borrador": return "bg-amber-100 text-amber-800";
    default: return "bg-muted text-muted-foreground";
  }
}

type CatRow = {
  codigo: string; nivel: Nivel; denominacion: string;
  unidad_medida: string | null; meta_programa: string | null; meta_numerica: number | null;
  vinculo_seco: string | null; frecuencia_tipo: TipoPeriodo;
};
type Asignacion = { indicador_codigo: string; entidad_id: string };
type Entidad = { id: string; nombre: string; mecanismo: string | null };
type Contrib = {
  indicador_codigo: string; entidad_id: string;
  valor_numerico: number | null; descripcion_avance: string | null;
  estado: EstadoEnt; fecha_envio: string | null;
};
type Consol = {
  indicador_codigo: string;
  valor_consolidado: number | null;
  analisis_cualitativo: string | null;
  validado_mel: boolean;
  visible_seco: boolean;
};
type Edit = { analisis?: string; validado?: boolean; visible?: boolean };

function tipoLabel(t: TipoPeriodo) {
  return t === "trimestral" ? "Trimestral" : t === "semestral" ? "Semestral" : "Anual";
}

export function MelIndicadoresProgramaPanel({ tipo_periodo }: { tipo_periodo: TipoPeriodo }) {
  const { usuario } = useAuth();
  if (!usuario) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;
  return <Panel tipo_periodo={tipo_periodo} userId={usuario.id} />;
}

function Panel({ tipo_periodo, userId: _userId }: { tipo_periodo: TipoPeriodo; userId: string }) {
  const qc = useQueryClient();
  const now = new Date();
  const [anio, setAnio] = useState<number>(now.getFullYear());
  const periodOptions = tipo_periodo === "trimestral" ? [1, 2, 3, 4] : tipo_periodo === "semestral" ? [1, 2] : [1];
  const [numeroPeriodo, setNumeroPeriodo] = useState<number>(periodOptions[0]);
  const numeroForDb = tipo_periodo === "anual" ? null : numeroPeriodo;
  const readOnly = anio < now.getFullYear();

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  // ZOOM-77: buscador de indicadores por código o denominación (client-side).
  const [busqueda, setBusqueda] = useState<string>("");
  useEffect(() => { setEdits({}); }, [anio, numeroPeriodo, tipo_periodo]);

  const { data: indicadores = [], isLoading: loadingInd, error: errInd } = useQuery({
    queryKey: ["mel-ipg-cat", tipo_periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, nivel, denominacion, unidad_medida, meta_programa, meta_numerica, vinculo_seco, frecuencia_tipo, ficha_activa")
        .eq("frecuencia_tipo", tipo_periodo)
        .eq("ficha_activa", true);
      if (error) throw error;
      return ((data ?? []) as CatRow[]).sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
  });

  const codigos = useMemo(() => indicadores.map((i) => i.codigo), [indicadores]);

  const { data: asignaciones = [] } = useQuery({
    queryKey: ["mel-ipg-asig", codigos],
    enabled: codigos.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_entidad_asignacion")
        .select("indicador_codigo, entidad_id")
        .in("indicador_codigo", codigos)
        .eq("aplica", true);
      if (error) throw error;
      return (data ?? []) as Asignacion[];
    },
  });

  const { data: entidades = [] } = useQuery({
    queryKey: ["mel-ipg-entidades"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo")
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as Entidad[];
    },
  });
  const entById = useMemo(() => new Map(entidades.map((e) => [e.id, e])), [entidades]);

  const { data: contribs = [] } = useQuery({
    queryKey: ["mel-ipg-contribs", tipo_periodo, anio, numeroForDb, codigos],
    enabled: codigos.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("contribucion_indicador_programa")
        .select("indicador_codigo, entidad_id, valor_numerico, descripcion_avance, estado, fecha_envio")
        .eq("tipo_periodo", tipo_periodo)
        .eq("anio", anio)
        .in("indicador_codigo", codigos);
      q = numeroForDb === null ? q.is("numero_periodo", null) : q.eq("numero_periodo", numeroForDb);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Contrib[];
    },
  });

  const { data: consolidados = [] } = useQuery({
    queryKey: ["mel-ipg-consol", tipo_periodo, anio, numeroForDb, codigos],
    enabled: codigos.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("consolidado_mel")
        .select("indicador_codigo, valor_consolidado, analisis_cualitativo, validado_mel, visible_seco")
        .eq("tipo_periodo", tipo_periodo)
        .eq("anio", anio)
        .in("indicador_codigo", codigos);
      q = numeroForDb === null ? q.is("numero_periodo", null) : q.eq("numero_periodo", numeroForDb);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Consol[];
    },
  });

  const asigByCodigo = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const a of asignaciones) {
      const arr = m.get(a.indicador_codigo) ?? [];
      arr.push(a.entidad_id);
      m.set(a.indicador_codigo, arr);
    }
    return m;
  }, [asignaciones]);

  const contribByKey = useMemo(() => {
    const m = new Map<string, Contrib>();
    for (const c of contribs) m.set(`${c.indicador_codigo}::${c.entidad_id}`, c);
    return m;
  }, [contribs]);

  const consolByCodigo = useMemo(() => {
    const m = new Map<string, Consol>();
    for (const c of consolidados) m.set(c.indicador_codigo, c);
    return m;
  }, [consolidados]);

  // KPIs
  const allAssignedEntidades = useMemo(() => {
    const s = new Set<string>();
    for (const a of asignaciones) s.add(a.entidad_id);
    return s;
  }, [asignaciones]);
  const submittedEntidades = useMemo(() => {
    const s = new Set<string>();
    for (const c of contribs) if (["enviado", "en_revision", "aprobado"].includes(c.estado)) s.add(c.entidad_id);
    return s;
  }, [contribs]);
  const indCompletos = useMemo(() => {
    return indicadores.filter((ind) => {
      const asg = asigByCodigo.get(ind.codigo) ?? [];
      if (asg.length === 0) return false;
      return asg.every((eid) => {
        const c = contribByKey.get(`${ind.codigo}::${eid}`);
        return c && ["enviado", "en_revision", "aprobado"].includes(c.estado);
      });
    }).length;
  }, [indicadores, asigByCodigo, contribByKey]);
  const indPendientes = indicadores.length - indCompletos;

  const grupos = useMemo(() => {
    const g: Record<Nivel, CatRow[]> = { impacto: [], resultado: [], producto: [] };
    const term = busqueda.trim().toLowerCase();
    const filtrados = term
      ? indicadores.filter((i) =>
          i.codigo.toLowerCase().includes(term) || i.denominacion.toLowerCase().includes(term))
      : indicadores;
    for (const ind of filtrados) g[ind.nivel]?.push(ind);
    return g;
  }, [indicadores, busqueda]);

  const getEdit = (codigo: string): Required<Edit> => {
    const e = edits[codigo] ?? {};
    const c = consolByCodigo.get(codigo);
    return {
      analisis: e.analisis ?? c?.analisis_cualitativo ?? "",
      validado: e.validado ?? c?.validado_mel ?? false,
      visible: e.visible ?? c?.visible_seco ?? false,
    };
  };
  const setEdit = (codigo: string, patch: Edit) =>
    setEdits((s) => ({ ...s, [codigo]: { ...s[codigo], ...patch } }));

  const totalConsolidado = (codigo: string) => {
    const asg = asigByCodigo.get(codigo) ?? [];
    let sum = 0; let any = false;
    for (const eid of asg) {
      const c = contribByKey.get(`${codigo}::${eid}`);
      if (c && ["enviado", "en_revision", "aprobado"].includes(c.estado) && c.valor_numerico != null) {
        sum += Number(c.valor_numerico); any = true;
      }
    }
    return any ? sum : null;
  };

  const saveMut = useMutation({
    mutationFn: async ({ codigo }: { codigo: string }) => {
      const ind = indicadores.find((i) => i.codigo === codigo)!;
      const e = getEdit(codigo);
      const valor = totalConsolidado(codigo);
      const row = {
        indicador_codigo: codigo,
        tipo_periodo,
        anio,
        numero_periodo: numeroForDb,
        valor_consolidado: valor,
        analisis_cualitativo: e.analisis || null,
        validado_mel: e.validado,
        visible_seco: e.validado ? e.visible : false,
        es_indicador_seco: !!ind.vinculo_seco,
        fecha_validacion: e.validado ? new Date().toISOString() : null,
      };
      const { error } = await supabase
        .from("consolidado_mel")
        .upsert(row, { onConflict: "indicador_codigo,tipo_periodo,anio,numero_periodo" });
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      toast.success(`Análisis guardado · ${vars.codigo}`);
      setEdits((s) => { const n = { ...s }; delete n[vars.codigo]; return n; });
      qc.invalidateQueries({ queryKey: ["mel-ipg-consol"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Error al guardar"),
  });

  const approveMut = useMutation({
    mutationFn: async ({ codigo, entidad_id }: { codigo: string; entidad_id: string }) => {
      let q = supabase
        .from("contribucion_indicador_programa")
        .update({ estado: "aprobado", fecha_validacion: new Date().toISOString() })
        .eq("indicador_codigo", codigo)
        .eq("entidad_id", entidad_id)
        .eq("tipo_periodo", tipo_periodo)
        .eq("anio", anio);
      q = numeroForDb === null ? q.is("numero_periodo", null) : q.eq("numero_periodo", numeroForDb);
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Contribución aprobada");
      qc.invalidateQueries({ queryKey: ["mel-ipg-contribs"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Error al aprobar"),
  });

  if (loadingInd) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;
  if (errInd) return <div className="p-6 text-sm text-destructive">Error al cargar indicadores.</div>;

  if (indicadores.length === 0) {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold mb-2">Indicadores de Programa · {tipoLabel(tipo_periodo)}</h1>
        <div className="rounded-lg border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          No hay indicadores de programa para el período {tipoLabel(tipo_periodo).toLowerCase()}.
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Indicadores de Programa · {tipoLabel(tipo_periodo)}</h1>
          <p className="text-sm text-muted-foreground">Vista consolidada MEL — todas las entidades del programa.</p>
        </div>
        <div className="flex items-end gap-2">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Año</label>
            <Select value={String(anio)} onValueChange={(v) => setAnio(Number(v))}>
              <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {tipo_periodo !== "anual" && (
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Período</label>
              <Select value={String(numeroPeriodo)} onValueChange={(v) => setNumeroPeriodo(Number(v))}>
                <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {periodOptions.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {tipo_periodo === "trimestral" ? `T${n}` : `S${n}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        <div className="rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="font-medium">{submittedEntidades.size}</span>
          <span className="text-muted-foreground"> de {allAssignedEntidades.size} entidades reportaron</span>
        </div>
        <div className="rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="font-medium text-emerald-700">{indCompletos}</span>
          <span className="text-muted-foreground"> indicadores completos</span>
        </div>
        <div className="rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="font-medium text-amber-700">{indPendientes}</span>
          <span className="text-muted-foreground"> pendientes</span>
        </div>
        {readOnly && <Badge variant="outline">Vista histórica · solo lectura</Badge>}
      </div>

      {/* ZOOM-77: buscador de indicadores. No afecta los conteos de arriba. */}
      <div className="relative max-w-sm">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por código (ej. I.I.2) o denominación…"
          className="pl-8"
        />
      </div>

      {NIVEL_ORDER.map((nivel) => {
        const rows = grupos[nivel];
        if (!rows.length) return null;
        return (
          <div key={nivel} className="space-y-3">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{NIVEL_LABEL[nivel]}</h2>
            {rows.map((ind) => {
              const asg = asigByCodigo.get(ind.codigo) ?? [];
              const submittedCount = asg.filter((eid) => {
                const c = contribByKey.get(`${ind.codigo}::${eid}`);
                return c && ["enviado", "en_revision", "aprobado"].includes(c.estado);
              }).length;
              const e = getEdit(ind.codigo);
              const total = totalConsolidado(ind.codigo);
              const logro = logroIndicador(total, parseMeta(ind.meta_numerica));
              const open = expanded[ind.codigo] ?? (asg.length > 0 && submittedCount < asg.length);
              return (
                <Card key={ind.codigo}>
                  <CardHeader
                    className="cursor-pointer flex-row items-start justify-between gap-3 space-y-0 py-3"
                    onClick={() => setExpanded((s) => ({ ...s, [ind.codigo]: !open }))}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {open ? <ChevronDown className="h-4 w-4 mt-1 shrink-0" /> : <ChevronRight className="h-4 w-4 mt-1 shrink-0" />}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs">{ind.codigo}</span>
                          {ind.vinculo_seco && <Badge variant="secondary" className="text-[10px]">SECO · {ind.vinculo_seco}</Badge>}
                        </div>
                        <div className="text-sm font-medium">{ind.denominacion}</div>
                        <div className="text-xs text-muted-foreground">
                          Meta: {ind.meta_programa ?? "—"} {ind.unidad_medida ? `· ${ind.unidad_medida}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-muted-foreground">
                        {asg.length === 0 ? "Sin entidades" : `${submittedCount}/${asg.length} reportaron`}
                      </span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", logroBadgeClass(logro))}>{logroLabel(logro)}</span>
                    </div>
                  </CardHeader>
                  {open && (
                    <CardContent className="pt-0 space-y-4">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="text-left text-xs text-muted-foreground">
                            <tr className="border-b">
                              <th className="p-2">Entidad</th>
                              <th className="p-2 w-20">Mec.</th>
                              <th className="p-2 w-24">Programado</th>
                              <th className="p-2 w-28">Valor</th>
                              <th className="p-2 w-24">% avance</th>
                              <th className="p-2 min-w-[240px]">Descripción del avance</th>
                              <th className="p-2 w-28">Estado</th>
                              <th className="p-2 w-32">Fecha envío</th>
                              <th className="p-2 w-20"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {asg.length === 0 && (
                              <tr><td colSpan={9} className="p-3 text-center text-xs text-muted-foreground">Sin entidades asignadas a este indicador.</td></tr>
                            )}
                            {asg.map((eid) => {
                              const ent = entById.get(eid);
                              const c = contribByKey.get(`${ind.codigo}::${eid}`);
                              const estado: EstadoEnt | "pendiente" = c?.estado ?? "pendiente";
                              // ZOOM-81: Programado = meta_numerica del catálogo (no existe meta por
                              // entidad; se muestra la del programa como referencia).
                              const metaNum = parseMeta(ind.meta_numerica);
                              const valorNum = c?.valor_numerico != null ? Number(c.valor_numerico) : null;
                              const pctAvance = metaNum != null && metaNum > 0 && valorNum != null
                                ? (valorNum / metaNum) * 100 : null;
                              return (
                                <tr key={eid} className="border-b align-top">
                                  <td className="p-2">{ent?.nombre ?? eid}</td>
                                  <td className="p-2 text-xs">{ent?.mecanismo ?? "—"}</td>
                                  <td className="p-2 font-mono text-xs">{metaProgramadaLabel(ind.meta_numerica, ind.unidad_medida)}</td>
                                  <td className="p-2 font-mono text-xs">{c?.valor_numerico ?? "—"}</td>
                                  <td className="p-2 font-mono text-xs">{pctAvance != null ? `${pctAvance.toFixed(1)}%` : "—"}</td>
                                  <td className="p-2 text-xs whitespace-pre-wrap line-clamp-3">{c?.descripcion_avance ?? "—"}</td>
                                  <td className="p-2">
                                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", estadoClasses(estado))}>
                                      {ESTADO_LABEL[estado]}
                                    </span>
                                  </td>
                                  <td className="p-2 text-xs">{c?.fecha_envio ? formatFechaNumerica(c.fecha_envio) : "—"}</td>
                                  <td className="p-2">
                                    {c?.estado === "enviado" && !readOnly && (
                                      <Button
                                        size="sm" variant="outline"
                                        disabled={approveMut.isPending}
                                        onClick={() => approveMut.mutate({ codigo: ind.codigo, entidad_id: eid })}
                                      >
                                        <CheckCircle2 className="h-3 w-3" /> Aprobar
                                      </Button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="rounded-md bg-muted/40 px-3 py-2 text-sm flex justify-between">
                        <span className="text-muted-foreground">TOTAL CONSOLIDADO</span>
                        <span className="font-mono font-medium">{total != null ? total : "—"}</span>
                      </div>

                      <div className="space-y-2">
                        <label className="text-sm font-medium">Análisis cualitativo del período</label>
                        <Textarea
                          rows={4}
                          disabled={readOnly}
                          placeholder="Ingrese el análisis consolidado para este indicador en el período seleccionado..."
                          value={e.analisis}
                          onChange={(ev) => setEdit(ind.codigo, { analisis: ev.target.value })}
                        />
                        <div className="flex flex-wrap items-center gap-6">
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={e.validado}
                              disabled={readOnly}
                              onCheckedChange={(v) => setEdit(ind.codigo, { validado: v, visible: v ? e.visible : false })}
                            />
                            <span className="text-sm">Validado MEL</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={e.visible}
                              disabled={readOnly || !e.validado}
                              onCheckedChange={(v) => setEdit(ind.codigo, { visible: v })}
                            />
                            <span className="text-sm">Visible para reporte SECO</span>
                          </div>
                          <div className="ml-auto">
                            <Button
                              size="sm"
                              disabled={readOnly || saveMut.isPending}
                              onClick={() => saveMut.mutate({ codigo: ind.codigo })}
                            >
                              <Save className="h-4 w-4" /> Guardar análisis
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  )}
                </Card>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}