import { supabase } from "@/integrations/supabase/client";
import { bajarXlsx, cargarExcelJS, ordenarSheetPr } from "@/lib/informe-financiero-excel";
import {
  CAB,
  GUION,
  PRODUCTO,
  TOTAL,
  altoFila,
  cabecera,
  nota,
  nuevaHoja,
  poner,
  ponerPct,
  rango,
  titulo,
  todas,
  una,
  type Hoja,
} from "@/lib/informe-trimestral-tecnico-excel";
import { fetchAvanceMetasAdicionales, fetchMetasAdicionales, type MetaAdicional } from "@/lib/metas-actividad";
import {
  COLUMNAS_MENSUAL,
  SIN_ACTIVIDADES_MENSUAL,
  TITULO_TABLA_MENSUAL,
  armarReporteMensual,
  idsProgramadasEnMes,
  nombreArchivoReporteMensual,
  type ActividadEntrada,
  type ReporteMensualDatos,
} from "@/lib/reporte-mensual-datos";
import { demoExcelJS } from "@/lib/demo-renombrar";

// Excel del reporte mensual técnico (acuerdo del 20-nov-2026: el mensual se
// descarga en Word y en Excel). Mismo contenido y orden que el Word, en una
// sola hoja, con el estilo y los helpers del Excel del trimestral técnico.
//
// Todo se consulta AL HACER CLIC, filtrado por entidad y periodo: trae solo lo
// guardado (lo que la entidad tenga en pantalla sin guardar no entra). No
// escribe en la base. Mismo código para Mec A y Mec B.

export type ParamsReporteMensual = { entidadId: string; periodo: string };

type Entidad = {
  id: string;
  nombre: string;
  nombre_informe: string | null;
  mecanismo: string | null;
  region: string | null;
  cadena_valor: string | null;
};
type Cabecera = {
  resumen_ejecutivo: string | null;
  prioridades: string | null;
  autor_nombre: string | null;
  autor_cargo: string | null;
};
type Actividad = {
  id: string;
  codigo: string | null;
  descripcion: string | null;
  meta_total: number | null;
  unidad_medida: string | null;
  producto_id: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  requiere_reporte_tecnico: boolean | null;
};
type Avance = {
  actividad_id: string;
  periodo: string;
  ejecutado: number | null;
  descripcion_avance: string | null;
  oportunidades: string | null;
  dificultades: string | null;
  medidas_correctivas: string | null;
};

