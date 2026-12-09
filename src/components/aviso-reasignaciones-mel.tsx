import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Shuffle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaNumerica } from "@/lib/fecha";

const DIAS = 15;

const ESTADO: Record<string, string> = {
  enviada: "En revisión",
  aprobada: "Aplicada",
  observada: "Observada",
  rechazada: "Rechazada",
};

const CLASE_ESTADO: Record<string, string> = {
  enviada: "bg-amber-100 text-amber-900",
  aprobada: "bg-marca-claro text-primary",
  observada: "bg-orange-100 text-orange-900",
  rechazada: "bg-red-100 text-red-900",
};

/**
 * FRENO A6 (prueba 8-nov): aviso en la plataforma para MEL de las reasignaciones
 * enviadas o resueltas en los últimos 15 días. Lee v_avisos_reasignacion (P94).
 * Solo informa: MEL no es peldaño de la cadena de reasignación.
 */
export function AvisoReasignacionesMel() {
  const desde = new Date(Date.now() - DIAS * 86400000).toISOString();
  const q = useQuery({
    queryKey: ["aviso-reasignaciones-mel", desde.slice(0, 10)],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_avisos_reasignacion" as never)
        .select("reasignacion_id, entidad, num_solicitud, titulo, estado, ultimo_movimiento_at")
        .gte("ultimo_movimiento_at", desde)
        .order("ultimo_movimiento_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return (data ?? []) as unknown as {
        reasignacion_id: string;
        entidad: string | null;
        num_solicitud: number | null;
        titulo: string | null;
        estado: string | null;
        ultimo_movimiento_at: string | null;
      }[];
    },
    retry: false,
  });
  const filas = q.data ?? [];
  if (q.isLoading || q.isError || filas.length === 0) return null;
  return (
    <div className="rounded-lg border-2 border-acompana/30 bg-acompana-claro p-3 text-sm dark:border-sky-700 dark:bg-sky-950/30">
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold">
          <Shuffle className="h-4 w-4" /> Reasignaciones de los últimos {DIAS} días ({filas.length}
          {filas.length === 8 ? "+" : ""})
        </div>
        <Link to="/dashboard/aprobacion/reasignaciones" className="inline-flex items-center gap-1 text-xs font-medium underline">
          Ver todas <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      {/* Nota 34 (prueba 8-nov): filas con la entidad, la solicitud y el estado
          como etiqueta de color, en vez de una línea de texto corrido. */}
      <div className="divide-y divide-sky-200 rounded-md border border-acompana/30 bg-white text-xs dark:divide-sky-800 dark:border-sky-800 dark:bg-transparent">
        {filas.map((f) => (
          <div key={f.reasignacion_id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
            <div className="min-w-0">
              <span className="font-medium">{f.entidad ?? "Entidad"}</span>
              <span className="text-muted-foreground">
                {f.num_solicitud != null ? ` · Solicitud N.° ${f.num_solicitud}` : ""}
                {f.titulo?.trim() ? ` · ${f.titulo.trim()}` : ""}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${CLASE_ESTADO[f.estado ?? ""] ?? "bg-muted text-foreground"}`}>
                {ESTADO[f.estado ?? ""] ?? f.estado}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {f.ultimo_movimiento_at ? formatFechaNumerica(f.ultimo_movimiento_at) : ""}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
