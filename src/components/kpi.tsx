import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Tarjeta KPI compartida (B0-3). Antes copy-paste idéntico en los index de
 * asesora, coordinador-cadenas, coordinador-regional, mel, gestor y
 * administración. value null/undefined → "—" (criterio E0-2).
 */
export function KPI({ icon, label, value, sub, color, hint, leyenda }: {
  icon?: ReactNode;
  label: string;
  value: number | string | null | undefined;
  sub?: string;
  color?: string;
  /** ZOOM-54: definición del rótulo, visible al pasar el mouse (title). */
  hint?: string;
  /** Explicación visible bajo el valor (cómo se compone un %). */
  leyenda?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className={`flex items-center gap-2 text-xs text-muted-foreground ${hint ? "cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2" : ""}`} title={hint}>{icon}{label}</div>
        <div className={`mt-2 text-2xl font-semibold ${color ?? "text-foreground"}`}>{value ?? "—"}</div>
        {sub && <div className="mt-1 text-xs text-muted-foreground" title={hint}>{sub}</div>}
        {leyenda && <div className="mt-2 border-t pt-2">{leyenda}</div>}
      </CardContent>
    </Card>
  );
}
