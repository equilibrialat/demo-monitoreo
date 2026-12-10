import { montoUSD } from "@/lib/moneda";
import { colorAvanceRatio, SEMAFORO_LABEL } from "@/lib/semaforo";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Search, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CoreFiltro } from "@/components/core-filtro";
import { LeyendaSemaforo } from "@/components/leyenda-semaforo";
import { pasaFiltroCore, useCoreEntidad, VALOR_TODOS_CORE } from "@/lib/core-entidad";

export const Route = createFileRoute("/_authenticated/dashboard/direccion/entidades")({
  component: EntidadesDirectorio,
  head: () => ({ meta: [{ title: "Entidades · Monitoreo · Monitoreo demo" }] }),
});

type MecFilter = "Todos" | "A" | "B";
type Sem = "verde" | "amarillo" | "rojo" | "sin_ppto";

type PanoramaRow = {
  entidad_id: string;
  entidad: string;
  mecanismo: "A" | "B";
  is_demo: boolean;
  fuente: string;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
};

function fmtUSD(n: number | null | undefined) {
  return montoUSD(n, 0);
}
// FE-D3: semáforo único de ejecución (ejecutado ÷ vigente) con los umbrales
// de lib/semaforo (rojo < 45 · amarillo 45–65 · verde > 65). Antes: 90/60 propios.
function calcSem(ejec: number, ppto: number): Sem {
  if (ppto <= 0) return "sin_ppto";
  return colorAvanceRatio(ejec / ppto) ?? "sin_ppto";
}
const SEM_PILL: Record<Sem, string> = {
  verde: "pill-green",
  amarillo: "pill-amber",
  rojo: "pill-red",
  sin_ppto: "pill-gray",
};
const SEM_LABEL: Record<Sem, string> = {
  verde: SEMAFORO_LABEL.verde,
  amarillo: SEMAFORO_LABEL.amarillo,
  rojo: SEMAFORO_LABEL.rojo,
  sin_ppto: "Sin ppto",
};

function EntidadesDirectorio() {
  const [mec, setMec] = useState<MecFilter>("Todos");
  const [q, setQ] = useState("");
  // Nota 16 (prueba 8-nov): filtro por CORE también en Entidades.
  const [fCore, setFCore] = useState<string>(VALOR_TODOS_CORE);
  const coreQ = useCoreEntidad();

  const { data: panorama = [], isLoading } = useQuery<PanoramaRow[]>({
    queryKey: ["dg-entidades-directorio"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_panorama_direccion" as never)
        .select("entidad_id, entidad, mecanismo, is_demo, fuente, ppto_vigente_usd, ejecutado_usd");
      if (error) throw error;
      return ((data ?? []) as unknown as PanoramaRow[]).filter((r) => !r.is_demo);
    },
  });

  const filas = useMemo(() => {
    const filtMec = (mec === "Todos" ? panorama : panorama.filter((r) => r.mecanismo === mec)).filter((r) =>
      pasaFiltroCore(coreQ.data, r.entidad_id, fCore),
    );
    const map = new Map<string, { entidad_id: string; entidad: string; mecanismo: "A" | "B"; ppto: number; ejec: number }>();
    for (const r of filtMec) {
      const cur = map.get(r.entidad_id) ?? {
        entidad_id: r.entidad_id,
        entidad: r.entidad,
        mecanismo: r.mecanismo,
        ppto: 0,
        ejec: 0,
      };
      cur.ppto += Number(r.ppto_vigente_usd ?? 0);
      cur.ejec += Number(r.ejecutado_usd ?? 0);
      map.set(r.entidad_id, cur);
    }
    const arr = Array.from(map.values()).map((e) => ({
      ...e,
      pct: e.ppto > 0 ? (e.ejec / e.ppto) * 100 : 0,
      sem: calcSem(e.ejec, e.ppto),
    }));
    const ql = q.trim().toLowerCase();
    return (ql ? arr.filter((e) => e.entidad.toLowerCase().includes(ql)) : arr).sort((a, b) =>
      a.entidad.localeCompare(b.entidad),
    );
  }, [panorama, mec, q, coreQ.data, fCore]);

  return (
    <>
      <div className="mb-[18px] flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="dg-page-title">Entidades</div>
          <div className="dg-page-sub">Directorio completo del programa · Acceso en solo lectura a las pantallas de cada entidad</div>
        </div>
        <CoreFiltro value={fCore} onChange={setFCore} />
        <div className="dg-seg">
          {(["Todos", "A", "B"] as MecFilter[]).map((m) => (
            <button key={m} className={mec === m ? "active" : ""} onClick={() => setMec(m)}>
              {m === "Todos" ? "Todos" : `Mec. ${m}`}
            </button>
          ))}
        </div>
      </div>

      <div className="dg-section">
        <div className="dg-section-head">
          <div className="dg-section-title">{filas.length} entidad{filas.length === 1 ? "" : "es"}</div>
          <div className="relative w-full max-w-[300px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#a09f9a]" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar entidad…"
              className="w-full rounded-md border border-[#e0dfd8] bg-white py-1.5 pl-8 pr-2 text-xs text-[#1a1a18] outline-none focus:border-[#134e4a]"
            />
          </div>
        </div>
        <LeyendaSemaforo className="mb-2" />
        <div className="dg-panel">
          <table className="dg-tbl">
            <thead>
              <tr>
                <th>Entidad</th>
                <th>Mec.</th>
                <th style={{ textAlign: "right" }}>Ppto vigente</th>
                <th style={{ textAlign: "right" }}>% ejec</th>
                <th>Semáforo</th>
                <th style={{ textAlign: "right" }}></th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={6} style={{ textAlign: "center", color: "#a09f9a" }}>Cargando…</td></tr>
              )}
              {!isLoading && filas.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: "center", color: "#a09f9a" }}>Sin entidades para mostrar.</td></tr>
              )}
              {filas.map((e) => (
                <tr key={e.entidad_id}>
                  <td><span className="font-medium">{e.entidad}</span></td>
                  <td><span className={`pill ${e.mecanismo === "A" ? "pill-blue" : "pill-green"}`}>Mec. {e.mecanismo}</span></td>
                  <td className="mono" style={{ textAlign: "right" }}>{fmtUSD(e.ppto)}</td>
                  <td className="mono" style={{ textAlign: "right" }}>{e.ppto > 0 ? `${e.pct.toFixed(1)}%` : "—"}</td>
                  <td><span className={`pill ${SEM_PILL[e.sem]}`}>{SEM_LABEL[e.sem]}</span></td>
                  <td style={{ textAlign: "right" }}>
                    <Link
                      to="/dashboard/direccion/entidad/$entidadId"
                      params={{ entidadId: e.entidad_id }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#185fa5] hover:underline"
                    >
                      entrar <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}