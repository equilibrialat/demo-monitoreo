import { montoUSD } from "@/lib/moneda";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Check, MessageSquareWarning, CheckCheck, Lock } from "lucide-react";
import { toast } from "sonner";
import { fetchMecAEntidades, currentSemester } from "@/lib/mec-a-shared";
import { formatFechaNumerica } from "@/lib/fecha";
import { colorAvance } from "@/lib/semaforo";

type Search = { entidad?: string; periodo?: string };

export const Route = createFileRoute("/_authenticated/dashboard/gestor/semestral")({
  component: Page,
  validateSearch: (s: Record<string, unknown>): Search => ({
    entidad: typeof s.entidad === "string" ? s.entidad : undefined,
    periodo: typeof s.periodo === "string" ? s.periodo : undefined,
  }),
  head: () => ({ meta: [{ title: "Cierre semestral · Monitoreo" }] }),
});

const nowY = new Date().getFullYear();
const SEMESTRES = [nowY, nowY - 1].flatMap((y) => [1, 2].map((s) => `${y}-S${s}`));
const fmtUsd = (n: number) =>
  montoUSD(n, 0);
const semColor = (pct: number | null) => {
  const c = colorAvance(pct);
  return c === "verde" ? "bg-emerald-500" : c === "amarillo" ? "bg-amber-500" : c === "rojo" ? "bg-red-500" : "bg-muted-foreground";
};

function parseSemestre(s: string): { anio: number; sem: 1 | 2; trimestres: string[] } {
  const [yStr, sStr] = s.split("-S");
  const anio = Number(yStr);
  const sem = (Number(sStr) === 2 ? 2 : 1) as 1 | 2;
  const qs = sem === 1 ? [1, 2] : [3, 4];
  return { anio, sem, trimestres: qs.map((q) => `${anio}-Q${q}`) };
}

