import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { GitMerge, Plus, Save, Trash2, Download, FileSpreadsheet } from "lucide-react";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { hoyLima } from "@/lib/fecha";
import { demoWb } from "@/lib/demo-renombrar";

type TipoPeriodo = "trimestral" | "semestral" | "anual";

type ConectorRow = {
  id: string;
  nombre: string;
  descripcion: string | null;
  indicador_codigo: string | null;
  filtro_entidades: string[] | null;
  filtro_anio: number | null;
  filtro_tipo_periodo: TipoPeriodo | null;
  filtro_numero_periodo: number | null;
  creado_por: string | null;
  updated_at: string;
};
type VinculoRow = {
  id: string;
  conector_id: string;
  entidad_id: string;
  indicador_resultado_id: string | null;
};
type CatRow = { codigo: string; denominacion: string; meta_programa: string | null; unidad_medida: string | null };
type EntidadRow = { id: string; nombre: string; mecanismo: "A" | "B"; cadena_valor: string | null; region: string | null };
type AsigRow = { indicador_codigo: string; entidad_id: string };
type IndResRow = { id: string; entidad_id: string; codigo_indicador: string; descripcion: string; meta: string | null; unidad_medida: string | null };
type ContribRow = {
  entidad_id: string;
  valor_numerico: number | null;
  descripcion_avance: string | null;
  estado: string;
};
type AvanceRow = {
  indicador_id: string;
  avance_valor: number | null;
  acciones: string | null;
  estado: string;
};

const NOW_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = [NOW_YEAR, NOW_YEAR - 1, NOW_YEAR - 2];

function periodoLabel(c: { filtro_tipo_periodo: TipoPeriodo | null; filtro_anio: number | null; filtro_numero_periodo: number | null }) {
  if (!c.filtro_tipo_periodo || !c.filtro_anio) return "Sin período";
  if (c.filtro_tipo_periodo === "anual") return `Anual ${c.filtro_anio}`;
  const pref = c.filtro_tipo_periodo === "trimestral" ? "T" : "S";
  return `${c.filtro_tipo_periodo === "trimestral" ? "Trimestral" : "Semestral"} ${pref}${c.filtro_numero_periodo ?? "?"} ${c.filtro_anio}`;
}

export function MelConectoresPage() {
  const { usuario } = useAuth();
  if (!usuario) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;
  return <Page userId={usuario.id} isAdmin={usuario.perfil === "admin"} />;
}

