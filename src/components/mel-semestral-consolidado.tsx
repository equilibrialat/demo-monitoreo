import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { fetchAllEntidades } from "@/lib/mel-shared";
import { pct, fmtPct } from "@/lib/utils";
import { ChipsFiltroEstado } from "@/components/mel-chips-filtro-estado";

/**
 * ZOOM-72 — Consolidado semestral del MEL con el dato REAL.
 *
 * El reporte semestral de la entidad vive en avance_indicador (matriz de
 * indicadores de resultado/producto, periodo "YYYY-Sn"), NO en
 * avance_operativo (que solo tiene periodos mensuales y trimestrales; por
 * eso el consolidado anterior salía siempre vacío). Este componente lee
 * indicador_resultado + avance_indicador y consolida por entidad, por
 * mecanismo y por cadena de valor. Solo lecturas (regla de oro intacta).
 */

type EstadoReporte = "sin_iniciar" | "en_proceso" | "observado" | "enviado" | "aprobado";
const ESTADO_REPORTE: Record<EstadoReporte, { label: string; cls: string; orden: number }> = {
  sin_iniciar: { label: "Sin iniciar", cls: "bg-muted text-muted-foreground", orden: 0 },
  en_proceso: { label: "En proceso", cls: "bg-amber-50 text-amber-800", orden: 1 },
  observado: { label: "Observado", cls: "bg-red-100 text-red-800", orden: 2 },
  enviado: { label: "Enviado", cls: "bg-acompana-claro text-acompana", orden: 3 },
  aprobado: { label: "Aprobado", cls: "bg-marca-claro text-primary", orden: 4 },
};

const ENVIADO_PLUS = new Set(["enviado", "en_revision", "aprobado"]);

function estadoEntidad(totalInd: number, avs: Array<{ estado: string }>): EstadoReporte {
  if (totalInd === 0 || avs.length === 0) return "sin_iniciar";
  if (avs.some((a) => a.estado === "observado")) return "observado";
  const enviados = avs.filter((a) => ENVIADO_PLUS.has(a.estado)).length;
  if (enviados === totalInd) {
    return avs.every((a) => a.estado === "aprobado") ? "aprobado" : "enviado";
  }
  return "en_proceso";
}