function Page() {
  const { usuario } = useAuth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const periodo = search.periodo ?? currentSemester();
  const { anio, sem, trimestres } = useMemo(() => parseSemestre(periodo), [periodo]);
  const qc = useQueryClient();
  const [obs, setObs] = useState("");

  const { data: entidades } = useQuery({
    queryKey: ["gestor-sem-ents"],
    queryFn: fetchMecAEntidades,
  });
  const entidadId = search.entidad ?? entidades?.[0]?.id ?? null;

  const { data: actividades } = useQuery({
    queryKey: ["gestor-sem-acts", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: res } = await supabase
        .from("resultados")
        .select("id")
        .eq("entidad_id", entidadId!);
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return [];
      const { data: prods } = await supabase
        .from("productos")
        .select("id")
        .in("resultado_id", rIds);
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return [];
      const { data } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion, unidad_medida")
        .in("producto_id", pIds)
        .order("codigo");
      return data ?? [];
    },
  });
  const actIds = useMemo(() => (actividades ?? []).map((a) => a.id), [actividades]);

  const { data: avance } = useQuery({
    queryKey: ["gestor-sem-avance", actIds.join(","), periodo],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("avance_operativo")
        .select("actividad_id, plan_meta, ejec_meta, estado")
        .in("actividad_id", actIds)
        .in("periodo", trimestres);
      return data ?? [];
    },
  });

  const { data: recursos } = useQuery({
    queryKey: ["gestor-sem-rec", actIds.join(",")],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("recursos_ppto")
        .select("id, actividad_id, fuente")
        .in("actividad_id", actIds);
      return data ?? [];
    },
  });
  const recursoIds = useMemo(() => (recursos ?? []).map((r) => r.id), [recursos]);

  const { data: pptoTrim } = useQuery({
    queryKey: ["gestor-sem-ppto", recursoIds.join(","), periodo],
    enabled: recursoIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("ppto_trimestral")
        .select("recurso_ppto_id, periodo, ppto_usd")
        .in("recurso_ppto_id", recursoIds)
        .in("periodo", trimestres);
      return data ?? [];
    },
  });

  const { data: ejecTrim } = useQuery({
    queryKey: ["gestor-sem-ejec", recursoIds.join(","), periodo],
    enabled: recursoIds.length > 0,
    queryFn: async () => {
      const { data: ejec } = await supabase
        .from("ejecucion")
        .select("id, recurso_ppto_id")
        .in("recurso_ppto_id", recursoIds);
      const ejecIds = (ejec ?? []).map((e) => e.id);
      if (!ejecIds.length)
        return {
          ejec: [],
          trim: [] as Array<{ ejecucion_id: string; periodo: string; ejec_periodo: number | null }>,
        };
      const { data: trim } = await supabase
        .from("ejec_trimestral")
        .select("ejecucion_id, periodo, ejec_periodo")
        .in("ejecucion_id", ejecIds)
        .in("periodo", trimestres);
      return { ejec: ejec ?? [], trim: trim ?? [] };
    },
  });

  const { data: cierre } = useQuery({
    queryKey: ["gestor-sem-cierre", entidadId, periodo],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data } = await supabase
        .from("alertas")
        .select("id, severidad, estado, fecha_resuelta, descripcion")
        .eq("entidad_id", entidadId!)
        .eq("tipo", "cierre_semestral_mec_a")
        .eq("clave_unica", `cierre_semestral_mec_a:${entidadId}:${periodo}`)
        .maybeSingle();
      return data;
    },
  });

  const resumenMetas = useMemo(() => {
    return (actividades ?? []).map((a) => {
      const rows = (avance ?? []).filter((r) => r.actividad_id === a.id);
      const planSem = rows.reduce((s, r) => s + Number(r.plan_meta ?? 0), 0);
      const ejecSem = rows.reduce((s, r) => s + Number(r.ejec_meta ?? 0), 0);
      const pct = planSem > 0 ? Math.round((ejecSem / planSem) * 100) : null;
      const aprobadas = rows.filter((r) => r.estado === "aprobado").length;
      return { act: a, planSem, ejecSem, pct, aprobadas, total: rows.length };
    });
  }, [actividades, avance]);

  const balance = useMemo(() => {
    const byFuente: Record<string, { ppto: number; ejec: number }> = {};
    const recById = new Map((recursos ?? []).map((r) => [r.id, r]));
    const ejecToRec = new Map((ejecTrim?.ejec ?? []).map((e) => [e.id, e.recurso_ppto_id]));
    for (const p of pptoTrim ?? []) {
      const rec = recById.get(p.recurso_ppto_id);
      const f = (rec?.fuente ?? "—") as string;
      if (!byFuente[f]) byFuente[f] = { ppto: 0, ejec: 0 };
      byFuente[f].ppto += Number(p.ppto_usd ?? 0);
    }
    for (const t of ejecTrim?.trim ?? []) {
      const recId = ejecToRec.get(t.ejecucion_id);
      const rec = recId ? recById.get(recId) : undefined;
      const f = (rec?.fuente ?? "—") as string;
      if (!byFuente[f]) byFuente[f] = { ppto: 0, ejec: 0 };
      byFuente[f].ejec += Number(t.ejec_periodo ?? 0);
    }
    const total = Object.values(byFuente).reduce(
      (s, v) => ({ ppto: s.ppto + v.ppto, ejec: s.ejec + v.ejec }),
      { ppto: 0, ejec: 0 },
    );
    return { byFuente, total };
  }, [pptoTrim, ejecTrim, recursos]);

  const conPct = resumenMetas.filter((r) => r.pct !== null);
  const pctTec = conPct.length
    ? Math.round(conPct.reduce((s, r) => s + (r.pct ?? 0), 0) / conPct.length)
    : null;
  const pctFin =
    balance.total.ppto > 0 ? Math.round((balance.total.ejec / balance.total.ppto) * 100) : null;

  const pendientes = (avance ?? []).filter((a) => a.estado === "enviado").length;
  const yaResuelto = cierre?.estado === "resuelta";
  const puedeAprobar = !yaResuelto && pendientes === 0;
  const motivo =
    pendientes > 0
      ? `Quedan ${pendientes} trimestre(s) sin validar en el semestre`
      : yaResuelto
        ? "El cierre semestral ya fue resuelto"
        : "";

  const decidir = useMutation({
    mutationFn: async (decision: "aprobado" | "observado") => {
      if (decision === "observado" && !obs.trim())
        throw new Error("Ingresa el detalle de la observación");
      const clave = `cierre_semestral_mec_a:${entidadId}:${periodo}`;
      const payload = {
        entidad_id: entidadId!,
        tipo: "cierre_semestral_mec_a",
        mecanismo: "A" as const,
        titulo: `Cierre semestral ${periodo} — ${decision === "aprobado" ? "Aprobado" : "Observado"} por Gestor`,
        descripcion:
          decision === "observado"
            ? obs
            : `Cierre semestral ${periodo} aprobado. Avance técnico/físico: ${pctTec ?? "s/d"}% · Avance financiero: ${pctFin ?? "s/d"}%.`,
        severidad: decision === "observado" ? "alta" : "baja",
        estado: "resuelta",
        fecha_resuelta: new Date().toISOString(),
        resuelta_por: usuario!.id,
        clave_unica: clave,
        datos_contexto: {
          periodo,
          anio,
          semestre: sem,
          decision,
          pct_tecnico: pctTec,
          pct_financiero: pctFin,
        },
      };
      if (cierre?.id) {
        const { error } = await supabase.from("alertas").update(payload).eq("id", cierre.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("alertas").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: (_d, dec) => {
      toast.success(
        dec === "aprobado" ? "Cierre semestral aprobado" : "Cierre semestral observado",
      );
      setObs("");
      qc.invalidateQueries({ queryKey: ["gestor-sem-cierre"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Cierre semestral · Iniciativas Mec A</h1>
          <p className="text-sm text-muted-foreground">
            Revisión del cierre semestral ({trimestres.join(" + ")}): metas frente a lo ejecutado y balance
            presupuestal.
          </p>
        </div>
        <div className="flex gap-2 items-center">
          <div className="w-64">
            <Select
              value={entidadId ?? ""}
              onValueChange={(v) => navigate({ search: { ...search, entidad: v } })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Iniciativa" />
              </SelectTrigger>
              <SelectContent>
                {(entidades ?? []).map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-32">
            <Select
              value={periodo}
              onValueChange={(v) => navigate({ search: { ...search, periodo: v } })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SEMESTRES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {entidadId && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Avance técnico/físico {periodo}</CardTitle>
              </CardHeader>
              <CardContent className="flex items-center gap-2">
                <span className={`inline-block h-3 w-3 rounded-full ${semColor(pctTec)}`} />
                <span className="text-2xl font-semibold tabular-nums">
                  {pctTec === null ? "s/d" : `${pctTec}%`}
                </span>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Avance financiero {periodo}</CardTitle>
              </CardHeader>
              <CardContent className="flex items-center gap-2">
                <span className={`inline-block h-3 w-3 rounded-full ${semColor(pctFin)}`} />
                <span className="text-2xl font-semibold tabular-nums">
                  {pctFin === null ? "s/d" : `${pctFin}%`}
                </span>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Estado cierre semestral</CardTitle>
              </CardHeader>
              <CardContent>
                {yaResuelto ? (
                  <Badge
                    className={
                      cierre?.severidad === "alta"
                        ? "bg-red-100 text-red-800"
                        : "bg-emerald-100 text-emerald-800"
                    }
                    variant="outline"
                  >
                    {cierre?.severidad === "alta" ? "Observado" : "Aprobado"}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-muted text-muted-foreground">
                    Pendiente
                  </Badge>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Resumen semestral de metas frente a lo ejecutado</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Actividad</TableHead>
                    <TableHead className="text-right">Plan semestral</TableHead>
                    <TableHead className="text-right">Ejecutado</TableHead>
                    <TableHead className="text-right">% avance</TableHead>
                    <TableHead className="text-right">Trim. aprobados</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resumenMetas.map((r) => (
                    <TableRow key={r.act.id}>
                      <TableCell className="text-sm">
                        <div className="font-medium">{r.act.codigo}</div>
                        <div className="text-xs text-muted-foreground">{r.act.descripcion}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.planSem.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.ejecSem.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-full ${semColor(r.pct)}`}
                          />
                          <span className="tabular-nums">
                            {r.pct === null ? "s/d" : `${r.pct}%`}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.aprobadas}/{r.total}
                      </TableCell>
                    </TableRow>
                  ))}
                  {resumenMetas.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                        Sin actividades.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Balance presupuestal semestral</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fuente</TableHead>
                    <TableHead className="text-right">Presupuesto semestral</TableHead>
                    <TableHead className="text-right">Ejecutado semestral</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead className="text-right">% ejecución</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Object.entries(balance.byFuente).map(([f, v]) => {
                    const pct = v.ppto > 0 ? Math.round((v.ejec / v.ppto) * 100) : null;
                    return (
                      <TableRow key={f}>
                        <TableCell className="font-medium">{f}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtUsd(v.ppto)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtUsd(v.ejec)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {fmtUsd(v.ppto - v.ejec)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <span
                              className={`inline-block h-2.5 w-2.5 rounded-full ${semColor(pct)}`}
                            />
                            <span className="tabular-nums">{pct === null ? "s/d" : `${pct}%`}</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {Object.keys(balance.byFuente).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                        Sin información presupuestal cargada para el semestre.
                      </TableCell>
                    </TableRow>
                  )}
                  {Object.keys(balance.byFuente).length > 0 && (
                    <TableRow className="font-semibold bg-muted/40">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtUsd(balance.total.ppto)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtUsd(balance.total.ejec)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtUsd(balance.total.ppto - balance.total.ejec)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {pctFin === null ? "s/d" : `${pctFin}%`}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                <span>Decisión del cierre semestral</span>
                {yaResuelto && cierre?.fecha_resuelta && (
                  <span className="text-xs font-normal text-muted-foreground">
                    Resuelto el {formatFechaNumerica(cierre.fecha_resuelta)}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {yaResuelto && cierre?.descripcion && (
                <div className="rounded-md bg-muted/40 p-3 text-sm">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                    Detalle registrado
                  </div>
                  <div className="whitespace-pre-wrap">{cierre.descripcion}</div>
                </div>
              )}
              <Textarea
                placeholder="Observaciones al cierre semestral (requerido si se observa)..."
                rows={3}
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                disabled={yaResuelto}
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={yaResuelto || decidir.isPending}
                  onClick={() => decidir.mutate("observado")}
                >
                  <MessageSquareWarning className="h-4 w-4 mr-1" />
                  Observar cierre
                </Button>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        <Button
                          onClick={() => decidir.mutate("aprobado")}
                          disabled={!puedeAprobar || decidir.isPending}
                          className={puedeAprobar ? "bg-emerald-600 hover:bg-emerald-700" : ""}
                        >
                          {puedeAprobar ? (
                            <CheckCheck className="h-4 w-4 mr-1" />
                          ) : (
                            <Lock className="h-4 w-4 mr-1" />
                          )}
                          Aprobar cierre semestral
                        </Button>
                      </span>
                    </TooltipTrigger>
                    {!puedeAprobar && motivo && <TooltipContent>{motivo}</TooltipContent>}
                  </Tooltip>
                </TooltipProvider>
              </div>
              {pendientes > 0 && !yaResuelto && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Check className="h-3 w-3" />
                  Cierra los informes trimestrales pendientes antes de dar la no objeción al cierre semestral.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
