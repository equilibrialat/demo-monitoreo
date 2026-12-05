// Historial de comprobantes del trimestral financiero (Mec A y Mec B):
// buscador por número / proveedor y etiquetas informativas de "pago partido" y
// "comprobante compartido". Todo se calcula en pantalla con las filas que la
// pantalla ya cargó: no valida, no bloquea y no toca datos ni saldos.

// Quita espacios y guiones, ignora mayúsculas y tildes: "e001 12" ≡ "E001-12".
export function normalizarBusqueda(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[\s-]+/g, "")
    .toUpperCase();
}

// Busca por número de comprobante o por proveedor (normalizados).
export function coincideBusqueda(
  q: string,
  numDoc: string | null | undefined,
  proveedor: string | null | undefined,
): boolean {
  const n = normalizarBusqueda(q);
  if (!n) return true;
  return normalizarBusqueda(numDoc).includes(n) || normalizarBusqueda(proveedor).includes(n);
}

// Lo mínimo de cada fila para agrupar. `productoKey` identifica el producto de
// contrato (null = gasto directo, sin contrato).
export type FilaHistorial = {
  id: string;
  numDoc: string | null;
  proveedor: string | null;
  productoKey: string | null;
  productoLabel: string | null;
  createdAt: string | null;
  fecha: string | null;
  totalSoles: number | null;
  totalUsd: number | null;
  // Solo Mec B: remesa de la fila.
  remesa?: string | null;
};

export type EtiquetaPartido = {
  parte: number;
  de: number;
  totalSoles: number;
  totalUsd: number | null;
  partes: FilaHistorial[];
};
export type EtiquetaCompartido = {
  productos: string[];
  totalSoles: number;
  totalUsd: number | null;
};
export type EtiquetasFila = { partido?: EtiquetaPartido; compartido?: EtiquetaCompartido };

export type EtiquetasHistorial = {
  porId: Map<string, EtiquetasFila>;
  // Clave de grupo (número + proveedor normalizados) de las filas repetidas;
  // las filas sueltas no están. Sirve para mostrar juntas las filas del mismo número.
  grupoPorId: Map<string, string>;
  // Grupos de gasto directo (sin producto de contrato) con mismo número y
  // proveedor: no se etiquetan, solo se informan.
  gastoDirectoRepetidos: FilaHistorial[][];
};

function claveGrupo(f: FilaHistorial): string | null {
  const num = normalizarBusqueda(f.numDoc);
  if (!num) return null;
  return `${num}|${normalizarBusqueda(f.proveedor)}`;
}

function sumar(filas: FilaHistorial[]): { soles: number; usd: number | null } {
  const soles = filas.reduce((s, f) => s + Number(f.totalSoles ?? 0), 0);
  const conUsd = filas.filter((f) => f.totalUsd != null);
  const usd = conUsd.length ? conUsd.reduce((s, f) => s + Number(f.totalUsd), 0) : null;
  return { soles, usd };
}

// Orden de registro: created_at, luego fecha, luego id (estable).
function porRegistro(a: FilaHistorial, b: FilaHistorial): number {
  return (
    (a.createdAt ?? "").localeCompare(b.createdAt ?? "") ||
    (a.fecha ?? "").localeCompare(b.fecha ?? "") ||
    a.id.localeCompare(b.id)
  );
}

export function calcularEtiquetas(filas: FilaHistorial[]): EtiquetasHistorial {
  const grupos = new Map<string, FilaHistorial[]>();
  for (const f of filas) {
    const k = claveGrupo(f);
    if (!k) continue;
    const g = grupos.get(k);
    if (g) g.push(f);
    else grupos.set(k, [f]);
  }

  const porId = new Map<string, EtiquetasFila>();
  const grupoPorId = new Map<string, string>();
  const gastoDirectoRepetidos: FilaHistorial[][] = [];
  const etiquetaDe = (id: string) => {
    let e = porId.get(id);
    if (!e) { e = {}; porId.set(id, e); }
    return e;
  };

  for (const [k, g] of grupos) {
    if (g.length < 2) continue;
    g.forEach((f) => grupoPorId.set(f.id, k));

    const directos = g.filter((f) => !f.productoKey);
    if (directos.length >= 2) gastoDirectoRepetidos.push(directos);

    const porProducto = new Map<string, FilaHistorial[]>();
    for (const f of g) {
      if (!f.productoKey) continue;
      const p = porProducto.get(f.productoKey);
      if (p) p.push(f);
      else porProducto.set(f.productoKey, [f]);
    }

    // Pago partido: mismo número, proveedor y producto en 2+ filas.
    for (const partes of porProducto.values()) {
      if (partes.length < 2) continue;
      const orden = [...partes].sort(porRegistro);
      const t = sumar(orden);
      orden.forEach((f, i) => {
        etiquetaDe(f.id).partido = {
          parte: i + 1,
          de: orden.length,
          totalSoles: t.soles,
          totalUsd: t.usd,
          partes: orden,
        };
      });
    }

    // Comprobante compartido: mismo número y proveedor en productos distintos.
    if (porProducto.size >= 2) {
      const conProducto = g.filter((f) => !!f.productoKey);
      const t = sumar(conProducto);
      const productos = Array.from(porProducto.values()).map(
        (p) => p[0].productoLabel ?? "Producto sin nombre",
      );
      conProducto.forEach((f) => {
        etiquetaDe(f.id).compartido = { productos, totalSoles: t.soles, totalUsd: t.usd };
      });
    }
  }

  return { porId, grupoPorId, gastoDirectoRepetidos };
}

// Deja juntas las filas del mismo número (y proveedor): cada grupo ocupa el
// lugar de su primera fila en el orden recibido y adentro va por registro.
export function agruparJuntas<T>(
  filas: T[],
  id: (f: T) => string,
  grupoPorId: Map<string, string>,
  registro: (f: T) => FilaHistorial,
): T[] {
  const bloques: T[][] = [];
  const bloquePorGrupo = new Map<string, T[]>();
  for (const f of filas) {
    const k = grupoPorId.get(id(f));
    if (!k) { bloques.push([f]); continue; }
    const b = bloquePorGrupo.get(k);
    if (b) b.push(f);
    else { const nb = [f]; bloquePorGrupo.set(k, nb); bloques.push(nb); }
  }
  return bloques.flatMap((b) =>
    b.length < 2 ? b : [...b].sort((x, y) => porRegistro(registro(x), registro(y))),
  );
}
