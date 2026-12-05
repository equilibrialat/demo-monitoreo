import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * FE-C5 — Agrupar o filtrar por CORE (coordinador regional) leyendo
 * `core_entidad` (usuario_id = CORE, entidad_id). P74 abrió su lectura a
 * cadenas, MEL y Dirección (antes solo admin y el propio CORE).
 *
 * El nombre del CORE sale de `usuarios`; si la RLS no deja leerlo, se rotula
 * "CORE 1", "CORE 2"… en orden estable. Sin filas (o sin permiso), la
 * pantalla no muestra el filtro.
 */
export type CoreOpcion = { usuarioId: string; nombre: string };

export type CoreEntidadMapa = {
  cores: CoreOpcion[];
  /** entidad_id → usuarios CORE que la tienen a cargo. */
  coresDeEntidad: Map<string, string[]>;
};

export const VALOR_TODOS_CORE = "todos";
export const VALOR_SIN_CORE = "sin_core";

export async function fetchCoreEntidad(): Promise<CoreEntidadMapa> {
  const { data, error } = await supabase.from("core_entidad" as never).select("usuario_id, entidad_id");
  if (error) throw error;
  const filas = (data ?? []) as unknown as { usuario_id: string; entidad_id: string }[];
  const coresDeEntidad = new Map<string, string[]>();
  for (const f of filas) {
    const l = coresDeEntidad.get(f.entidad_id) ?? [];
    l.push(f.usuario_id);
    coresDeEntidad.set(f.entidad_id, l);
  }
  const ids = Array.from(new Set(filas.map((f) => f.usuario_id))).sort();
  // Nota 25 (prueba 8-nov): el nombre sale de v_core_usuario (P89), que cadenas,
  // MEL y Dirección sí pueden leer; usuarios solo se lee a sí mismo.
  const nombres = new Map<string, string>();
  if (ids.length) {
    const { data: us } = await supabase
      .from("v_core_usuario" as never)
      .select("usuario_id, nombre")
      .in("usuario_id", ids);
    for (const u of (us ?? []) as unknown as { usuario_id: string; nombre: string | null }[]) {
      const n = (u.nombre ?? "").trim();
      if (n) nombres.set(u.usuario_id, n);
    }
  }
  const cores = ids
    .map((id, i) => ({ usuarioId: id, nombre: nombres.get(id) ?? `CORE ${i + 1}` }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return { cores, coresDeEntidad };
}

export function useCoreEntidad() {
  return useQuery({
    queryKey: ["core-entidad-mapa"],
    queryFn: fetchCoreEntidad,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

/** true si la entidad pasa el filtro de CORE elegido. */
export function pasaFiltroCore(
  mapa: CoreEntidadMapa | undefined,
  entidadId: string,
  filtro: string,
): boolean {
  if (!mapa || filtro === VALOR_TODOS_CORE) return true;
  const cores = mapa.coresDeEntidad.get(entidadId) ?? [];
  if (filtro === VALOR_SIN_CORE) return cores.length === 0;
  return cores.includes(filtro);
}

/** Etiqueta de CORE(s) de una entidad, para agrupar. */
export function etiquetaCoreDe(mapa: CoreEntidadMapa | undefined, entidadId: string): string {
  const cores = mapa?.coresDeEntidad.get(entidadId) ?? [];
  if (!cores.length) return "Sin CORE asignado";
  return cores
    .map((id) => mapa!.cores.find((c) => c.usuarioId === id)?.nombre ?? "CORE")
    .join(" · ");
}
