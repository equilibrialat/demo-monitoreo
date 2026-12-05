import { colorAvance } from "@/lib/semaforo";
import { excedenteUsd } from "@/lib/excedente-financiero";

// Árbol Resultado > Producto > Actividad del Avance de ejecución, con la
// agregación por partida. Movido tal cual desde components/avance-entidad.tsx
// (26-oct-2026) para que el Informe financiero trimestral (lib/informe-
// financiero-trimestral) arme las mismas hojas que la pantalla, sin duplicar.
// Sin cambios de lógica.

export type Fuente = "SECO" | "CM" | "CNM";
export type FuenteFiltro = Fuente | "TODAS";
export type Nivel = "resultado" | "producto" | "actividad";
export type SemaforoRaw = "verde" | "amarillo" | "rojo" | "sin_meta" | "sin_ppto" | null;

export interface Row {
  fuente: Fuente;
  entidad_id: string;
  entidad: string | null;
  resultado: string | null;
  resultado_desc: string | null;
  producto: string | null;
  producto_desc: string | null;
  actividad: string | null;
  actividad_desc: string | null;
  nivel: Nivel;
  ppto_planificado_usd: number | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  avance_acumulado_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  pct_avance: number | null;
  semaforo_financiero: SemaforoRaw;
  meta_fisica: number | null;
  ejecutado_fisico: number | null;
  pct_fisico: number | null;
  semaforo_fisico: SemaforoRaw;
  unidad_fisica: string | null;
}

/**
 * Aggregated row used at any level of the tree. Holds financial values
 * (possibly summed across fuentes when filter = TODAS) and physical values
 * (taken once, not summed across fuentes).
 */
export interface AggRow {
  ppto_planificado_usd: number;
  ppto_vigente_usd: number;
  ejecutado_usd: number;
  comprometido_usd: number;
  avance_acumulado_usd: number;
  saldo_usd: number;
  /** QW-02: ejecutado ÷ vigente × 100 (define el semáforo financiero). */
  pct_ejecucion: number | null;
  pct_avance: number | null;
  semaforo_financiero: SemaforoRaw;
  /** F1B-07: monto que pasa del vigente, por fuente (solo las que pasan). */
  excedentes: Array<{ fuente: Fuente; monto: number }>;
  meta_fisica: number | null;
  ejecutado_fisico: number | null;
  pct_fisico: number | null;
  semaforo_fisico: SemaforoRaw;
  unidad_fisica: string | null;
}

export interface Node {
  key: string;
  level: Nivel;
  code: string | null;
  desc: string | null;
  agg: AggRow;
  children: Node[];
}

export function emptyAgg(): AggRow {
  return {
    ppto_planificado_usd: 0,
    ppto_vigente_usd: 0,
    ejecutado_usd: 0,
    comprometido_usd: 0,
    avance_acumulado_usd: 0,
    saldo_usd: 0,
    pct_ejecucion: null,
    pct_avance: null,
    semaforo_financiero: null,
    excedentes: [],
    meta_fisica: null,
    ejecutado_fisico: null,
    pct_fisico: null,
    semaforo_fisico: null,
    unidad_fisica: null,
  };
}

