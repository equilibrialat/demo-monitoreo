import * as XLSX from "xlsx";
import {
  cargarContextoDetalle,
  hojaDetalleFinanciero,
  NOMBRE_HOJA_DETALLE,
  NOMBRE_HOJA_GUIA,
  type ContextoDetalle,
  type PartidaDetalle,
} from "@/lib/detalle-financiero";
import { demoWb } from "@/lib/demo-renombrar";

// Descargas del financiero trimestral fuera de la pantalla de la entidad:
//   - ZIP por partida del administrador (hojaPartidaTrimestre),
//   - tablero de Dirección (descargarFinancieroTrimestre: un Excel, una hoja
//     por partida).
// Las dos usan el mismo orden y los mismos nombres de columna que el botón
// "Descargar detalle financiero" del trimestral (lib/detalle-financiero), por
// partida y mecanismo, filtradas por entidad y trimestre.

export type PartidaDescarga = PartidaDetalle;

export const NOMBRE_HOJA_PARTIDA: Record<PartidaDescarga, string> = NOMBRE_HOJA_DETALLE;
export { NOMBRE_HOJA_GUIA };

/**
 * Arma (sin descargar) la hoja de UNA partida para una entidad y trimestre.
 * La usa la descarga masiva del administrador.
 */
export async function hojaPartidaTrimestre(params: {
  entidadId: string;
  mecanismo: "A" | "B";
  periodo: string;
  partida: PartidaDescarga;
  ctx?: ContextoDetalle;
}): Promise<{ hoja: XLSX.WorkSheet; guia: XLSX.WorkSheet; registros: number }> {
  return hojaDetalleFinanciero(params);
}

/** Catálogos del mecanismo, para no pedirlos una vez por entidad en la descarga masiva. */
export const cargarContextoDescarga = cargarContextoDetalle;

/** Genera y descarga el Excel. Devuelve cuántos registros trae cada partida. */
export async function descargarFinancieroTrimestre(params: {
  entidadId: string;
  entidadNombre: string;
  mecanismo: "A" | "B";
  periodo: string;
}): Promise<{ seco: number; cm: number; cnm: number }> {
  const { entidadId, entidadNombre, mecanismo, periodo } = params;
  const ctx = await cargarContextoDetalle(mecanismo);
  const wb = XLSX.utils.book_new();
  const n: Record<PartidaDescarga, number> = { SECO: 0, CM: 0, CNM: 0 };
  const guias: Array<[PartidaDescarga, XLSX.WorkSheet]> = [];
  for (const partida of ["SECO", "CM", "CNM"] as const) {
    const { hoja, guia, registros } = await hojaDetalleFinanciero({
      entidadId,
      mecanismo,
      periodo,
      partida,
      ctx,
    });
    n[partida] = registros;
    XLSX.utils.book_append_sheet(wb, hoja, NOMBRE_HOJA_PARTIDA[partida]);
    guias.push([partida, guia]);
  }
  // Una guía por partida, después de las tres hojas de datos.
  for (const [partida, guia] of guias) XLSX.utils.book_append_sheet(wb, guia, `Guía ${partida}`);
  const nombre = entidadNombre.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60);
  XLSX.writeFile(demoWb(wb), `Financiero_trimestral_${nombre}_${periodo}.xlsx`);
  return { seco: n.SECO, cm: n.CM, cnm: n.CNM };
}
