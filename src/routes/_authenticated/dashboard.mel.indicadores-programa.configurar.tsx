/**
 * DEMO-44 · Paso 1 del ciclo de indicadores: "Fichas y entidades que reportan".
 *
 * Junta en una sola matriz lo que antes estaba repartido: la ficha de cada
 * indicador (unidad, meta, frecuencia, nota) y qué entidades reportan a cada uno
 * (indicador_entidad_asignacion). Monitoreo marca o desmarca una entidad; no se
 * borra nada: se cambia `aplica` (RLS asig_mel_admin_escribe).
 */
import { Fragment, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { CicloIndicadores } from "@/components/indicadores-programa/ciclo-indicadores";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/configurar")({
  component: Page,
  head: () => ({ meta: [{ title: "Fichas y entidades que reportan · Monitoreo demo" }] }),
});

type Nivel = "impacto" | "resultado" | "producto";
type Cat = {
  codigo: string;
  nivel: Nivel;
  denominacion: string;
  unidad_medida: string | null;
  meta_numerica: number | null;
  frecuencia_tipo: string | null;
  sentido: string | null;
  nota_responsable: string | null;
};
type Ent = { id: string; nombre: string; mecanismo: "A" | "B" };
type Asig = { indicador_codigo: string; entidad_id: string; aplica: boolean };

const NIVEL: Record<Nivel, string> = { impacto: "Objetivo del programa", resultado: "Resultados", producto: "Productos" };
const MODALIDAD: Record<"A" | "B", string> = { A: "Institucional", B: "Productiva" };
const nf = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });
const corto = (n: string) => n.replace(/\s*\(demo\)\s*$/i, "");
const capital = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

function Page() {
  const { usuario } = useAuth();
  if (!usuario || (usuario.perfil !== "responsable_mel" && usuario.perfil !== "admin")) {
    return <div className="p-6 text-sm text-muted-foreground">Esta pantalla corresponde al equipo de Monitoreo.</div>;
  }
  return <Configurar />;
}