function Page({ userId, isAdmin }: { userId: string; isAdmin: boolean }) {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creatingDraft, setCreatingDraft] = useState(false);

  const conectoresQ = useQuery({
    queryKey: ["conectores-mel", userId, isAdmin],
    queryFn: async () => {
      let q = supabase.from("conector_mel").select("*").order("updated_at", { ascending: false });
      if (!isAdmin) q = q.eq("creado_por", userId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as ConectorRow[];
    },
  });

  const conectores = conectoresQ.data ?? [];
  const selected = useMemo(() => conectores.find((c) => c.id === selectedId) ?? null, [conectores, selectedId]);

  const removeConector = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("conector_mel").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Conector eliminado");
      setSelectedId(null);
      qc.invalidateQueries({ queryKey: ["conectores-mel"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      <aside className="w-[280px] shrink-0 border-r bg-muted/30 flex flex-col">
        <div className="p-4 border-b">
          <div className="flex items-center gap-2 mb-3">
            <GitMerge className="h-5 w-5" />
            <h2 className="font-semibold">Mis conectores</h2>
          </div>
          <Button
            size="sm"
            className="w-full"
            onClick={() => { setSelectedId(null); setCreatingDraft(true); }}
          >
            <Plus className="h-4 w-4 mr-1" /> Nuevo conector
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {conectoresQ.isLoading && <div className="p-4 text-sm text-muted-foreground">Cargando…</div>}
          {conectoresQ.error && <div className="p-4 text-sm text-destructive">Error al cargar.</div>}
          {!conectoresQ.isLoading && conectores.length === 0 && (
            <div className="p-4 text-xs text-muted-foreground">Aún no hay conectores. Crea el primero con el botón “+ Nuevo conector”.</div>
          )}
          <ul className="py-1">
            {conectores.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => { setSelectedId(c.id); setCreatingDraft(false); }}
                  className={cn(
                    "w-full text-left px-4 py-2 hover:bg-muted/60 border-l-2",
                    selectedId === c.id ? "bg-muted border-primary" : "border-transparent",
                  )}
                >
                  <div className="font-medium text-sm truncate">{c.nombre}</div>
                  <div className="flex gap-1 mt-1 flex-wrap">
                    {c.indicador_codigo && <Badge variant="outline" className="text-[10px] font-mono">{c.indicador_codigo}</Badge>}
                    {c.filtro_tipo_periodo && <Badge variant="secondary" className="text-[10px]">{c.filtro_tipo_periodo}</Badge>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        {!selected && !creatingDraft && (
          <div className="h-full flex items-center justify-center p-10">
            <div className="text-center max-w-md">
              <GitMerge className="h-12 w-12 mx-auto text-muted-foreground/60" />
              <h3 className="mt-4 text-lg font-semibold">Conectores dinámicos</h3>
              <p className="text-sm text-muted-foreground mt-2">
                Cruza un indicador del programa con los indicadores de proyecto de cada entidad y guárdalo para reutilizarlo en reportes.
              </p>
              <Button className="mt-4" onClick={() => setCreatingDraft(true)}>
                <Plus className="h-4 w-4 mr-1" /> Nuevo conector
              </Button>
            </div>
          </div>
        )}
        {(selected || creatingDraft) && (
          <Detail
            key={selected?.id ?? "new"}
            conector={selected}
            userId={userId}
            onSaved={(id) => {
              setCreatingDraft(false);
              setSelectedId(id);
              qc.invalidateQueries({ queryKey: ["conectores-mel"] });
            }}
            onDelete={() => selected && removeConector.mutate(selected.id)}
            canDelete={!!selected && (isAdmin || selected.creado_por === userId)}
          />
        )}
      </main>
    </div>
  );
}

function Detail({
  conector, userId, onSaved, onDelete, canDelete,
}: {
  conector: ConectorRow | null;
  userId: string;
  onSaved: (id: string) => void;
  onDelete: () => void;
  canDelete: boolean;
}) {
  const [tab, setTab] = useState<"editar" | "vista">(conector ? "vista" : "editar");

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">
          {conector ? conector.nombre : "Nuevo conector"}
        </h1>
        {canDelete && (
          <Button variant="ghost" size="sm" onClick={onDelete} className="text-destructive">
            <Trash2 className="h-4 w-4 mr-1" /> Eliminar
          </Button>
        )}
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as "editar" | "vista")}>
        <TabsList>
          <TabsTrigger value="vista" disabled={!conector}>Vista</TabsTrigger>
          <TabsTrigger value="editar">Editar</TabsTrigger>
        </TabsList>
        <TabsContent value="editar" className="mt-4">
          <Editor conector={conector} userId={userId} onSaved={onSaved} />
        </TabsContent>
        <TabsContent value="vista" className="mt-4">
          {conector && <Vista conector={conector} />}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Editor({
  conector, userId, onSaved,
}: {
  conector: ConectorRow | null;
  userId: string;
  onSaved: (id: string) => void;
}) {
  const qc = useQueryClient();

  const [nombre, setNombre] = useState(conector?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(conector?.descripcion ?? "");
  const [indicadorCodigo, setIndicadorCodigo] = useState<string>(conector?.indicador_codigo ?? "");
  const [tipoPeriodo, setTipoPeriodo] = useState<TipoPeriodo>(conector?.filtro_tipo_periodo ?? "anual");
  const [anio, setAnio] = useState<number>(conector?.filtro_anio ?? NOW_YEAR);
  const [numeroPeriodo, setNumeroPeriodo] = useState<number | null>(conector?.filtro_numero_periodo ?? null);
  const [selectedEntidades, setSelectedEntidades] = useState<string[]>(conector?.filtro_entidades ?? []);
  const [vinculos, setVinculos] = useState<Record<string, string | null>>({});

  const catalogoQ = useQuery({
    queryKey: ["ipg-cat"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo,denominacion,meta_programa,unidad_medida")
        .eq("ficha_activa", true)
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as CatRow[];
    },
  });

  const entidadesQ = useQuery({
    queryKey: ["entidades-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id,nombre,mecanismo,cadena_valor,region")
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as EntidadRow[];
    },
  });

  const asigQ = useQuery({
    queryKey: ["ipg-asig-by-cod", indicadorCodigo],
    enabled: !!indicadorCodigo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_entidad_asignacion")
        .select("indicador_codigo,entidad_id")
        .eq("indicador_codigo", indicadorCodigo);
      if (error) throw error;
      return (data ?? []) as AsigRow[];
    },
  });

  const indResQ = useQuery({
    queryKey: ["ind-res-by-entidades", selectedEntidades.slice().sort().join(",")],
    enabled: selectedEntidades.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_resultado")
        .select("id,entidad_id,codigo_indicador,descripcion,meta,unidad_medida")
        .in("entidad_id", selectedEntidades);
      if (error) throw error;
      return (data ?? []) as IndResRow[];
    },
  });

  const vinculosQ = useQuery({
    queryKey: ["conector-vinculos", conector?.id ?? "none"],
    enabled: !!conector?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conector_mel_vinculo")
        .select("*")
        .eq("conector_id", conector!.id);
      if (error) throw error;
      return (data ?? []) as VinculoRow[];
    },
  });

  // Hydrate vinculos state from server
  useEffect(() => {
    if (!vinculosQ.data) return;
    const map: Record<string, string | null> = {};
    for (const v of vinculosQ.data) map[v.entidad_id] = v.indicador_resultado_id;
    setVinculos(map);
  }, [vinculosQ.data]);

  // Preselect assigned entities when creating new connector and indicator changes
  useEffect(() => {
    if (conector || !asigQ.data) return;
    setSelectedEntidades(asigQ.data.map((a) => a.entidad_id));
  }, [asigQ.data, conector]);

  // Reset numero_periodo on tipo change if anual
  useEffect(() => {
    if (tipoPeriodo === "anual") setNumeroPeriodo(null);
    else if (numeroPeriodo == null) setNumeroPeriodo(1);
  }, [tipoPeriodo]);

  const save = useMutation({
    mutationFn: async () => {
      if (!nombre.trim()) throw new Error("El nombre es requerido");
      if (!indicadorCodigo) throw new Error("Selecciona un indicador de programa");
      const payload = {
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || null,
        indicador_codigo: indicadorCodigo,
        filtro_anio: anio,
        filtro_tipo_periodo: tipoPeriodo,
        filtro_numero_periodo: tipoPeriodo === "anual" ? null : numeroPeriodo,
        filtro_entidades: selectedEntidades,
        creado_por: conector?.creado_por ?? userId,
      };
      let conectorId = conector?.id;
      if (conectorId) {
        const { error } = await supabase.from("conector_mel").update(payload).eq("id", conectorId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("conector_mel").insert(payload).select("id").single();
        if (error) throw error;
        conectorId = data.id;
      }
      // Sync vinculos atomically via RPC (delete + insert in one transaction)
      const vinculoRows = selectedEntidades.map((eid) => ({
        entidad_id: eid,
        indicador_resultado_id: vinculos[eid] ?? null,
      }));
      const { error: rpcErr } = await supabase.rpc("sync_conector_mel_vinculos", {
        _conector_id: conectorId!,
        _rows: vinculoRows as unknown as string,
      });
      if (rpcErr) throw rpcErr;
      return conectorId!;
    },
    onSuccess: (id) => {
      toast.success("Conector guardado");
      qc.invalidateQueries({ queryKey: ["conector-vinculos"] });
      onSaved(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const entidades = entidadesQ.data ?? [];
  const indResByEntidad = useMemo(() => {
    const map: Record<string, IndResRow[]> = {};
    for (const r of indResQ.data ?? []) {
      (map[r.entidad_id] ??= []).push(r);
    }
    return map;
  }, [indResQ.data]);

  const toggleEntidad = (id: string, checked: boolean) => {
    setSelectedEntidades((prev) => checked ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id));
    if (!checked) setVinculos((prev) => { const n = { ...prev }; delete n[id]; return n; });
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Nombre *">
              <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: I.I.1 Anual 2025 — Reporte SECO" />
            </Field>
            <Field label="Indicador de programa *">
              <Select value={indicadorCodigo} onValueChange={(v) => { setIndicadorCodigo(v); if (!conector) setSelectedEntidades([]); }}>
                <SelectTrigger><SelectValue placeholder="Selecciona un indicador…" /></SelectTrigger>
                <SelectContent className="max-h-[400px]">
                  {(catalogoQ.data ?? []).map((c) => (
                    <SelectItem key={c.codigo} value={c.codigo}>
                      <span className="font-mono mr-2">{c.codigo}</span>
                      <span className="text-muted-foreground">— {c.denominacion.slice(0, 60)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Descripción">
            <Textarea rows={2} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Para qué reporte sirve este conector…" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Tipo de período">
              <Select value={tipoPeriodo} onValueChange={(v) => setTipoPeriodo(v as TipoPeriodo)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="trimestral">Trimestral</SelectItem>
                  <SelectItem value="semestral">Semestral</SelectItem>
                  <SelectItem value="anual">Anual</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Año">
              <Select value={String(anio)} onValueChange={(v) => setAnio(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {YEAR_OPTIONS.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            {tipoPeriodo !== "anual" && (
              <Field label="Número de período">
                <Select value={String(numeroPeriodo ?? 1)} onValueChange={(v) => setNumeroPeriodo(Number(v))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(tipoPeriodo === "trimestral" ? [1, 2, 3, 4] : [1, 2]).map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {tipoPeriodo === "trimestral" ? `T${n}` : `S${n}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Entidades incluidas</h3>
            <span className="text-xs text-muted-foreground">{selectedEntidades.length} seleccionadas</span>
          </div>
          {entidadesQ.isLoading && <div className="text-sm text-muted-foreground">Cargando entidades…</div>}
          {!entidadesQ.isLoading && entidades.length === 0 && (
            <div className="text-sm text-muted-foreground">No hay entidades registradas.</div>
          )}
          <div className="space-y-2">
            {entidades.map((e) => {
              const checked = selectedEntidades.includes(e.id);
              const indRows = indResByEntidad[e.id] ?? [];
              return (
                <div key={e.id} className="border rounded-md p-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <Checkbox checked={checked} onCheckedChange={(v) => toggleEntidad(e.id, !!v)} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm">{e.nombre}</div>
                      <div className="text-xs text-muted-foreground">
                        Mec {e.mecanismo}{e.cadena_valor ? ` · ${e.cadena_valor}` : ""}{e.region ? ` · ${e.region}` : ""}
                      </div>
                    </div>
                  </label>
                  {checked && (
                    <div className="ml-7 mt-2">
                      <label className="text-xs font-medium text-muted-foreground">Indicador de proyecto vinculado (opcional)</label>
                      {indResQ.isLoading ? (
                        <div className="text-xs text-muted-foreground mt-1">Cargando…</div>
                      ) : indRows.length === 0 ? (
                        <div className="text-xs text-muted-foreground mt-1 italic">(Sin indicadores de proyecto cargados)</div>
                      ) : (
                        <Select
                          value={vinculos[e.id] ?? "__none__"}
                          onValueChange={(v) => setVinculos((prev) => ({ ...prev, [e.id]: v === "__none__" ? null : v }))}
                        >
                          <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">Sin vínculo aún</SelectItem>
                            {indRows.map((r) => (
                              <SelectItem key={r.id} value={r.id}>
                                <span className="font-mono mr-2">{r.codigo_indicador}</span>
                                — {r.descripcion.slice(0, 60)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          <Save className="h-4 w-4 mr-1" />
          {save.isPending ? "Guardando…" : "Guardar conector"}
        </Button>
      </div>
    </div>
  );
}

function Vista({ conector }: { conector: ConectorRow }) {
  const entidadIds = conector.filtro_entidades ?? [];

  const catQ = useQuery({
    queryKey: ["ipg-cat-one", conector.indicador_codigo],
    enabled: !!conector.indicador_codigo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo,denominacion,meta_programa,unidad_medida")
        .eq("codigo", conector.indicador_codigo!)
        .maybeSingle();
      if (error) throw error;
      return data as CatRow | null;
    },
  });

  const entidadesQ = useQuery({
    queryKey: ["entidades-by-ids", entidadIds.slice().sort().join(",")],
    enabled: entidadIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id,nombre,mecanismo,cadena_valor,region")
        .in("id", entidadIds);
      if (error) throw error;
      return (data ?? []) as EntidadRow[];
    },
  });

  const vinculosQ = useQuery({
    queryKey: ["conector-vinculos", conector.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conector_mel_vinculo")
        .select("*")
        .eq("conector_id", conector.id);
      if (error) throw error;
      return (data ?? []) as VinculoRow[];
    },
  });

  const indResIds = useMemo(
    () => (vinculosQ.data ?? []).map((v) => v.indicador_resultado_id).filter((x): x is string => !!x),
    [vinculosQ.data],
  );

  const indResQ = useQuery({
    queryKey: ["ind-res-by-ids", indResIds.slice().sort().join(",")],
    enabled: indResIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_resultado")
        .select("id,entidad_id,codigo_indicador,descripcion,meta,unidad_medida")
        .in("id", indResIds);
      if (error) throw error;
      return (data ?? []) as IndResRow[];
    },
  });

  const contribQ = useQuery({
    queryKey: ["contrib-for-conector", conector.id],
    enabled: !!conector.indicador_codigo && !!conector.filtro_anio && !!conector.filtro_tipo_periodo && entidadIds.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("contribucion_indicador_programa")
        .select("entidad_id,valor_numerico,descripcion_avance,estado")
        .eq("indicador_codigo", conector.indicador_codigo!)
        .eq("anio", conector.filtro_anio!)
        .eq("tipo_periodo", conector.filtro_tipo_periodo!)
        .in("entidad_id", entidadIds);
      if (conector.filtro_tipo_periodo !== "anual" && conector.filtro_numero_periodo != null) {
        q = q.eq("numero_periodo", conector.filtro_numero_periodo);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as ContribRow[];
    },
  });

  const avanceQ = useQuery({
    queryKey: ["avance-for-conector", conector.id, indResIds.slice().sort().join(",")],
    enabled: indResIds.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("avance_indicador")
        .select("indicador_id,avance_valor,acciones,estado,tipo_periodo,anio,numero_periodo")
        .in("indicador_id", indResIds)
        .eq("tipo_periodo", conector.filtro_tipo_periodo!)
        .eq("anio", conector.filtro_anio!);
      if (conector.filtro_tipo_periodo !== "anual" && conector.filtro_numero_periodo != null) {
        q = q.eq("numero_periodo", conector.filtro_numero_periodo);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as AvanceRow[];
    },
  });

  const loading = catQ.isLoading || entidadesQ.isLoading || vinculosQ.isLoading || contribQ.isLoading;
  const error = catQ.error || entidadesQ.error || vinculosQ.error || contribQ.error || avanceQ.error;

  const vinculoByEntidad = useMemo(() => {
    const m: Record<string, VinculoRow> = {};
    for (const v of vinculosQ.data ?? []) m[v.entidad_id] = v;
    return m;
  }, [vinculosQ.data]);

  const indResById = useMemo(() => {
    const m: Record<string, IndResRow> = {};
    for (const r of indResQ.data ?? []) m[r.id] = r;
    return m;
  }, [indResQ.data]);

  const contribByEntidad = useMemo(() => {
    const m: Record<string, ContribRow> = {};
    for (const c of contribQ.data ?? []) m[c.entidad_id] = c;
    return m;
  }, [contribQ.data]);

  const avanceByInd = useMemo(() => {
    const m: Record<string, AvanceRow> = {};
    for (const a of avanceQ.data ?? []) m[a.indicador_id] = a;
    return m;
  }, [avanceQ.data]);

  const entidades = entidadesQ.data ?? [];

  const total = useMemo(() => {
    return (contribQ.data ?? [])
      .filter((c) => ["enviado", "en_revision", "aprobado"].includes(c.estado))
      .reduce((acc, c) => acc + (c.valor_numerico ?? 0), 0);
  }, [contribQ.data]);

  const metaNum = useMemo(() => {
    const v = catQ.data?.meta_programa;
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }, [catQ.data]);

  const exportXlsx = () => {
    if (!catQ.data) return;
    const rows = entidades.map((e) => {
      const v = vinculoByEntidad[e.id];
      const ind = v?.indicador_resultado_id ? indResById[v.indicador_resultado_id] : null;
      const contrib = contribByEntidad[e.id];
      const avance = ind ? avanceByInd[ind.id] : null;
      const valor = contrib?.valor_numerico ?? null;
      const pct = metaNum && valor != null ? valor / metaNum : null;
      return {
        "Código indicador programa": catQ.data!.codigo,
        "Denominación indicador programa": catQ.data!.denominacion,
        "Entidad implementadora": e.nombre,
        "Mecanismo": e.mecanismo,
        "Indicador de proyecto vinculado": ind ? `${ind.codigo_indicador} — ${ind.descripcion}` : "—",
        "Meta proyecto": ind?.meta ?? "—",
        "Avance período - valor numérico": valor ?? "",
        "% Avance": pct != null ? pct : "",
        "Descripción del avance (programa)": contrib?.descripcion_avance ?? "",
        "Descripción avance proyecto": avance?.acciones ?? "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    // Bold headers
    const range = XLSX.utils.decode_range(ws["!ref"]!);
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const addr = XLSX.utils.encode_cell({ r: 0, c: C });
      const cell = ws[addr];
      if (cell) cell.s = { font: { bold: true } };
    }
    // Format % column (H) as percentage
    for (let R = 1; R <= range.e.r; ++R) {
      const addr = XLSX.utils.encode_cell({ r: R, c: 7 });
      if (ws[addr] && typeof ws[addr].v === "number") ws[addr].z = "0.0%";
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Consolidado");
    const fname = `Conector_${conector.nombre.replace(/[^a-zA-Z0-9_-]/g, "_")}_${periodoLabel(conector).replace(/\s+/g, "_")}_${hoyLima()}.xlsx`;
    XLSX.writeFile(demoWb(wb), fname);
  };

  if (loading) return <div className="text-sm text-muted-foreground">Cargando consolidado…</div>;
  if (error) return <div className="text-sm text-destructive">Error: {String((error as Error).message)}</div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h2 className="text-lg font-semibold">{conector.nombre}</h2>
              {conector.indicador_codigo && <Badge variant="outline" className="font-mono">{conector.indicador_codigo}</Badge>}
            </div>
            <div className="text-sm text-muted-foreground">{periodoLabel(conector)}</div>
            {catQ.data && (
              <div className="text-sm mt-1">
                <span className="font-medium">Meta programa:</span> {catQ.data.meta_programa ?? "—"}
                {catQ.data.unidad_medida && <span className="text-muted-foreground"> · {catQ.data.unidad_medida}</span>}
              </div>
            )}
          </div>
          <Button onClick={exportXlsx} size="sm">
            <Download className="h-4 w-4 mr-1" /> Exportar Excel
          </Button>
        </CardContent>
      </Card>

      {entidades.length === 0 ? (
        <Card><CardContent className="p-6 text-sm text-muted-foreground">No hay entidades en este conector.</CardContent></Card>
      ) : (
        <div className="overflow-x-auto border rounded-md">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase">
              <tr>
                <Th>Entidad</Th>
                <Th>Mec</Th>
                <Th>Indicador de proyecto</Th>
                <Th>Meta proy.</Th>
                <Th>Contribución programa</Th>
                <Th>Avance proyecto</Th>
                <Th>Desc. avance programa</Th>
                <Th>Desc. avance proyecto</Th>
                <Th>Estado</Th>
              </tr>
            </thead>
            <tbody>
              {entidades.map((e) => {
                const v = vinculoByEntidad[e.id];
                const ind = v?.indicador_resultado_id ? indResById[v.indicador_resultado_id] : null;
                const contrib = contribByEntidad[e.id];
                const avance = ind ? avanceByInd[ind.id] : null;
                return (
                  <tr key={e.id} className="border-t align-top">
                    <Td className="font-medium">{e.nombre}</Td>
                    <Td>{e.mecanismo}</Td>
                    <Td>
                      {ind ? (
                        <div>
                          <div className="font-mono text-xs">{ind.codigo_indicador}</div>
                          <div className="text-xs text-muted-foreground line-clamp-2">{ind.descripcion}</div>
                        </div>
                      ) : v ? "—" : <span className="italic text-muted-foreground">Sin indicadores cargados</span>}
                    </Td>
                    <Td>{ind?.meta ?? "—"}</Td>
                    <Td>{contrib?.valor_numerico != null ? contrib.valor_numerico : <span className="text-muted-foreground italic">Pendiente</span>}</Td>
                    <Td>{avance?.avance_valor != null ? avance.avance_valor : "—"}</Td>
                    <Td><ExpandText text={contrib?.descripcion_avance} /></Td>
                    <Td><ExpandText text={avance?.acciones} /></Td>
                    <Td>{contrib?.estado ? <Badge variant="outline" className="text-[10px]">{contrib.estado}</Badge> : "—"}</Td>
                  </tr>
                );
              })}
              <tr className="border-t bg-muted/30 font-semibold">
                <Td colSpan={4}>Total consolidado (enviado/aprobado)</Td>
                <Td>{total}</Td>
                <Td colSpan={4} />
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="text-xs text-muted-foreground flex items-center gap-1">
        <FileSpreadsheet className="h-3 w-3" /> Los valores se actualizan en tiempo real desde las contribuciones de cada entidad.
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}
function Th({ children }: { children: React.ReactNode }) {
  return <th className="px-3 py-2 text-left font-semibold">{children}</th>;
}
function Td({ children, className, colSpan }: { children?: React.ReactNode; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={cn("px-3 py-2", className)}>{children}</td>;
}
function ExpandText({ text }: { text: string | null | undefined }) {
  const [open, setOpen] = useState(false);
  if (!text) return <span className="text-muted-foreground">—</span>;
  return (
    <button onClick={() => setOpen((o) => !o)} className={cn("text-left text-xs", !open && "line-clamp-2")}>
      {text}
    </button>
  );
}