/**
 * DEMO-44 · Paso 3 del ciclo de indicadores: "Valor del programa".
 *
 * Monitoreo suma lo que tiene no objeción en el año (todas las entidades y
 * periodos), escribe una lectura corta y decide si el valor se muestra al
 * Donante. Guarda en consolidado_mel (anual, numero_periodo NULL), que es lo que
 * lee fn_donante_indicadores para la vista del Donante.
 */
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ANIO_CICLO, CicloIndicadores } from "@/components/indicadores-programa/ciclo-indicadores";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/consolidar")({
  component: Page,
  head: () => ({ meta: [{ title: "Valor del programa · Monitoreo demo" }] }),
});

type Cat = { codigo: string; nivel: string; denominacion: string; unidad_medida: string | null; meta_numerica: number | null; vinculo_seco: unknown };
type Contrib = { indicador_codigo: string; estado: string; valor_numerico: number | null; entidades: { nombre: string } | null };
type Consol = { id: string; indicador_codigo: string; valor_consolidado: number | null; analisis_cualitativo: string | null; visible_seco: boolean; validado_mel: boolean };
type Edit = { analisis?: string; visible?: boolean };

const nf = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });
const capital = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const corto = (n: string) => n.replace(/\s*\(demo\)\s*$/i, "");

function Page() {
  const { usuario } = useAuth();
  if (!usuario || (usuario.perfil !== "responsable_mel" && usuario.perfil !== "admin")) {
    return <div className="p-6 text-sm text-muted-foreground">Esta pantalla corresponde al equipo de Monitoreo.</div>;
  }
  return <Consolidar />;
}

