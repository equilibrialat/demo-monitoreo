/**
 * S4 · sub-carril 2 — Editor MEL "Edición Vista SECO".
 *
 * Pantalla de EDICIÓN de la narrativa por entidad que la Vista SECO
 * (/dashboard/seco) pinta en modo solo-lectura. La Vista SECO es tonta por
 * diseño: acá se escribe, allá se renderiza. Este archivo NO toca
 * dashboard.seco.index.tsx.
 *
 * Contrato de datos (ya existente en BD, sin migraciones):
 *  - v_seco_parametros → fila clave='corte_reporte', su JSON trae `.periodo`
 *    (identidad del reporte narrativo). Es el mismo read-path que usa la Vista
 *    SECO; acá se muestra READ-ONLY, no se edita.
 *  - v_seco_entidad    → una fila por entidad; `entidad` es el nombre VERBATIM
 *    (sin .trim()) y es la clave con la que la Vista SECO indexa la narrativa.
 *  - contenido_seco    → tabla base editorial. Una fila por (periodo, seccion):
 *      periodo = el corte vigente
 *      seccion = 'narrativa_entidad:' || <entidad verbatim>
 *      clave   = <entidad verbatim>
 *      borrador  = texto en trabajo (no lo ve SECO)
 *      publicado = texto vivo (lo que la vista definer v_seco_contenido expone)
 *
 * Un texto multilínea = una viñeta por línea no vacía (misma regla que aplica
 * narrativaQ en la Vista SECO al partir el contenido por "\n").
 */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TablesInsert } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft } from "lucide-react";
import { formatFechaHora } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/mel/vista-donante")({
  component: Page,
  head: () => ({ meta: [{ title: "Edición Vista SECO · Monitoreo demo" }] }),
});

// ── Tipos del contrato leído ────────────────────────────────────────────────

/** Fila de v_seco_entidad, recortada a lo que necesita el selector. */
type SecoEntidadRow = {
  mecanismo: string | null;
  entidad: string | null;
};

/** Fila de contenido_seco (tabla base) para la entidad + corte seleccionados. */
type ContenidoSecoRow = {
  borrador: string | null;
  publicado: string | null;
  publicado_at: string | null;
};

const META_COLS = new Set(["clave", "key", "id", "created_at", "updated_at", "is_demo"]);

/**
 * Devuelve el objeto JSON de una fila de v_seco_parametros. Mismo lector
 * defensivo que la Vista SECO: no conocemos el nombre exacto de la columna de
 * valor, así que se toma la primera columna no-meta que coacciona a objeto.
 */
function extraerValor(row: Record<string, unknown>): Record<string, unknown> | null {
  for (const [k, v] of Object.entries(row)) {
    if (META_COLS.has(k)) continue;
    const parsed = coaccionarObjeto(v);
    if (parsed) return parsed;
  }
  return null;
}

function coaccionarObjeto(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === "string") {
    const s = v.trim();
    if (s.startsWith("{")) {
      try {
        const o = JSON.parse(s);
        if (o && typeof o === "object" && !Array.isArray(o)) return o as Record<string, unknown>;
      } catch {
        /* no era JSON */
      }
    }
  }
  return null;
}

/** Sección canónica de la narrativa de una entidad (clave verbatim, sin trim). */
const seccionNarrativa = (entidad: string) => `narrativa_entidad:${entidad}`;

function Page() {
  const { usuario } = useAuth();
  if (!usuario || !["responsable_mel", "admin"].includes(usuario.perfil)) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        La edición de la Vista SECO está reservada al responsable MEL.
      </div>
    );
  }
  return <EditorVistaSeco />;
}

