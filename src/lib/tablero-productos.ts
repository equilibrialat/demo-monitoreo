import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

// ─────────────────────────────────────────────────────────────────────────────
// Tablero de productos, opción F — capa de datos.
//
// Única fuente: `v_tablero_productos` (grano producto, security_invoker). La
// vista ya excluye las entidades demo y ya recorta por perfil (cadenas solo
// Mec B; asesora y gestor solo Mec A; el resto por RLS). Aquí NO se filtra por
// perfil: solo se agrupa y se aplican los filtros que elige el usuario.
//
// La regla de estado vive en la base (`estado_f`); aquí solo se decide en cuál
// de las cuatro cabeceras cuenta cada valor.
// ─────────────────────────────────────────────────────────────────────────────

export type FilaTablero = Database["public"]["Views"]["v_tablero_productos"]["Row"];

export const QK_TABLERO_F = "tablero-productos-f";

/** Las cuatro cabeceras de color (y filtro de estado) de la pantalla. */
export type EstadoCabecera = "vencido" | "por_vencer" | "en_plazo" | "pagado";

export const ESTADOS_CABECERA: { key: EstadoCabecera; label: string }[] = [
  { key: "vencido", label: "Vencido" },
  { key: "por_vencer", label: "Vence en 15 días" },
  { key: "en_plazo", label: "En plazo" },
  { key: "pagado", label: "Pagado" },
];

/** Cabecera en la que cuenta un `estado_f`. El pre-corte cuenta en "Pagado"
 *  (decisión de Luva, 1-dic-2026). `sin_fecha`, `sin_monto` y cualquier valor
 *  no previsto quedan fuera de las cuatro: devuelve null. */
export function cabeceraDe(estadoF: string | null | undefined): EstadoCabecera | null {
  switch (estadoF) {
    case "vencido":
    case "por_vencer":
    case "en_plazo":
    case "pagado":
      return estadoF;
    case "pre_corte":
      return "pagado";
    default:
      return null;
  }
}

/** Lee todo el alcance que la vista le da a quien consulta. Por páginas: MEL,
 *  Administración y Dirección ya rondan las 900 filas y el tope por lectura es
 *  1000; sin paginar, al pasarlo la lista se cortaría sin avisar. */
export async function fetchTableroProductos(entidadId?: string | null): Promise<FilaTablero[]> {
  const PAGINA = 1000;
  const filas: FilaTablero[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    let q = supabase.from("v_tablero_productos").select("*");
    // ML-02: en "Ver como entidad" quien mira ve todas las entidades por RLS;
    // se acota a la entidad elegida.
    if (entidadId) q = q.eq("entidad_id", entidadId);
    const { data, error } = await q
      .order("contrato_producto_id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < PAGINA) break;
  }
  return filas;
}

/** Culminado de cada contrato según la regla F, por `contrato_id`. Para las
 *  vistas de contratos que deben decir lo mismo que el tablero. Un contrato que
 *  la vista no entrega (entidad demo, fuera del alcance) no aparece en el mapa. */
export type CulminadoF = { culminado: boolean; fecha: string | null };

export async function fetchCulminadosF(): Promise<Map<string, CulminadoF>> {
  const PAGINA = 1000;
  const m = new Map<string, CulminadoF>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await supabase
      .from("v_tablero_productos")
      .select("contrato_id, contrato_culminado, contrato_fecha_culminado, contrato_producto_id")
      .order("contrato_producto_id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    for (const f of data ?? []) {
      if (f.contrato_id) {
        m.set(f.contrato_id, {
          culminado: f.contrato_culminado === true,
          fecha: f.contrato_fecha_culminado,
        });
      }
    }
    if (!data || data.length < PAGINA) break;
  }
  return m;
}

// ── Agrupación ───────────────────────────────────────────────────────────────

export type Casilla = { productos: number; usd: number };
export type PorEstado = Record<EstadoCabecera, Casilla>;

/** Productos que no entran en ninguna de las cuatro cabeceras. */
export type FueraDeTotales = { sinFecha: number; sinMonto: number; otros: number };

export type ContratoTablero = {
  id: string;
  numContrato: string | null;
  proveedor: string | null;
  vencimiento: string | null;
  diasRestantes: number | null;
  culminado: boolean;
  fechaCulminado: string | null;
  fechaUltimoPago: string | null;
  productos: FilaTablero[];
  totalUsd: number;
  porEstado: PorEstado;
};

