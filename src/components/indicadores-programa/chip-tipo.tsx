/** DEMO-54 · Etiqueta de qué muestra una pantalla de indicadores: fichas, datos o gráficas. */
import { cn } from "@/lib/utils";

export type TipoVista = "Fichas" | "Datos" | "Gráficas";

export function ChipTipo({ tipo, grupo = "programa" }: { tipo: TipoVista; grupo?: "programa" | "ejecucion" }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        tipo === "Gráficas"
          ? grupo === "programa"
            ? "bg-marca-claro text-primary"
            : "bg-acompana-claro text-acompana"
          : "bg-muted text-slate-700",
      )}
    >
      {tipo}
    </span>
  );
}
