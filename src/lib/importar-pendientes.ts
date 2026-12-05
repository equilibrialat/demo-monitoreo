// ─────────────────────────────────────────────────────────────────────────────
// Nota 7 (prueba 8-nov-2026) — Importador desde Excel de las cuentas por pagar y
// por cobrar al cierre (auxiliar_bancos_pendiente, solo Mec B).
//
// Igual que los otros importadores: este módulo solo arma p_filas, genera la
// plantilla y lee el archivo. Todo lo demás (tipo, categoría, fechas, importe,
// duplicados) lo valida fn_importar_auxiliar_bancos_pendiente (P93), con
// p_dry_run = true para la vista previa.
// ─────────────────────────────────────────────────────────────────────────────
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { normalizarEncabezado } from "@/lib/importar-cnm";
import type { ValorCelda } from "@/lib/importar-comprobantes";
import { demoWb } from "@/lib/demo-renombrar";

export const HOJA_PENDIENTES = "Cuentas pendientes";

export const COLUMNAS_PENDIENTES = [
  { clave: "tipo", header: "Tipo", ancho: 14 },
  { clave: "categoria", header: "Categoría", ancho: 32 },
  { clave: "fecha", header: "Fecha", ancho: 12 },
  { clave: "num_documento", header: "N.° de documento", ancho: 18 },
  { clave: "razon_social", header: "Razón social", ancho: 28 },
  { clave: "concepto", header: "Concepto", ancho: 40 },
  { clave: "importe_soles", header: "Importe S/", ancho: 14 },
  { clave: "fecha_subsanacion", header: "Fecha de subsanación", ancho: 18 },
  { clave: "url_sustento", header: "Enlace al sustento", ancho: 36 },
] as const;

export type ClavePendiente = (typeof COLUMNAS_PENDIENTES)[number]["clave"];
export type FilaPendiente = { fila: number } & Record<ClavePendiente, ValorCelda>;

export type ResultadoImportacionPendientes = {
  dry_run: boolean;
  resumen: { total: number; validas: number; con_aviso: number; rechazadas: number; cargadas: number };
  filas: { fila: number; estado: "ok" | "aviso" | "error"; motivo: string | null; id: string | null }[];
};

const CATEGORIAS_LEYENDA: [string, string][] = [
  ["Por cobrar", "IGV por recuperar"],
  ["Por cobrar", "Viáticos por rendir"],
  ["Por cobrar", "Anticipo por depositar"],
  ["Por cobrar", "Costo cuestionado"],
  ["Por cobrar", "Beneficios sociales por devolver"],
  ["Por cobrar", "Otro"],
  ["Por pagar", "Impuestos retenidos SUNAT"],
  ["Por pagar", "Remuneraciones o RHP por pagar"],
  ["Por pagar", "Otro"],
];

export function descargarPlantillaPendientes(nombreArchivo = "Plantilla_cuentas_por_pagar_y_cobrar.xlsx") {
  const instrucciones: ValorCelda[][] = [
    ["CUENTAS POR PAGAR Y POR COBRAR AL CIERRE"],
    ["Una fila por operación pendiente, desde la fila 2 de la hoja \"Cuentas pendientes\". No cambies los encabezados."],
    ["Se registran a la fecha de cierre del trimestre. La misma operación sigue pendiente hasta que pongas su fecha de subsanación."],
    ["Tipo: Por cobrar o Por pagar. Categoría: una de la lista de abajo, según el tipo."],
    ["Fechas en dd/mm/aaaa. Importe en soles, mayor que 0. Concepto obligatorio."],
    ["Primero verás una vista previa: nada se guarda hasta que confirmes."],
    [],
    ["Tipo", "Categoría"],
    ...CATEGORIAS_LEYENDA.map(([t, c]) => [t, c] as ValorCelda[]),
  ];
  const wb = XLSX.utils.book_new();
  const wsI = XLSX.utils.aoa_to_sheet(instrucciones);
  wsI["!cols"] = [{ wch: 18 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, wsI, "Instrucciones");
  const ws = XLSX.utils.aoa_to_sheet([COLUMNAS_PENDIENTES.map((c) => c.header)]);
  ws["!cols"] = COLUMNAS_PENDIENTES.map((c) => ({ wch: c.ancho }));
  XLSX.utils.book_append_sheet(wb, ws, HOJA_PENDIENTES);
  XLSX.writeFile(demoWb(wb), nombreArchivo);
}

const CLAVE_POR_ENCABEZADO = new Map<string, ClavePendiente>(
  COLUMNAS_PENDIENTES.map((c) => [normalizarEncabezado(c.header), c.clave]),
);

function celda(v: unknown): ValorCelda {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.trim() === "" ? null : v;
  if (typeof v === "number" || typeof v === "boolean") return v;
  return String(v);
}

export function leerArchivoPendientes(
  buf: ArrayBuffer,
): { ok: true; filas: FilaPendiente[] } | { ok: false; error: string } {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { cellDates: false });
  } catch {
    return { ok: false, error: "No se pudo leer el archivo. Sube un .xlsx generado desde la plantilla." };
  }
  const nombre = wb.SheetNames.find((n) => normalizarEncabezado(n) === normalizarEncabezado(HOJA_PENDIENTES));
  if (!nombre) return { ok: false, error: `El archivo no tiene la hoja ${HOJA_PENDIENTES}. Usa la plantilla.` };
  const ws = wb.Sheets[nombre];
  if (!ws["!ref"]) return { ok: false, error: `La hoja ${HOJA_PENDIENTES} está vacía.` };
  const filaInicio = XLSX.utils.decode_range(ws["!ref"]).s.r + 1;
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
  const indice = new Map<ClavePendiente, number>();
  ((matriz[0] ?? []) as unknown[]).forEach((h, i) => {
    const k = h == null ? undefined : CLAVE_POR_ENCABEZADO.get(normalizarEncabezado(String(h)));
    if (k && !indice.has(k)) indice.set(k, i);
  });
  const faltan = COLUMNAS_PENDIENTES.filter((c) => !indice.has(c.clave));
  if (faltan.length) {
    return { ok: false, error: `Falta la columna ${faltan.map((c) => c.header).join(", ")}. No cambies los encabezados.` };
  }
  const filas: FilaPendiente[] = [];
  for (let r = 1; r < matriz.length; r++) {
    const celdas = (matriz[r] ?? []) as unknown[];
    const fila = { fila: filaInicio + r } as FilaPendiente;
    let conDato = false;
    for (const c of COLUMNAS_PENDIENTES) {
      const v = celda(celdas[indice.get(c.clave)!]);
      if (v !== null) conDato = true;
      fila[c.clave] = v;
    }
    if (conDato) filas.push(fila);
  }
  return { ok: true, filas };
}

export async function importarPendientes(
  entidadId: string,
  filas: FilaPendiente[],
  dryRun: boolean,
): Promise<ResultadoImportacionPendientes> {
  const { data, error } = await supabase.rpc("fn_importar_auxiliar_bancos_pendiente" as never, {
    p_entidad_id: entidadId,
    p_filas: filas,
    p_dry_run: dryRun,
  } as never);
  if (error) throw error;
  return data as unknown as ResultadoImportacionPendientes;
}
