import { Check, CloudOff, Loader2 } from "lucide-react";
import type { AutosaveStatus } from "@/lib/use-autosave";
import { formatFechaHora } from "@/lib/fecha";

function formatRelative(ts: number | null): string {
  if (!ts) return "";
  const diff = Math.max(0, Date.now() - ts);
  const s = Math.floor(diff / 1000);
  if (s < 5) return "hace un momento";
  if (s < 60) return `hace ${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  return formatFechaHora(new Date(ts).toISOString());
}

export function AutosaveIndicator({
  status,
  lastSavedAt,
  className,
}: {
  status: AutosaveStatus;
  lastSavedAt: number | null;
  className?: string;
}) {
  const base =
    "inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md border " +
    (className ?? "");
  if (status === "saving") {
    return (
      <span className={`${base} bg-muted/30 border-border text-muted-foreground`}>
        <Loader2 className="h-3 w-3 animate-spin" />
        Guardando borrador…
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className={`${base} bg-amber-50 border-amber-200 text-amber-800`}>
        <CloudOff className="h-3 w-3" />
        No se pudo guardar borrador local
      </span>
    );
  }
  if (status === "saved" || lastSavedAt) {
    return (
      <span className={`${base} bg-emerald-50 border-emerald-200 text-emerald-800`}>
        <Check className="h-3 w-3" />
        Borrador guardado · {formatRelative(lastSavedAt)}
      </span>
    );
  }
  return null;
}