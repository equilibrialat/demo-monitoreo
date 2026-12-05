import { Badge } from "@/components/ui/badge";
import { ESTADO_LABEL, estadoClasses, type EstadoReporte } from "@/lib/reporte-shared";
import { ESTADO_TRIM_LABEL, estadoTrimClasses, type EstadoTrimestral } from "@/lib/estado-trimestral";

/** S2 · A5: pastilla del estado de un reporte en el motor (6 estados, sin traducciones propias). */
export function EstadoReporteBadge({ estado, prefijo }: { estado: EstadoReporte; prefijo?: string }) {
  return (
    <Badge variant="outline" className={`text-[11px] font-medium border-transparent ${estadoClasses(estado)}`}>
      {prefijo ? `${prefijo}: ` : ""}
      {ESTADO_LABEL[estado]}
    </Badge>
  );
}

/**
 * SUP-EST-01: pastilla del estado visible del trimestral (v_estado_reporte_trimestral).
 * `financiero` rotula 'aprobado' como "Validado" (FE-3). `sinDatos` agrega "· sin registros".
 */
export function EstadoTrimestralBadge({
  estado,
  sinDatos,
  financiero,
}: {
  estado: EstadoTrimestral;
  sinDatos?: boolean;
  financiero?: boolean;
}) {
  const label = financiero && estado === "aprobado" ? "Validado" : ESTADO_TRIM_LABEL[estado];
  return (
    <Badge variant="outline" className={`text-[11px] font-medium border-transparent ${estadoTrimClasses(estado)}`}>
      {label}
      {sinDatos ? " · sin registros" : ""}
    </Badge>
  );
}

/** Selector de periodo (mes o trimestre) para los paneles de supervisión. */
export function SelectorPeriodo({
  value,
  opciones,
  etiqueta,
  onChange,
  label = "Periodo",
}: {
  value: string;
  opciones: string[];
  etiqueta: (p: string) => string;
  onChange: (p: string) => void;
  label?: string;
}) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground"
      >
        {opciones.map((p) => (
          <option key={p} value={p}>{etiqueta(p)}</option>
        ))}
      </select>
    </label>
  );
}

/**
 * Aviso cuando no se pudo leer el estado de los reportes. Sin esto, un error de
 * red o de permisos dejaba todo en "No iniciado" sin que nada lo dijera.
 */
export function AvisoEstados({ error, cargando }: { error?: unknown; cargando?: boolean }) {
  if (error) {
    return (
      <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900">
        No se pudo leer el estado de los reportes. Los contadores y estados de esta pantalla no son confiables; recarga la página.
      </div>
    );
  }
  if (cargando) return <div className="text-xs text-muted-foreground">Leyendo el estado de los reportes…</div>;
  return null;
}