export function MelSemestralConsolidado({ periodo }: { periodo: string }) {
  const { data: entidades = [] } = useQuery({ queryKey: ["mel-ents"], queryFn: fetchAllEntidades });
  // MEL-CHIPS: filtro múltiple por estado sobre la lista "por entidad" (multi-select).
  const [estadosSeleccionados, setEstadosSeleccionados] = useState<Set<string>>(new Set());

  const { data } = useQuery({
    queryKey: ["mel-sem-consolidado", periodo],
    queryFn: async () => {
      const [indRes, avRes] = await Promise.all([
        supabase.from("indicador_resultado").select("id, entidad_id, nivel"),
        supabase.from("avance_indicador").select("indicador_id, estado, avance_valor").eq("periodo", periodo),
      ]);
      if (indRes.error) throw indRes.error;
      if (avRes.error) throw avRes.error;
      return {
        indicadores: (indRes.data ?? []) as Array<{ id: string; entidad_id: string; nivel: string }>,
        avances: (avRes.data ?? []) as Array<{ indicador_id: string; estado: string; avance_valor: number | null }>,
      };
    },
  });

  const rows = entidades.map((e) => {
    const inds = (data?.indicadores ?? []).filter((i) => i.entidad_id === e.id);
    const indIds = new Set(inds.map((i) => i.id));
    const avs = (data?.avances ?? []).filter((a) => indIds.has(a.indicador_id));
    const estado = estadoEntidad(inds.length, avs);
    return {
      ...e,
      totalInd: inds.length,
      conAvance: avs.length,
      pctReportado: pct(avs.length, inds.length),
      estado,
    };
  }).sort((a, b) => ESTADO_REPORTE[a.estado].orden - ESTADO_REPORTE[b.estado].orden || a.nombre.localeCompare(b.nombre));

  // MEL-CHIPS: Set vacío → todas las filas (conserva "pendientes primero"); si hay
  // estados seleccionados, la fila entra cuando su estado está en el Set. Solo afecta a
  // la lista "por entidad"; los conteos y consolidados de abajo siguen sobre todo el set.
  const rowsVisibles = estadosSeleccionados.size === 0
    ? rows
    : rows.filter((r) => estadosSeleccionados.has(r.estado));

  const totalEnt = rows.length;
  const conteo = (Object.keys(ESTADO_REPORTE) as EstadoReporte[]).map((k) => ({
    key: k,
    ...ESTADO_REPORTE[k],
    n: rows.filter((r) => r.estado === k).length,
  }));
  const totalInd = rows.reduce((s, r) => s + r.totalInd, 0);
  const totalConAvance = rows.reduce((s, r) => s + r.conAvance, 0);
  const nadieReporto = totalConAvance === 0;

  const grupos = (key: "mecanismo" | "cadena_valor") => {
    const map = new Map<string, { ents: number; inds: number; conAvance: number; enviados: number }>();
    rows.forEach((r) => {
      const k = key === "mecanismo" ? `Mecanismo ${r.mecanismo}` : (r.cadena_valor ?? "Sin cadena asignada");
      const g = map.get(k) ?? { ents: 0, inds: 0, conAvance: 0, enviados: 0 };
      g.ents++;
      g.inds += r.totalInd;
      g.conAvance += r.conAvance;
      if (r.estado === "enviado" || r.estado === "aprobado") g.enviados++;
      map.set(k, g);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  };

  return (
    <div className="space-y-4">
      {/* MEL-CHIPS: los chips filtran la lista "por entidad" (multi-select). */}
      <div className="flex flex-wrap items-center gap-2">
        {estadosSeleccionados.size > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs text-muted-foreground"
            onClick={() => setEstadosSeleccionados(new Set())}
          >
            Todos ({totalEnt})
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">{totalEnt} entidad{totalEnt === 1 ? "" : "es"}:</span>
        )}
        <ChipsFiltroEstado
          items={conteo.map((c) => ({ estado: c.key, conteo: c.n, etiqueta: c.label, color: c.cls }))}
          seleccionados={estadosSeleccionados}
          onToggle={(estado) =>
            setEstadosSeleccionados((prev) => {
              const next = new Set(prev);
              if (next.has(estado)) next.delete(estado);
              else next.add(estado);
              return next;
            })
          }
        />
        <span className="ml-auto text-xs text-muted-foreground">
          Indicadores con avance en {periodo}: {totalConAvance}/{totalInd} ({fmtPct(pct(totalConAvance, totalInd))})
        </span>
      </div>

      {nadieReporto && (
        <div className="rounded-md border border-dashed px-4 py-4 text-sm text-muted-foreground">
          Las entidades aún no reportan el semestral {periodo}. La fecha límite se
          mostrará aquí cuando exista el calendario de reportes (BD-1).
        </div>
      )}

      <Card>
        <CardHeader><CardTitle className="text-sm">Reporte semestral por entidad · {periodo}</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Entidad</th>
                  <th className="py-2 px-2">Mec.</th>
                  <th className="py-2 px-2">Estado del reporte</th>
                  <th className="py-2 px-2">Indicadores con avance</th>
                  <th className="py-2 px-2">Progreso</th>
                </tr>
              </thead>
              <tbody>
                {rowsVisibles.map((r) => {
                  const v = ESTADO_REPORTE[r.estado];
                  return (
                    <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="py-3 px-2"><div className="font-medium">{r.nombre}</div><div className="text-xs text-muted-foreground">{r.region ?? "—"}</div></td>
                      <td className="py-3 px-2"><Badge variant="outline" className={r.mecanismo === "A" ? "bg-marca-claro text-primary" : "bg-acompana-claro text-acompana"}>{r.mecanismo}</Badge></td>
                      <td className="py-3 px-2"><Badge variant="outline" className={v.cls}>{v.label}</Badge></td>
                      <td className="py-3 px-2 text-xs">{r.totalInd > 0 ? `${r.conAvance} / ${r.totalInd}` : "Sin indicadores registrados"}</td>
                      <td className="py-3 px-2 w-40"><Progress value={r.pctReportado ?? 0} className="h-1.5" /></td>
                    </tr>
                  );
                })}
                {rowsVisibles.length === 0 && (
                  <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">
                    {estadosSeleccionados.size > 0
                      ? "Ninguna entidad coincide con los estados seleccionados."
                      : "Sin entidades registradas."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(["mecanismo", "cadena_valor"] as const).map((key) => (
          <Card key={key}>
            <CardHeader><CardTitle className="text-sm">{key === "mecanismo" ? "Consolidado por mecanismo" : "Consolidado por cadena de valor"}</CardTitle></CardHeader>
            <CardContent>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 px-2">{key === "mecanismo" ? "Mecanismo" : "Cadena de valor"}</th>
                    <th className="py-2 px-2">Entidades</th>
                    <th className="py-2 px-2">Con reporte enviado</th>
                    <th className="py-2 px-2">Indicadores con avance</th>
                  </tr>
                </thead>
                <tbody>
                  {grupos(key).map(([k, g]) => (
                    <tr key={k} className="border-b last:border-0">
                      <td className="py-2 px-2 font-medium">{k}</td>
                      <td className="py-2 px-2">{g.ents}</td>
                      <td className="py-2 px-2">{g.enviados}</td>
                      <td className="py-2 px-2">{g.inds > 0 ? `${g.conAvance} / ${g.inds} (${fmtPct(pct(g.conAvance, g.inds))})` : "—"}</td>
                    </tr>
                  ))}
                  {grupos(key).length === 0 && (
                    <tr><td colSpan={4} className="py-6 text-center text-muted-foreground">Sin datos.</td></tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
