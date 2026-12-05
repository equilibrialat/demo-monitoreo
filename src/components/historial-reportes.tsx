import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExportButton } from "@/components/export-button";
import { EstadoReporteBadge } from "@/components/estado-reporte-badge";
import { todayStamp } from "@/lib/export";
import { formatFechaHora } from "@/lib/fecha";
import { seccionLabel, type ReporteCabecera, type ReporteEvento, type TipoReporte } from "@/lib/no-objecion";
import { ESTADO_LABEL, perfilPeldanoLabel, type EstadoReporte } from "@/lib/reporte-shared";
import { normalizarEstado } from "@/lib/estado-reportes";
import { etiquetaPeriodo, ordenPeriodo } from "@/lib/periodo-supervision";

/**
 * S2 · A5 (4-nov-2026). Historial de reportes de los perfiles de supervisión,
 * desde el motor de no objeción: `reporte_cabecera` (una fila por entidad ×
 * tipo × periodo, con su estado) y el último evento de `v_reporte_traza`
 * (qué pasó, quién y cuándo). Reemplaza a los historiales que leían
 * `avance_operativo` (estado vestigial 'no_iniciado' en todas sus filas).
 *
 * Solo lectura. El alcance lo da la RLS (puede_ver_entidad); `mecanismo`
 * acota además a Mec A (asesora) o Mec B (cadenas). Sin cabecera = nada que
 * listar: el historial muestra lo que pasó por el motor.
 */

const TIPO_LABEL: Record<TipoReporte, string> = {
  mensual: "Mensual",
  trimestral: "Trimestral técnico",
  trimestral_financiero: "Trimestral financiero",
  semestral: "Semestral",
  anual: "Anual",
};

const ACCION_LABEL: Record<string, string> = {
  enviado: "Enviado",
  visado: "No objeción",
  observado: "Observado / devuelto",
  aprobado: "Aprobado (no objeción final)",
};

type Entidad = { id: string; nombre: string; mecanismo: "A" | "B" | null };

type Fila = {
  id: string;
  periodo: string;
  tipo: TipoReporte;
  estado: EstadoReporte;
  entidadId: string;
  entidad: string;
  mecanismo: "A" | "B" | null;
  enviadoAt: string | null;
  ultimo: ReporteEvento | null;
};

const LOTE_IN = 50; // cabeceras por consulta a la traza (largo de URL)

async function fetchHistorial(tipos: TipoReporte[], mecanismo?: "A" | "B"): Promise<Fila[]> {
  let qe = supabase.from("entidades").select("id, nombre, mecanismo").order("nombre");
  if (mecanismo) qe = qe.eq("mecanismo", mecanismo);
  const { data: ents, error: e1 } = await qe;
  if (e1) throw e1;
  const entMap = new Map(((ents ?? []) as Entidad[]).map((e) => [e.id, e]));
  if (!entMap.size) return [];

  const cabs: ReporteCabecera[] = [];
  for (let p = 0; p < 20; p++) {
    const { data, error } = await supabase
      .from("reporte_cabecera" as never)
      .select("*")
      .in("tipo_reporte", tipos as unknown as string[])
      .order("periodo", { ascending: false })
      .order("id")
      .range(p * 1000, p * 1000 + 999);
    if (error) throw error;
    const lote = (data ?? []) as unknown as ReporteCabecera[];
    cabs.push(...lote);
    if (lote.length < 1000) break;
  }
  const visibles = cabs.filter((c) => entMap.has(c.entidad_id));

  // Último evento por cabecera. Se pagina dentro de cada lote: PostgREST corta en
  // 1000 filas y una cabecera puede tener muchos eventos (envíos, no objeciones,
  // observaciones, reenvíos, la liberación masiva del 3-nov).
  const ultimo = new Map<string, ReporteEvento>();
  const ids = visibles.map((c) => c.id);
  for (let i = 0; i < ids.length; i += LOTE_IN) {
    const lote = ids.slice(i, i + LOTE_IN);
    for (let p = 0; p < 50; p++) {
      const { data, error } = await supabase
        .from("v_reporte_traza" as never)
        .select("*")
        .in("cabecera_id", lote)
        .order("created_at", { ascending: false })
        .order("id")
        .range(p * 1000, p * 1000 + 999);
      if (error) throw error;
      const filas = (data ?? []) as unknown as ReporteEvento[];
      filas.forEach((ev) => {
        if (!ultimo.has(ev.cabecera_id)) ultimo.set(ev.cabecera_id, ev);
      });
      if (filas.length < 1000) break;
    }
  }

  return visibles
    .map((c) => {
      const e = entMap.get(c.entidad_id)!;
      return {
        id: c.id,
        periodo: c.periodo,
        tipo: c.tipo_reporte,
        estado: normalizarEstado(c.estado),
        entidadId: c.entidad_id,
        entidad: e.nombre,
        mecanismo: e.mecanismo,
        enviadoAt: c.enviado_at,
        ultimo: ultimo.get(c.id) ?? null,
      };
    })
    .sort((a, b) => ordenPeriodo(b.periodo).localeCompare(ordenPeriodo(a.periodo)) || a.entidad.localeCompare(b.entidad) || a.tipo.localeCompare(b.tipo));
}

function describirEvento(ev: ReporteEvento | null): string {
  if (!ev) return "—";
  const accion = ACCION_LABEL[ev.accion] ?? ev.accion;
  const quien = ev.actor_nombre ?? perfilPeldanoLabel(ev.perfil);
  return `${accion}${quien && quien !== "—" ? ` · ${quien}` : ""}`;
}

