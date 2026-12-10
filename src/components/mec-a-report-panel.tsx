import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Info, ShieldCheck, ChevronDown, ChevronRight } from "lucide-react";
import { fetchMecAEntidades, fetchActividadesPorEntidad } from "@/lib/mec-a-shared";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { useAutosave, useDraftRestore, buildDraftKey } from "@/lib/use-autosave";
import { AutosaveIndicator } from "@/components/autosave-indicator";
import { DraftBanner } from "@/components/draft-banner";
import { colorAvance } from "@/lib/semaforo";

// QW-01: helper único de lib/semaforo. Sin presupuesto → gris, nunca rojo.
const semPctDot = (pct: number | null) => {
  const c = colorAvance(pct);
  return c === "verde" ? "bg-emerald-500" : c === "amarillo" ? "bg-amber-500" : c === "rojo" ? "bg-red-500" : "bg-muted-foreground/40";
};

export interface MecAReportPanelProps {
  titulo: string;
  descripcion: string;
  periodoOptions: string[];
  periodoDefault: string;
  /** "gestor" = 1er nivel; "asesora" = 2do nivel (requiere aprobado previo). */
  nivel: "gestor" | "asesora";
  componenteEstrategico?: boolean;
  /** Entidad preseleccionada al montar (p. ej. al venir del semáforo de iniciativas). */
  initialEntidadId?: string | null;
}

