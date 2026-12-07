import { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Save, CloudDownload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatFechaHora } from "@/lib/fecha";

type Nivel = "impacto" | "resultado" | "producto";
const NIVEL_ORDER: Nivel[] = ["impacto", "resultado", "producto"];
const NIVEL_LABEL: Record<Nivel, string> = {
  impacto: "Impacto",
  resultado: "Resultado",
  producto: "Producto",
};

type CatRow = {
  codigo: string;
  nivel: Nivel;
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  vinculo_seco: string | null;
};
type Asig = { indicador_codigo: string };
type ExtRow = {
  id: string;
  indicador_codigo: string;
  anio: number;
  valor: number | null;
  fuente_externa: string | null;
  descripcion_cualitativa: string | null;
  region: string | null;
  registrado_por: string | null;
  updated_at: string;
};
type Linea_base = { indicador_codigo: string; linea_base: string | null };

const HARDCODED_EXTERNOS = new Set([
  "I.I.3", "I.I.4", "R3.I1", "R3.I2", "R3.P1.I1", "R3.P2.I1", "R3.P3.I1",
]);

export function MelExternosPanel() {
  const { usuario } = useAuth();
  if (!usuario) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;
  return <Panel userId={usuario.id} />;
}

function Panel({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const now = new Date();
  const yearOptions = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];
  const [anio, setAnio] = useState<number>(now.getFullYear());

  const cat = useQuery({
    queryKey: ["ipg-cat-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo,nivel,denominacion,unidad_medida,meta_programa,vinculo_seco")
        .eq("ficha_activa", true);
      if (error) throw error;
      return (data ?? []) as CatRow[];
    },
  });

  const asig = useQuery({
    queryKey: ["ipg-asig-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_entidad_asignacion")
        .select("indicador_codigo");
      if (error) throw error;
      return (data ?? []) as Asig[];
    },
  });

  const ext = useQuery({
    queryKey: ["ipg-externo", anio],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_externo_mel")
        .select("id,indicador_codigo,anio,valor,fuente_externa,descripcion_cualitativa,region,registrado_por,updated_at")
        .eq("anio", anio);
      if (error) throw error;
      return (data ?? []) as ExtRow[];
    },
  });

  const extHist = useQuery({
    queryKey: ["ipg-externo-hist"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_externo_mel")
        .select("id,indicador_codigo,anio,valor,fuente_externa,region,registrado_por,updated_at")
        .order("anio", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ExtRow[];
    },
  });

  const userIds = useMemo(() => {
    const s = new Set<string>();
    (ext.data ?? []).forEach((r) => r.registrado_por && s.add(r.registrado_por));
    (extHist.data ?? []).forEach((r) => r.registrado_por && s.add(r.registrado_por));
    return Array.from(s);
  }, [ext.data, extHist.data]);

  const users = useQuery({
    queryKey: ["ipg-externo-users", userIds.sort().join(",")],
    enabled: userIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("usuarios")
        .select("id,nombre,email")
        .in("id", userIds);
      if (error) throw error;
      return data ?? [];
    },
  });
  const userName = (id: string | null) => {
    if (!id) return "—";
    const u = users.data?.find((x) => x.id === id);
    return u?.nombre ?? u?.email ?? id.slice(0, 8);
  };

  const externalCodes = useMemo(() => {
    const assigned = new Set((asig.data ?? []).map((a) => a.indicador_codigo));
    return new Set(
      (cat.data ?? [])
        .map((c) => c.codigo)
        .filter((c) => HARDCODED_EXTERNOS.has(c) || !assigned.has(c)),
    );
  }, [cat.data, asig.data]);

  const rows = useMemo(() => {
    return (cat.data ?? [])
      .filter((c) => externalCodes.has(c.codigo))
      .sort((a, b) => {
        const na = NIVEL_ORDER.indexOf(a.nivel);
        const nb = NIVEL_ORDER.indexOf(b.nivel);
        if (na !== nb) return na - nb;
        return a.codigo.localeCompare(b.codigo);
      });
  }, [cat.data, externalCodes]);

  const loading = cat.isLoading || asig.isLoading || ext.isLoading;
  const error = cat.error || asig.error || ext.error;

  return (
    <div className="p-6 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <CloudDownload className="h-6 w-6" />
            Indicadores Externos · Ingreso MEL
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Indicadores del Marco Lógico cuya fuente es externa al programa. Solo MEL puede registrar estos valores.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Año</span>
          <Select value={String(anio)} onValueChange={(v) => setAnio(Number(v))}>
            <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </header>

      {loading && <div className="text-sm text-muted-foreground">Cargando indicadores…</div>}
      {error && <div className="text-sm text-destructive">Error: {String((error as Error).message)}</div>}
      {!loading && !error && rows.length === 0 && (
        <Card><CardContent className="p-6 text-sm text-muted-foreground">
          No hay indicadores externos configurados aún. Contacte al administrador.
        </CardContent></Card>
      )}

      <div className="space-y-3">
        {rows.map((c) => {
          const current = (ext.data ?? []).find((r) => r.indicador_codigo === c.codigo) ?? null;
          const history = (extHist.data ?? [])
            .filter((r) => r.indicador_codigo === c.codigo && r.anio !== anio)
            .slice(0, 3);
          return (
            <IndicadorCard
              key={c.codigo}
              cat={c}
              anio={anio}
              current={current}
              history={history}
              userName={userName}
              onSaved={() => {
                qc.invalidateQueries({ queryKey: ["ipg-externo", anio] });
                qc.invalidateQueries({ queryKey: ["ipg-externo-hist"] });
              }}
              userId={userId}
            />
          );
        })}
      </div>
    </div>
  );
}

