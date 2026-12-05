import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatFechaNumerica } from "@/lib/fecha";
import { formatPeriodo } from "@/lib/reporte-shared";

/**
 * FE-B3 / FE-D1 — Estado del trimestral financiero, SOLO LECTURA.
 *
 * Desde P68 el único peldaño del financiero es Administración ("Validación
 * trimestral"). CORE, cadenas, asesora, MEL y Dirección ya no tienen bandeja
 * del financiero: ven su estado aquí, desde `v_financiero_trimestral_estado`
 * (P71). El alcance de entidades lo da la RLS de la vista.
 *
 * La vista aún no está en types.ts. Columnas según el handoff BD-1 §5
 * (entidad, periodo, estado, validado, fecha, PDF); se leen con nombres
 * alternativos por si la vista los llama distinto (verificar en incógnito).
 */

type Fila = Record<string, unknown>;

const ESTADO_FIN_LABEL: Record<string, string> = {
  no_iniciado: "Sin iniciar",
  en_progreso: "En elaboración",
  enviado: "En validación",
  en_revision: "En validación",
  observado: "Observado",
  aprobado: "Validado",
};

const ESTADO_FIN_CLASE: Record<string, string> = {
  aprobado: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  enviado: "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
  en_revision: "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
  observado: "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300",
  en_progreso: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
};

const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const primero = (r: Fila, claves: string[]) => {
  for (const k of claves) if (r[k] !== null && r[k] !== undefined && r[k] !== "") return r[k];
  return null;
};

export type FinancieroEstado = {
  entidadId: string;
  entidad: string;
  mecanismo: string;
  periodo: string;
  estado: string;
  validado: boolean;
  fecha: string | null;
  pdf: string | null;
};

export function normalizarFinancieroEstado(r: Fila): FinancieroEstado {
  const estado = txt(primero(r, ["estado", "estado_financiero"])) || "no_iniciado";
  const validadoRaw = primero(r, ["validado", "es_validado"]);
  return {
    entidadId: txt(r.entidad_id),
    entidad: txt(primero(r, ["entidad", "entidad_nombre", "nombre"])),
    mecanismo: txt(r.mecanismo),
    periodo: txt(r.periodo),
    estado,
    validado: validadoRaw === null ? estado === "aprobado" : validadoRaw === true || validadoRaw === "true",
    fecha: (primero(r, ["validado_at", "enviado_at"]) as string | null) ?? null,
    pdf: (primero(r, ["pdf_firmado_url", "pdf_url", "pdf"]) as string | null) ?? null,
  };
}

/** Filas de v_financiero_trimestral_estado (todas las que la RLS deja ver). */
export function useFinancieroTrimestralEstado() {
  return useQuery({
    queryKey: ["v-financiero-trimestral-estado"],
    queryFn: async (): Promise<FinancieroEstado[]> => {
      const { data, error } = await supabase.from("v_financiero_trimestral_estado" as never).select("*");
      if (error) throw error;
      return ((data ?? []) as Fila[]).map(normalizarFinancieroEstado);
    },
    retry: false,
  });
}

export function etiquetaEstadoFinanciero(estado: string) {
  return ESTADO_FIN_LABEL[estado] ?? estado;
}

export function FinancieroTrimestralEstado({
  mecanismo,
  titulo = "Trimestral financiero · estado (solo lectura)",
}: {
  /** Acota a un mecanismo (asesora: A; CORE y cadenas: B). Sin valor: todos. */
  mecanismo?: "A" | "B";
  titulo?: string;
}) {
  const q = useFinancieroTrimestralEstado();
  const filas = useMemo(
    () => (q.data ?? []).filter((r) => !mecanismo || !r.mecanismo || r.mecanismo.toUpperCase() === mecanismo),
    [q.data, mecanismo],
  );
  const periodos = useMemo(() => Array.from(new Set(filas.map((r) => r.periodo))).sort().reverse(), [filas]);
  const [periodoSel, setPeriodoSel] = useState<string>("");
  const periodo = periodoSel || periodos[0] || "";
  const visibles = filas
    .filter((r) => r.periodo === periodo)
    .sort((a, b) => a.entidad.localeCompare(b.entidad, "es"));

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{titulo}</CardTitle>
        {periodos.length > 0 && (
          <select
            value={periodo}
            onChange={(e) => setPeriodoSel(e.target.value)}
            className="rounded-md border border-border bg-card px-2 py-1.5 text-xs"
            aria-label="Trimestre"
          >
            {periodos.map((p) => (
              <option key={p} value={p}>
                {formatPeriodo("trimestral", p)}
              </option>
            ))}
          </select>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-xs text-muted-foreground">
          El financiero lo valida Administración. Aquí ves su estado; no hay acciones.
        </p>
        {q.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
          </div>
        ) : q.isError ? (
          <div className="text-xs text-red-700">
            No se pudo leer el estado del financiero ({q.error instanceof Error ? q.error.message : "error"}).
          </div>
        ) : visibles.length === 0 ? (
          <div className="text-xs text-muted-foreground">Sin registros para este trimestre.</div>
        ) : (
          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Entidad</th>
                  <th className="px-2 py-1.5 text-left font-medium">Estado</th>
                  <th className="px-2 py-1.5 text-left font-medium">Validado</th>
                  <th className="px-2 py-1.5 text-left font-medium">Fecha (validación o envío)</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((r) => (
                  <tr key={`${r.entidadId}|${r.periodo}`} className="border-t border-border/50">
                    <td className="px-2 py-1.5">{r.entidad || "—"}</td>
                    <td className="px-2 py-1.5">
                      <Badge variant="outline" className={ESTADO_FIN_CLASE[r.estado] ?? ""}>
                        {etiquetaEstadoFinanciero(r.estado)}
                      </Badge>
                    </td>
                    <td className="px-2 py-1.5">{r.validado ? "Sí" : "No"}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.fecha ? formatFechaNumerica(r.fecha) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
