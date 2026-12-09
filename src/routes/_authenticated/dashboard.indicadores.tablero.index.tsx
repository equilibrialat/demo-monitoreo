/**
 * IND-04 — Tablero de Control: landing de dashboards por indicador.
 *
 * Lista el catálogo por nivel con el avance agregado del último período
 * aprobado por entidad (v_contribucion_indicador_publico) contra la meta.
 */
import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseMeta, META_POR_DEFINIR } from "@/components/indicadores-programa/use-avance-programa";
import { useValorPrograma, valorMostrado } from "@/components/indicadores-programa/use-valor-programa";
import { avanceAgregado, fmtValorIndicador, type ContribPublicaRow } from "@/lib/indicadores-dashboards";
import { colorAvance, type ColorAvance } from "@/lib/semaforo";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/tablero/")({
  component: Page,
  head: () => ({ meta: [{ title: "Tablero de Control · Monitoreo demo" }] }),
});

type Nivel = "impacto" | "resultado" | "producto";
const NIVEL_TITULO: Record<Nivel, string> = {
  impacto: "Impacto",
  resultado: "Resultado",
  producto: "Producto",
};
const NIVEL_ORDER: Nivel[] = ["impacto", "resultado", "producto"];

type CatRow = {
  codigo: string;
  nivel: Nivel;
  denominacion: string;
  meta_programa: string | null;
  meta_numerica: number | null;
  unidad_medida: string | null;
};

// IND-MEL-06: semáforo único del programa (rojo < 45 %, amarillo 45 a 65 %,
// verde > 65 %). Los cortes viven solo en @/lib/semaforo.
const CLASE_SEMAFORO: Record<ColorAvance, string> = {
  verde: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100",
  amarillo: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  rojo: "bg-red-100 text-red-800 hover:bg-red-100",
};

function Page() {
  const { data: catalogo = [] } = useQuery({
    queryKey: ["tab-catalogo"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, nivel, denominacion, meta_programa, meta_numerica, unidad_medida")
        .eq("ficha_activa", true)
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as CatRow[];
    },
  });
  const { data: contribs = [] } = useQuery({
    queryKey: ["tab-contribs"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("v_contribucion_indicador_publico")
        .select("indicador_codigo, entidad_id, anio, numero_periodo, valor_numerico");
      if (error) throw error;
      return (data ?? []) as ContribPublicaRow[];
    },
  });

  const valores = useMemo(() => avanceAgregado(contribs), [contribs]);
  const { data: consolidados } = useValorPrograma();

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-2 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Tablero de Control</h1>
          <p className="text-sm text-muted-foreground">
            Valor: el valor del programa que cerró Monitoreo en el paso 3 (Consolidar). Si un indicador aún no está
            consolidado, se muestra la suma del último período con no objeción y se marca "sin consolidar". %: valor ÷ meta.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/indicadores">
            <ArrowLeft className="h-4 w-4" /> Tablero de Indicadores
          </Link>
        </Button>
      </header>

      {NIVEL_ORDER.map((nivel) => {
        const rows = catalogo.filter((c) => c.nivel === nivel);
        if (rows.length === 0) return null;
        return (
          <Card key={nivel}>
            <CardHeader className="py-3">
              <CardTitle className="text-base">Indicadores de {NIVEL_TITULO[nivel]}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 pt-0 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map((c) => {
                const { valor, consolidado } = valorMostrado(c.codigo, consolidados, valores);
                const metaNum = parseMeta(c.meta_numerica);
                const pct = valor != null && metaNum != null ? (valor / metaNum) * 100 : null;
                const color = colorAvance(pct);
                return (
                  <Link
                    key={c.codigo}
                    to="/dashboard/indicadores/tablero/$codigo"
                    params={{ codigo: c.codigo }}
                    className="group"
                  >
                    <div className="flex h-full flex-col justify-between gap-2 rounded-lg border bg-muted/20 p-3 transition-colors group-hover:border-primary/50 group-hover:bg-accent/40">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold">{c.codigo}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <p className="text-xs leading-snug">
                          {c.denominacion.slice(0, 110)}
                          {c.denominacion.length > 110 ? "…" : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-medium">{valor != null ? fmtValorIndicador(valor, c.unidad_medida) : "—"}</span>
                        {valor != null && !consolidado && (
                          <span className="rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-900">sin consolidar</span>
                        )}
                        {metaNum != null && (
                          <span className="text-muted-foreground">/ {fmtValorIndicador(metaNum, c.unidad_medida)}</span>
                        )}
                        {pct != null && color != null ? (
                          <Badge className={cn("ml-auto text-[10px]", CLASE_SEMAFORO[color])}>
                            {pct.toFixed(1)}%
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="ml-auto text-[10px]">
                            {metaNum == null ? META_POR_DEFINIR : "Sin dato"}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
