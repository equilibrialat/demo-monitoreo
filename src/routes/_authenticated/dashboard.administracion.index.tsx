import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { KPI } from "@/components/kpi";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Banknote, FileSignature, ShieldCheck, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { fetchEntidades } from "@/lib/admin-shared";
import { fetchEstadosReporte, estadoDe, contarEstados } from "@/lib/estado-reportes";
import { ultimoTrimestreCerrado, trimestresSelector, etiquetaTrim } from "@/lib/periodo-supervision";
import { AvisoEstados, SelectorPeriodo } from "@/components/estado-reporte-badge";
import { fetchPasosPendientesTipos, type PasoPendiente } from "@/lib/no-objecion";
import { formatPeriodo, ESTADO_LABEL, type EstadoReporte } from "@/lib/reporte-shared";
import { diasHastaFecha } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/")({
  component: Page,
  head: () => ({ meta: [{ title: "Panel — Responsable de Administración" }] }),
});

function Page() {
  // S2: abre en el último trimestre cerrado (el que se está reportando), con selector.
  const [q, setQ] = useState<string>(() => ultimoTrimestreCerrado());
  const trimestres = useMemo(() => trimestresSelector(), []);

  const { data: entidades = [] } = useQuery({ queryKey: ["adm-ent"], queryFn: fetchEntidades });

  // S2 · Administración: estado del trimestral financiero de cada entidad desde el motor.
  // Reemplaza "Desembolsos pendientes": las remesas en 'pendiente' no significan
  // nada pendiente (es el estado con que se registran).
  const { data: estados, error: errEstados, isLoading: cargEstados } = useQuery({
    queryKey: ["adm-estados-fin", q],
    queryFn: () => fetchEstadosReporte(["trimestral_financiero"], q),
  });

  // S2 · Administración: vencimientos desde el módulo vivo `contrato` (la tabla legado
  // `contratos` tiene 0 filas). Misma regla que Contratos vigentes: fin =
  // vigencia_fin ?? fecha_fin; vigentes = sin fin o fin >= hoy; alerta ≤ 30 días.
  const { data: contratos = [] } = useQuery({
    queryKey: ["adm-contrato-vencimientos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contrato" as never)
        .select("id, vigencia_fin, fecha_fin");
      if (error) throw error;
      return (data ?? []) as unknown as Array<{ id: string; vigencia_fin: string | null; fecha_fin: string | null }>;
    },
  });

  // S2 · Administración: líneas SECO con saldo negativo (v_linea_saldo, única fuente de
  // verdad). Solo SECO: en contrapartida (CM y CNM) el exceso es aporte adicional
  // de los socios, no sobregiro.
  const { data: sobregiradas = [] } = useQuery({
    queryKey: ["adm-lineas-seco-sobregiradas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_linea_saldo")
        .select("entidad_id, recurso_ppto_id, saldo_usd")
        .eq("fuente", "SECO")
        .lt("saldo_usd", -0.005);
      if (error) throw error;
      return data ?? [];
    },
  });

  // REC-06b-C: cola REAL de no objeción de Administración — los mismos pasos pendientes
  // del motor que alimentan la bandeja "No objeción trimestral"
  // (v_reporte_paso_pendiente filtrado a su perfil). No usar avance_operativo: ese
  // conteo no es el del motor y engañaba el KPI "Pendientes de revisión".
  const { data: pasosPend = [] } = useQuery({
    queryKey: ["adm-pasos-pendientes"],
    queryFn: () => fetchPasosPendientesTipos(["trimestral_financiero"], "responsable_administracion"),
  });

  // `vigencia_fin` / `fecha_fin` son DATE: se cuenta en días de calendario
  // (diasHastaFecha), no con `new Date('YYYY-MM-DD')`, que la leía como
  // medianoche UTC (día anterior en Lima) y dejaba fuera el contrato que vence hoy.
  const proxVencer = contratos.filter((c) => {
    const f = c.vigencia_fin ?? c.fecha_fin;
    if (!f) return false;
    const dias = diasHastaFecha(f);
    return dias >= 0 && dias <= 30;
  }).length;
  const entSobregiro = new Set(sobregiradas.map((l) => l.entidad_id).filter(Boolean)).size;
  const pendRev = pasosPend.length;
  const conteo = contarEstados(entidades.map((e) => estadoDe(estados, e.id, "trimestral_financiero")));
  const enviados = conteo.enviado + conteo.en_revision + conteo.observado + conteo.aprobado;

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Panel financiero · Administración</h1>
          <p className="text-sm text-muted-foreground">Vista consolidada de revisión y control financiero · {etiquetaTrim(q)}</p>
          <div className="mt-2">
            <SelectorPeriodo value={q} opciones={trimestres} etiqueta={etiquetaTrim} onChange={setQ} label="Trimestre" />
          </div>
          <div className="mt-2"><AvisoEstados error={errEstados} cargando={cargEstados} /></div>
        </div>
        <Badge variant="outline" className="bg-blue-50 text-blue-700">Acceso financiero · {entidades.length} entidades</Badge>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI icon={<ShieldCheck className="h-4 w-4" />} label="Pendientes de revisión" value={pendRev} sub="Validación trimestral" color="text-amber-600" />
        <KPI icon={<Banknote className="h-4 w-4" />} label="Financieros enviados" value={`${enviados} / ${entidades.length}`} sub={`${etiquetaTrim(q)} · ${conteo.observado} observados · ${conteo.aprobado} validados`} color="text-violet-700" />
        <KPI icon={<AlertTriangle className="h-4 w-4" />} label="Líneas SECO sobregiradas" value={sobregiradas.length} sub={`${entSobregiro} entidad${entSobregiro === 1 ? "" : "es"}`} color="text-red-600" />
        <KPI icon={<FileSignature className="h-4 w-4" />} label="Contratos por vencer" value={proxVencer} sub="≤ 30 días" color="text-orange-600" />
      </div>

      {sobregiradas.length > 0 && (
        <Banner tone="red" title="Líneas SECO sobregiradas" body={`${sobregiradas.length} línea${sobregiradas.length > 1 ? "s" : ""} SECO con saldo negativo en ${entSobregiro} entidad${entSobregiro === 1 ? "" : "es"}. La entidad lo resuelve reasignando.`} />
      )}
      <Banner tone="blue" title={`Ciclo de revisión ${etiquetaTrim(q)}`} body="Las entidades tienen plazo de 15 días tras el cierre de trimestre para subir su informe financiero." />

      <PendientesNoObjecion pasos={pasosPend} />
    </div>
  );
}

