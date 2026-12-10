import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatFechaCorta } from "@/lib/fecha";
import {
  useAvancePrograma,
  SUBMITTED,
  reporteLabel,
  reporteClass,
  avanceKey,
  parseMeta,
  metaProgramadaLabel,
  type EstadoContrib,
} from "./use-avance-programa";

export type TipoPeriodo = "trimestral" | "semestral" | "anual";
export type CoordinadorRole = "regional" | "cadenas" | "global" | "mecA";

type Entidad = {
  id: string;
  nombre: string;
  mecanismo: "A" | "B" | null;
  region: string | null;
};
type CatRow = {
  codigo: string;
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  meta_numerica: number | null;
  frecuencia_tipo: TipoPeriodo;
};
type Asignacion = { indicador_codigo: string; entidad_id: string };

function tipoLabel(t: TipoPeriodo) {
  return t === "trimestral" ? "Trimestral" : t === "semestral" ? "Semestral" : "Anual";
}

function truncate(s: string | null, n = 80) {
  if (!s) return "—";
  const t = s.trim();
  if (!t) return "—";
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}


export function CoordinadorIndicadoresProgramaPanel({
  tipo_periodo,
  role,
}: {
  tipo_periodo: TipoPeriodo;
  role: CoordinadorRole;
}) {
  const { usuario } = useAuth();
  if (!usuario) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;

  const now = new Date();
  const [anio, setAnio] = useState<number>(now.getFullYear());
  const periodOptions = tipo_periodo === "trimestral" ? [1, 2, 3, 4] : tipo_periodo === "semestral" ? [1, 2] : [1];
  const [numeroPeriodo, setNumeroPeriodo] = useState<number>(periodOptions[0]);
  const numeroForDb = tipo_periodo === "anual" ? null : numeroPeriodo;

  const [openCard, setOpenCard] = useState<Record<string, boolean>>({});

  // S2 · L4 (4-nov-2026): el CORE ve sus entidades asignadas (core_entidad) por
  // la RLS de `entidades`; ya no se filtra por región. cadenas => mecanismo B.

  const { data: entidades = [], isLoading: loadingEnt, error: errorEnt } = useQuery({
    queryKey: ["coord-ipg-ent", role, usuario.id],
    enabled: true,
    queryFn: async () => {
      let q = supabase.from("entidades").select("id, nombre, mecanismo, region").order("nombre");
      if (role === "cadenas") q = q.eq("mecanismo", "B");
      else if (role === "mecA") q = q.eq("mecanismo", "A");
      // role === "global": sin filtro (asesora ve todas)
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Entidad[];
    },
  });

  const entIds = useMemo(() => entidades.map((e) => e.id), [entidades]);

  const { data: indicadores = [], isLoading: loadingCat } = useQuery({
    queryKey: ["coord-ipg-cat", tipo_periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, denominacion, unidad_medida, meta_programa, meta_numerica, frecuencia_tipo, ficha_activa")
        .eq("frecuencia_tipo", tipo_periodo)
        .eq("ficha_activa", true);
      if (error) throw error;
      return ((data ?? []) as CatRow[]).sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
  });

  const codigos = useMemo(() => indicadores.map((i) => i.codigo), [indicadores]);

  const { data: asignaciones = [] } = useQuery({
    queryKey: ["coord-ipg-asig", codigos, entIds],
    enabled: codigos.length > 0 && entIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_entidad_asignacion")
        .select("indicador_codigo, entidad_id")
        .in("indicador_codigo", codigos)
        .in("entidad_id", entIds)
        .eq("aplica", true);
      if (error) throw error;
      return (data ?? []) as Asignacion[];
    },
  });

  const { contribByKey } = useAvancePrograma({
    tipo_periodo,
    anio,
    numeroForDb,
    codigos,
    entidadIds: entIds,
  });

  const catByCodigo = useMemo(() => {
    const m = new Map<string, CatRow>();
    for (const c of indicadores) m.set(c.codigo, c);
    return m;
  }, [indicadores]);

  const asigByEntidad = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const a of asignaciones) {
      const arr = m.get(a.entidad_id) ?? [];
      arr.push(a.indicador_codigo);
      m.set(a.entidad_id, arr);
    }
    return m;
  }, [asignaciones]);

  type EntCard = {
    entidad: Entidad;
    codigos: string[];
    submitted: number;
    semaforo: "verde" | "amarillo" | "rojo";
  };

  const entCards: EntCard[] = useMemo(() => {
    const arr: EntCard[] = [];
    for (const e of entidades) {
      const cods = (asigByEntidad.get(e.id) ?? []).slice().sort();
      if (cods.length === 0) continue;
      const submitted = cods.filter((cod) => {
        const c = contribByKey.get(avanceKey(cod, e.id));
        return c && (SUBMITTED as readonly string[]).includes(c.estado);
      }).length;
      const semaforo: EntCard["semaforo"] = submitted === 0
        ? "rojo"
        : submitted === cods.length
          ? "verde"
          : "amarillo";
      arr.push({ entidad: e, codigos: cods, submitted, semaforo });
    }
    return arr;
  }, [entidades, asigByEntidad, contribByKey]);

  const alDia = entCards.filter((c) => c.semaforo === "verde").length;
  const totalEnt = entCards.length;
  const pendientes = entCards.reduce((acc, c) => {
    return acc + c.codigos.filter((cod) => {
      const ct = contribByKey.get(avanceKey(cod, c.entidad.id));
      return !ct || ct.estado === "borrador";
    }).length;
  }, 0);

  if (loadingEnt || loadingCat) return <div className="p-6 text-sm text-muted-foreground">Cargando…</div>;
  if (errorEnt) return <div className="p-6 text-sm text-destructive">Error al cargar entidades.</div>;

  const dotClass = (s: EntCard["semaforo"]) =>
    s === "verde" ? "bg-emerald-500" : s === "amarillo" ? "bg-amber-500" : "bg-red-500";

  return (
    <div className="p-6 space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Seguimiento · Indicadores de Programa · {tipoLabel(tipo_periodo)}</h1>
          <p className="text-sm text-muted-foreground">
            {role === "regional"
              ? "Entidades asignadas a tu coordinación, en solo lectura."
              : role === "cadenas"
                ? "Entidades del mecanismo B, en solo lectura."
                : role === "mecA"
                  ? "Entidades del mecanismo A, en solo lectura."
                  : "Todas las entidades del programa, en solo lectura."}
          </p>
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
          <span className="font-medium text-emerald-700">{alDia}</span>
          <span className="text-muted-foreground"> de {totalEnt} entidades al día</span>
        </div>
        <div className="rounded-lg border bg-card px-3 py-2 text-sm">
          <span className="font-medium text-amber-700">{pendientes}</span>
          <span className="text-muted-foreground"> indicadores pendientes de completar</span>
        </div>
      </div>

      {entCards.length === 0 ? (
        <div className="rounded-lg border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
          No hay entidades con indicadores asignados para este período.
        </div>
      ) : (
        <div className="space-y-2">
          {entCards.map((c) => {
            const open = openCard[c.entidad.id] ?? false;
            return (
              <Card key={c.entidad.id}>
                <CardHeader
                  className="cursor-pointer flex-row items-center justify-between gap-3 space-y-0 py-3"
                  onClick={() => setOpenCard((s) => ({ ...s, [c.entidad.id]: !open }))}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                    <span className={cn("inline-block h-2.5 w-2.5 rounded-full shrink-0", dotClass(c.semaforo))} />
                    <span className="font-medium truncate">{c.entidad.nombre}</span>
                    {c.entidad.mecanismo && (
                      <Badge variant="outline" className="text-[10px] shrink-0">Mec {c.entidad.mecanismo}</Badge>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {c.submitted}/{c.codigos.length} indicadores
                  </span>
                </CardHeader>
                {open && (
                  <CardContent className="pt-0">
                    <div className="rounded-md border overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-24">Código</TableHead>
                            <TableHead>Denominación</TableHead>
                              <TableHead className="w-24">Programado</TableHead>
                            <TableHead className="w-28">Valor reportado</TableHead>
                              <TableHead className="w-20">% avance</TableHead>
                            <TableHead>Descripción</TableHead>
                            <TableHead className="w-32">Reporte</TableHead>
                            <TableHead className="w-28">Fecha envío</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {c.codigos.map((cod) => {
                            const cat = catByCodigo.get(cod);
                            const ct = contribByKey.get(avanceKey(cod, c.entidad.id));
                            const estado: EstadoContrib | "pendiente" = ct?.estado ?? "pendiente";
                              // ZOOM-81: Programado = meta del catálogo (no existe meta por entidad). El % usa meta_numerica.
                              const metaNum = parseMeta(cat?.meta_numerica);
                              const valorNum = ct?.valor_numerico != null ? Number(ct.valor_numerico) : null;
                              const pctAvance = metaNum != null && metaNum > 0 && valorNum != null
                                ? (valorNum / metaNum) * 100 : null;
                            return (
                              <TableRow key={cod}>
                                <TableCell className="font-mono text-xs">{cod}</TableCell>
                                <TableCell className="text-sm">{cat?.denominacion ?? "—"}</TableCell>
                                  <TableCell className="text-sm font-mono text-xs">{metaProgramadaLabel(cat?.meta_numerica, cat?.unidad_medida)}</TableCell>
                                <TableCell className="text-sm">
                                  {ct?.valor_numerico != null ? Number(ct.valor_numerico).toLocaleString() : "—"}
                                </TableCell>
                                  <TableCell className="text-sm font-mono text-xs">
                                    {pctAvance != null ? `${pctAvance.toFixed(1)}%` : "—"}
                                  </TableCell>
                                <TableCell className="text-sm text-muted-foreground">{truncate(ct?.descripcion_avance ?? null)}</TableCell>
                                <TableCell>
                                  <Badge variant="outline" className={cn("text-[10px]", reporteClass(estado))}>
                                    {reporteLabel(estado)}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">{formatFechaCorta(ct?.fecha_envio ?? null)}</TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}