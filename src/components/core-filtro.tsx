import { useCoreEntidad, VALOR_SIN_CORE, VALOR_TODOS_CORE } from "@/lib/core-entidad";

/** FE-C5: selector de CORE. No se muestra si no hay asignaciones legibles. */
export function CoreFiltro({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const q = useCoreEntidad();
  const cores = q.data?.cores ?? [];
  if (!cores.length) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <span>CORE:</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
        aria-label="Filtrar por CORE"
      >
        <option value={VALOR_TODOS_CORE}>Todos</option>
        {cores.map((c) => (
          <option key={c.usuarioId} value={c.usuarioId}>
            {c.nombre}
          </option>
        ))}
        <option value={VALOR_SIN_CORE}>Sin CORE asignado</option>
      </select>
    </label>
  );
}
