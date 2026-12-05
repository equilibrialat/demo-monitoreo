import { fetchCabecerasControl } from "@/lib/no-objecion";
import { fetchEntidadesConMensualIniciado } from "@/lib/mel-shared";
import { estadoDesdeMotor, fetchEnviosTrimestre, type EstadoEnvio } from "@/lib/dg-envios";
import { demoDocxBlob } from "@/lib/demo-renombrar";

// Apoyo de la descarga masiva de reportes técnicos del admin (Word por entidad
// dentro de un ZIP). El Word de cada entidad lo genera su propio reporte
// (MensualView / TrimestralView montados ocultos); aquí solo va:
//   · el estado de cada reporte, para ponerlo en el nombre del archivo, con la
//     misma regla que el tablero de Dirección (motor de no objeción; sin envío
//     y con contenido = borrador);
//   · el Word vacío de las entidades que no tienen reporte en el período.

export type TipoTecnico = "mensual" | "trimestral";

/** Etiqueta del estado en el nombre del archivo. */
export const ESTADO_EN_ARCHIVO: Record<EstadoEnvio, string> = {
  sin_avance: "sin-reporte",
  elaborando: "borrador",
  enviado: "enviado",
  observado: "observado",
  aprobado: "aprobado",
};

/** Estado del reporte técnico de cada entidad en el período. */
export async function fetchEstadosTecnicos(
  tipo: TipoTecnico,
  entidadIds: string[],
  periodo: string,
): Promise<Map<string, EstadoEnvio>> {
  const out = new Map<string, EstadoEnvio>();
  if (!entidadIds.length) return out;
  if (tipo === "trimestral") {
    const envios = await fetchEnviosTrimestre(entidadIds, periodo);
    entidadIds.forEach((id) => out.set(id, envios.get(id)?.tec.estado ?? "sin_avance"));
    return out;
  }
  const [cabeceras, conContenido] = await Promise.all([
    fetchCabecerasControl(["mensual"], periodo),
    fetchEntidadesConMensualIniciado(entidadIds, periodo),
  ]);
  const motor = new Map(cabeceras.map((c) => [c.entidad_id, c.estado as string | null]));
  entidadIds.forEach((id) => out.set(id, estadoDesdeMotor(motor.get(id) ?? null, conContenido.has(id))));
  return out;
}

/** Word de una entidad sin reporte en el período: encabezado y leyenda. */
export async function wordSinReporte(params: {
  tipo: TipoTecnico;
  entidadNombre: string;
  mecanismo: "A" | "B";
  periodo: string;
}): Promise<Blob> {
  const { Document, Packer, Paragraph, HeadingLevel } = await import("docx");
  const titulo = params.tipo === "mensual" ? "Reporte mensual técnico" : "Informe trimestral técnico";
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: `${titulo} — ${params.entidadNombre}`, heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ text: `Mecanismo: ${params.mecanismo}` }),
          new Paragraph({ text: `Período: ${params.periodo}` }),
          new Paragraph({ text: "Sin reporte en el período." }),
        ],
      },
    ],
  });
  return demoDocxBlob(await Packer.toBlob(doc));
}