export type EntidadTablero = {
  id: string;
  nombre: string;
  mecanismo: string | null;
  contratos: ContratoTablero[];
  productos: number;
  totalUsd: number;
  porEstado: PorEstado;
};

export type TableroAgrupado = {
  entidades: EntidadTablero[];
  totales: PorEstado;
  fuera: FueraDeTotales;
  enRevision: number;
  productos: number;
};

function porEstadoVacio(): PorEstado {
  return {
    vencido: { productos: 0, usd: 0 },
    por_vencer: { productos: 0, usd: 0 },
    en_plazo: { productos: 0, usd: 0 },
    pagado: { productos: 0, usd: 0 },
  };
}

function sumar(a: PorEstado, cab: EstadoCabecera, usd: number) {
  a[cab].productos += 1;
  a[cab].usd += usd;
}

/** Más vencidos arriba; a igualdad, más por vencer. */
function ordenUrgencia(a: { porEstado: PorEstado }, b: { porEstado: PorEstado }): number {
  return (
    b.porEstado.vencido.productos - a.porEstado.vencido.productos ||
    b.porEstado.por_vencer.productos - a.porEstado.por_vencer.productos
  );
}

/** Agrupa entidad → contrato → producto y calcula casillas, fichas y totales
 *  sobre las filas recibidas. Quien llama decide qué filas pasan (filtros de
 *  entidad, mecanismo y vencimiento del contrato). */
export function agruparTablero(filas: FilaTablero[]): TableroAgrupado {
  const entidades = new Map<string, EntidadTablero>();
  const contratos = new Map<string, ContratoTablero>();
  const totales = porEstadoVacio();
  const fuera: FueraDeTotales = { sinFecha: 0, sinMonto: 0, otros: 0 };
  let enRevision = 0;

  for (const f of filas) {
    const entidadId = f.entidad_id ?? "";
    const contratoId = f.contrato_id ?? "";
    const usd = Number(f.monto_usd ?? 0);

    let e = entidades.get(entidadId);
    if (!e) {
      e = {
        id: entidadId,
        nombre: f.entidad ?? "—",
        mecanismo: f.mecanismo,
        contratos: [],
        productos: 0,
        totalUsd: 0,
        porEstado: porEstadoVacio(),
      };
      entidades.set(entidadId, e);
    }

    let c = contratos.get(contratoId);
    if (!c) {
      c = {
        id: contratoId,
        numContrato: f.num_contrato,
        proveedor: f.proveedor_nombre,
        vencimiento: f.contrato_vencimiento,
        diasRestantes: f.contrato_dias_restantes,
        culminado: f.contrato_culminado === true,
        fechaCulminado: f.contrato_fecha_culminado,
        fechaUltimoPago: f.contrato_fecha_ultimo_pago,
        productos: [],
        totalUsd: 0,
        porEstado: porEstadoVacio(),
      };
      contratos.set(contratoId, c);
      e.contratos.push(c);
    }

    c.productos.push(f);
    c.totalUsd += usd;
    e.productos += 1;
    e.totalUsd += usd;
    if (f.en_revision) enRevision += 1;

    const cab = cabeceraDe(f.estado_f);
    if (cab) {
      sumar(c.porEstado, cab, usd);
      sumar(e.porEstado, cab, usd);
      sumar(totales, cab, usd);
    } else if (f.estado_f === "sin_fecha") fuera.sinFecha += 1;
    else if (f.estado_f === "sin_monto") fuera.sinMonto += 1;
    else fuera.otros += 1;
  }

  const lista = [...entidades.values()];
  for (const e of lista) {
    for (const c of e.contratos) {
      c.productos.sort((a, b) => (a.num_producto ?? 0) - (b.num_producto ?? 0));
    }
    e.contratos.sort(
      (a, b) =>
        ordenUrgencia(a, b) ||
        (a.numContrato ?? "").localeCompare(b.numContrato ?? "", "es", { numeric: true }),
    );
  }
  lista.sort((a, b) => ordenUrgencia(a, b) || a.nombre.localeCompare(b.nombre, "es"));

  return { entidades: lista, totales, fuera, enRevision, productos: filas.length };
}
