import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fmtMontoExcedente, topePctFinanciero } from "@/lib/excedente-financiero";
import {
  anexoMeta,
  aporteAdicionalTrimestre,
  etiquetaTrimestre,
  fetchMetaTrimestral,
  sumarMeta,
  type FuenteMeta,
} from "@/lib/meta-trimestral";

const FUENTES: FuenteMeta[] = ["SECO", "CM", "CNM"];

/**
 * Línea "Cumplimiento del trimestre" bajo las fichas del financiero trimestral.
 * Mec A y Mec B (se monta en TrimestralFinancieroB y TrimestralFinancieroMecA). Por partida: lo registrado
 * en el trimestre ÷ meta del trimestre, con tope de 100 %; en CM / CNM el exceso
 * es "Aporte adicional". Partida sin meta en el trimestre: no aparece. Sin meta
 * en ninguna partida (trimestres antes de jul-2026, entidad sin meta): no se
 * muestra nada. El regularizado no suma (lo separa la vista).
 */
export function LineaCumplimientoTrimestre({
  entidadId,
  periodo,
}: {
  entidadId: string;
  periodo: string;
}) {
  const q = useQuery({
    // Prefijo compartido con Avance de ejecución: el reload del financiero lo refresca.
    queryKey: ["meta-trimestral-cumplimiento", entidadId, periodo],
    enabled: !!entidadId && !!periodo,
    queryFn: () => fetchMetaTrimestral(entidadId, periodo),
  });

  const partes = useMemo(() => {
    const rows = q.data ?? [];
    return FUENTES.map((f) => {
      const s = sumarMeta(rows.filter((r) => r.fuente === f));
      return { fuente: f, suma: s, aporte: aporteAdicionalTrimestre(f, s) };
    }).filter((p) => p.suma.meta > 0);
  }, [q.data]);

  if (!partes.length) return null;

  return (
    <div className="rounded-lg border border-border bg-card px-4 py-2.5 text-sm">
      <span className="font-medium">Cumplimiento del trimestre {etiquetaTrimestre(periodo)}:</span>{" "}
      {partes.map((p, i) => (
        <span key={p.fuente}>
          {i > 0 && <span className="text-muted-foreground"> · </span>}
          {p.fuente}{" "}
          <span className="font-semibold tabular-nums">
            {(topePctFinanciero(p.suma.pct) ?? 0).toFixed(1)} %
          </span>
          {i === 0 && " de la meta"}
          {p.aporte > 0 && (
            <span className="text-muted-foreground">
              {" "}
              (Aporte adicional: USD {fmtMontoExcedente(p.aporte)})
            </span>
          )}
        </span>
      ))}
      <div className="mt-0.5 text-xs text-muted-foreground">
        Solo lo registrado en este trimestre contra lo programado para el trimestre en el{" "}
        {anexoMeta(q.data?.[0]?.mecanismo)}. Las regularizaciones no suman.
      </div>
    </div>
  );
}