function Consolidar() {
  const qc = useQueryClient();
  const sb = supabase as any;
  const [edits, setEdits] = useState<Record<string, Edit>>({});

  const { data: cat = [] } = useQuery({
    queryKey: ["consol-cat"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("indicadores_programa_catalogo")
        .select("codigo, nivel, denominacion, unidad_medida, meta_numerica, vinculo_seco")
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as Cat[];
    },
  });
  const { data: contribs = [], isLoading } = useQuery({
    queryKey: ["consol-contribs", ANIO_CICLO],
    queryFn: async () => {
      const { data, error } = await sb
        .from("contribucion_indicador_programa")
        .select("indicador_codigo, estado, valor_numerico, entidades!inner(nombre)")
        .eq("anio", ANIO_CICLO);
      if (error) throw error;
      return (data ?? []) as Contrib[];
    },
  });
  const { data: consol = [] } = useQuery({
    queryKey: ["consol-rows", ANIO_CICLO],
    queryFn: async () => {
      const { data, error } = await sb
        .from("consolidado_mel")
        .select("id, indicador_codigo, valor_consolidado, analisis_cualitativo, visible_seco, validado_mel")
        .eq("tipo_periodo", "anual")
        .eq("anio", ANIO_CICLO)
        .is("numero_periodo", null);
      if (error) throw error;
      return (data ?? []) as Consol[];
    },
  });

  const filas = useMemo(() => {
    const porInd = new Map<string, { validado: number; hayValidado: boolean; pendiente: number; quien: Set<string> }>();
    for (const c of contribs) {
      if (c.estado === "borrador") continue;
      const r = porInd.get(c.indicador_codigo) ?? { validado: 0, hayValidado: false, pendiente: 0, quien: new Set<string>() };
      const v = Number(c.valor_numerico ?? 0);
      if (c.estado === "aprobado") {
        r.validado += v;
        r.hayValidado = true;
      } else r.pendiente += v;
      if (c.entidades?.nombre) r.quien.add(corto(c.entidades.nombre));
      porInd.set(c.indicador_codigo, r);
    }
    const cm = new Map(consol.map((x) => [x.indicador_codigo, x]));
    return cat
      .filter((k) => porInd.has(k.codigo))
      .map((k) => ({ cat: k, ...porInd.get(k.codigo)!, guardado: cm.get(k.codigo) ?? null }));
  }, [cat, contribs, consol]);

  const guardar = useMutation({
    mutationFn: async (f: (typeof filas)[number]) => {
      const e = edits[f.cat.codigo] ?? {};
      const fila = {
        indicador_codigo: f.cat.codigo,
        tipo_periodo: "anual",
        anio: ANIO_CICLO,
        numero_periodo: null,
        valor_consolidado: f.hayValidado ? f.validado : null,
        analisis_cualitativo: (e.analisis ?? f.guardado?.analisis_cualitativo ?? "").trim() || null,
        validado_mel: f.hayValidado,
        visible_seco: f.hayValidado ? (e.visible ?? f.guardado?.visible_seco ?? true) : false,
        es_indicador_seco: f.cat.vinculo_seco != null,
        fecha_validacion: f.hayValidado ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      };
      const { error } = f.guardado
        ? await sb.from("consolidado_mel").update(fila).eq("id", f.guardado.id)
        : await sb.from("consolidado_mel").insert(fila);
      if (error) throw error;
    },
    onSuccess: (_d, f) => {
      setEdits((s) => {
        const n = { ...s };
        delete n[f.cat.codigo];
        return n;
      });
      qc.invalidateQueries({ queryKey: ["consol-rows"] });
      qc.invalidateQueries({ queryKey: ["ciclo-indicadores-conteos"] });
      toast.success(`Valor del programa guardado · ${f.cat.codigo}`);
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo guardar."),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-2 sm:p-4">
      <CicloIndicadores paso="consolidar" />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Valor del programa · {ANIO_CICLO}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Para cada indicador con reportes en el año, se suma lo que tiene no objeción de Monitoreo. Escribe una lectura
          corta y decide si el valor se muestra al Donante. Lo que sigue en revisión aparece aparte y no se suma.
        </p>
      </header>

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">Cargando…</div>
      ) : filas.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Todavía no hay reportes de indicadores en {ANIO_CICLO}.
        </div>
      ) : (
        <div className="space-y-3">
          {filas.map((f) => {
            const e = edits[f.cat.codigo] ?? {};
            const analisis = e.analisis ?? f.guardado?.analisis_cualitativo ?? "";
            const visible = e.visible ?? f.guardado?.visible_seco ?? true;
            const desactualizado = f.hayValidado && Number(f.guardado?.valor_consolidado ?? NaN) !== f.validado;
            const pct = f.cat.meta_numerica ? Math.round((f.validado / f.cat.meta_numerica) * 100) : null;
            return (
              <section key={f.cat.codigo} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-muted-foreground">{f.cat.codigo}</span>
                    <h2 className="font-medium leading-snug">{capital(f.cat.denominacion)}</h2>
                    <p className="text-xs text-muted-foreground">Aportan: {[...f.quien].join(" · ")}</p>
                  </div>
                  <dl className="grid grid-cols-3 gap-4 text-right">
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Validado</dt>
                      <dd className="text-lg font-semibold tabular-nums">{f.hayValidado ? nf.format(f.validado) : "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Meta</dt>
                      <dd className="text-lg tabular-nums">{f.cat.meta_numerica != null ? nf.format(f.cat.meta_numerica) : "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">En revisión</dt>
                      <dd className="text-lg tabular-nums text-amber-700">{f.pendiente ? nf.format(f.pendiente) : "—"}</dd>
                    </div>
                  </dl>
                </div>
                {pct != null && (
                  <div className="mt-3">
                    <div className="h-2 rounded-full bg-muted">
                      <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(pct, 100)}%` }} />
                    </div>
                    <span className="text-xs text-muted-foreground">{pct} % de la meta</span>
                  </div>
                )}
                {!f.hayValidado ? (
                  <p className="mt-3 rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                    Todavía no hay reportes con no objeción: no hay valor que consolidar. Revísalos en el paso "Recoger".
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    <Textarea
                      rows={2}
                      value={analisis}
                      placeholder="Lectura corta para el Donante: qué explica el avance y qué viene."
                      onChange={(ev) => setEdits((s) => ({ ...s, [f.cat.codigo]: { ...s[f.cat.codigo], analisis: ev.target.value } }))}
                      className="text-sm"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-5 w-5 accent-primary"
                          checked={visible}
                          onChange={() => setEdits((s) => ({ ...s, [f.cat.codigo]: { ...s[f.cat.codigo], visible: !visible } }))}
                        />
                        Visible para el Donante
                      </label>
                      <div className="flex items-center gap-3">
                        {desactualizado && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                            {f.guardado ? "Hay valores nuevos por guardar" : "Sin consolidar"}
                          </span>
                        )}
                        {!desactualizado && f.guardado && <span className="text-xs text-muted-foreground">Guardado</span>}
                        <Button size="sm" disabled={guardar.isPending} onClick={() => guardar.mutate(f)}>
                          Guardar valor del programa
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
