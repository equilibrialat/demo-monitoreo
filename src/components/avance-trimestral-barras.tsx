import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { etiquetaTrim } from "@/lib/periodo-supervision";
import { colorAvance } from "@/lib/semaforo";
import {
  FUENTES_AVANCE,
  type FuenteAvance,
  fetchFinancieroTrimestreEntidad,
  fmtPct1,
  fmtUsdPantalla,
} from "@/lib/avance-panel";
import { SEMAFORO_DOT, semaforoDesdePct } from "@/lib/semaforo";

/**
 * ASESORA-16NOV filas 66 y 69: gráfico de barras del avance FINANCIERO acumulado
 * (Luva, 17-nov: solo financiero; se retiró el físico). Va en el Resumen
 * ejecutivo de la asesora y en el Inicio de la entidad (Mec A y Mec B).
 *   - % de comparación y monto ejecutado en cada barra
 *     (v_avance_financiero_trimestre), con selector de fuente (SECO por defecto).
 *   - Primer punto: corte de la carga al 30/06/2026; luego solo los trimestres
 *     con ejecución registrada en el trimestre.
 * El color de cada barra sigue el semáforo de ese trimestre.
 */

const COLOR_BARRA: Record<"verde" | "amarillo" | "rojo" | "gris", string> = {
  verde: "#10b981",
  amarillo: "#f59e0b",
  rojo: "#ef4444",
  gris: "#cbd5e1",
};

function colorDe(pct: number | null): string {
  return COLOR_BARRA[colorAvance(pct) ?? "gris"];
}

function montoCorto(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "";
  if (Math.abs(n) >= 1_000_000) return `USD ${(n / 1_000_000).toFixed(2)} M`;
  if (Math.abs(n) >= 1_000) return `USD ${(n / 1_000).toFixed(1)} mil`;
  return `USD ${n.toFixed(0)}`;
}

type Punto = { periodo: string; etiqueta: string; pct: number; pctReal: number | null; monto?: number | null };

function Grafico({ datos, conMonto }: { datos: Punto[]; conMonto?: boolean }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={datos} margin={{ top: conMonto ? 34 : 20, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="etiqueta" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fontSize: 10 }} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: "rgba(0,0,0,0.04)" }}
            formatter={(_v, _n, item) => {
              const p = item.payload as Punto;
              return [conMonto ? `${fmtPct1(p.pctReal)} · ${fmtUsdPantalla(p.monto ?? null)}` : fmtPct1(p.pctReal), "Acumulado"];
            }}
            labelFormatter={(l) => String(l)}
          />
          <Bar dataKey="pct" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={false}>
            {datos.map((d) => (
              <Cell key={d.periodo} fill={colorDe(d.pctReal)} />
            ))}
            <LabelList
              dataKey="pct"
              position="top"
              content={(props) => {
                const { x, y, width, index } = props as { x: number; y: number; width: number; index: number };
                const d = datos[index];
                if (!d) return null;
                const cx = Number(x) + Number(width) / 2;
                return (
                  <g>
                    <text x={cx} y={Number(y) - (conMonto ? 18 : 6)} textAnchor="middle" fontSize={11} fontWeight={600} fill="#111827">
                      {fmtPct1(d.pctReal)}
                    </text>
                    {conMonto && (
                      <text x={cx} y={Number(y) - 5} textAnchor="middle" fontSize={10} fill="#6b7280">
                        {montoCorto(d.monto ?? null)}
                      </text>
                    )}
                  </g>
                );
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Trimestre del corte de la carga histórica (al 30/06/2026). */
const PERIODO_CORTE = "2026-Q2";

export function AvanceTrimestralBarras({ entidadId }: { entidadId: string }) {
  const [fuente, setFuente] = useState<FuenteAvance>("SECO");

  const finQ = useQuery({
    queryKey: ["barras-financiero-trim", entidadId, fuente],
    queryFn: () => fetchFinancieroTrimestreEntidad(entidadId, fuente),
  });

  // Luva, 17-nov: la carga histórica es al 30/06/2026, así que el primer punto es
  // ese corte (no ene-mar). Después, solo los trimestres con ejecución registrada
  // en el propio trimestre: uno sin registros no se muestra repitiendo la barra.
  const filas = finQ.data ?? [];
  const corte = filas.find((r) => r.periodo === PERIODO_CORTE);
  const datosFin: Punto[] = [
    ...(corte
      ? [{
          periodo: corte.periodo,
          etiqueta: "Al 30/06/2026",
          pct: Math.min(100, corte.pctEjecutadoAcum ?? 0),
          pctReal: corte.pctEjecutadoAcum,
          monto: corte.ejecutadoAcum,
        }]
      : []),
    ...filas
      .filter((r) => r.periodo > PERIODO_CORTE && (r.ejecutadoTrimestre ?? 0) !== 0)
      .map((r) => ({
        periodo: r.periodo,
        etiqueta: etiquetaTrim(r.periodo),
        pct: Math.min(100, r.pctEjecutadoAcum ?? 0),
        pctReal: r.pctEjecutadoAcum,
        monto: r.ejecutadoAcum,
      })),
  ];
  const hoy = filas.find((r) => r.esUltimo) ?? null;
  const semHoy = semaforoDesdePct(hoy?.pctAvanceAcum ?? null, { hayAvance: hoy?.pctAvanceAcum != null });

  return (
    <div className="rounded-xl border border-border bg-card p-4 break-inside-avoid">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-medium text-foreground">Avance financiero acumulado por trimestre</div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">Ejecutado acumulado ÷ presupuesto vigente</div>
        </div>
        <select
          value={fuente}
          onChange={(e) => setFuente(e.target.value as FuenteAvance)}
          className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground print:hidden"
          aria-label="Fuente"
        >
          {FUENTES_AVANCE.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      </div>
      {finQ.isLoading ? (
        <div className="py-10 text-center text-xs text-muted-foreground">Cargando…</div>
      ) : finQ.isError ? (
        // DEMO-37: si la consulta se corta (p. ej. la base tarda en despertar), se
        // avisa con un botón para reintentar en lugar de mostrar el gráfico vacío.
        <div className="py-10 text-center text-xs text-muted-foreground">
          No se pudo cargar el avance financiero.{" "}
          <button
            type="button"
            onClick={() => finQ.refetch()}
            disabled={finQ.isFetching}
            className="font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
          >
            {finQ.isFetching ? "Reintentando…" : "Reintentar"}
          </button>
        </div>
      ) : datosFin.length === 0 ? (
        <div className="py-10 text-center text-xs text-muted-foreground">Sin presupuesto en esta fuente.</div>
      ) : (
        <Grafico datos={datosFin} conMonto />
      )}
      {hoy && (
        <div className="mt-2 flex items-center gap-2 border-t pt-2 text-[11px] text-muted-foreground">
          <span className={`inline-block h-2 w-2 rounded-full ${SEMAFORO_DOT[semHoy]}`} />
          <span>
            Hoy, avance acumulado (incluye comprometido): <strong className="text-foreground">{fmtPct1(hoy.pctAvanceAcum)}</strong>
          </span>
        </div>
      )}
    </div>
  );
}
