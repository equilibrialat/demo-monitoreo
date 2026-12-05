import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { formatFechaNumerica } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/direccion/alertas")({
  // ZOOM-03 + ZOOM-22: el globito del sidebar llega con ?sev=rojas y el panel
  // "Requiere atención" del Inicio llega con ?entidad= y ?tipo= — los tres
  // preseleccionan los filtros de esta vista (aterrizaje en la alerta de origen).
  validateSearch: (s: Record<string, unknown>): { sev?: "rojas"; entidad?: string; tipo?: string } => {
    const out: { sev?: "rojas"; entidad?: string; tipo?: string } = {};
    if (s.sev === "rojas") out.sev = "rojas";
    if (typeof s.entidad === "string" && s.entidad) out.entidad = s.entidad;
    if (typeof s.tipo === "string" && s.tipo) out.tipo = s.tipo;
    return out;
  },
  component: Alertas,
  head: () => ({ meta: [{ title: "Alertas del programa — Dirección General" }] }),
});

type AlertaRow = {
  id: string;
  entidad_id: string | null;
  tipo: string;
  severidad: "critica" | "alta" | "media" | string;
  mecanismo: "A" | "B" | null;
  titulo: string | null;
  descripcion: string | null;
  estado: "activa" | "en_seguimiento" | "resuelta" | string;
  fecha_generada: string | null;
  datos_contexto: any;
  entidades?: { nombre: string | null } | null;
};

const TIPO_LABEL: Record<string, string> = {
  contrato_vencer: "Contrato por vencer",
  saldo_negativo: "Saldo negativo / sobregiro",
  contrapartida_baja: "Contrapartida pendiente del socio",
  reporte_no_enviado: "Reporte no enviado",
  observacion_reporte: "Observación a reporte",
  desfase_tecnico_financiero: "Desfase técnico-financiero",
  reporte_enviado: "Reporte enviado (informativo)",
};

const ESTADO_LABEL: Record<string, string> = {
  activa: "Activa",
  en_seguimiento: "En seguimiento",
  resuelta: "Resuelta",
};

const SEV_ORDER: Record<string, number> = { critica: 0, alta: 1, media: 2 };
const sevColor = (s: string) =>
  s === "critica" ? "#a32d2d" : s === "alta" ? "#ba7517" : s === "media" ? "#185fa5" : "#888780";
const sevLabel = (s: string) =>
  s === "critica" ? "Crítica" : s === "alta" ? "Alta" : s === "media" ? "Media" : s;

