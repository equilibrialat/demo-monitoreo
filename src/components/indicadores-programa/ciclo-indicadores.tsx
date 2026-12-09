/**
 * DEMO-44 · Barra del ciclo de indicadores de Monitoreo.
 *
 * Las pantallas de indicadores son pasos de un mismo ciclo: se configura quién
 * reporta, se recogen y revisan las contribuciones, Monitoreo consolida el valor
 * del programa y se muestra en el tablero (y al Donante). Esta barra va arriba de
 * cada paso para que se vea en cuál estás y cuántas cosas esperan en cada uno.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export type PasoCiclo = "configurar" | "recoger" | "consolidar" | "ver";

export const ANIO_CICLO = 2026;

const PASOS: { k: PasoCiclo; n: number; titulo: string; que: string; url: string }[] = [
  { k: "configurar", n: 1, titulo: "Configurar", que: "Fichas y entidades que reportan", url: "/dashboard/mel/indicadores-programa/configurar" },
  { k: "recoger", n: 2, titulo: "Recoger", que: "Contribuciones y tramas", url: "/dashboard/mel/indicadores-programa/revision" },
  { k: "consolidar", n: 3, titulo: "Consolidar", que: "Valor del programa y lo que ve el Donante", url: "/dashboard/mel/indicadores-programa/consolidar" },
  { k: "ver", n: 4, titulo: "Ver", que: "Tablero de indicadores", url: "/dashboard/indicadores" },
];

type Conteos = { sinEntidades: number; porRevisar: number; porConsolidar: number };

async function contar(): Promise<Conteos> {
  const sb = supabase as any;
  const [cat, asig, contrib, consol] = await Promise.all([
    sb.from("indicadores_programa_catalogo").select("codigo"),
    sb.from("indicador_entidad_asignacion").select("indicador_codigo"),
    sb.from("contribucion_indicador_programa").select("indicador_codigo, estado, valor_numerico").eq("anio", ANIO_CICLO),
    sb
      .from("consolidado_mel")
      .select("indicador_codigo, valor_consolidado")
      .eq("tipo_periodo", "anual")
      .eq("anio", ANIO_CICLO)
      .is("numero_periodo", null),
  ]);
  const conAsig = new Set((asig.data ?? []).map((a: any) => a.indicador_codigo));
  const sinEntidades = (cat.data ?? []).filter((c: any) => !conAsig.has(c.codigo)).length;
  const filas = (contrib.data ?? []) as { indicador_codigo: string; estado: string; valor_numerico: number | null }[];
  const porRevisar = filas.filter((f) => f.estado === "enviado" || f.estado === "en_revision").length;
  const validado = new Map<string, number>();
  for (const f of filas) {
    if (f.estado !== "aprobado") continue;
    validado.set(f.indicador_codigo, (validado.get(f.indicador_codigo) ?? 0) + Number(f.valor_numerico ?? 0));
  }
  const consolidado = new Map<string, number | null>(
    (consol.data ?? []).map((c: any) => [c.indicador_codigo, c.valor_consolidado == null ? null : Number(c.valor_consolidado)]),
  );
  let porConsolidar = 0;
  for (const [codigo, v] of validado) if (consolidado.get(codigo) !== v) porConsolidar++;
  return { sinEntidades, porRevisar, porConsolidar };
}

export function useConteosCiclo() {
  return useQuery({ queryKey: ["ciclo-indicadores-conteos"], queryFn: contar, staleTime: 30_000 });
}

export function CicloIndicadores({ paso }: { paso: PasoCiclo }) {
  const { data } = useConteosCiclo();
  const aviso: Record<PasoCiclo, string | null> = {
    configurar: data && data.sinEntidades > 0 ? `${data.sinEntidades} sin entidades` : null,
    recoger: data && data.porRevisar > 0 ? `${data.porRevisar} por revisar` : null,
    consolidar: data && data.porConsolidar > 0 ? `${data.porConsolidar} por actualizar` : null,
    ver: null,
  };
  return (
    <div className="space-y-1.5">
    <div className="flex justify-end">
      <Link to="/dashboard/indicadores/como-funciona" className="text-xs font-medium text-primary hover:underline">
        ¿Cómo funciona? Ver la explicación de los cuatro pasos
      </Link>
    </div>
    <nav aria-label="Ciclo de los indicadores" className="rounded-xl border border-border bg-card p-2">
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {PASOS.map((p) => {
          const activo = p.k === paso;
          return (
            <li key={p.k}>
              <Link
                to={p.url}
                aria-current={activo ? "step" : undefined}
                className={cn(
                  "flex h-full items-start gap-3 rounded-lg px-3 py-2 transition-colors",
                  activo ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    activo ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {p.n}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-tight">{p.titulo}</span>
                  <span className="block text-xs text-muted-foreground">{p.que}</span>
                  {aviso[p.k] && (
                    <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                      {aviso[p.k]}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
    </div>
  );
}

/**
 * DEMO-54 · Pestañas del paso 2: las dos puertas por donde entra un número.
 */
export function PuertasRecoger({ activa }: { activa: "reportes" | "tramas" }) {
  const tabs = [
    { k: "reportes", titulo: "Reportes de las entidades", que: "Un número y su sustento por período", url: "/dashboard/mel/indicadores-programa/revision" },
    { k: "tramas", titulo: "Cargar trama", que: "Excel con una fila por persona o empresa", url: "/dashboard/mel/indicadores-programa/tramas" },
  ] as const;
  return (
    <div role="tablist" aria-label="Puertas de entrada" className="grid gap-2 sm:grid-cols-2">
      {tabs.map((t) => (
        <Link
          key={t.k}
          to={t.url}
          role="tab"
          aria-selected={t.k === activa}
          className={cn(
            "rounded-lg border px-4 py-2.5 transition-colors",
            t.k === activa ? "border-primary bg-marca-claro" : "border-border hover:bg-muted",
          )}
        >
          <span className="block text-sm font-semibold">{t.titulo}</span>
          <span className="block text-xs text-muted-foreground">{t.que}</span>
        </Link>
      ))}
    </div>
  );
}
