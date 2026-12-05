// ─────────────────────────────────────────────────────────────────────────────
// Trimestre del registro (comprobantes y valorizaciones CNM), Mec A y Mec B.
//
// QUIÉN DECIDE. La BD (trigger `trg_a_periodo_desde_fecha_*`, función
// `fn_periodo_desde_fecha`) fija el `periodo` desde la fecha del documento:
//   · trimestre de la fecha ABIERTO → el registro va ahí, mande lo que mande
//     el frontend;
//   · trimestre de la fecha CERRADO → se queda en el `periodo` que manda el
//     frontend (el trimestre que se está registrando), con nota obligatoria.
// Este módulo NO replica esa regla: solo la anticipa para mostrar la nota de
// regularización a tiempo, y avisa en qué trimestre quedó el registro.
// ─────────────────────────────────────────────────────────────────────────────
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchCabecera } from "@/lib/no-objecion";

/** Primer trimestre que se registra en la plataforma. Todo lo anterior está
 *  cerrado (carga histórica). */
export const PRIMER_TRIMESTRE_ABIERTO = "2026-Q3";

/** Estados del financiero trimestral (`reporte_cabecera`) que cierran el
 *  trimestre para registros nuevos. */
const ESTADOS_CERRADOS = new Set(["enviado", "en_revision", "aprobado"]);

/**
 * true si el trimestre `periodo` ('YYYY-QN') está cerrado para la entidad:
 * anterior a 2026-Q3, o con su `trimestral_financiero` enviado / en revisión /
 * aprobado. Sin periodo (fecha vacía o inválida) → false.
 *
 * Comparte la queryKey de la cabecera financiera de la pantalla trimestral
 * (`tri-gob-fin`), así que el envío del bloque la refresca también acá.
 */
export function useTrimestreCerrado(entidadId: string, periodo: string | null | undefined): boolean {
  const p = periodo ?? "";
  const previo = !!p && p < PRIMER_TRIMESTRE_ABIERTO;
  const cabQ = useQuery({
    queryKey: ["tri-gob-fin", entidadId, p],
    enabled: !!entidadId && !!p && !previo,
    queryFn: () => fetchCabecera(entidadId, "trimestral_financiero", p),
  });
  if (!p) return false;
  if (previo) return true;
  return ESTADOS_CERRADOS.has(String(cabQ.data?.estado ?? ""));
}

/**
 * Toast de guardado según el `periodo` que devolvió la BD. Si el registro
 * quedó en otro trimestre que el del selector, lo dice y llama a `onGuardado`
 * para que la pantalla cambie a ese trimestre; si no, el mensaje de siempre.
 */
export function avisarPeriodoGuardado(
  periodoFinal: string | null | undefined,
  periodoSelector: string | null | undefined,
  mensaje: string,
  onGuardado?: (periodo: string) => void,
): void {
  if (periodoFinal && periodoFinal !== periodoSelector) {
    toast.success(`Guardado en ${periodoFinal} (según la fecha del documento)`);
    onGuardado?.(periodoFinal);
    return;
  }
  toast.success(mensaje);
}

/** Texto de ayuda de la nota de regularización. */
export const NOTA_TRIMESTRE_CERRADO_HINT =
  "Obligatoria: la fecha cae en un trimestre cerrado (anterior al 01/07/2026 o con el financiero ya enviado)";
export const NOTA_TRIMESTRE_CERRADO_PLACEHOLDER =
  "Explica por qué se registra ahora un gasto de un trimestre cerrado";
export const NOTA_TRIMESTRE_CERRADO_FALTA =
  "Falta la nota de regularización (la fecha cae en un trimestre cerrado)";