/**
 * REC-06b-C: cola REAL de no objeción de Administración. Reemplaza el placeholder estático
 * anterior (que no consultaba nada) por un surface de v_reporte_paso_pendiente
 * filtrado a su perfil — el mismo que alimenta la bandeja "No objeción trimestral".
 * Sin BD nueva: reusa fetchPasosPendientesTipos. Cada fila enlaza a la bandeja.
 */
function PendientesNoObjecion({ pasos }: { pasos: PasoPendiente[] }) {
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-sm font-semibold">Pendientes de no objeción</div>
          {pasos.length > 0 && (
            <Link
              to="/dashboard/administracion/trimestral"
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              Ir a la bandeja
            </Link>
          )}
        </div>
        {pasos.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No tienes reportes pendientes de no objeción.
          </p>
        ) : (
          <ul className="mt-3 divide-y">
            {pasos.map((p) => {
              const estadoLabel = ESTADO_LABEL[p.estado as EstadoReporte] ?? p.estado;
              return (
                <li key={p.paso_id}>
                  <Link
                    to="/dashboard/administracion/trimestral"
                    className="flex items-center justify-between gap-3 py-2.5 hover:bg-muted/30 -mx-2 px-2 rounded-md"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{p.entidad ?? "—"}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{formatPeriodo("trimestral", p.periodo)}</span>
                        <span>· Mec {p.mecanismo ?? "—"}</span>
                        {p.es_paso_final && (
                          <Badge variant="secondary" className="text-[10px]">final</Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">{estadoLabel}</Badge>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Banner({ tone, title, body }: { tone: "red"|"amber"|"blue"; title: string; body: string }) {
  const cls = tone === "red" ? "border-red-300 bg-red-50 text-red-900"
    : tone === "amber" ? "border-amber-300 bg-amber-50 text-amber-900"
    : "border-blue-300 bg-blue-50 text-blue-900";
  return (
    <div className={`rounded-md border px-4 py-3 ${cls}`}>
      <div className="text-sm font-semibold">{title}</div>
      <div className="text-xs mt-0.5">{body}</div>
    </div>
  );
}