function Configurar() {
  const qc = useQueryClient();
  const sb = supabase as any;
  const [abierta, setAbierta] = useState<string | null>(null);

  const { data: cat = [], isLoading } = useQuery({
    queryKey: ["cfg-ind-cat"],
    queryFn: async () => {
      const { data, error } = await sb
        .from("indicadores_programa_catalogo")
        .select("codigo, nivel, denominacion, unidad_medida, meta_numerica, frecuencia_tipo, sentido, nota_responsable")
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as Cat[];
    },
  });
  const { data: ents = [] } = useQuery({
    queryKey: ["cfg-ind-ents"],
    queryFn: async () => {
      const { data, error } = await sb.from("entidades").select("id, nombre, mecanismo, is_demo").order("mecanismo").order("nombre");
      if (error) throw error;
      return ((data ?? []) as (Ent & { is_demo: boolean | null })[]).filter((e) => !e.is_demo);
    },
  });
  const { data: asig = [] } = useQuery({
    queryKey: ["cfg-ind-asig"],
    queryFn: async () => {
      const { data, error } = await sb.from("indicador_entidad_asignacion").select("indicador_codigo, entidad_id, aplica");
      if (error) throw error;
      return (data ?? []) as Asig[];
    },
  });

  const mapa = useMemo(() => {
    const m = new Map<string, boolean>();
    for (const a of asig) m.set(`${a.indicador_codigo}::${a.entidad_id}`, a.aplica);
    return m;
  }, [asig]);

  const cambiar = useMutation({
    mutationFn: async ({ codigo, entidad, aplica }: { codigo: string; entidad: string; aplica: boolean }) => {
      const { error } = await sb
        .from("indicador_entidad_asignacion")
        .upsert({ indicador_codigo: codigo, entidad_id: entidad, aplica }, { onConflict: "indicador_codigo,entidad_id" });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["cfg-ind-asig"] });
      qc.invalidateQueries({ queryKey: ["ciclo-indicadores-conteos"] });
      toast.success(v.aplica ? "Entidad asignada al indicador." : "Entidad retirada del indicador.");
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo guardar."),
  });

  const niveles: Nivel[] = ["impacto", "resultado", "producto"];

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-2 sm:p-4">
      <CicloIndicadores paso="configurar" />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Fichas y entidades que reportan</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Cada fila es un indicador del marco de resultados. Abre la ficha para ver qué mide, su meta y cada cuánto se
          reporta, y marca qué entidades aportan a ese indicador. Solo las entidades marcadas verán el indicador en su
          pantalla de reporte.
        </p>
      </header>

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">Cargando…</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[880px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="p-3 font-medium">Indicador</th>
                <th className="p-3 font-medium">Frecuencia</th>
                {ents.map((e) => (
                  <th key={e.id} className="w-28 p-3 text-center font-medium">
                    <span className="block leading-tight text-foreground">{corto(e.nombre)}</span>
                    <span className="block text-[11px]">Modalidad {MODALIDAD[e.mecanismo]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            {niveles.map((nivel) => {
              const filas = cat.filter((c) => c.nivel === nivel);
              if (filas.length === 0) return null;
              return (
                <tbody key={nivel}>
                  <tr className="bg-muted/50">
                    <td colSpan={2 + ents.length} className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {NIVEL[nivel]}
                    </td>
                  </tr>
                  {filas.map((c) => {
                    const abierto = abierta === c.codigo;
                    const n = ents.filter((e) => mapa.get(`${c.codigo}::${e.id}`)).length;
                    return (
                      <Fragment key={c.codigo}>
                        <tr className="border-b border-border align-top">
                          <td className="p-3">
                            <button
                              type="button"
                              onClick={() => setAbierta(abierto ? null : c.codigo)}
                              aria-expanded={abierto}
                              className="text-left"
                            >
                              <span className="font-mono text-xs text-muted-foreground">{c.codigo}</span>
                              <span className="block font-medium leading-snug">{capital(c.denominacion)}</span>
                              <span className="mt-1 inline-block text-xs text-primary underline-offset-2 hover:underline">
                                {abierto ? "Cerrar ficha" : "Ver ficha"}
                              </span>
                            </button>
                            {n === 0 && (
                              <span className="ml-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                Sin entidades
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-xs capitalize text-muted-foreground">{c.frecuencia_tipo ?? "—"}</td>
                          {ents.map((e) => {
                            const marcado = !!mapa.get(`${c.codigo}::${e.id}`);
                            return (
                              <td key={e.id} className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  className="h-5 w-5 cursor-pointer accent-primary"
                                  checked={marcado}
                                  disabled={cambiar.isPending}
                                  aria-label={`${corto(e.nombre)} reporta ${c.codigo}`}
                                  onChange={() => cambiar.mutate({ codigo: c.codigo, entidad: e.id, aplica: !marcado })}
                                />
                              </td>
                            );
                          })}
                        </tr>
                        {abierto && (
                          <tr className="border-b border-border bg-muted/30">
                            <td colSpan={2 + ents.length} className="p-3">
                              <dl className="grid gap-3 text-sm sm:grid-cols-4">
                                <div>
                                  <dt className="text-xs text-muted-foreground">Unidad de medida</dt>
                                  <dd>{c.unidad_medida ? capital(c.unidad_medida) : "—"}</dd>
                                </div>
                                <div>
                                  <dt className="text-xs text-muted-foreground">Meta del programa</dt>
                                  <dd>{c.meta_numerica != null ? nf.format(c.meta_numerica) : "Por definir"}</dd>
                                </div>
                                <div>
                                  <dt className="text-xs text-muted-foreground">Sentido</dt>
                                  <dd className="capitalize">{c.sentido ?? "—"}</dd>
                                </div>
                                <div>
                                  <dt className="text-xs text-muted-foreground">Quién reporta</dt>
                                  <dd>Las entidades marcadas; Monitoreo revisa y consolida</dd>
                                </div>
                                {c.nota_responsable && (
                                  <div className="sm:col-span-4">
                                    <dt className="text-xs text-muted-foreground">Nota de la ficha</dt>
                                    <dd>{c.nota_responsable}</dd>
                                  </div>
                                )}
                              </dl>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
      <p className={cn("text-xs text-muted-foreground")}>
        Siguiente paso: las entidades envían su valor y Monitoreo lo revisa en "Recoger".
      </p>
    </div>
  );
}
