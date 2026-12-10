import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { parseMeta, metaProgramadaLabel, logroIndicador, logroLabel, logroDotClass, type LogroIndicador } from "./use-avance-programa";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type TipoPeriodo = "trimestral" | "semestral" | "anual";

type CatRow = {
  codigo: string;
  nivel: "impacto" | "resultado" | "producto";
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  meta_numerica: number | null;
  vinculo_seco: string | null;
  frecuencia_tipo: TipoPeriodo;
};
type Asignacion = { indicador_codigo: string; entidad_id: string };
type Contrib = {
  indicador_codigo: string;
  entidad_id: string;
  valor_numerico: number | null;
  estado: "borrador" | "enviado" | "en_revision" | "observado" | "aprobado";
};
type Consol = {
  indicador_codigo: string;
  valor_consolidado: number | null;
  analisis_cualitativo: string | null;
  validado_mel: boolean;
  visible_seco: boolean;
};
type ExtRow = {
  indicador_codigo: string;
  valor: number | null;
  fuente_externa: string | null;
  descripcion_cualitativa: string | null;
  region: string | null;
};

const SUBMITTED = ["enviado", "en_revision", "aprobado"] as const;

function tipoLabel(t: TipoPeriodo) {
  return t === "trimestral" ? "Trimestral" : t === "semestral" ? "Semestral" : "Anual";
}