function IndicadorCard({
  cat, anio, current, history, userName, onSaved, userId,
}: {
  cat: CatRow;
  anio: number;
  current: ExtRow | null;
  history: ExtRow[];
  userName: (id: string | null) => string;
  onSaved: () => void;
  userId: string;
}) {
  const [open, setOpen] = useState(false);
  const [valor, setValor] = useState<string>("");
  const [fuente, setFuente] = useState<string>("");
  const [descripcion, setDescripcion] = useState<string>("");
  const [region, setRegion] = useState<string>("");

  useEffect(() => {
    setValor(current?.valor != null ? String(current.valor) : "");
    setFuente(current?.fuente_externa ?? "");
    setDescripcion(current?.descripcion_cualitativa ?? "");
    setRegion(current?.region ?? "");
  }, [current?.id, anio]);

  const save = useMutation({
    mutationFn: async () => {
      const valorNum = valor.trim() === "" ? null : Number(valor);
      if (valor.trim() !== "" && Number.isNaN(valorNum)) {
        throw new Error("Valor no es un número válido");
      }
      const payload = {
        indicador_codigo: cat.codigo,
        anio,
        valor: valorNum,
        fuente_externa: fuente.trim() || null,
        descripcion_cualitativa: descripcion.trim() || null,
        region: region.trim() || null,
        registrado_por: userId,
      };
      // Unique key includes region (nullable). Upsert by composite key; if a row already
      // exists for this (codigo, anio, region) we update, otherwise insert.
      const existingQ = supabase
        .from("indicador_externo_mel")
        .select("id")
        .eq("indicador_codigo", cat.codigo)
        .eq("anio", anio);
      const existing = region.trim()
        ? await existingQ.eq("region", region.trim()).maybeSingle()
        : await existingQ.is("region", null).maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data?.id) {
        const { error } = await supabase
          .from("indicador_externo_mel")
          .update(payload)
          .eq("id", existing.data.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("indicador_externo_mel").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Indicador externo guardado");
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const registrado = current?.valor != null;

  return (
    <Card>
      <CardHeader
        className="cursor-pointer flex flex-row items-start gap-3 py-3"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <ChevronDown className="h-4 w-4 mt-1 shrink-0" /> : <ChevronRight className="h-4 w-4 mt-1 shrink-0" />}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold">{cat.codigo}</span>
            <Badge variant="outline">{NIVEL_LABEL[cat.nivel]}</Badge>
            <span
              className={cn(
                "text-xs px-2 py-0.5 rounded-md",
                registrado ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground",
              )}
            >
              {registrado ? "Registrado" : "Sin dato"}
            </span>
          </div>
          <div className="text-sm text-muted-foreground mt-1 line-clamp-2">{cat.denominacion}</div>
        </div>
      </CardHeader>

      {open && (
        <CardContent className="space-y-5">
          <section className="grid sm:grid-cols-2 gap-3 text-sm">
            <Meta label="Unidad de medida" value={cat.unidad_medida ?? "—"} />
            <Meta label="Fuente externa (catálogo)" value={cat.vinculo_seco ?? "Sin definir en catálogo"} />
            <Meta label="Meta programa" value={cat.meta_programa ?? "—"} />
            <Meta label="Línea base" value="—" />
          </section>

          <section className="space-y-3 border-t pt-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Valor</label>
                <Input
                  type="number"
                  step="any"
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Región (opcional)</label>
                <Input
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="Ej: Región Norte, Región Oriente..."
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Fuente externa</label>
                <Input
                  value={fuente}
                  onChange={(e) => setFuente(e.target.value)}
                  placeholder="Ej: Reporte anual 2025, Encuesta de línea de base..."
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Descripción cualitativa</label>
                <Textarea
                  rows={4}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Describa el contexto del dato, metodología de medición, limitaciones..."
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <div className="text-xs text-muted-foreground">
                {current
                  ? <>Última actualización: {formatFechaHora(current.updated_at)} · por {userName(current.registrado_por)}</>
                  : "Sin registros para este año."}
              </div>
              <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
                <Save className="h-4 w-4 mr-1" />
                {save.isPending ? "Guardando…" : "Guardar"}
              </Button>
            </div>
          </section>

          <section className="border-t pt-4">
            <div className="text-xs font-medium text-muted-foreground mb-2">Historial (últimos 3 años)</div>
            {history.length === 0 ? (
              <div className="text-sm text-muted-foreground">Sin registros anteriores.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="text-left py-1 pr-2">Año</th>
                      <th className="text-left py-1 pr-2">Valor</th>
                      <th className="text-left py-1 pr-2">Fuente</th>
                      <th className="text-left py-1 pr-2">Región</th>
                      <th className="text-left py-1 pr-2">Registrado por</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id} className="border-b last:border-0">
                        <td className="py-1 pr-2">{h.anio}</td>
                        <td className="py-1 pr-2">{h.valor ?? "—"}</td>
                        <td className="py-1 pr-2">{h.fuente_externa ?? "—"}</td>
                        <td className="py-1 pr-2">{h.region ?? "—"}</td>
                        <td className="py-1 pr-2">{userName(h.registrado_por)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </CardContent>
      )}
    </Card>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="text-sm">{value}</div>
    </div>
  );
}