export function MecAReportPanel(props: MecAReportPanelProps) {
  const { titulo, descripcion, periodoOptions, periodoDefault, nivel, componenteEstrategico, initialEntidadId } = props;
  const [periodo, setPeriodo] = useState(periodoDefault);
  const [entidadId, setEntidadId] = useState<string | null>(initialEntidadId ?? null);
  const [estrategia, setEstrategia] = useState("");
  const qc = useQueryClient();
  const { usuario } = useAuth();

  const { data: entidades } = useQuery({ queryKey: ["meca-ents"], queryFn: fetchMecAEntidades });
  // Si la entidad inicial cambia (navegación posterior con otra entidad), la respetamos.
  useEffect(() => {
    if (initialEntidadId) setEntidadId(initialEntidadId);
  }, [initialEntidadId]);
  // ZOOM-07: sin entidad elegida NO se cae a la primera de la lista (mostraba
  // otra entidad al entrar a validar). Sin selección → estado vacío intencional.

  const { data: rows } = useQuery({
    queryKey: ["meca-report", entidadId, periodo],
    enabled: !!entidadId,
    queryFn: async () => {
      const { acts } = await fetchActividadesPorEntidad([entidadId!]);
      const actIds = acts.map((a) => a.id);
      let av: Array<{ id: string; actividad_id: string; plan_meta: number | null; ejec_meta: number | null; estado: string; nivel_aprobacion: number | null; descripcion_avance: string | null; dificultades: string | null; comentarios: string | null }> = [];
      if (actIds.length) {
        let q = supabase.from("avance_operativo")
          .select("id, actividad_id, plan_meta, ejec_meta, estado, nivel_aprobacion, descripcion_avance, dificultades, comentarios")
          .in("actividad_id", actIds)
          .eq("periodo", periodo);
        // Bandeja por nivel: 1er nivel solo ve 'enviado'; 2do nivel solo ve 'aprobado' con nivel_aprobacion=1.
        if (nivel === "gestor") q = q.eq("estado", "enviado");
        else q = q.eq("estado", "aprobado").eq("nivel_aprobacion", 1);
        const { data } = await q;
        av = (data ?? []) as typeof av;
      }
      return acts.map((a) => ({ ...a, avance: (av ?? []).find((x) => x.actividad_id === a.id) ?? null }));
    },
  });

  const aprobar = useMutation({
    mutationFn: async () => {
      const ids = (rows ?? []).map((r) => r.avance?.id).filter(Boolean) as string[];
      if (!ids.length) throw new Error("Sin registros para aprobar");
      const update = nivel === "gestor"
        ? { estado: "aprobado" as const, nivel_aprobacion: 1 }
        : { nivel_aprobacion: 2 };
      const { error } = await supabase.from("avance_operativo").update(update).in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Reporte aprobado"); qc.invalidateQueries({ queryKey: ["meca-report"] }); void autosave.clear(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const observar = useMutation({
    mutationFn: async (texto: string) => {
      const ids = (rows ?? []).map((r) => r.avance?.id).filter(Boolean) as string[];
      if (!ids.length) throw new Error("Sin registros");
      // Observar devuelve el reporte al inicio del flujo (nivel_aprobacion=0), editable por la entidad.
      const { error } = await supabase.from("avance_operativo")
        .update({ estado: "observado", nivel_aprobacion: 0, comentarios: texto })
        .in("id", ids);
      if (error) throw error;
      // 2do nivel: registrar la nota en observaciones_avance para que la entidad la vea y pueda responder.
      if (nivel === "asesora" && texto.trim() && usuario?.id) {
        const primera = (rows ?? []).find((r) => r.avance);
        if (primera) {
          const { error: eObs } = await supabase.from("observaciones_avance").insert({
            actividad_id: primera.id, periodo, texto: texto.trim(),
            autor_id: usuario.id, autor_nombre: usuario.nombre ?? usuario.email ?? "Asesora",
          });
          if (eObs) throw eObs;
        }
      }
    },
    onSuccess: () => { toast.success(nivel === "asesora" ? "Reporte devuelto a la entidad" : "Observación registrada"); qc.invalidateQueries({ queryKey: ["meca-report"] }); void autosave.clear(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const totalActs = rows?.length ?? 0;
  const conAvance = (rows ?? []).filter((r) => r.avance).length;
  // El filtro de la query ya garantiza que la asesora solo ve reportes aprobados por gestor.
  const puedeAprobar = conAvance > 0;
  const yaAprobadoPorGestor = nivel === "asesora" ? conAvance > 0 : true;

  const [obsText, setObsText] = useState("");
  const obsRef = useRef<HTMLTextAreaElement>(null);
  // "Observar y devolver" (2do nivel): si no hay nota, enfoca el campo en vez de quedar inerte.
  const handleObservarYDevolver = () => {
    if (!obsText.trim()) {
      obsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      obsRef.current?.focus();
      toast.info("Escribe una observación para devolver el reporte a la entidad.");
      return;
    }
    observar.mutate(obsText);
  };

  // Autoguardado local de la observación y el análisis estratégico
  const draftKey = usuario?.id && entidadId
    ? buildDraftKey([usuario.id, `meca/${nivel}`, entidadId, periodo])
    : null;
  const draftValue = { estrategia, obsText };
  const autosave = useAutosave(draftKey, draftValue);
  const restore = useDraftRestore<typeof draftValue>(draftKey);
  useEffect(() => {
    // limpiar campos al cambiar de período/entidad
    setEstrategia("");
    setObsText("");
  }, [periodo, entidadId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{titulo}</h1>
          <p className="text-sm text-muted-foreground">{descripcion}</p>
        </div>
        <div className="flex gap-2 items-center">
          <AutosaveIndicator status={autosave.status} lastSavedAt={autosave.lastSavedAt} />
          <div className="w-48">
            {/* ZOOM-06: si la entidad ya viene elegida del paso anterior, el selector queda fijado. */}
            {initialEntidadId ? (
              <div
                className="flex h-9 items-center truncate rounded-md border bg-muted/40 px-3 text-sm font-medium"
                title="Iniciativa fijada desde la pantalla anterior"
              >
                {(entidades ?? []).find((e) => e.id === entidadId)?.nombre ?? "Cargando…"}
              </div>
            ) : (
              <Select value={entidadId ?? ""} onValueChange={setEntidadId}>
                <SelectTrigger><SelectValue placeholder="Iniciativa" /></SelectTrigger>
                <SelectContent>{(entidades ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </div>
          <div className="w-36">
            <Select value={periodo} onValueChange={setPeriodo}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{periodoOptions.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <DraftBanner
        savedAt={restore.draft ? restore.savedAt : null}
        onRestore={() => {
          if (restore.draft) {
            setEstrategia(restore.draft.estrategia ?? "");
            setObsText(restore.draft.obsText ?? "");
          }
          void restore.discard();
        }}
        onDiscard={() => void restore.discard()}
      />

      {!entidadId && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Selecciona una iniciativa para ver su reporte.
          </CardContent>
        </Card>
      )}

      {entidadId && nivel === "asesora" && !yaAprobadoPorGestor && totalActs > 0 && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>El gestor todavía no da la no objeción a este reporte (1.er nivel). La validación estratégica se habilita después de esa primera revisión.</AlertDescription>
        </Alert>
      )}

      {entidadId && <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
            Actividades · {periodo} · {conAvance}/{totalActs} con avance
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Código</th>
                  <th className="py-2 px-2">Actividad</th>
                  <th className="py-2 px-2">Plan / Ejec</th>
                  <th className="py-2 px-2">% avance</th>
                  <th className="py-2 px-2">Descripción</th>
                  <th className="py-2 px-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {(rows ?? []).map((r) => {
                  const plan = Number(r.avance?.plan_meta ?? 0);
                  const ejec = Number(r.avance?.ejec_meta ?? 0);
                  const pct = plan > 0 ? Math.round((ejec / plan) * 100) : 0;
                  return (
                    <tr key={r.id} className="border-b last:border-0 align-top">
                      <td className="py-3 px-2"><Badge variant="outline">{r.codigo}</Badge></td>
                      <td className="py-3 px-2 font-medium max-w-xs">{r.descripcion}</td>
                      <td className="py-3 px-2 text-xs tabular-nums">{ejec} / {plan}</td>
                      <td className="py-3 px-2 w-32">
                        <div className="text-xs">{pct}%</div>
                        <Progress value={pct} className="h-1.5" />
                      </td>
                      <td className="py-3 px-2 text-xs text-muted-foreground max-w-sm">{r.avance?.descripcion_avance ?? "—"}</td>
                      <td className="py-3 px-2">
                        <Badge variant="outline" className="gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${
                            r.avance?.estado === "aprobado" ? "bg-emerald-500" :
                            r.avance?.estado === "enviado" ? "bg-amber-500" :
                            r.avance?.estado === "observado" ? "bg-red-500" : "bg-muted-foreground"
                          }`} />
                          {r.avance?.estado ?? "Sin reportar"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
                {!rows?.length && (
                  <tr><td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Sin actividades.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>}

      {entidadId && componenteEstrategico && nivel === "asesora" && (
        <Card>
          <CardHeader><CardTitle className="text-base">Análisis estratégico semestral</CardTitle></CardHeader>
          <CardContent>
            <Textarea value={estrategia} onChange={(e) => setEstrategia(e.target.value)} placeholder="Lecciones aprendidas, recomendaciones de política, ajustes propuestos…" className="min-h-32" />
            <p className="mt-2 text-xs text-muted-foreground">Este texto acompaña la validación de 2.º nivel y queda registrado en el historial.</p>
          </CardContent>
        </Card>
      )}

      {nivel === "asesora" && entidadId && (
        <FinancieraAsesora entidadId={entidadId} />
      )}

      {entidadId && <Card>
        <CardHeader><CardTitle className="text-base">Acción de validación · {nivel === "gestor" ? "1er nivel (Gestor)" : "2do nivel (Asesora)"}</CardTitle></CardHeader>
        <CardContent>
          <Textarea ref={obsRef} value={obsText} onChange={(e) => setObsText(e.target.value)} placeholder="Observación opcional…" />
        </CardContent>
      </Card>}

      {entidadId && <div className="sticky bottom-0 z-10 mt-2 border-t bg-background/95 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="flex flex-wrap items-center justify-end gap-3">
          {nivel === "asesora" && (
            <p className="mr-auto text-xs text-muted-foreground">Devuelve el reporte a la entidad para corrección.</p>
          )}
          <Button
            variant="outline"
            disabled={observar.isPending || (nivel === "gestor" && !obsText.trim())}
            onClick={nivel === "asesora" ? handleObservarYDevolver : () => observar.mutate(obsText)}
          >
            {nivel === "asesora" ? "Observar y devolver" : "Observar"}
          </Button>
          <Button disabled={!puedeAprobar || aprobar.isPending} onClick={() => aprobar.mutate()}>
            <ShieldCheck className="h-4 w-4" />Aprobar reporte
          </Button>
        </div>
      </div>}
    </div>
  );
}

type Fuente = "SECO" | "CM" | "CNM";
const FUENTES: Fuente[] = ["SECO", "CM", "CNM"];
type ConsolRow = {
  actividad: string | null;
  actividad_desc: string | null;
  fuente: Fuente | null;
  nivel: string | null;
  tipo_gasto_cat: string | null;
  ppto_planificado_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  semaforo: string | null;
};

function FinancieraAsesora({ entidadId }: { entidadId: string }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Lee la vista consolidada (trae nivel/fuente/tipo_gasto_cat). Filas:
  //   nivel='actividad' → subtotal por (actividad, fuente)  → fila resumida pivotada.
  //   nivel='detalle'   → por (actividad, fuente, tipo_gasto_cat) → desglose expandible.
  const { data: fin } = useQuery({
    queryKey: ["asesora-fin-consol", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase.from("v_avance_consolidado_91" as never)
        .select("*")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return (data ?? []) as unknown as ConsolRow[];
    },
  });

  // Fila resumida: una por actividad, pivotando la fuente a columnas (nivel='actividad').
  const actRows = (fin ?? []).filter((r) => r.nivel === "actividad");
  const resumenMap = new Map<string, { actividad: string; actividad_desc: string | null; ppto: Record<Fuente, number>; ejec: number }>();
  for (const r of actRows) {
    const cod = r.actividad ?? "";
    if (!cod) continue;
    if (!resumenMap.has(cod)) resumenMap.set(cod, { actividad: cod, actividad_desc: r.actividad_desc, ppto: { SECO: 0, CM: 0, CNM: 0 }, ejec: 0 });
    const g = resumenMap.get(cod)!;
    if (r.fuente) g.ppto[r.fuente] += Number(r.ppto_planificado_usd ?? 0);
    g.ejec += Number(r.ejecutado_usd ?? 0);
  }
  const resumen = [...resumenMap.values()].sort((a, b) => a.actividad.localeCompare(b.actividad, undefined, { numeric: true }));

  // Desglose expandible: nivel='detalle' agrupado por actividad → fuente → tipo de gasto.
  const detalle = (fin ?? []).filter((r) => r.nivel === "detalle");
  const detallePorActividad = (cod: string) =>
    FUENTES.map((f) => ({ fuente: f, filas: detalle.filter((r) => (r.actividad ?? "") === cod && r.fuente === f) })).filter((grp) => grp.filas.length > 0);

  const money2 = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pptoCell = (n: number) => (n ? money2(n) : "—");
  const dotClass = (s: string | null) => (s === "verde" ? "bg-emerald-500" : s === "amarillo" ? "bg-amber-500" : s === "rojo" ? "bg-red-500" : "bg-muted-foreground");

  // Totales del encabezado: desde los subtotales por actividad (no se suman todos los niveles).
  const totalPpto = resumen.reduce((s, a) => s + a.ppto.SECO + a.ppto.CM + a.ppto.CNM, 0);
  const totalEjec = resumen.reduce((s, a) => s + a.ejec, 0);
  const pct = totalPpto > 0 ? Math.round((totalEjec / totalPpto) * 100) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Validación financiera · 2do nivel</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div>
            <div className="text-xs text-muted-foreground">Presupuesto USD</div>
            <div className="font-medium tabular-nums">USD {totalPpto.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Ejecución acumulada USD</div>
            <div className="font-medium tabular-nums">USD {totalEjec.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">% ejecución</div>
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${semPctDot(totalPpto > 0 ? pct : null)}`} />
              <span className="font-medium tabular-nums">{pct}%</span>
            </div>
            <Progress value={pct} className="h-1.5 mt-1" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 px-2 w-8"></th>
                <th className="py-2 px-2">Actividad</th>
                <th className="py-2 px-2 text-right">Ppto SECO</th>
                <th className="py-2 px-2 text-right">Ppto CM</th>
                <th className="py-2 px-2 text-right">Ppto CNM</th>
                <th className="py-2 px-2 text-right">Ppto total</th>
              </tr>
            </thead>
            <tbody>
              {resumen.map((a) => {
                const total = a.ppto.SECO + a.ppto.CM + a.ppto.CNM;
                const isOpen = !!expanded[a.actividad];
                const grupos = detallePorActividad(a.actividad);
                return (
                  <Fragment key={a.actividad}>
                    <tr className="border-b last:border-0 cursor-pointer hover:bg-muted/40" onClick={() => setExpanded((p) => ({ ...p, [a.actividad]: !p[a.actividad] }))}>
                      <td className="py-2 px-2 text-muted-foreground">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                      <td className="py-2 px-2">
                        <span className="font-mono text-xs mr-2">{a.actividad}</span>
                        <span className="text-xs text-muted-foreground">{a.actividad_desc ?? ""}</span>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{pptoCell(a.ppto.SECO)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{pptoCell(a.ppto.CM)}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{pptoCell(a.ppto.CNM)}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-medium">{pptoCell(total)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-muted/20">
                        <td></td>
                        <td colSpan={5} className="py-3 px-2">
                          {grupos.length === 0 && <div className="text-xs text-muted-foreground">Sin desglose por tipo de gasto.</div>}
                          <div className="space-y-3">
                            {grupos.map((grp) => (
                              <div key={grp.fuente}>
                                <div className="text-xs font-semibold mb-1">{grp.fuente}</div>
                                <table className="w-full text-xs">
                                  <thead>
                                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                                      <th className="py-1 px-2">Tipo de gasto</th>
                                      <th className="py-1 px-2 text-right">Ppto USD</th>
                                      <th className="py-1 px-2 text-right">Ejec. USD</th>
                                      <th className="py-1 px-2 text-right">Comprom. USD</th>
                                      <th className="py-1 px-2 text-right">Saldo USD</th>
                                      <th className="py-1 px-2">% ejec.</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {grp.filas.map((r, i) => (
                                      <tr key={i} className="border-t">
                                        <td className="py-1 px-2">{r.tipo_gasto_cat ?? "—"}</td>
                                        <td className="py-1 px-2 text-right tabular-nums">{money2(Number(r.ppto_planificado_usd ?? 0))}</td>
                                        <td className="py-1 px-2 text-right tabular-nums">{money2(Number(r.ejecutado_usd ?? 0))}</td>
                                        <td className="py-1 px-2 text-right tabular-nums">{money2(Number(r.comprometido_usd ?? 0))}</td>
                                        <td className="py-1 px-2 text-right tabular-nums">{money2(Number(r.saldo_usd ?? 0))}</td>
                                        <td className="py-1 px-2">
                                          <Badge variant="outline" className="gap-1.5">
                                            <span className={`h-2 w-2 rounded-full ${dotClass(r.semaforo)}`} />
                                            {r.pct_ejecucion ?? 0}%
                                          </Badge>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!resumen.length && <tr><td colSpan={6} className="py-6 text-center text-xs text-muted-foreground">Sin recursos presupuestales registrados.</td></tr>}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}