export function DireccionIndicadoresProgramaPanel({ tipo_periodo }: { tipo_periodo: TipoPeriodo }) {
  const { usuario } = useAuth();
  if (!usuario) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;

  const now = new Date();
  const [anio, setAnio] = useState<number>(now.getFullYear());
  const periodOptions = tipo_periodo === "trimestral" ? [1, 2, 3, 4] : tipo_periodo === "semestral" ? [1, 2] : [1];
  const [numeroPeriodo, setNumeroPeriodo] = useState<number>(periodOptions[0]);
  const numeroForDb = tipo_periodo === "anual" ? null : numeroPeriodo;

  const [openCard, setOpenCard] = useState<Record<string, boolean>>({});

  const { data: indicadores = [], isLoading, error } = useQuery({
    queryKey: ["dg-ipg-cat", tipo_periodo],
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
    queryKey: ["dg-ipg-asig", codigos],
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

  const { data: contribs = [] } = useQuery({
    queryKey: ["dg-ipg-contribs", tipo_periodo, anio, numeroForDb, codigos],
    enabled: codigos.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("contribucion_indicador_programa")
        .select("indicador_codigo, entidad_id, valor_numerico, estado")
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
    queryKey: ["dg-ipg-consol", tipo_periodo, anio, numeroForDb, codigos],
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

  const { data: externos = [] } = useQuery({
    queryKey: ["dg-ipg-ext", anio],
    enabled: tipo_periodo === "anual",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_externo_mel")
        .select("indicador_codigo,valor,fuente_externa,descripcion_cualitativa,region")
        .eq("anio", anio);
      if (error) throw error;
      return (data ?? []) as ExtRow[];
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

  type Row = {
    ind: CatRow;
    submitted: number;
    assigned: number;
    consol: number | null;
    metaNum: number | null;
    avancePct: number | null;
    validado: boolean;
    analisis: string | null;
    visibleSeco: boolean;
    logro: LogroIndicador;
  };

  const rows: Row[] = useMemo(() => {
    return indicadores.map((ind) => {
      const asg = asigByCodigo.get(ind.codigo) ?? [];
      const submitted = asg.filter((eid) => {
        const c = contribByKey.get(`${ind.codigo}::${eid}`);
        return c && (SUBMITTED as readonly string[]).includes(c.estado);
      }).length;
      const c = consolByCodigo.get(ind.codigo);
      const consol = c?.valor_consolidado != null ? Number(c.valor_consolidado) : null;
      const metaNum = parseMeta(ind.meta_numerica);
      const avancePct = consol != null && metaNum != null ? Math.min(100, (consol / metaNum) * 100) : null;
      const logro = logroIndicador(consol, metaNum);
      return {
        ind,
        submitted,
        assigned: asg.length,
        consol,
        metaNum,
        avancePct,
        validado: c?.validado_mel ?? false,
        analisis: c?.analisis_cualitativo ?? null,
        visibleSeco: c?.visible_seco ?? false,
        logro,
      };
    });
  }, [indicadores, asigByCodigo, contribByKey, consolByCodigo]);

  const indCompletos = rows.filter((r) => r.assigned > 0 && r.submitted === r.assigned).length;
  const indPendientes = rows.length - indCompletos;
  const indAlcanzados = rows.filter((r) => r.logro === "alcanzado").length;
  const indConDato = rows.filter((r) => r.logro !== "sin_dato").length;
  const avgPct = (() => {
    const vals = rows.map((r) => r.avancePct).filter((v): v is number => v != null);
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  })();

  if (isLoading) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;
  if (error) return <div className="p-6 text-sm text-destructive">Error al cargar indicadores.</div>;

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
          <p className="text-sm text-muted-foreground">Vista ejecutiva en solo lectura.</p>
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
          <span className="font-medium text-emerald-700">{indAlcanzados}</span>
          <span className="text-muted-foreground"> de {indConDato} con dato alcanzaron la meta</span>
        </div>
        <div className="rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="font-medium text-emerald-700">{indCompletos}</span>
          <span className="text-muted-foreground"> de {rows.length} indicadores completos</span>
        </div>
        <div className="rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="font-medium text-amber-700">{indPendientes}</span>
          <span className="text-muted-foreground"> pendientes</span>
        </div>
        <div className="rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="font-medium">{avgPct != null ? `${avgPct.toFixed(1)}%` : "—"}</span>
          <span className="text-muted-foreground"> avance promedio del período</span>
        </div>
      </div>

      <div className="rounded-lg border bg-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead className="w-24">Código</TableHead>
              <TableHead>Denominación</TableHead>
              <TableHead className="w-24">Meta</TableHead>
              <TableHead className="w-28">Consolidado</TableHead>
              <TableHead className="w-24">% Avance</TableHead>
              <TableHead className="w-24">Entidades</TableHead>
              <TableHead className="w-16 text-center">MEL</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.ind.codigo}>
                <TableCell><span title={logroLabel(r.logro)} className={cn("inline-block h-2.5 w-2.5 rounded-full", logroDotClass(r.logro))} /></TableCell>
                <TableCell className="font-mono text-xs">
                  <div className="flex flex-col gap-1">
                    <span>{r.ind.codigo}</span>
                    {r.ind.vinculo_seco && <Badge variant="secondary" className="text-[10px] w-fit">SECO</Badge>}
                  </div>
                </TableCell>
                <TableCell className="text-sm">{r.ind.denominacion}</TableCell>
                <TableCell className="text-sm">{metaProgramadaLabel(r.ind.meta_numerica, r.ind.unidad_medida)}</TableCell>
                <TableCell className="text-sm">{r.consol != null ? r.consol.toLocaleString() : "—"}</TableCell>
                <TableCell className="text-sm">{r.avancePct != null ? `${r.avancePct.toFixed(1)}%` : "—"}</TableCell>
                <TableCell className="text-sm">{r.submitted}/{r.assigned}</TableCell>
                <TableCell className="text-center">
                  {r.validado ? <CheckCircle2 className="h-4 w-4 text-emerald-600 inline" /> : <span className="text-muted-foreground text-xs">—</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" /> Alcanzado (consolidado ≥ meta)</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" /> En retraso (consolidado &lt; meta)</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full bg-muted-foreground/40" /> Sin dato (sin consolidado o meta no numérica)</span>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Análisis MEL por indicador</h2>
        {rows.map((r) => {
          const open = openCard[r.ind.codigo] ?? false;
          return (
            <Card key={r.ind.codigo}>
              <CardHeader
                className="cursor-pointer flex-row items-center justify-between gap-3 space-y-0 py-3"
                onClick={() => setOpenCard((s) => ({ ...s, [r.ind.codigo]: !open }))}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                  <span className="font-mono text-xs">{r.ind.codigo}</span>
                  <span className="text-sm truncate">{r.ind.denominacion}</span>
                </div>
                {r.validado && <Badge variant="secondary" className="text-[10px] shrink-0">Validado MEL</Badge>}
              </CardHeader>
              {open && (
                <CardContent className="pt-0">
                  {r.analisis && r.analisis.trim() ? (
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-muted-foreground">Análisis MEL</div>
                      <p className="text-sm whitespace-pre-wrap">{r.analisis}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground italic">Sin análisis MEL aún.</p>
                  )}
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>

      {tipo_periodo === "anual" && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Indicadores externos (medidos por MEL · {anio})
          </h2>
          <Card>
            <CardContent className="pt-4">
              {externos.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">
                  Sin valores externos cargados para {anio}. MEL los captura desde Indicadores de Programa → Externos.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-24">Código</TableHead>
                        <TableHead className="w-28 text-right">Valor</TableHead>
                        <TableHead className="w-32">Región</TableHead>
                        <TableHead>Fuente externa</TableHead>
                        <TableHead>Descripción</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {externos.map((e, i) => (
                        <TableRow key={`${e.indicador_codigo}-${i}`}>
                          <TableCell className="font-mono text-xs">{e.indicador_codigo}</TableCell>
                          <TableCell className="text-right text-sm">{e.valor != null ? Number(e.valor).toLocaleString() : "—"}</TableCell>
                          <TableCell className="text-xs">{e.region ?? "Nacional"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{e.fuente_externa ?? "—"}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{e.descripcion_cualitativa ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}