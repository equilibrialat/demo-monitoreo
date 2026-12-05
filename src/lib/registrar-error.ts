import { supabase } from "@/integrations/supabase/client";

/**
 * Registro de errores de la app en app_error_logs (RPC registrar_error_app),
 * con dos candados para que la base no se llene:
 *
 * 1. Filtro: no se guardan errores que vienen de extensiones o programas del
 *    navegador del usuario (chrome-extension://, moz-extension://, etc.) ni el
 *    ruido conocido del navegador (ResizeObserver loop).
 * 2. Freno: el mismo mensaje en la misma pantalla se guarda como máximo una vez
 *    por minuto en cada pestaña, para que ningún bucle repita inserciones.
 */

const ORIGENES_AJENOS = [
  "chrome-extension://",
  "moz-extension://",
  "safari-extension://",
  "safari-web-extension://",
  "edge-extension://",
];

const MENSAJES_RUIDO = [/ResizeObserver loop/i];

const VENTANA_MS = 60_000;
const MAX_CLAVES = 200;
const ultimosEnvios = new Map<string, number>();

function esAjeno(...textos: Array<string | null | undefined>): boolean {
  return textos.some(
    (t) => typeof t === "string" && ORIGENES_AJENOS.some((o) => t.includes(o)),
  );
}

function esRuido(mensaje: string): boolean {
  return MENSAJES_RUIDO.some((r) => r.test(mensaje));
}

function pasaFreno(clave: string): boolean {
  const ahora = Date.now();
  const ultimo = ultimosEnvios.get(clave);
  if (ultimo !== undefined && ahora - ultimo < VENTANA_MS) return false;
  if (ultimosEnvios.size >= MAX_CLAVES) {
    for (const [k, t] of ultimosEnvios) {
      if (ahora - t >= VENTANA_MS) ultimosEnvios.delete(k);
    }
    if (ultimosEnvios.size >= MAX_CLAVES) return false;
  }
  ultimosEnvios.set(clave, ahora);
  return true;
}

export function registrarError(params: {
  mensaje: string;
  stack?: string | null;
  contexto: Record<string, unknown>;
  /** Archivo de origen del error, si el navegador lo informa (ErrorEvent.filename). */
  origen?: string | null;
}): void {
  const { mensaje, stack, contexto, origen } = params;

  if (esAjeno(stack, origen) || esRuido(mensaje)) return;

  const ruta = typeof window !== "undefined" ? window.location.pathname : "";
  const tipo = typeof contexto.type === "string" ? contexto.type : "";
  if (!pasaFreno(`${tipo}|${ruta}|${mensaje}`)) return;

  supabase
    .rpc("registrar_error_app", {
      p_mensaje: mensaje,
      p_stack_trace: stack ?? undefined,
      p_contexto: JSON.stringify(contexto),
    })
    .then(({ error: rpcErr }) => {
      if (rpcErr) console.error(rpcErr);
    });
}
