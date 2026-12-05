import { tipoGastoInfo } from "@/lib/tipo-gasto";

/**
 * ZOOM-36 — Rótulo de categoría de gasto con su explicación al pasar el
 * mouse. Muestra el recurso (texto libre, Mec A) si existe; si no, la
 * etiqueta legible del tipo de gasto. La descripción sale del catálogo por
 * mecanismo (lib/tipo-gasto); valor desconocido → sin tooltip, sin inventar.
 */
export function TipoGastoLabel({
  recurso,
  tipoGasto,
  mecanismo,
}: {
  recurso?: string | null;
  tipoGasto?: string | null;
  mecanismo?: "A" | "B";
}) {
  const info = tipoGastoInfo(tipoGasto ?? recurso, mecanismo);
  const display = recurso ?? info?.label ?? "—";
  if (!info?.descripcion) return <>{display}</>;
  return (
    <span
      title={info.descripcion}
      className="cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2"
    >
      {display}
    </span>
  );
}
