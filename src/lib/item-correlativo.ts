// N° de ítem correlativo del financiero trimestral (tablas de comprobantes y
// valorizaciones CNM, Mec A y Mec B).
//
// Se calcula, no se guarda: 1..n por partida (SECO, CM, CNM) dentro del
// trimestre cargado, ANTES de aplicar los filtros de pantalla, para que una
// fila conserve su número aunque se busque o se filtre. Orden: fecha del
// registro ascendente, luego fecha de creación, luego id. La tabla y el Excel
// leen el mismo `item` guardado en la fila.

export type ClaveItem = {
  id: string;
  // Fecha del registro: comprobante → fecha; CNM → fecha_fin.
  fecha: string | null;
  createdAt: string | null;
};

// Sin fecha va al final (no debería pasar: la BD la exige).
function cmp(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a < b ? -1 : 1;
}

export function compararItem(a: ClaveItem, b: ClaveItem): number {
  return cmp(a.fecha, b.fecha) || cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id);
}

// Devuelve las filas en orden de ítem con `item` agregado. `partida` null =
// la fila no se numera (item null, p. ej. comprobantes viejos con fuente CNM).
// En la vista Total el orden común deja cada partida ascendente.
export function numerarPorPartida<T>(
  filas: readonly T[],
  partida: (f: T) => string | null,
  clave: (f: T) => ClaveItem,
): Array<T & { item: number | null }> {
  const contador = new Map<string, number>();
  return [...filas]
    .sort((a, b) => compararItem(clave(a), clave(b)))
    .map((f) => {
      const p = partida(f);
      if (p == null) return { ...f, item: null };
      const n = (contador.get(p) ?? 0) + 1;
      contador.set(p, n);
      return { ...f, item: n };
    });
}