async function leerDatos({ entidadId, periodo }: ParamsReporteMensual) {
  const [entidad, cab, resultados] = await Promise.all([
    una<Entidad>(
      supabase
        .from("entidades")
        .select("id, nombre, nombre_informe, mecanismo, region, cadena_valor")
        .eq("id", entidadId)
        .single(),
    ),
    una<Cabecera | null>(
      supabase
        .from("avance_cabecera")
        .select("resumen_ejecutivo, prioridades, autor_nombre, autor_cargo")
        .eq("entidad_id", entidadId)
        .eq("periodo", periodo)
        .maybeSingle(),
    ),
    una<Array<{ id: string; codigo: string | null; descripcion: string | null }>>(
      supabase.from("resultados").select("id, codigo, descripcion").eq("entidad_id", entidadId),
    ),
  ]);
  const resIds = (resultados ?? []).map((r) => r.id);
  const productos = resIds.length
    ? await una<Array<{ id: string; resultado_id: string; codigo: string | null; descripcion: string | null }>>(
        supabase.from("productos").select("id, resultado_id, codigo, descripcion").in("resultado_id", resIds),
      )
    : [];
  const prodIds = (productos ?? []).map((p) => p.id);
  // Igual que la pantalla: las actividades A0 (requiere_reporte_tecnico = false)
  // no entran al reporte mensual técnico.
  const actividades = (
    prodIds.length
      ? await una<Actividad[]>(
          supabase
            .from("actividades")
            .select(
              "id, codigo, descripcion, meta_total, unidad_medida, producto_id, fecha_inicio, fecha_fin, requiere_reporte_tecnico",
            )
            .in("producto_id", prodIds)
            .order("codigo"),
        )
      : []
  ).filter((a) => a.requiere_reporte_tecnico !== false);
  const actIds = actividades.map((a) => a.id);

  const [avances, cronograma, metasAdic, pcs] = actIds.length
    ? await Promise.all([
        // Meses hasta el del reporte: el del mes y los anteriores, para el acumulado.
        todas<Avance>((desde, hasta) =>
          supabase
            .from("avance_operativo")
            .select(
              "actividad_id, periodo, ejecutado, descripcion_avance, oportunidades, dificultades, medidas_correctivas" as never,
            )
            .in("actividad_id", actIds)
            .lte("periodo", periodo)
            .order("actividad_id")
            .order("periodo")
            .range(desde, hasta),
        ),
        // Solo respaldo de fechas para las actividades sin fecha propia.
        todas<{ actividad_id: string; periodo: string | null }>((desde, hasta) =>
          supabase
            .from("cronograma")
            .select("actividad_id, periodo")
            .in("actividad_id", actIds)
            .order("actividad_id")
            .order("periodo")
            .range(desde, hasta),
        ),
        fetchMetasAdicionales(actIds),
        una<Array<{ actividad_id: string; nombre: string | null; estado: string | null }>>(
          supabase
            .from("producto_conocimiento")
            .select("actividad_id, nombre, estado")
            .in("actividad_id", actIds)
            .eq("periodo_registro", periodo),
        ),
      ])
    : ([[], [], new Map<string, MetaAdicional[]>(), []] as [
        Avance[],
        Array<{ actividad_id: string; periodo: string | null }>,
        Map<string, MetaAdicional[]>,
        Array<{ actividad_id: string; nombre: string | null; estado: string | null }>,
      ]);
  const metaIds = Array.from(metasAdic.values()).flat().map((m) => m.id);
  const avancesMeta = (metaIds.length ? await fetchAvanceMetasAdicionales(metaIds) : []).filter(
    (r) => r.periodo <= periodo,
  );

  // Reportadas = actividades con fila guardada en avance_operativo en el mes.
  const delMes = new Map(avances.filter((a) => a.periodo === periodo).map((a) => [a.actividad_id, a]));
  const acumDe = (actId: string) =>
    avances.reduce((s, r) => (r.actividad_id === actId ? s + Number(r.ejecutado ?? 0) : s), 0);
  const reportadas: ActividadEntrada[] = actividades
    .filter((a) => delMes.has(a.id))
    .map((a) => {
      const av = delMes.get(a.id)!;
      const adic = metasAdic.get(a.id) ?? [];
      const acum = acumDe(a.id);
      return {
        id: a.id,
        codigo: a.codigo,
        descripcion: a.descripcion,
        producto_id: a.producto_id,
        metaTotal: a.meta_total,
        unidad: a.unidad_medida,
        ejecMes: av.ejecutado,
        acum,
        lineas: adic.length
          ? [
              { n_meta: 1, meta: a.meta_total, unidad: a.unidad_medida, ejecMes: av.ejecutado, acum },
              ...adic.map((m) => {
                const filas = avancesMeta.filter((r) => r.actividad_meta_id === m.id);
                return {
                  n_meta: Number(m.n_meta),
                  meta: m.meta,
                  unidad: m.unidad_medida,
                  ejecMes: filas.find((r) => r.periodo === periodo)?.ejecutado,
                  acum: filas.reduce((s, r) => s + Number(r.ejecutado ?? 0), 0),
                };
              }),
            ]
          : null,
        descripcionAvance: av.descripcion_avance,
        dificultades: av.dificultades,
        oportunidades: av.oportunidades,
        medidas: av.medidas_correctivas,
        pcs: (pcs ?? []).filter((p) => p.actividad_id === a.id),
      };
    });

  const datos = armarReporteMensual({
    entidad,
    periodo,
    autorNombre: cab?.autor_nombre,
    autorCargo: cab?.autor_cargo,
    resumenEjecutivo: cab?.resumen_ejecutivo,
    proximosPasos: cab?.prioridades,
    resultados: resultados ?? [],
    productos: productos ?? [],
    reportadas,
    programadasNoReportadas: idsProgramadasEnMes(actividades, cronograma, periodo).filter((id) => !delMes.has(id))
      .length,
  });
  return { datos, nombreArchivo: (entidad.nombre_informe ?? "").trim() || entidad.nombre };
}

// ─── Hoja ───────────────────────────────────────────────────────────────────
// Cód. · Actividad · Meta total · Unidad · Ejec. mes · Acum. · % avance ·
// Descripción · Dificultades · Oportunidades · Medidas · Productos de conocimiento.
const ANCHOS = [10, 32, 12, 16, 11, 11, 11, 55, 38, 38, 34, 32];
const N = ANCHOS.length;
const FMT = "#,##0.##";

function anchoDe(ws: Hoja, c1: number, c2: number): number {
  let a = 0;
  for (let c = c1; c <= c2; c++) a += ws.getColumn(c).width ?? 12;
  return a;
}

