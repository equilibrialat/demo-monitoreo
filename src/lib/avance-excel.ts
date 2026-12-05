import { supabase } from "@/integrations/supabase/client";
import type { ExcelSheet } from "@/lib/export";
import { formatoEtiquetaTipo } from "@/lib/tipo-gasto-etiqueta";
import { topePct } from "@/lib/avance-fisico";
import { topePctFinanciero } from "@/lib/excedente-financiero";
import { buildTree, type FuenteFiltro, type Nivel, type Node, type Row } from "@/lib/avance-arbol";

// Excel de Avance de ejecución: un solo archivo con TODAS las partidas, sin
// depender del filtro de la pantalla (el filtro sirve para mirar; la descarga
// siempre trae todo). Hojas: SECO (desglose por recurso / tipo de gasto), CM y
// CNM (desglose por socio · tipo de gasto). Sin hoja Total.
// Las filas de desglose son INFORMATIVAS: no se suman a subtotales ni totales;
// los totales de cada hoja son los mismos que muestra la pantalla con ese filtro.
// Montos del desglose tal cual vienen de las mismas vistas que usa la pantalla
// (v_avance_consolidado_91 y v_contrapartida_socio_actividad).
//
// Movido tal cual desde components/avance-entidad.tsx (26-oct-2026) para que
// el Informe financiero trimestral (lib/informe-financiero-trimestral) arme las
// mismas hojas. Única adición: la clave oculta `_tipoCod` (código del tipo de
// gasto) en las filas de recurso y de socio, que el informe usa para enlazar
// con los comprobantes del trimestre; no es columna, así que no sale en el
// Excel de Avance.
//
// `rows` son las filas de v_avance_ejecucion de la entidad (las de la pantalla).

type SocioContrapartidaRow = {
  socio: string | null;
  fuente: "SECO" | "CM" | "CNM" | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  tipo_gasto_cat: string | null;
};

type RecursoDetalleRow = {
  resultado: string | null;
  producto: string | null;
  actividad: string | null;
  tipo_gasto_cat: string | null;
  ppto_planificado_usd: number | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  pct_avance: number | null;
  semaforo: string | null;
};

/** METAS-MULT-11: línea por meta de una actividad con varias metas. */
export type LineaMetaExcel = {
  n_meta: number;
  unidad: string | null;
  meta: number | null;
  /** Ejecutado acumulado de la meta. */
  ejecutado: number;
  /** % de la meta, ya con tope 0 a 100 (null: sin meta). */
  pct: number | null;
};

/**
 * `metas` (opcional): líneas por meta de las actividades con varias metas, por
 * código «resultado|producto|actividad» (los mismos de la pantalla). Sin él las
 * hojas salen como siempre (así las pide el Informe financiero trimestral).
 */