function Alertas() {
  const search = Route.useSearch();
  const [sev, setSev] = useState<string>(search.sev === "rojas" ? "rojas" : "todas");
  const [estado, setEstado] = useState<string>("vivas");
  const [mec, setMec] = useState<string>("todos");
  const [tipo, setTipo] = useState<string>(search.tipo ?? "todos");
  const [entidad, setEntidad] = useState<string>(search.entidad ?? "todas");

  const { data: alertas = [], isLoading } = useQuery<AlertaRow[]>({
    queryKey: ["dg-alertas-full"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alertas")
        .select("id, entidad_id, tipo, severidad, mecanismo, titulo, descripcion, estado, fecha_generada, datos_contexto, entidades(nombre)")
        .eq("is_demo", false)
        .order("fecha_generada", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const entidadesUnicas = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of alertas) {
      if (a.entidad_id) map.set(a.entidad_id, a.entidades?.nombre ?? "—");
    }
    return Array.from(map, ([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [alertas]);

  const tiposUnicos = useMemo(() => {
    return Array.from(new Set(alertas.filter((a) => a.tipo !== "desfase_tecnico_financiero").map((a) => a.tipo))).sort();
  }, [alertas]);

  // ZOOM-22: actividad de origen de la alerta (datos_contexto.actividad_id).
  const actIds = useMemo(
    () => Array.from(new Set(alertas.map((a) => a.datos_contexto?.actividad_id).filter((x): x is string => typeof x === "string"))),
    [alertas],
  );
  const { data: actividades = [] } = useQuery<Array<{ id: string; codigo: string | null; descripcion: string | null }>>({
    queryKey: ["dg-alertas-acts", actIds.join(",")],
    enabled: actIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("actividades").select("id, codigo, descripcion").in("id", actIds);
      if (error) throw error;
      return (data ?? []) as Array<{ id: string; codigo: string | null; descripcion: string | null }>;
    },
  });
  const actById = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);

  const filtradas = useMemo(() => {
    const list = alertas.filter((a) => {
      if (a.tipo === "desfase_tecnico_financiero") return false;
      if (sev === "rojas" ? !(a.severidad === "critica" || a.severidad === "alta") : sev !== "todas" && a.severidad !== sev) return false;
      if (estado === "vivas" ? !(a.estado === "activa" || a.estado === "en_seguimiento") : estado !== "todos" && a.estado !== estado) return false;
      if (mec !== "todos" && a.mecanismo !== mec) return false;
      if (tipo !== "todos" && a.tipo !== tipo) return false;
      if (entidad !== "todas" && a.entidad_id !== entidad) return false;
      return true;
    });
    return list.sort((a, b) => {
      const d = (SEV_ORDER[a.severidad] ?? 9) - (SEV_ORDER[b.severidad] ?? 9);
      if (d !== 0) return d;
      const ta = a.fecha_generada ? new Date(a.fecha_generada).getTime() : 0;
      const tb = b.fecha_generada ? new Date(b.fecha_generada).getTime() : 0;
      return tb - ta;
    });
  }, [alertas, sev, estado, mec, tipo, entidad]);

  return (
    <>
      <div className="mb-[22px]">
        <div className="dg-page-title">Alertas del programa</div>
        <div className="dg-page-sub">Versión completa y filtrable del panel "Requiere atención" del Inicio.</div>
      </div>

      <div className="dg-section">
        <div className="dg-panel" style={{ padding: 14 }}>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <FiltroSelect label="Severidad" value={sev} onChange={setSev}
              options={[{ v: "todas", l: "Todas" }, { v: "rojas", l: "Críticas + altas" }, { v: "critica", l: "Crítica" }, { v: "alta", l: "Alta" }, { v: "media", l: "Media" }]} />
            <FiltroSelect label="Estado" value={estado} onChange={setEstado}
              options={[
                { v: "vivas", l: "Activas + en seguimiento" },
                { v: "activa", l: "Activa" },
                { v: "en_seguimiento", l: "En seguimiento" },
                { v: "resuelta", l: "Resuelta" },
                { v: "todos", l: "Todas" },
              ]} />
            <FiltroSelect label="Mecanismo" value={mec} onChange={setMec}
              options={[{ v: "todos", l: "Todos" }, { v: "A", l: "Mec. A" }, { v: "B", l: "Mec. B" }]} />
            <FiltroSelect label="Tipo" value={tipo} onChange={setTipo}
              options={[{ v: "todos", l: "Todos" }, ...tiposUnicos.map((t) => ({ v: t, l: TIPO_LABEL[t] ?? t }))]} />
            <FiltroSelect label="Entidad" value={entidad} onChange={setEntidad}
              options={[{ v: "todas", l: "Todas" }, ...entidadesUnicas.map((e) => ({ v: e.id, l: e.nombre }))]} />
            <div className="ml-auto text-[11px] text-[#5f5e5a]">
              {isLoading ? "Cargando…" : `${filtradas.length} alerta${filtradas.length === 1 ? "" : "s"}`}
            </div>
          </div>
        </div>
      </div>

      <div className="dg-section">
        <div className="dg-panel">
          {isLoading ? (
            <div className="dg-panel-body text-center text-[12px] text-[#a09f9a]">Cargando…</div>
          ) : filtradas.length === 0 ? (
            <div className="dg-panel-body text-center text-[12px] text-[#a09f9a]">Sin alertas con estos filtros.</div>
          ) : (
            filtradas.map((a) => (
              <div key={a.id} className="dg-alert-item" style={{ alignItems: "flex-start", padding: 14, gap: 12 }}>
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full mt-1.5 shrink-0"
                  style={{ background: sevColor(a.severidad) }}
                  title={sevLabel(a.severidad)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: sevColor(a.severidad) }}>
                      {sevLabel(a.severidad)}
                    </span>
                    <span className="text-[10px] text-[#888780]">·</span>
                    <span className="text-[11px] font-medium text-[#3a3a36]">{TIPO_LABEL[a.tipo] ?? a.tipo}</span>
                    {a.mecanismo && <span className="pill pill-green text-[10px]">Mec. {a.mecanismo}</span>}
                    <span className="pill text-[10px]" style={{ background: "#eee", color: "#5f5e5a" }}>
                      {ESTADO_LABEL[a.estado] ?? a.estado}
                    </span>
                  </div>
                  <div className="text-sm font-medium leading-snug">{a.titulo ?? "—"}</div>
                  {a.descripcion && (
                    <div className="text-[11px] text-[#5f5e5a] mt-1 leading-relaxed">{a.descripcion}</div>
                  )}
                  {typeof a.datos_contexto?.actividad_id === "string" && actById.get(a.datos_contexto.actividad_id) && (
                    <div className="text-[11px] text-[#5f5e5a] mt-1">
                      Actividad de origen: <span className="font-medium">{actById.get(a.datos_contexto.actividad_id)!.codigo ?? "—"}</span>
                      {actById.get(a.datos_contexto.actividad_id)!.descripcion ? ` · ${actById.get(a.datos_contexto.actividad_id)!.descripcion}` : ""}
                    </div>
                  )}
                  <div className="text-[11px] text-[#a09f9a] mt-1">
                    {a.entidades?.nombre ?? "—"} · {a.fecha_generada ? formatFechaNumerica(a.fecha_generada) : "Sin fecha"}
                  </div>
                </div>
                {a.entidad_id && (
                  <Link
                    to="/dashboard/direccion/entidad/$entidadId"
                    params={{ entidadId: a.entidad_id }}
                    className="text-[11px] text-[#185fa5] hover:underline shrink-0 mt-1"
                  >
                    entrar →
                  </Link>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

function FiltroSelect({
  label, value, onChange, options,
}: { label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string }[] }) {
  return (
    <label className="flex items-center gap-1.5">
      <span className="text-[10px] uppercase tracking-wide text-[#888780]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded border border-[#dcdbd5] bg-white px-2 py-1 text-[11px]"
      >
        {options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </label>
  );
}