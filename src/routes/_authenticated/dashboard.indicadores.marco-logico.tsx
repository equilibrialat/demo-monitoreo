/**
 * IND-01 — ML e Indicadores del Programa.
 *
 * Réplica de la sección homónima del tablero Power BI del equipo MEL:
 * (1) el árbol del marco lógico (impacto → resultados → productos) y
 * (2) el catálogo de indicadores por nivel con su ficha técnica descargable
 *     (public/fichas-indicadores/<codigo>.xlsx).
 *
 * La denominación/unidad/meta/frecuencia se leen de
 * `indicadores_programa_catalogo` (lectura libre para autenticados); los
 * códigos que aún no están en BD (R3 y complementarios de impacto) se
 * muestran desde el respaldo estático de `@/lib/indicadores-ml`.
 */
import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ML_IMPACTO_TEXTO,
  ML_RESULTADOS,
  ML_INDICADORES,
  fichaUrl,
  type MlIndicador,
} from "@/lib/indicadores-ml";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/marco-logico")({
  component: Page,
  head: () => ({ meta: [{ title: "ML e Indicadores del Programa · SeCompetitivo" }] }),
});

type Nivel = "impacto" | "resultado" | "producto";
const NIVEL_ORDER: Nivel[] = ["impacto", "resultado", "producto"];
const NIVEL_TITULO: Record<Nivel, string> = {
  impacto: "Indicadores de Impacto",
  resultado: "Indicadores de Resultado / Outcome",
  producto: "Indicadores de Producto / Output",
};
const NIVEL_ESTILO: Record<Nivel, { borde: string; chip: string }> = {
  impacto: { borde: "border-emerald-600/30", chip: "bg-emerald-100 text-emerald-800" },
  resultado: { borde: "border-amber-600/30", chip: "bg-amber-100 text-amber-800" },
  producto: { borde: "border-orange-600/30", chip: "bg-orange-100 text-orange-800" },
};

type CatalogoRow = {
  codigo: string;
  nivel: Nivel;
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  frecuencia_tipo: string;
  vinculo_seco: string | null;
};

type IndicadorVista = MlIndicador & {
  unidad?: string | null;
  meta?: string | null;
  frecuencia?: string | null;
  enCatalogoBd: boolean;
};

function Page() {
  const { data: catalogo = [], isLoading } = useQuery({
    queryKey: ["ind-ml-catalogo"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, nivel, denominacion, unidad_medida, meta_programa, frecuencia_tipo, vinculo_seco")
        .eq("ficha_activa", true);
      if (error) throw error;
      return (data ?? []) as CatalogoRow[];
    },
  });

  const porNivel = useMemo(() => {
    const bd = new Map(catalogo.map((c) => [c.codigo, c]));
    const out: Record<Nivel, IndicadorVista[]> = { impacto: [], resultado: [], producto: [] };
    for (const nivel of NIVEL_ORDER) {
      const codigosEstaticos = new Set(ML_INDICADORES[nivel].map((i) => i.codigo));
      // Base: respaldo estático, enriquecido con la fila de BD si existe.
      out[nivel] = ML_INDICADORES[nivel].map((i) => {
        const row = bd.get(i.codigo);
        return {
          ...i,
          denominacion: row?.denominacion ?? i.denominacion,
          vinculoSeco: row?.vinculo_seco ?? i.vinculoSeco,
          unidad: row?.unidad_medida,
          meta: row?.meta_programa,
          frecuencia: row?.frecuencia_tipo,
          enCatalogoBd: !!row,
        };
      });
      // Códigos que estén en BD pero no en el respaldo estático: también se muestran.
      for (const row of catalogo) {
        if (row.nivel === nivel && !codigosEstaticos.has(row.codigo)) {
          out[nivel].push({
            codigo: row.codigo,
            denominacion: row.denominacion,
            vinculoSeco: row.vinculo_seco ?? undefined,
            unidad: row.unidad_medida,
            meta: row.meta_programa,
            frecuencia: row.frecuencia_tipo,
            enCatalogoBd: true,
          });
        }
      }
      out[nivel].sort((a, b) => a.codigo.localeCompare(b.codigo));
    }
    return out;
  }, [catalogo]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-2 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Marco Lógico del Programa SeCompetitivo</h1>
          <p className="text-sm text-muted-foreground">
            Estructura del marco lógico y catálogo de indicadores con fichas técnicas descargables.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/indicadores">
            <ArrowLeft className="h-4 w-4" /> Tablero de Indicadores
          </Link>
        </Button>
      </header>

      {/* ── Árbol del ML ── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Estructura del Marco Lógico</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-emerald-600/30 bg-emerald-50/50 p-4 dark:bg-emerald-950/20">
            <Badge className="mb-2 bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Impacto</Badge>
            <p className="text-sm font-medium leading-relaxed">{ML_IMPACTO_TEXTO}</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {ML_RESULTADOS.map((r) => (
              <div key={r.id} className="space-y-2 rounded-lg border border-amber-600/30 p-4">
                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                  {r.id} · Resultado
                </Badge>
                <p className="text-sm font-medium leading-snug">{r.texto}</p>
                <div className="space-y-1.5 pt-1">
                  {r.productos.map((p) => (
                    <div key={p.id} className="rounded-md bg-orange-50/70 p-2 dark:bg-orange-950/20">
                      <p className="text-xs leading-snug text-muted-foreground">
                        <span className="font-semibold text-orange-800 dark:text-orange-300">{p.id}.</span>{" "}
                        {p.texto}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* ── Catálogo por nivel con fichas ── */}
      {NIVEL_ORDER.map((nivel) => {
        const rows = porNivel[nivel];
        const estilo = NIVEL_ESTILO[nivel];
        return (
          <Card key={nivel} className={cn("border", estilo.borde)}>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">{NIVEL_TITULO[nivel]}</CardTitle>
                <span className="text-xs text-muted-foreground">({rows.length})</span>
                {isLoading && <span className="text-xs text-muted-foreground">Cargando catálogo…</span>}
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {rows.map((ind) => {
                  const url = fichaUrl(ind.codigo);
                  return (
                    <div
                      key={ind.codigo}
                      className="flex h-full flex-col justify-between gap-2 rounded-lg border bg-muted/20 p-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={cn("rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold", estilo.chip)}>
                            {ind.codigo}
                          </span>
                          {ind.vinculoSeco && (
                            <Badge variant="outline" className="text-[10px]" title="Indicador estándar SECO">
                              {ind.vinculoSeco}
                            </Badge>
                          )}
                          {ind.frecuencia && (
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {ind.frecuencia}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed">{ind.denominacion}</p>
                        {(ind.unidad || ind.meta) && (
                          <p className="text-[11px] text-muted-foreground">
                            {ind.unidad && <>Unidad: {ind.unidad}</>}
                            {ind.unidad && ind.meta && " · "}
                            {ind.meta && <>Meta: {ind.meta}</>}
                          </p>
                        )}
                      </div>
                      {url ? (
                        <Button asChild variant="outline" size="sm" className="w-fit">
                          <a href={url} download>
                            <Download className="h-3.5 w-3.5" /> Descargar Ficha
                          </a>
                        </Button>
                      ) : (
                        <span className="text-[11px] italic text-muted-foreground">Ficha técnica no disponible</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
