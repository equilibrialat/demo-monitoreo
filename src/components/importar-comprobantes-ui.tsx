import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { hoyLima, periodoDesdeFecha } from "@/lib/fecha";
import type { EstadoFilaImportacion, ValorCelda } from "@/lib/importar-comprobantes";

// ─────────────────────────────────────────────────────────────────────────────
// IMP-02 — Piezas de pantalla comunes a los importadores de comprobantes
// (Mec B: dashboard.entidad.importar-comprobantes; Mec A:
// dashboard.entidad.importar-comprobantes-mec-a). Solo presentación.
// ─────────────────────────────────────────────────────────────────────────────

// Estados del financiero trimestral (reporte_cabecera) en ruta de aprobación.
// Solo presentación (igual que ocultar "Agregar"); el candado real es de la BD.
export const ESTADO_EN_RUTA_LABEL: Record<string, string> = {
  enviado: "enviado",
  en_revision: "en revisión",
  aprobado: "aprobado",
};

export const ESTADO_FILA: Record<EstadoFilaImportacion, { label: string; cls: string }> = {
  ok: { label: "Se carga", cls: "bg-emerald-100 text-emerald-800" },
  aviso: { label: "Se carga con aviso", cls: "bg-amber-100 text-amber-800" },
  error: { label: "No se carga", cls: "bg-red-100 text-red-800" },
};

export type FiltroEstado = "todos" | EstadoFilaImportacion;

/** Trimestre 'YYYY-QN' anterior. */
export function trimestreAnterior(q: string): string {
  const [yStr, qStr] = q.split("-Q");
  let y = Number(yStr);
  let n = Number(qStr) - 1;
  if (n < 1) {
    n = 4;
    y -= 1;
  }
  return `${y}-Q${n}`;
}

/** Las mismas 8 opciones del selector del trimestral (el actual y los 7
 *  anteriores), con el trimestre de hoy en Lima. */
export function listarTrimestres(count = 8): string[] {
  const out: string[] = [];
  let q = periodoDesdeFecha(hoyLima());
  for (let i = 0; i < count; i++) {
    out.push(q);
    q = trimestreAnterior(q);
  }
  return out;
}

export function valorParaMostrar(v: ValorCelda | undefined): string {
  if (v == null) return "";
  if (typeof v === "number") {
    return v.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(v);
}

export function textoCelda(v: ValorCelda | undefined): string {
  return v == null ? "" : String(v);
}

export function AvisoError({ texto }: { texto: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
      <span className="whitespace-pre-wrap">{texto}</span>
    </div>
  );
}

export function BotonFiltro({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md border px-2.5 py-1 text-xs",
        activo
          ? "border-foreground bg-background font-medium"
          : "border-border text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** Píldora de estado de una fila del resultado. */
export function EstadoFilaPill({ estado }: { estado: EstadoFilaImportacion }) {
  const est = ESTADO_FILA[estado] ?? ESTADO_FILA.error;
  return (
    <span className={cn("inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs", est.cls)}>
      {est.label}
    </span>
  );
}