export function aggregateRows(rows: Row[], fuenteFilter: FuenteFiltro): AggRow {
  // Financial: sum; Physical: take from any one row (same across fuentes).
  const agg = emptyAgg();
  const finRows = fuenteFilter === "TODAS" ? rows : rows.filter((r) => r.fuente === fuenteFilter);
  for (const r of finRows) {
    agg.ppto_planificado_usd += Number(r.ppto_planificado_usd ?? 0);
    agg.ppto_vigente_usd += Number(r.ppto_vigente_usd ?? 0);
    agg.ejecutado_usd += Number(r.ejecutado_usd ?? 0);
    agg.comprometido_usd += Number(r.comprometido_usd ?? 0);
    agg.avance_acumulado_usd += Number(r.avance_acumulado_usd ?? 0);
    agg.saldo_usd += Number(r.saldo_usd ?? 0);
  }
  agg.pct_avance =
    agg.ppto_vigente_usd > 0 ? (agg.avance_acumulado_usd / agg.ppto_vigente_usd) * 100 : null;
  // QW-01: el semáforo financiero va sobre pct_ejecucion (ejecutado ÷ vigente),
  // igual que la vista; pct_avance (incluye comprometido) no define el color.
  const pctEjecucion =
    agg.ppto_vigente_usd > 0 ? (agg.ejecutado_usd / agg.ppto_vigente_usd) * 100 : null;
  agg.pct_ejecucion = pctEjecucion;
  agg.semaforo_financiero = agg.ppto_vigente_usd === 0 ? "sin_ppto" : colorAvance(pctEjecucion);
  // F1B-07: excedente por fuente (avance acumulado − vigente), para explicar
  // lo que pasa de 100 % sin mostrar el % por encima del tope.
  for (const f of ["SECO", "CM", "CNM"] as const) {
    const deF = finRows.filter((r) => r.fuente === f);
    if (!deF.length) continue;
    const monto = excedenteUsd(
      deF.reduce((s, r) => s + Number(r.avance_acumulado_usd ?? 0), 0),
      deF.reduce((s, r) => s + Number(r.ppto_vigente_usd ?? 0), 0),
    );
    if (monto > 0) agg.excedentes.push({ fuente: f, monto });
  }

  // Physical: same across fuentes — take the first non-null
  const phys = rows.find(
    (r) => r.meta_fisica !== null || r.pct_fisico !== null || r.semaforo_fisico !== null,
  );
  if (phys) {
    agg.meta_fisica = phys.meta_fisica;
    agg.ejecutado_fisico = phys.ejecutado_fisico;
    agg.pct_fisico = phys.pct_fisico;
    agg.semaforo_fisico = phys.semaforo_fisico;
    agg.unidad_fisica = phys.unidad_fisica;
  }
  return agg;
}

export function buildTree(
  rows: Row[],
  fuenteFilter: FuenteFiltro,
): { tree: Node[]; total: AggRow } {
  // Filter by nivel and group
  const resMap = new Map<
    string,
    {
      desc: string | null;
      rows: Row[];
      productos: Map<
        string,
        {
          desc: string | null;
          rows: Row[];
          actividades: Map<string, { desc: string | null; rows: Row[] }>;
        }
      >;
    }
  >();

  for (const r of rows) {
    if (!r.resultado) continue;
    let res = resMap.get(r.resultado);
    if (!res) {
      res = { desc: r.resultado_desc, rows: [], productos: new Map() };
      resMap.set(r.resultado, res);
    }
    if (!res.desc && r.resultado_desc) res.desc = r.resultado_desc;
    if (r.nivel === "resultado") res.rows.push(r);

    if (r.producto) {
      let prod = res.productos.get(r.producto);
      if (!prod) {
        prod = { desc: r.producto_desc, rows: [], actividades: new Map() };
        res.productos.set(r.producto, prod);
      }
      if (!prod.desc && r.producto_desc) prod.desc = r.producto_desc;
      if (r.nivel === "producto") prod.rows.push(r);

      if (r.actividad && r.nivel === "actividad") {
        let act = prod.actividades.get(r.actividad);
        if (!act) {
          act = { desc: r.actividad_desc, rows: [] };
          prod.actividades.set(r.actividad, act);
        }
        if (!act.desc && r.actividad_desc) act.desc = r.actividad_desc;
        act.rows.push(r);
      }
    }
  }

  const tree: Node[] = [];
  const allResRows: Row[] = [];
  for (const [resCode, res] of Array.from(resMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    allResRows.push(...res.rows);
    const prodNodes: Node[] = [];
    for (const [prodCode, prod] of Array.from(res.productos.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const actNodes: Node[] = [];
      for (const [actCode, act] of Array.from(prod.actividades.entries()).sort((a, b) =>
        a[0].localeCompare(b[0]),
      )) {
        actNodes.push({
          key: `a:${resCode}|${prodCode}|${actCode}`,
          level: "actividad",
          code: actCode,
          desc: act.desc,
          agg: aggregateRows(act.rows, fuenteFilter),
          children: [],
        });
      }
      prodNodes.push({
        key: `p:${resCode}|${prodCode}`,
        level: "producto",
        code: prodCode,
        desc: prod.desc,
        agg: aggregateRows(prod.rows, fuenteFilter),
        children: actNodes,
      });
    }
    tree.push({
      key: `r:${resCode}`,
      level: "resultado",
      code: resCode,
      desc: res.desc,
      agg: aggregateRows(res.rows, fuenteFilter),
      children: prodNodes,
    });
  }

  const total = aggregateRows(allResRows, fuenteFilter);
  return { tree, total };
}
