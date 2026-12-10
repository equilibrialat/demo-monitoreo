/**
 * DEMO-44 / DEMO-54 · Paso 3 del ciclo de indicadores: "Valor del programa".
 *
 * Monitoreo suma lo que tiene no objeción en el año (todas las entidades y
 * periodos), escribe una lectura corta y decide si el valor se muestra al
 * Donante. Guarda en consolidado_mel (anual, numero_periodo NULL), que es lo que
 * lee fn_donante_indicadores para la vista del Donante.
 *
 * DEMO-54: como esta vista no tiene IA, cada indicador muestra a la izquierda la
 * referencia para consolidar (la ficha, de qué entidades y periodos está hecha la
 * suma, el corte anterior con la última lectura guardada y lo que dice la trama)
 * y a la derecha lo que escribe Monitoreo.
 */
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ANIO_CICLO, CicloIndicadores } from "@/components/indicadores-programa/ciclo-indicadores";
import { traerTodo } from "@/lib/traer-todo";
import { formatFechaNumerica } from "@/lib/fecha";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/mel/indicadores-programa/consolidar")({
  component: Page,
  head: () => ({ meta: [{ title: "Valor del programa · Monitoreo demo" }] }),
});

type Cat = {
  codigo: string;
  nivel: string;
  denominacion: string;
  unidad_medida: string | null;
  frecuencia_tipo: string | null;
  meta_numerica: number | null;
  vinculo_seco: unknown;
  esquema_detalle: unknown;
};
type Contrib = {
  id: string;
  indicador_codigo: string;
  estado: string;
  tipo_periodo: "trimestral" | "semestral" | "anual";
  numero_periodo: number | null;
  valor_numerico: number | null;
  fecha_envio: string | null;
  entidades: { nombre: string } | null;
};
type Consol = {
  id: string;
  indicador_codigo: string;
  valor_consolidado: number | null;
  analisis_cualitativo: string | null;
  visible_seco: boolean;
  validado_mel: boolean;
  fecha_validacion: string | null;
};
type Det = { indicador_codigo: string; genero: string | null; region: string | null };
type Edit = { analisis?: string; visible?: boolean };

const nf = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 2 });
const capital = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const corto = (n: string) => n.replace(/\s*\(demo\)\s*$/i, "");
const per = (c: Pick<Contrib, "tipo_periodo" | "numero_periodo">) =>
  c.tipo_periodo === "trimestral" ? `T${c.numero_periodo}` : c.tipo_periodo === "semestral" ? `S${c.numero_periodo}` : "Año";
