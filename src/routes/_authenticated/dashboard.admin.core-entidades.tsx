import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { MapPin, Search, Users } from "lucide-react";
import {
  listCores,
  listEntidades,
  listAsignacionesCore,
  setAsignacionCore,
} from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/dashboard/admin/core-entidades")({
  component: Page,
  head: () => ({ meta: [{ title: "Asignación CORE · Entidades — Admin" }] }),
});

function Page() {
  const cores = useServerFn(listCores);
  const entidades = useServerFn(listEntidades);
  const asignaciones = useServerFn(listAsignacionesCore);
  const setAsig = useServerFn(setAsignacionCore);
  const qc = useQueryClient();

  const { data: cs = [], isLoading: loadingCores } = useQuery({
    queryKey: ["admin-cores"],
    queryFn: () => cores(),
  });
  const { data: ents = [], isLoading: loadingEnts } = useQuery({
    queryKey: ["admin-entidades"],
    queryFn: () => entidades(),
  });
  const {
    data: asigs = [],
    isLoading: loadingAsigs,
    isError: asigsError,
    error: asigsErrObj,
  } = useQuery({
    queryKey: ["admin-core-asignaciones"],
    queryFn: () => asignaciones(),
  });

  const [selCore, setSelCore] = useState<string | null>(null);
  const [q, setQ] = useState("");

  // Set de entidades asignadas al CORE seleccionado (lookup O(1) para el checkbox).
  const asignadasSel = useMemo(
    () => new Set(asigs.filter((a) => a.usuario_id === selCore).map((a) => a.entidad_id)),
    [asigs, selCore],
  );

  // Conteo de entidades por CORE (para el badge de la lista izquierda).
  const conteoPorCore = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of asigs) m.set(a.usuario_id, (m.get(a.usuario_id) ?? 0) + 1);
    return m;
  }, [asigs]);

  const entidadesFiltradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return ents;
    return ents.filter(
      (e: (typeof ents)[number]) =>
        e.nombre.toLowerCase().includes(t) ||
        (e.region ?? "").toLowerCase().includes(t) ||
        (e.cadena_valor ?? "").toLowerCase().includes(t),
    );
  }, [ents, q]);

  type Asig = { usuario_id: string; entidad_id: string };
  const ASIGS_KEY = ["admin-core-asignaciones"] as const;

  const toggle = useMutation({
    mutationFn: (v: Asig & { asignar: boolean }) => setAsig({ data: v }),
    // Optimista: reflejar el check y el conteo al instante sobre el cache.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ASIGS_KEY });
      const prev = qc.getQueryData<Asig[]>(ASIGS_KEY) ?? [];
      const next = v.asignar
        ? [...prev, { usuario_id: v.usuario_id, entidad_id: v.entidad_id }]
        : prev.filter((a) => !(a.usuario_id === v.usuario_id && a.entidad_id === v.entidad_id));
      qc.setQueryData(ASIGS_KEY, next);
      return { prev };
    },
    // Si el write falla de verdad, revierte y muestra el error real (ya no silencioso).
    onError: (e: Error, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(ASIGS_KEY, ctx.prev);
      toast.error(e.message);
    },
    // Reconciliar con el servidor pase lo que pase.
    onSettled: () => qc.invalidateQueries({ queryKey: ASIGS_KEY }),
  });

  const coreSel = cs.find((c) => c.id === selCore) ?? null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Asignación de entidades por Coordinador Regional</h1>
        <p className="text-sm text-muted-foreground">
          Cada CORE ve en sus bandejas <strong>solo</strong> las entidades que le asignes aquí. Una entidad
          puede compartirse entre varios CORE. Sin asignaciones, el CORE no ve ninguna entidad.
        </p>
      </div>

      {asigsError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          No se pudieron leer las asignaciones: {asigsErrObj instanceof Error ? asigsErrObj.message : "error desconocido"}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4">
        {/* ── Columna izquierda: lista de CORE ─────────────────────────────── */}
        <Card className="h-fit">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
              <Users className="h-4 w-4" /> Coordinadores Regionales
            </CardTitle>
          </CardHeader>
          <CardContent className="p-2">
            {loadingCores ? (
              <p className="p-2 text-sm text-muted-foreground">Cargando…</p>
            ) : cs.length === 0 ? (
              <p className="p-2 text-sm text-muted-foreground">No hay usuarios con perfil Coordinador Regional.</p>
            ) : (
              <ul className="space-y-1">
                {cs.map((c) => {
                  const n = conteoPorCore.get(c.id) ?? 0;
                  const active = c.id === selCore;
                  return (
                    <li key={c.id}>
                      <button
                        onClick={() => setSelCore(c.id)}
                        className={`w-full rounded-md px-3 py-2 text-left transition-colors ${
                          active ? "bg-primary/10 ring-1 ring-primary/30" : "hover:bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm truncate">{c.nombre ?? c.email ?? "—"}</span>
                          <Badge variant={n > 0 ? "secondary" : "outline"} className="shrink-0">{n}</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground truncate">{c.email}</div>
                        {c.region && (
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                            <MapPin className="h-3 w-3" /> {c.region}
                          </div>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* ── Columna derecha: entidades del CORE seleccionado ─────────────── */}
        <Card>
          <CardHeader className="pb-2 gap-2">
            <CardTitle className="text-base">
              {coreSel
                ? <>Entidades de {coreSel.nombre ?? coreSel.email}{coreSel.region ? <span className="text-muted-foreground font-normal"> · {coreSel.region}</span> : null}</>
                : "Elige un Coordinador Regional"}
            </CardTitle>
            {coreSel && (
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Buscar entidad por nombre, región o cadena…"
                  className="pl-8 h-9"
                />
              </div>
            )}
          </CardHeader>
          <CardContent>
            {!coreSel ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Selecciona un CORE en la izquierda para gestionar sus entidades.
              </p>
            ) : loadingEnts || loadingAsigs ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Cargando entidades…</p>
            ) : entidadesFiltradas.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Ninguna entidad coincide con la búsqueda.</p>
            ) : (
              <ul className="divide-y">
                {entidadesFiltradas.map((e: (typeof entidadesFiltradas)[number]) => {
                  const asignada = asignadasSel.has(e.id);
                  const pending =
                    toggle.isPending && toggle.variables?.entidad_id === e.id && toggle.variables?.usuario_id === selCore;
                  return (
                    <li key={e.id}>
                      <label
                        className={`flex items-center gap-3 py-2.5 px-1 cursor-pointer ${pending ? "opacity-50" : ""}`}
                      >
                        <Checkbox
                          checked={asignada}
                          disabled={pending}
                          onCheckedChange={(v) =>
                            toggle.mutate({ usuario_id: selCore!, entidad_id: e.id, asignar: v === true })
                          }
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-sm truncate">{e.nombre}</div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Badge variant="outline" className="text-[10px]">Mec {e.mecanismo}</Badge>
                            {e.region && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{e.region}</span>}
                            {e.cadena_valor && <span className="truncate">· {e.cadena_valor}</span>}
                          </div>
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
