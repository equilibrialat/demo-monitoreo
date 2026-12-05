import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Info, ShieldCheck } from "lucide-react";
import { fetchActividadesPorEntidad } from "@/lib/mec-a-shared";
import { fetchMecBEntidades } from "@/lib/mec-b-shared";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { useAutosave, useDraftRestore, buildDraftKey } from "@/lib/use-autosave";
import { AutosaveIndicator } from "@/components/autosave-indicator";
import { DraftBanner } from "@/components/draft-banner";

export interface MecBReportPanelProps {
  titulo: string;
  descripcion: string;
  periodoOptions: string[];
  periodoDefault: string;
  /** "gestor" = 1er nivel; "asesora" = 2do nivel. */
  nivel: "gestor" | "asesora";
  /** Si se pasa, filtra entidades a esta región. */
  regionFilter?: string | null;
  componenteEstrategico?: boolean;
  /** Entidad preseleccionada al montar (p. ej. al venir de una bandeja o semáforo). */
  initialEntidadId?: string | null;
}

export function MecBReportPanel(props: MecBReportPanelProps) {
  const { titulo, descripcion, periodoOptions, periodoDefault, nivel, regionFilter, componenteEstrategico, initialEntidadId } = props;
  const [periodo, setPeriodo] = useState(periodoDefault);
  const [entidadId, setEntidadId] = useState<string | null>(initialEntidadId ?? null);
  const [estrategia, setEstrategia] = useState("");
  const qc = useQueryClient();
  const { usuario } = useAuth();

  const { data: entidades } = useQuery({
    queryKey: ["mecb-ents", regionFilter ?? "all"],
    queryFn: () => fetchMecBEntidades(regionFilter ?? null),
  });
  // Si la entidad inicial cambia (navegación posterior con otra entidad), la respetamos.
  useEffect(() => {
    if (initialEntidadId) setEntidadId(initialEntidadId);
  }, [initialEntidadId]);
  // ZOOM-07: sin entidad elegida NO se cae a la primera de la lista.
  // Sin selección → estado vacío intencional.

  const { data: rows } = useQuery({
    queryKey: ["mecb-report", entidadId, periodo, nivel],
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
    onSuccess: () => { toast.success("Reporte aprobado"); qc.invalidateQueries({ queryKey: ["mecb-report"] }); void autosave.clear(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const observar = useMutation({
    mutationFn: async (texto: string) => {
      const ids = (rows ?? []).map((r) => r.avance?.id).filter(Boolean) as string[];
      if (!ids.length) throw new Error("Sin registros");
      const { error } = await supabase.from("avance_operativo")
        .update({ estado: "observado", nivel_aprobacion: 0, comentarios: texto })
        .in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Observación registrada"); qc.invalidateQueries({ queryKey: ["mecb-report"] }); void autosave.clear(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const totalActs = rows?.length ?? 0;
  const conAvance = (rows ?? []).filter((r) => r.avance).length;
  const puedeAprobar = conAvance > 0;
  const yaAprobadoPrevio = nivel === "asesora" ? conAvance > 0 : true;

  const [obsText, setObsText] = useState("");

  const draftKey = usuario?.id && entidadId
    ? buildDraftKey([usuario.id, `mecb/${nivel}`, entidadId, periodo])
    : null;
  const draftValue = { estrategia, obsText };
  const autosave = useAutosave(draftKey, draftValue);
  const restore = useDraftRestore<typeof draftValue>(draftKey);
  useEffect(() => {
    setEstrategia("");
    setObsText("");
  }, [periodo, entidadId]);

  const nivel1Label = "1er nivel";
  const nivel2Label = "2do nivel";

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
                title="Entidad fijada desde la pantalla anterior"
              >
                {(entidades ?? []).find((e) => e.id === entidadId)?.nombre ?? "Cargando…"}
              </div>
            ) : (
              <Select value={entidadId ?? ""} onValueChange={setEntidadId}>
                <SelectTrigger><SelectValue placeholder="Proyecto" /></SelectTrigger>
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
            Selecciona una entidad para ver su reporte.
          </CardContent>
        </Card>
      )}

      {entidadId && nivel === "asesora" && !yaAprobadoPrevio && totalActs > 0 && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>Este reporte aún no ha sido aprobado en el {nivel1Label}. La validación de {nivel2Label} solo se habilita tras la primera aprobación.</AlertDescription>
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
          <CardHeader><CardTitle className="text-base">Análisis estratégico</CardTitle></CardHeader>
          <CardContent>
            <Textarea value={estrategia} onChange={(e) => setEstrategia(e.target.value)} placeholder="Lecciones aprendidas, recomendaciones, ajustes propuestos…" className="min-h-32" />
            <p className="mt-2 text-xs text-muted-foreground">Este texto acompaña la validación de {nivel2Label} y queda registrado en el historial.</p>
          </CardContent>
        </Card>
      )}

      {entidadId && <Card>
        <CardHeader><CardTitle className="text-base">Acción de validación · {nivel === "gestor" ? nivel1Label : nivel2Label}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Textarea value={obsText} onChange={(e) => setObsText(e.target.value)} placeholder="Observación opcional…" />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" disabled={observar.isPending || !obsText.trim()} onClick={() => observar.mutate(obsText)}>Observar</Button>
            <Button disabled={!puedeAprobar || aprobar.isPending} onClick={() => aprobar.mutate()}>
              <ShieldCheck className="h-4 w-4" />Aprobar reporte
            </Button>
          </div>
        </CardContent>
      </Card>}
    </div>
  );
}