const orden = (p: string) => (p.startsWith("T") ? Number(p.slice(1)) : p.startsWith("S") ? 10 + Number(p.slice(1)) : 20);
const PENDIENTE: Record<string, string> = { enviado: "por revisar", en_revision: "por revisar", observado: "observada", borrador: "por enviar" };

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
        .select("codigo, nivel, denominacion, unidad_medida, frecuencia_tipo, meta_numerica, vinculo_seco, esquema_detalle")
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
        .select("id, indicador_codigo, estado, tipo_periodo, numero_periodo, valor_numerico, fecha_envio, entidades!inner(nombre)")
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
        .select("id, indicador_codigo, valor_consolidado, analisis_cualitativo, visible_seco, validado_mel, fecha_validacion")
        .eq("tipo_periodo", "anual")
        .eq("anio", ANIO_CICLO)
        .is("numero_periodo", null);
      if (error) throw error;
      return (data ?? []) as Consol[];
    },
  });
  // Resumen de las tramas con no objeción (solo género y departamento: no se leen datos personales).
  const { data: detalle = [] } = useQuery({
    queryKey: ["consol-trama", ANIO_CICLO],
    queryFn: () =>
      traerTodo<Det>(() =>
        sb.from("v_contribucion_detalle_publico").select("indicador_codigo, genero, region").eq("anio", ANIO_CICLO),
      ),
    staleTime: 60_000,
  });

  const filas = useMemo(() => {
    const porInd = new Map<string, Contrib[]>();
    for (const c of contribs) {
      if (c.estado === "borrador") continue;
      porInd.set(c.indicador_codigo, [...(porInd.get(c.indicador_codigo) ?? []), c]);
    }
    const tramaPor = new Map<string, { filas: number; mujeres: number; regiones: Map<string, number> }>();
    for (const d of detalle) {
      const t = tramaPor.get(d.indicador_codigo) ?? { filas: 0, mujeres: 0, regiones: new Map() };
      t.filas++;
      if (d.genero === "F") t.mujeres++;
      if (d.region) t.regiones.set(d.region, (t.regiones.get(d.region) ?? 0) + 1);
      tramaPor.set(d.indicador_codigo, t);
    }
    const cm = new Map(consol.map((x) => [x.indicador_codigo, x]));
    return cat
      .filter((k) => porInd.has(k.codigo))
      .map((k) => {
        const cs = porInd.get(k.codigo)!;
        const periodos = [...new Set(cs.map(per))].sort((a, b) => orden(a) - orden(b));
        const entidades = [...new Set(cs.map((c) => corto(c.entidades?.nombre ?? "—")))].sort();
        const celda = (ent: string, p: string) => cs.find((c) => corto(c.entidades?.nombre ?? "—") === ent && per(c) === p) ?? null;
        const aprob = cs.filter((c) => c.estado === "aprobado");
        const validado = aprob.reduce((s, c) => s + Number(c.valor_numerico ?? 0), 0);
        const pendiente = cs.filter((c) => c.estado !== "aprobado").reduce((s, c) => s + Number(c.valor_numerico ?? 0), 0);
        // Corte anterior: lo que tenía no objeción hasta el período anterior al último con no objeción.
        const perAprob = [...new Set(aprob.map(per))].sort((a, b) => orden(a) - orden(b));
        const ultimo = perAprob[perAprob.length - 1] ?? null;
        const anterior = perAprob.length > 1 ? perAprob[perAprob.length - 2] : null;
        const valorAnterior = anterior ? aprob.filter((c) => orden(per(c)) <= orden(anterior)).reduce((s, c) => s + Number(c.valor_numerico ?? 0), 0) : null;
        return {
          cat: k,
          periodos,
          entidades,
          celda,
          validado,
          hayValidado: aprob.length > 0,
          pendiente,
          ultimo,
          anterior,
          valorAnterior,
          trama: tramaPor.get(k.codigo) ?? null,
          guardado: cm.get(k.codigo) ?? null,
        };
      });
  }, [cat, contribs, consol, detalle]);

  // Se abre de entrada el primer indicador con trama (el ejemplo más completo).
  const abierto = (filas.find((f) => f.trama) ?? filas[0])?.cat.codigo;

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
    <div className="mx-auto max-w-6xl space-y-4 p-2 sm:p-4">
      <CicloIndicadores paso="consolidar" />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Valor del programa · {ANIO_CICLO}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          En cada indicador tienes a la izquierda la referencia para decidir: la ficha, de qué entidades y periodos está hecha
          la suma, el corte anterior y lo que dice la trama. A la derecha escribes la lectura y decides si la ve el Donante.
          Solo suma lo que tiene no objeción.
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
            const meta = f.cat.meta_numerica;
            const pct = meta ? Math.round((f.validado / meta) * 100) : null;
            const tieneEsquema = f.cat.esquema_detalle != null;
            return (
              <details key={f.cat.codigo} open={f.cat.codigo === abierto} className="group rounded-xl border border-border bg-card">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-muted-foreground">
                      {f.cat.codigo} · {f.cat.nivel}
                    </span>
                    <h2 className="font-medium leading-snug">{capital(f.cat.denominacion)}</h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-lg font-semibold tabular-nums">{f.hayValidado ? nf.format(f.validado) : "—"}</span>
                    {desactualizado ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                        {f.guardado ? "Hay valores nuevos" : "Sin consolidar"}
                      </span>
                    ) : f.guardado ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">Guardado</span>
                    ) : null}
                    <span className="text-xs text-primary group-open:hidden">Abrir</span>
                  </div>
                </summary>

                <div className="grid gap-4 border-t border-border p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                  {/* Referencia */}
                  <section aria-label="Referencia" className="min-w-0 space-y-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Referencia · solo lectura</p>
                    <dl className="grid gap-3 rounded-lg border border-border p-3 text-[13px] sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted-foreground">Unidad</dt>
                        <dd className="font-medium">{f.cat.unidad_medida ? capital(f.cat.unidad_medida) : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Frecuencia</dt>
                        <dd className="font-medium">{f.cat.frecuencia_tipo ?? "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Meta del programa</dt>
                        <dd className="font-medium">{meta != null ? nf.format(meta) : "Meta por definir"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Cómo llega el dato</dt>
                        <dd className="font-medium">{tieneEsquema ? "Trama (Excel) o reporte" : "Reporte de la entidad"}</dd>
                      </div>
                    </dl>

                    <div className="overflow-x-auto">
                      <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-lg border border-border text-xs">
                        <thead>
                          <tr className="bg-muted text-left text-slate-700">
                            <th scope="col" className="border-b border-border px-2 py-1.5 font-semibold">Entidad</th>
                            {f.periodos.map((p) => (
                              <th key={p} scope="col" className="border-b border-border px-2 py-1.5 text-right font-semibold">{p}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {f.entidades.map((ent) => (
                            <tr key={ent}>
                              <th scope="row" className="border-b border-border px-2 py-1.5 text-left font-medium">{ent}</th>
                              {f.periodos.map((p) => {
                                const c = f.celda(ent, p);
                                const ok = c?.estado === "aprobado";
                                return (
                                  <td key={p} className="border-b border-border px-2 py-1.5 text-right tabular-nums">
                                    {c ? (
                                      <span className={cn(!ok && "text-slate-400")}>
                                        {c.valor_numerico != null ? nf.format(c.valor_numerico) : "—"}
                                        {!ok && <span className="ml-1 rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-900">{PENDIENTE[c.estado] ?? c.estado}</span>}
                                      </span>
                                    ) : (
                                      <span className="text-slate-300">·</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Lo gris no suma hasta que tenga no objeción
                      {f.pendiente ? ` (${nf.format(f.pendiente)} esperando)` : ""}.{" "}
                      <Link to="/dashboard/mel/indicadores-programa/revision" className="text-primary hover:underline">Revisar en Recoger</Link>
                    </p>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5 rounded-lg border border-border p-3">
                        <h3 className="text-sm font-semibold">Corte anterior{f.anterior ? ` · hasta ${f.anterior}` : ""}</h3>
                        {f.valorAnterior != null ? (
                          <p className="text-xl font-semibold tabular-nums text-[#022f2e]">
                            {nf.format(f.valorAnterior)}
                            {meta ? <span className="ml-1 text-xs font-normal text-muted-foreground">· {Math.round((f.valorAnterior / meta) * 100)} % de la meta</span> : null}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">Es el primer período con no objeción.</p>
                        )}
                        {f.valorAnterior != null && (
                          <p className="text-xs font-medium text-emerald-800">
                            Cambio con {f.ultimo}: +{nf.format(f.validado - f.valorAnterior)}
                          </p>
                        )}
                        <div className="rounded bg-muted/50 p-2 text-xs leading-relaxed text-slate-700">
                          {f.guardado?.analisis_cualitativo ? (
                            <>
                              «{f.guardado.analisis_cualitativo}»
                              <span className="text-muted-foreground"> · última lectura guardada{f.guardado.fecha_validacion ? `, ${formatFechaNumerica(f.guardado.fecha_validacion)}` : ""}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">Todavía no hay una lectura guardada.</span>
                          )}
                        </div>
                      </div>
                      <div className="space-y-1.5 rounded-lg border border-border p-3">
                        <h3 className="text-sm font-semibold">Lo que dice la trama</h3>
                        {f.trama ? (
                          <>
                            <p className="text-xs text-muted-foreground">{nf.format(f.trama.filas)} filas con no objeción</p>
                            <div className="flex justify-between text-xs"><span>Mujeres</span><b>{Math.round((f.trama.mujeres / f.trama.filas) * 100)} %</b></div>
                            <div className="h-2 rounded-full bg-muted">
                              <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.round((f.trama.mujeres / f.trama.filas) * 100)}%` }} />
                            </div>
                            {f.trama.regiones.size > 0 && (
                              <p className="text-xs">
                                <span className="text-muted-foreground">Departamentos: </span>
                                {[...f.trama.regiones.entries()].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${capital(r)} (${n})`).join(", ")}
                              </p>
                            )}
                            <Link to="/dashboard/indicadores/tablero/$codigo" params={{ codigo: f.cat.codigo }} className="text-xs text-primary hover:underline">
                              Ver todas las gráficas
                            </Link>
                          </>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            {tieneEsquema ? "Este indicador admite trama, pero todavía no se ha cargado ninguna." : "Este indicador no usa trama: solo hay el número reportado."}
                          </p>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Lo que escribe Monitoreo */}
                  <section aria-label="Lo que escribes" className="space-y-3 rounded-lg border border-primary/60 p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-primary">Lo que escribes</p>
                    <div>
                      <p className="text-xs text-muted-foreground">Valor del programa {ANIO_CICLO} (suma con no objeción)</p>
                      <p className="text-3xl font-semibold tabular-nums text-[#022f2e]">
                        {f.hayValidado ? nf.format(f.validado) : "—"}
                        {meta != null && <span className="ml-2 text-sm font-normal text-muted-foreground">de {nf.format(meta)}{pct != null ? ` · ${pct} %` : ""}</span>}
                      </p>
                      {pct != null && (
                        <div className="mt-1 h-2 rounded-full bg-muted">
                          <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(pct, 100)}%` }} />
                        </div>
                      )}
                    </div>
                    {!f.hayValidado ? (
                      <p className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                        Todavía no hay reportes con no objeción, así que no hay valor que consolidar. Revísalos en el paso "Recoger".
                      </p>
                    ) : (
                      <>
                        <label className="block space-y-1 text-sm font-medium">
                          <span>Lectura para el Donante</span>
                          <Textarea
                            rows={4}
                            value={analisis}
                            placeholder="Qué explica el avance, qué cambió frente al corte anterior y qué viene."
                            onChange={(ev) => setEdits((s) => ({ ...s, [f.cat.codigo]: { ...s[f.cat.codigo], analisis: ev.target.value } }))}
                            className="text-sm font-normal"
                          />
                        </label>
                        <div className="rounded-md bg-muted/60 px-3 py-2 text-xs leading-relaxed text-slate-700">
                          <b>Guía para escribir</b>
                          <br />1. ¿Qué explica el avance?
                          <br />2. ¿Qué cambió frente al corte anterior?
                          <br />3. ¿Qué viene en el próximo período?
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="h-5 w-5 accent-primary"
                            checked={visible}
                            onChange={() => setEdits((s) => ({ ...s, [f.cat.codigo]: { ...s[f.cat.codigo], visible: !visible } }))}
                          />
                          Visible para el Donante
                        </label>
                        <Button className="w-full" disabled={guardar.isPending} onClick={() => guardar.mutate(f)}>
                          Guardar valor del programa
                        </Button>
                        <p className="text-xs text-muted-foreground">Después de Monitoreo no hay otra revisión. Al guardar, el Donante lo ve en su vista.</p>
                      </>
                    )}
                  </section>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