export function HistorialReportes({
  titulo,
  descripcion,
  tipos = ["mensual", "trimestral", "trimestral_financiero"],
  mecanismo,
  archivo,
}: {
  titulo: string;
  descripcion?: string;
  tipos?: TipoReporte[];
  mecanismo?: "A" | "B";
  archivo: string;
}) {
  const [fEnt, setFEnt] = useState("");
  const [fTipo, setFTipo] = useState<"" | TipoReporte>("");
  const [fEstado, setFEstado] = useState<"" | EstadoReporte>("");

  const { data: filas = [], isLoading, error } = useQuery({
    queryKey: ["historial-reportes", tipos.join(","), mecanismo ?? "todas"],
    queryFn: () => fetchHistorial(tipos, mecanismo),
  });

  const entidades = useMemo(() => {
    const m = new Map<string, string>();
    filas.forEach((f) => m.set(f.entidadId, f.entidad));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [filas]);

  const filtradas = filas.filter(
    (f) => (!fEnt || f.entidadId === fEnt) && (!fTipo || f.tipo === fTipo) && (!fEstado || f.estado === fEstado),
  );

  const sel = "rounded-md border bg-background px-2 py-1.5 text-sm";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{titulo}</h1>
          <p className="text-sm text-muted-foreground">
            {descripcion ?? "Reportes enviados por las entidades y su recorrido en la cadena de no objeción."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={fEnt} onChange={(e) => setFEnt(e.target.value)} className={sel} aria-label="Entidad">
            <option value="">Todas las entidades</option>
            {entidades.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
          {tipos.length > 1 && (
            <select value={fTipo} onChange={(e) => setFTipo(e.target.value as "" | TipoReporte)} className={sel} aria-label="Reporte">
              <option value="">Todos los reportes</option>
              {tipos.map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}
            </select>
          )}
          <select value={fEstado} onChange={(e) => setFEstado(e.target.value as "" | EstadoReporte)} className={sel} aria-label="Estado">
            <option value="">Todos los estados</option>
            {(Object.keys(ESTADO_LABEL) as EstadoReporte[]).map((e) => <option key={e} value={e}>{ESTADO_LABEL[e]}</option>)}
          </select>
          <ExportButton
            kind="excel"
            filename={`${archivo}_${todayStamp()}`}
            label="Descargar Excel"
            disabled={!filtradas.length}
            build={() => [{
              name: "Historial",
              columns: [
                { header: "Periodo", key: "periodo", width: 14 },
                { header: "Entidad", key: "entidad", width: 36 },
                { header: "Mecanismo", key: "mec", width: 10 },
                { header: "Reporte", key: "tipo", width: 20 },
                { header: "Estado", key: "estado", width: 14 },
                { header: "Enviado", key: "enviado", width: 18 },
                { header: "Último movimiento", key: "ultimo", width: 36 },
                { header: "Fecha último movimiento", key: "fechaUlt", width: 18 },
                { header: "Comentario", key: "coment", width: 50 },
              ],
              rows: filtradas.map((f) => ({
                periodo: etiquetaPeriodo(f.periodo),
                entidad: f.entidad,
                mec: f.mecanismo ?? "",
                tipo: TIPO_LABEL[f.tipo],
                estado: ESTADO_LABEL[f.estado],
                enviado: f.enviadoAt ? formatFechaHora(f.enviadoAt) : "",
                ultimo: describirEvento(f.ultimo),
                fechaUlt: f.ultimo ? formatFechaHora(f.ultimo.created_at) : "",
                coment: f.ultimo?.comentarios ?? "",
              })),
            }]}
          />
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Reportes por entidad y periodo · {filtradas.length}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 px-2">Periodo</th>
                  <th className="py-2 px-2">Entidad</th>
                  <th className="py-2 px-2">Reporte</th>
                  <th className="py-2 px-2">Estado</th>
                  <th className="py-2 px-2">Enviado</th>
                  <th className="py-2 px-2">Último movimiento</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((f) => (
                  <tr key={f.id} className="border-b last:border-0 hover:bg-muted/30 align-top">
                    <td className="py-2 px-2 text-muted-foreground whitespace-nowrap">{etiquetaPeriodo(f.periodo)}</td>
                    <td className="py-2 px-2">
                      <div className="font-medium">{f.entidad}</div>
                      {f.mecanismo && <div className="text-xs text-muted-foreground">Mec {f.mecanismo}</div>}
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">{TIPO_LABEL[f.tipo]}</td>
                    <td className="py-2 px-2"><EstadoReporteBadge estado={f.estado} /></td>
                    <td className="py-2 px-2 text-xs text-muted-foreground whitespace-nowrap">{f.enviadoAt ? formatFechaHora(f.enviadoAt) : "—"}</td>
                    <td className="py-2 px-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{describirEvento(f.ultimo)}</span>
                        {seccionLabel(f.ultimo?.seccion) && (
                          <Badge variant="outline" className="text-[10px]">{seccionLabel(f.ultimo?.seccion)}</Badge>
                        )}
                      </div>
                      {f.ultimo && <div className="text-muted-foreground">{formatFechaHora(f.ultimo.created_at)}</div>}
                      {f.ultimo?.comentarios && <div className="mt-0.5 text-muted-foreground line-clamp-2" title={f.ultimo.comentarios}>{f.ultimo.comentarios}</div>}
                    </td>
                  </tr>
                ))}
                {!filtradas.length && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      {isLoading ? "Cargando…" : error ? "No se pudo leer el historial." : "Sin reportes en el motor para estos filtros."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
