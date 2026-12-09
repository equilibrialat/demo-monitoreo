/**
 * DEMO-53 · Trae todas las filas de una consulta de PostgREST paginando de a
 * 1000 (el tope de filas por consulta de Supabase). `armar` debe devolver la
 * consulta ya filtrada; aquí solo se le agrega el rango.
 */
export async function traerTodo<T>(armar: () => any, tope = 20000): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; desde < tope; desde += 1000) {
    const { data, error } = await armar().range(desde, desde + 999);
    if (error) throw error;
    filas.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return filas;
}
