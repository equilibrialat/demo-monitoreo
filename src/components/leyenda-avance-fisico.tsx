import { NOTA_ACUMULADO_FISICO, hayAvanceFisico, type AvanceFisicoEntidad } from "@/lib/avance-fisico";

/**
 * Leyenda visible del "avance técnico/físico promedio" (nota 35, Luva 8-nov):
 * todo % de un panel dice qué es y con qué se compone, a la vista y no solo al
 * pasar el mouse. Los conteos salen de la misma vista que el % (n_actividades_*),
 * no se recalcula nada.
 */
export function LeyendaAvanceFisico({
  filas,
  totalEntidades,
  corte,
  className,
}: {
  /** Fila física de cada entidad del panel (undefined si la vista no la trae). */
  filas: Array<AvanceFisicoEntidad | undefined>;
  totalEntidades: number;
  /** "a hoy" o "al cierre de 2026-Q3". */
  corte: string;
  className?: string;
}) {
  const conAvance = filas.filter((f) => hayAvanceFisico(f));
  const actMeta = conAvance.reduce((s, f) => s + Number(f?.n_actividades_con_meta ?? 0), 0);
  const actAvance = conAvance.reduce((s, f) => s + Number(f?.n_actividades_con_avance ?? 0), 0);
  return (
    <p className={`text-xs leading-relaxed text-muted-foreground ${className ?? ""}`}>
      <span className="font-medium text-foreground">Cómo se calcula:</span> promedio simple de{" "}
      <b>{conAvance.length}</b> de {totalEntidades} entidades (solo las que ya registraron avance; las
      demás no entran). El % de cada entidad sale de sus actividades: ejecutado acumulado ÷ meta total
      de la actividad, con tope de 100 % por actividad. En esas entidades, <b>{actAvance}</b> de{" "}
      {actMeta} actividades con meta tienen avance registrado. Es acumulado {corte}: no es el avance del
      mes ni del trimestre. {NOTA_ACUMULADO_FISICO}
    </p>
  );
}