export async function armarHojasAvance(
  entidadId: string | null,
  rows: Row[],
  metas?: Map<string, LineaMetaExcel[]>,
): Promise<ExcelSheet[]> {
  if (!entidadId) throw new Error("No hay entidad seleccionada.");
  const r2 = (n: number | null | undefined) => Math.round(Number(n ?? 0) * 100) / 100;
  const p1 = (n: number | null | undefined) =>
    n === null || n === undefined ? "" : Math.round(Number(n) * 10) / 10;

  // Trae todas las filas paginando (PostgREST corta en 1000 por pedido).
  const PAGINA = 1000;
  async function traerTodo<T>(
    armar: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: unknown }>,
    que: string,
  ): Promise<T[]> {
    const out: T[] = [];
    for (let p = 0; ; p++) {
      const { data, error } = await armar(p * PAGINA, p * PAGINA + PAGINA - 1);
      if (error) {
        throw new Error(
          `No se pudo traer ${que} (la consulta falló o tardó demasiado). No se generó el Excel; intenta de nuevo en un momento.`,
        );
      }
      const lote = (data ?? []) as T[];
      out.push(...lote);
      if (lote.length < PAGINA) break;
    }
    return out;
  }

  // Mecanismo y catálogo de tipo de gasto (por mecanismo, nunca enum único).
  const { data: entData } = await supabase
    .from("entidades")
    .select("mecanismo")
    .eq("id", entidadId)
    .maybeSingle();
  const mecRaw = String(entData?.mecanismo ?? "")
    .trim()
    .toUpperCase();
  const mec: "A" | "B" | null = mecRaw === "A" || mecRaw === "B" ? mecRaw : null;
  const { data: catData } = mec
    ? await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", mec)
    : { data: [] as { codigo: string; etiqueta: string; orden: number | null }[] };
  const cat = new Map(
    ((catData ?? []) as { codigo: string; etiqueta: string; orden: number | null }[]).map((c) => [
      c.codigo,
      c,
    ]),
  );
  const etiqueta = (codigo: string | null | undefined): string => {
    const c = (codigo ?? "").trim();
    if (!c) return "Sin clasificar";
    const row = cat.get(c);
    return row ? formatoEtiquetaTipo(mec, row.etiqueta, row.orden) : c;
  };
  const ordenTipo = (codigo: string | null | undefined) => {
    const row = codigo ? cat.get(codigo) : undefined;
    return row?.orden ?? Number.MAX_SAFE_INTEGER;
  };
  // Vocabulario: Mec A "Recurso", Mec B "Tipo de gasto".
  const nivelRecurso = mec === "A" ? "Recurso" : "Tipo de gasto";
  const encabezadoTipo =
    mec === "A" ? "Recurso" : mec === "B" ? "Tipo de gasto" : "Recurso / Tipo de gasto";

  // Pedidos en serie (no en paralelo) para no cargar la base de golpe.
  const recursos = await traerTodo<RecursoDetalleRow>(
    (d, h) =>
      supabase
        .from("v_avance_consolidado_91")
        .select(
          "resultado, producto, actividad, tipo_gasto_cat, ppto_planificado_usd, ppto_vigente_usd, ejecutado_usd, comprometido_usd, saldo_usd, pct_ejecucion, pct_avance, semaforo",
        )
        .eq("entidad_id", entidadId)
        .eq("fuente", "SECO")
        .eq("nivel", "detalle")
        .order("actividad")
        .order("tipo_gasto_cat")
        .range(d, h),
    "el desglose por recurso de SECO",
  );
  const socioPorFuente = async (f: "CM" | "CNM") =>
    traerTodo<SocioContrapartidaRow & { actividad: string | null }>(
      (d, h) =>
        supabase
          .from("v_contrapartida_socio_actividad" as never)
          .select(
            "actividad, socio, fuente, tipo_gasto_cat, ppto_vigente_usd, ejecutado_usd, saldo_usd, pct_ejecucion",
          )
          .eq("entidad_id", entidadId)
          .eq("fuente", f)
          .order("actividad")
          .order("socio")
          .range(d, h),
      `el detalle por socio de ${f}`,
    );
  const sociosCM = await socioPorFuente("CM");
  const sociosCNM = await socioPorFuente("CNM");

  // Recursos SECO por actividad (enlace por los TRES códigos, igual que la
  // pantalla). Se ocultan las líneas sin vigente, ejecutado ni comprometido;
  // con ejecutado sin vigente sí salen (sobre-ejecución real).
  const recursosPorAct = new Map<string, RecursoDetalleRow[]>();
  for (const r of recursos) {
    const visible =
      Number(r.ppto_vigente_usd ?? 0) !== 0 ||
      Number(r.ejecutado_usd ?? 0) !== 0 ||
      Number(r.comprometido_usd ?? 0) !== 0;
    if (!visible) continue;
    const k = `${r.resultado}|${r.producto}|${r.actividad}`;
    const l = recursosPorAct.get(k) ?? [];
    l.push(r);
    recursosPorAct.set(k, l);
  }
  for (const l of recursosPorAct.values()) {
    l.sort((a, b) => {
      if (!a.tipo_gasto_cat !== !b.tipo_gasto_cat) return a.tipo_gasto_cat ? -1 : 1;
      const o = ordenTipo(a.tipo_gasto_cat) - ordenTipo(b.tipo_gasto_cat);
      if (o !== 0) return o;
      return (a.tipo_gasto_cat ?? "").localeCompare(b.tipo_gasto_cat ?? "");
    });
  }

  // Socios por actividad (enlace por código de actividad, igual que la
  // pantalla). Las líneas en 0 de plan y ejecutado se omiten al escribir la hoja.
  const agruparSocios = (lista: (SocioContrapartidaRow & { actividad: string | null })[]) => {
    const m = new Map<string, (SocioContrapartidaRow & { actividad: string | null })[]>();
    for (const r of lista) {
      if (!r.actividad) continue;
      const l = m.get(r.actividad) ?? [];
      l.push(r);
      m.set(r.actividad, l);
    }
    for (const l of m.values()) {
      l.sort((a, b) => {
        const s = (a.socio ?? "").localeCompare(b.socio ?? "");
        if (s !== 0) return s;
        if (!a.tipo_gasto_cat !== !b.tipo_gasto_cat) return a.tipo_gasto_cat ? -1 : 1;
        return etiqueta(a.tipo_gasto_cat).localeCompare(etiqueta(b.tipo_gasto_cat), "es", {
          numeric: true,
        });
      });
    }
    return m;
  };
  const sociosPorAct: Record<
    "CM" | "CNM",
    Map<string, (SocioContrapartidaRow & { actividad: string | null })[]>
  > = {
    CM: agruparSocios(sociosCM),
    CNM: agruparSocios(sociosCNM),
  };

  const filaRecurso = (r: RecursoDetalleRow, conPartida: boolean): Record<string, unknown> => ({
    ...(conPartida ? { partida: "SECO" } : {}),
    nivel: nivelRecurso,
    codigo: r.actividad ?? "",
    concepto: "",
    socio: "",
    tipo: etiqueta(r.tipo_gasto_cat),
    _tipoCod: r.tipo_gasto_cat ?? "",
    planificado: r2(r.ppto_planificado_usd),
    vigente: r2(r.ppto_vigente_usd),
    ejecutado: r2(r.ejecutado_usd),
    comprometido: r2(r.comprometido_usd),
    avance: r2(Number(r.ejecutado_usd ?? 0) + Number(r.comprometido_usd ?? 0)),
    saldo: r2(r.saldo_usd),
    pct_ejec: p1(topePctFinanciero(r.pct_ejecucion)),
    pct_avance: p1(topePctFinanciero(r.pct_avance)),
    sem_fin: r.semaforo ?? "",
    meta_fisica: "",
    unidad: "",
    ejec_fisico: "",
    pct_fisico: "",
    sem_fis: "",
    supera_meta: "",
  });
  // La vista por socio no trae planificado ni comprometido: esas columnas
  // quedan en blanco (no se inventan). "Vigente" es el plan vigente del socio.
  const filaSocio = (
    r: SocioContrapartidaRow & { actividad: string | null },
    f: "CM" | "CNM",
    conPartida: boolean,
  ): Record<string, unknown> => ({
    ...(conPartida ? { partida: f } : {}),
    nivel: "Socio",
    codigo: r.actividad ?? "",
    concepto: "",
    socio: r.socio ?? "",
    tipo: etiqueta(r.tipo_gasto_cat),
    _tipoCod: r.tipo_gasto_cat ?? "",
    planificado: "",
    vigente: r2(r.ppto_vigente_usd),
    ejecutado: r2(r.ejecutado_usd),
    comprometido: "",
    avance: "",
    saldo: r2(r.saldo_usd),
    // QW-02: el % del socio es ejecutado ÷ vigente; sin comprometido no hay
    // % avance acumulado (queda vacío).
    pct_ejec: p1(topePctFinanciero(r.pct_ejecucion)),
    pct_avance: "",
    sem_fin: "",
    meta_fisica: "",
    unidad: "",
    ejec_fisico: "",
    pct_fisico: "",
    sem_fis: "",
    supera_meta: "",
  });

  const NIVEL_ETIQUETA: Record<Nivel, string> = {
    resultado: "Resultado",
    producto: "Producto",
    actividad: "Actividad",
  };

  const armarHoja = (f: FuenteFiltro): ExcelSheet => {
    const conPartida = f === "TODAS";
    const { tree: t, total: tot } = buildTree(rows, f);
    const dataRows: Record<string, unknown>[] = [];
    const pushNode = (n: Node, resCode: string | null, prodCode: string | null) => {
      const a = n.agg;
      // Excel sin filas vacías (Luva, 16-oct-2026): se omite el nivel (y lo
      // que cuelga de él) sin planificado, vigente, ejecutado ni comprometido
      // en esta partida. Plan con avance 0 sí sale; avance sin plan también
      // (sobregiro). El físico no decide: no es por partida y se ve en SECO y Total.
      if (
        Number(a.ppto_planificado_usd) === 0 &&
        Number(a.ppto_vigente_usd) === 0 &&
        Number(a.ejecutado_usd) === 0 &&
        Number(a.comprometido_usd) === 0
      )
        return;
      const esAct = n.level === "actividad";
      // METAS-MULT-11: con varias metas, la meta, la unidad y el ejecutado van
      // en una fila por meta debajo de la actividad (igual que la pantalla); la
      // fila de la actividad conserva su % físico y su semáforo, los de la BD.
      const lineasMeta = esAct
        ? metas?.get(`${(resCode ?? "").trim()}|${(prodCode ?? "").trim()}|${(n.code ?? "").trim()}`)
        : undefined;
      // QW-02e: ejecutado físico por encima de la meta (meta > 0).
      const superaMeta =
        esAct &&
        !lineasMeta &&
        a.meta_fisica != null &&
        a.ejecutado_fisico != null &&
        Number(a.meta_fisica) > 0 &&
        Number(a.ejecutado_fisico) > Number(a.meta_fisica);
      dataRows.push({
        ...(conPartida ? { partida: "Total" } : {}),
        nivel: NIVEL_ETIQUETA[n.level],
        codigo: n.code ?? "",
        concepto: n.desc ?? "",
        socio: "",
        tipo: "",
        planificado: r2(a.ppto_planificado_usd),
        vigente: r2(a.ppto_vigente_usd),
        ejecutado: r2(a.ejecutado_usd),
        comprometido: r2(a.comprometido_usd),
        avance: r2(a.avance_acumulado_usd),
        saldo: r2(a.saldo_usd),
        pct_ejec: p1(topePctFinanciero(a.pct_ejecucion)),
        pct_avance: p1(topePctFinanciero(a.pct_avance)),
        sem_fin: a.semaforo_financiero ?? "",
        meta_fisica: esAct && !lineasMeta ? (a.meta_fisica ?? "") : "",
        unidad: esAct && !lineasMeta ? (a.unidad_fisica ?? "") : "",
        ejec_fisico: esAct && !lineasMeta ? (a.ejecutado_fisico ?? "") : "",
        pct_fisico: esAct ? p1(topePct(a.pct_fisico)) : "",
        sem_fis: esAct ? (a.semaforo_fisico ?? "") : "",
        supera_meta: superaMeta ? "Sí" : "",
      });
      for (const l of lineasMeta ?? []) {
        const m = Number(l.meta ?? 0);
        dataRows.push({
          ...(conPartida ? { partida: "Total" } : {}),
          nivel: "Meta",
          codigo: n.code ?? "",
          concepto: `Meta ${l.n_meta}`,
          socio: "",
          tipo: "",
          planificado: "",
          vigente: "",
          ejecutado: "",
          comprometido: "",
          avance: "",
          saldo: "",
          pct_ejec: "",
          pct_avance: "",
          sem_fin: "",
          meta_fisica: l.meta ?? "",
          unidad: l.unidad ?? "",
          ejec_fisico: r2(l.ejecutado),
          pct_fisico: p1(l.pct),
          sem_fis: "",
          supera_meta: m > 0 && l.ejecutado > m ? "Sí" : "",
        });
      }
      if (esAct && n.code) {
        if (f === "SECO" || f === "TODAS") {
          for (const r of recursosPorAct.get(`${resCode}|${prodCode}|${n.code}`) ?? [])
            dataRows.push(filaRecurso(r, conPartida));
        }
        for (const fs of ["CM", "CNM"] as const) {
          if (f === fs || f === "TODAS") {
            for (const r of sociosPorAct[fs].get(n.code) ?? []) {
              // Línea de socio en 0 de plan y 0 de ejecutado: en pantalla se
              // muestra (línea abierta para registrar); en el Excel no aporta.
              if (Number(r.ppto_vigente_usd ?? 0) === 0 && Number(r.ejecutado_usd ?? 0) === 0)
                continue;
              dataRows.push(filaSocio(r, fs, conPartida));
            }
          }
        }
      }
      const rc = n.level === "resultado" ? n.code : resCode;
      const pc = n.level === "producto" ? n.code : prodCode;
      n.children.forEach((c) => pushNode(c, rc, pc));
    };
    t.forEach((n) => pushNode(n, null, null));
    dataRows.push({
      ...(conPartida ? { partida: "Total" } : {}),
      nivel: "TOTAL",
      codigo: "",
      concepto: `Total (${f === "TODAS" ? "SECO+CM+CNM" : f})`,
      socio: "",
      tipo: "",
      planificado: r2(tot.ppto_planificado_usd),
      vigente: r2(tot.ppto_vigente_usd),
      ejecutado: r2(tot.ejecutado_usd),
      comprometido: r2(tot.comprometido_usd),
      avance: r2(tot.avance_acumulado_usd),
      saldo: r2(tot.saldo_usd),
      pct_ejec: p1(topePctFinanciero(tot.pct_ejecucion)),
      pct_avance: p1(topePctFinanciero(tot.pct_avance)),
      sem_fin: tot.semaforo_financiero ?? "",
      meta_fisica: "",
      unidad: "",
      ejec_fisico: "",
      pct_fisico: "",
      sem_fis: "",
      supera_meta: "",
    });
    const columnas: ExcelSheet["columns"] = [
      ...(conPartida ? [{ header: "Partida", key: "partida", width: 9 }] : []),
      { header: "Nivel", key: "nivel", width: 13 },
      { header: "Código", key: "codigo", width: 10 },
      { header: "Concepto", key: "concepto", width: 48 },
      ...(f === "SECO" ? [] : [{ header: "Socio", key: "socio", width: 26 }]),
      { header: encabezadoTipo, key: "tipo", width: 28 },
      // QW-02: mismo orden y nombres que la pantalla. Franja A (ejecución):
      // Ejecutado · % ejecutado · Semáforo de ejecución. Franja B (avance
      // acumulado, referencial): Comprometido · Avance acumulado · % avance
      // acumulado. (SheetJS CE no escribe relleno de celda: ver handoff.)
      { header: "Planificado (USD)", key: "planificado", width: 18 },
      { header: "Vigente (USD)", key: "vigente", width: 18 },
      { header: "Ejecutado (USD)", key: "ejecutado", width: 16 },
      { header: "% ejecutado", key: "pct_ejec", width: 12 },
      { header: "Semáforo de ejecución", key: "sem_fin", width: 20 },
      { header: "Comprometido (USD)", key: "comprometido", width: 18 },
      { header: "Avance acumulado (USD)", key: "avance", width: 22 },
      { header: "% avance acumulado", key: "pct_avance", width: 18 },
      { header: "Saldo (USD)", key: "saldo", width: 16 },
      { header: "Meta física", key: "meta_fisica", width: 12 },
      { header: "Unidad", key: "unidad", width: 12 },
      { header: "Ejec. físico", key: "ejec_fisico", width: 12 },
      { header: "% físico", key: "pct_fisico", width: 10 },
      { header: "Semáforo fís.", key: "sem_fis", width: 14 },
      { header: "Supera meta física", key: "supera_meta", width: 18 },
    ];
    return { name: f === "TODAS" ? "Total" : f, columns: columnas, rows: dataRows };
  };

  // Sin hoja "Total" (Luva, 25-oct-2026): sumaba SECO con contrapartida y las
  // partidas se reportan por separado. Igual que el botón Total de la pantalla.
  return [armarHoja("SECO"), armarHoja("CM"), armarHoja("CNM")];
}