function EditorVistaSeco() {
  const qc = useQueryClient();
  const [entidad, setEntidad] = useState<string>("");
  const [texto, setTexto] = useState<string>("");

  // Período de corte vigente: mismo read-path que la Vista SECO (fila
  // clave='corte_reporte' de v_seco_parametros → .periodo del JSON de valor).
  // Acá solo interesa `periodo` — la identidad del reporte narrativo; el
  // fecha_corte financiero no participa de la edición editorial.
  const corteQ = useQuery<string | null>({
    queryKey: ["seco-parametros-corte"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_parametros" as never).select("*");
      if (error) throw error;
      const rows = (data ?? []) as unknown as Record<string, unknown>[];
      const fila = rows.find((r) => String(r.clave ?? r.key ?? "") === "corte_reporte");
      const val = fila ? extraerValor(fila) : null;
      return val && typeof val.periodo === "string" ? val.periodo : null;
    },
  });
  const corte = corteQ.data ?? null;

  const entidadesQ = useQuery<SecoEntidadRow[]>({
    queryKey: ["seco-entidades-editor"],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_seco_entidad" as never).select("*");
      if (error) throw error;
      return (data ?? []) as unknown as SecoEntidadRow[];
    },
  });

  // Selector agrupado por mecanismo. El nombre va VERBATIM (sin .trim()):
  // es la misma llave con la que la Vista SECO indexa el mapa de narrativa,
  // así que cualquier normalización acá rompería el match allá.
  const grupos = useMemo(() => {
    const rows = entidadesQ.data ?? [];
    const dedupe = (mec: "A" | "B") =>
      Array.from(
        new Set(
          rows
            .filter((r) => (r.mecanismo ?? "").toUpperCase() === mec)
            .map((r) => r.entidad)
            .filter((n): n is string => typeof n === "string" && n.length > 0),
        ),
      ).sort((a, b) => a.localeCompare(b, "es"));
    return { A: dedupe("A"), B: dedupe("B") };
  }, [entidadesQ.data]);

  // Contenido guardado para (corte, entidad). Lee la TABLA BASE, no la vista
  // definer: el editor necesita ver el borrador, que v_seco_contenido no expone.
  const contenidoQ = useQuery<ContenidoSecoRow | null>({
    queryKey: ["seco-editor-contenido", corte, entidad],
    enabled: Boolean(corte) && Boolean(entidad),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contenido_seco")
        .select("borrador, publicado, publicado_at")
        .eq("periodo", corte as string)
        .eq("seccion", seccionNarrativa(entidad))
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as ContenidoSecoRow | null;
    },
  });

  // Precarga: borrador si existe, si no lo publicado, si no vacío. Se
  // re-sincroniza cuando cambia la entidad o llega/refresca la fila.
  useEffect(() => {
    if (!entidad) {
      setTexto("");
      return;
    }
    if (contenidoQ.isSuccess) {
      setTexto(contenidoQ.data?.borrador ?? contenidoQ.data?.publicado ?? "");
    }
  }, [entidad, contenidoQ.isSuccess, contenidoQ.data]);

  const guardar = useMutation({
    mutationFn: async ({ modo, valor }: { modo: "borrador" | "publicar"; valor: string }) => {
      if (!corte) throw new Error("No hay período de corte vigente.");
      if (!entidad) throw new Error("Elige una entidad.");
      // clave = nombre de entidad VERBATIM; onConflict sobre (periodo, seccion),
      // que es la identidad de la pieza editorial.
      const base = { periodo: corte, seccion: seccionNarrativa(entidad), clave: entidad };
      const payload: TablesInsert<"contenido_seco"> =
        modo === "borrador"
          ? // Guardar borrador NO toca publicado / publicado_at: lo que SECO ve
            // sigue siendo lo último publicado.
            { ...base, borrador: valor }
          : // Publicar mueve el texto a la columna viva, sella la fecha y limpia
            // el borrador (ya no hay trabajo pendiente distinto de lo publicado).
            {
              ...base,
              publicado: valor,
              publicado_at: new Date().toISOString(),
              borrador: null,
            };
      const { error } = await supabase
        .from("contenido_seco")
        .upsert(payload, { onConflict: "periodo,seccion" });
      if (error) throw error;
      return modo;
    },
    onSuccess: (modo) => {
      qc.invalidateQueries({ queryKey: ["seco-editor-contenido"] });
      if (modo === "publicar") {
        // La Vista SECO lee por estas dos llaves; tras publicar se invalidan
        // para que el próximo render del donante traiga el texto nuevo.
        qc.invalidateQueries({ queryKey: ["seco-narrativa"] });
        qc.invalidateQueries({ queryKey: ["seco-contenido"] });
        toast.success("Narrativa publicada en la Vista SECO.");
      } else {
        toast.success("Borrador guardado.");
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "No se pudo guardar."),
  });

  const trabajando = guardar.isPending;
  const bloqueado = trabajando || !corte || !entidad;
  const publicadoAt = contenidoQ.data?.publicado_at ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-2 sm:p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Edición Vista SECO</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Narrativa por entidad que se publica en la vista del donante. Elige la entidad,
            escribe el texto y publica cuando esté listo.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/mel">
            <ArrowLeft className="h-4 w-4" /> Panel de MEL
          </Link>
        </Button>
      </header>

      {/* Período de corte: read-only. Lo fija el parámetro corte_reporte. */}
      <div className="rounded-lg border border-border bg-card p-4 text-sm">
        <span className="text-muted-foreground">Período de corte: </span>
        <span className="font-medium">
          {corteQ.isLoading ? "cargando…" : (corte ?? "sin período de corte definido")}
        </span>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="entidad-seco">
          Entidad
        </label>
        <Select value={entidad} onValueChange={setEntidad} disabled={entidadesQ.isLoading}>
          <SelectTrigger id="entidad-seco" className="w-full">
            <SelectValue placeholder={entidadesQ.isLoading ? "Cargando entidades…" : "Elige una entidad"} />
          </SelectTrigger>
          <SelectContent>
            {grupos.A.length > 0 && (
              <SelectGroup>
                <SelectLabel>Mecanismo A</SelectLabel>
                {grupos.A.map((n) => (
                  <SelectItem key={`A:${n}`} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            {grupos.B.length > 0 && (
              <SelectGroup>
                <SelectLabel>Mecanismo B</SelectLabel>
                {grupos.B.map((n) => (
                  <SelectItem key={`B:${n}`} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
        {entidadesQ.isError && (
          <p className="text-xs text-destructive">No se pudo cargar la lista de entidades.</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="narrativa-seco">
          Narrativa
        </label>
        <Textarea
          id="narrativa-seco"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={10}
          disabled={!entidad || contenidoQ.isLoading}
          placeholder={
            entidad
              ? "Una línea = una viñeta…"
              : "Elige una entidad para editar su narrativa."
          }
          className="text-sm"
        />
        <p className="text-xs text-muted-foreground">
          Una línea = una viñeta. Las líneas en blanco se descartan al renderizar.
        </p>
        {contenidoQ.isError && (
          <p className="text-xs text-destructive">No se pudo cargar el contenido guardado.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={bloqueado}
          onClick={() => guardar.mutate({ modo: "publicar", valor: texto })}
        >
          Publicar
        </Button>
        <Button
          variant="outline"
          disabled={bloqueado}
          onClick={() => guardar.mutate({ modo: "borrador", valor: texto })}
        >
          Guardar borrador
        </Button>
        {publicadoAt && (
          <span className="text-xs text-muted-foreground">
            Última publicación: {formatFechaHora(publicadoAt)}
          </span>
        )}
      </div>
    </div>
  );
}