export function hojaReporteMensual(wb: import("exceljs").Workbook, d: ReporteMensualDatos) {
  // Paneles fijos: la fila del título y las columnas Cód. y Actividad.
  const ws = nuevaHoja(wb, "Reporte mensual", ANCHOS, { x: 2, y: 1 });
  let r = 1;
  titulo(ws, r, d.titulo, N);
  r += 2;

  // Cabecera en una fila: etiquetas en azul y, debajo, sus valores.
  const tramos: Array<[number, number]> = [[1, 2], [3, 4], [5, 7], [8, 8], [9, 12]];
  d.cabecera.forEach(([etiqueta, valor], i) => {
    const [c1, c2] = tramos[i];
    rango(ws, r, c1, r, c2, etiqueta, CAB);
    rango(ws, r + 1, c1, r + 1, c2, valor);
  });
  ws.getRow(r + 1).height = altoFila(d.cabecera.map(([, v], i) => [v, anchoDe(ws, tramos[i][0], tramos[i][1])]));
  r += 3;

  // Resumen ejecutivo (columnas 1 a 8) y panorama del mes (9 a 12), lado a lado.
  rango(ws, r, 1, r, 8, "Resumen ejecutivo", CAB);
  rango(ws, r, 9, r, 12, "Panorama del mes", CAB);
  r += 1;
  const nPan = d.panorama.length;
  rango(ws, r, 1, r + nPan, 8, d.resumenEjecutivo);
  d.panorama.forEach(([etiqueta, n], i) => {
    rango(ws, r + i, 9, r + i, 11, etiqueta);
    poner(ws, r + i, 12, n, { negrita: true });
  });
  rango(ws, r + nPan, 9, r + nPan, 12, d.leyendaPanorama, { cursiva: true });
  // Alto: el bloque debe alcanzar para el resumen; la leyenda manda en su fila.
  const altoResumen = altoFila([[d.resumenEjecutivo, anchoDe(ws, 1, 8)]]);
  const altoLeyenda = altoFila([[d.leyendaPanorama, anchoDe(ws, 9, 12)]]);
  const altoConteo = Math.max(18, Math.ceil((altoResumen - altoLeyenda) / nPan));
  for (let i = 0; i < nPan; i++) ws.getRow(r + i).height = altoConteo;
  ws.getRow(r + nPan).height = altoLeyenda;
  r += nPan + 2;

  // Tabla por resultado, producto y actividad.
  titulo(ws, r, TITULO_TABLA_MENSUAL, N, 12);
  r += 1;
  if (!d.grupos.length) {
    nota(ws, r, SIN_ACTIVIDADES_MENSUAL, N);
    r += 1;
  } else {
    cabecera(ws, r, [...COLUMNAS_MENSUAL]);
    r += 1;
    const numerica = (fila: number, c: number, v: number | string) =>
      typeof v === "number" ? poner(ws, fila, c, v, { fmt: FMT }) : poner(ws, fila, c, v, { alin: v === GUION ? "center" : "left" });
    d.grupos.forEach((g) => {
      rango(ws, r, 1, r, N, g.resultado, TOTAL);
      ws.getRow(r).height = altoFila([[g.resultado, anchoDe(ws, 1, N)]]);
      r += 1;
      g.productos.forEach((p) => {
        rango(ws, r, 1, r, N, p.producto, PRODUCTO);
        ws.getRow(r).height = altoFila([[p.producto, anchoDe(ws, 1, N)]]);
        r += 1;
        p.actividades.forEach((a) => {
          poner(ws, r, 1, a.codigo);
          poner(ws, r, 2, a.actividad);
          numerica(r, 3, a.meta);
          poner(ws, r, 4, a.unidad);
          numerica(r, 5, a.ejecMes);
          numerica(r, 6, a.acum);
          ponerPct(ws, r, 7, a.pct);
          const textos = [a.descripcion, a.dificultades, a.oportunidades, a.medidas, a.conocimiento];
          textos.forEach((t, i) => poner(ws, r, 8 + i, t, { alin: t === GUION ? "center" : "left" }));
          ws.getRow(r).height = altoFila([
            [a.actividad, ANCHOS[1]],
            [String(a.meta), ANCHOS[2]],
            [a.unidad, ANCHOS[3]],
            [String(a.ejecMes), ANCHOS[4]],
            [String(a.acum), ANCHOS[5]],
            ...textos.map((t, i): [string, number] => [t, ANCHOS[7 + i]]),
          ]);
          r += 1;
        });
      });
    });
  }
  r += 1;

  // Próximos pasos: una sola caja.
  rango(ws, r, 1, r, N, "Próximos pasos", CAB);
  r += 1;
  rango(ws, r, 1, r, N, d.proximosPasos);
  ws.getRow(r).height = altoFila([[d.proximosPasos, anchoDe(ws, 1, N)]]);
}

/** Arma el .xlsx del reporte mensual de la entidad. */
export async function armarReporteMensualExcel(
  p: ParamsReporteMensual,
): Promise<{ bytes: Uint8Array; entidad: string }> {
  const [{ datos, nombreArchivo }, ExcelJS] = await Promise.all([leerDatos(p), cargarExcelJS()]);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Plataforma de monitoreo";
  wb.created = new Date();
  hojaReporteMensual(wb, datos);
  demoExcelJS(wb);
  const buffer = await wb.xlsx.writeBuffer();
  return { bytes: ordenarSheetPr(new Uint8Array(buffer as ArrayBuffer)), entidad: nombreArchivo };
}

/** Arma y descarga el reporte (una descarga por llamada). */
export async function descargarReporteMensualExcel(p: ParamsReporteMensual): Promise<void> {
  const { bytes, entidad } = await armarReporteMensualExcel(p);
  bajarXlsx(bytes, nombreArchivoReporteMensual(entidad, p.periodo, "xlsx"));
}
