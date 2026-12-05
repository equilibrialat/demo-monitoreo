import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Target, ArrowRight } from "lucide-react";

type Frecuencia = "trimestral" | "semestral" | "anual";

/**
 * KPI compartido de Indicadores de Programa.
 * Misma fuente de datos para MEL, Asesora y Gestor:
 *  - consolidado_mel filtrado por (anio, tipo_periodo, numero_periodo)
 *  - contribucion_indicador_programa filtrado por (anio, tipo_periodo, numero_periodo)
 * Filtros: año + frecuencia (+ periodo si aplica).
 */
export function IndicadoresProgramaKpiCard({
  gestionarHref,
  reporteHref,
}: {
  /** Ruta al panel de gestión propio del perfil (lista de indicadores). */
  gestionarHref: string;
  /** Ruta opcional al reporte donante (solo MEL/Dirección). */
  reporteHref?: string;
}) {
  const now = new Date();
  const [anio, setAnio] = useState<number>(now.getFullYear());
  const [frecuencia, setFrecuencia] = useState<Frecuencia>("anual");
  const periodOpts = useMemo(
    () => (frecuencia === "trimestral" ? [1, 2, 3, 4] : frecuencia === "semestral" ? [1, 2] : [1]),
    [frecuencia],
  );
  const [numero, setNumero] = useState<number>(1);
  const numeroDb = frecuencia === "anual" ? null : numero;

  const { data } = useQuery({
    queryKey: ["ipg-kpi", anio, frecuencia, numeroDb],
    queryFn: async () => {
      let qc = supabase
        .from("consolidado_mel")
        .select("id, validado_mel, visible_seco")
        .eq("anio", anio)
        .eq("tipo_periodo", frecuencia);
      qc = numeroDb === null ? qc.is("numero_periodo", null) : qc.eq("numero_periodo", numeroDb);

      let qk = supabase
        .from("contribucion_indicador_programa")
        .select("id, estado")
        .eq("anio", anio)
        .eq("tipo_periodo", frecuencia);
      qk = numeroDb === null ? qk.is("numero_periodo", null) : qk.eq("numero_periodo", numeroDb);

      const [cons, contrib] = await Promise.all([qc, qk]);
      return {
        consolidados: cons.data ?? [],
        contribuciones: contrib.data ?? [],
      };
    },
  });

  const totalCons = data?.consolidados.length ?? 0;
  const validados = data?.consolidados.filter((c) => c.validado_mel).length ?? 0;
  const pctValidados = totalCons ? Math.round((validados / totalCons) * 100) : 0;
  const contribPend =
    data?.contribuciones.filter((c) => c.estado === "enviado" || c.estado === "en_revision").length ?? 0;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Target className="h-4 w-4 text-blue-600" />
            Indicadores de programa
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={String(anio)} onValueChange={(v) => setAnio(Number(v))}>
              <SelectTrigger className="h-7 w-[88px] text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={frecuencia} onValueChange={(v) => { setFrecuencia(v as Frecuencia); setNumero(1); }}>
              <SelectTrigger className="h-7 w-[120px] text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="trimestral">Trimestral</SelectItem>
                <SelectItem value="semestral">Semestral</SelectItem>
                <SelectItem value="anual">Anual</SelectItem>
              </SelectContent>
            </Select>
            {frecuencia !== "anual" && (
              <Select value={String(numero)} onValueChange={(v) => setNumero(Number(v))}>
                <SelectTrigger className="h-7 w-[80px] text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {periodOpts.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {frecuencia === "trimestral" ? `T${n}` : `S${n}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button asChild size="sm" variant="ghost" className="h-7 text-xs">
              <Link to={gestionarHref}>
                Ver detalle <ArrowRight className="h-3 w-3 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
        {/* ZOOM-54: definición de "consolidados" y "validados" al pasar el mouse. */}
        <div title="Indicadores de programa cuyo valor del periodo ya fue consolidado por MEL a partir de las contribuciones de las entidades.">
          <div className="text-xs text-muted-foreground cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">Consolidados</div>
          <div className="text-xl font-semibold">{totalCons}</div>
        </div>
        <div title="De los consolidados del periodo, cuántos fueron revisados y marcados como validados por MEL (y % sobre el total).">
          <div className="text-xs text-muted-foreground cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">Validados MEL</div>
          <div className="text-xl font-semibold text-emerald-700">{validados} · {pctValidados}%</div>
        </div>
        <div title="Contribuciones enviadas por las entidades que MEL aún no revisa (estado enviado o en revisión).">
          <div className="text-xs text-muted-foreground cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">Contribuciones por revisar</div>
          <div className="text-xl font-semibold text-amber-700">{contribPend}</div>
        </div>
        {reporteHref ? (
          <div className="flex items-end">
            <Button asChild size="sm" variant="outline" className="h-8 text-xs">
              <Link to={reporteHref}>Reporte donante</Link>
            </Button>
          </div>
        ) : (
          <div />
        )}
      </CardContent>
    </Card>
  );
}