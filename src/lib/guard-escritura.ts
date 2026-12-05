import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/**
 * ML-02 · Guard central de escritura para "Ver como entidad".
 *
 * Red de seguridad: las pantallas en modo lectura ya OCULTAN todo control que
 * escribe, pero Administración, Dirección y cadenas tienen permisos reales de
 * escritura en la BD (comprobantes, desembolsos, entidades, perfiles_cnm; ver
 * DIAG P315 punto 3). Mientras el modo lectura está activo, este guard rechaza
 * en el cliente toda escritura antes de que salga a la red:
 *
 * - `insert` / `update` / `upsert` / `delete` de cualquier tabla (se intercepta
 *   el prototipo del query builder de Postgrest, por donde pasa todo `.from()`);
 * - toda `rpc` que no esté en la lista blanca de abajo;
 * - toda Edge Function (`functions.invoke`): la única que usa la entidad es
 *   `trimestral-ia`, que genera y guarda texto.
 *
 * La llamada bloqueada no lanza: devuelve `{ data: null, error }` como una
 * respuesta normal de Supabase (o rechaza si se pidió `throwOnError`), y se
 * avisa con un único toast. No se toca `client.ts` (lo regenera Lovable).
 */

const MENSAJE = "Estás en modo solo lectura: no se guardó ningún cambio.";

/**
 * RPC que pueden pasar en modo lectura. Todas leen, salvo las dos últimas.
 */
const RPC_PERMITIDAS = new Set<string>([
  "fn_buscar_inicio",
  "fn_datos_clave_informe",
  "fn_trimestral_formato_nuevo",
  "fn_trimestral_ia_habilitada",
  "fn_tc_remesa_en_uso",
  "fn_tdr_calcular_cadena_mec",
  "fn_tdr_tramo",
  "fn_saldo_lineas_contrato",
  "fn_encuesta_pendiente",
  "has_role",
  // Estas dos SÍ escriben, pero no datos de la entidad que se está mirando:
  // - registrar_actividad_query: trazabilidad del PROPIO usuario conectado. La
  //   usa registrarIngresoDelDia (el ingreso diario del supervisor, que puede
  //   abrir la plataforma directamente en una URL de modo lectura) y el wrapper
  //   de auditoría de client.ts. Bloquearla haría perder el registro de ingreso.
  // - registrar_error_app: telemetría de errores de la app (app_error_logs).
  //   Bloquearla escondería justamente los errores del modo lectura.
  "registrar_actividad_query",
  "registrar_error_app",
]);

let avisado = 0;
function avisar(detalle: string) {
  // Un solo toast aunque una acción dispare varias escrituras seguidas.
  const ahora = Date.now();
  if (ahora - avisado > 1500) {
    avisado = ahora;
    toast.error(MENSAJE, { id: "ml-solo-lectura" });
  }
  console.warn(`[solo lectura] escritura bloqueada: ${detalle}`);
}

/** Respuesta encadenable (.select().eq().single()…) que nunca toca la red. */
function respuestaBloqueada(detalle: string): unknown {
  avisar(detalle);
  const error = { message: MENSAJE, details: detalle, hint: "", code: "SOLO_LECTURA" };
  const res = { data: null, error, count: null, status: 403, statusText: "Solo lectura" };
  let lanza = false;
  const resolver = () => (lanza ? Promise.reject(error) : Promise.resolve(res));
  const proxy: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") {
          return (ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
            resolver().then(ok, ko);
        }
        if (prop === "catch") return (ko?: (e: unknown) => unknown) => resolver().catch(ko);
        if (prop === "finally") return (f?: () => void) => resolver().finally(f);
        if (prop === "throwOnError") {
          return () => {
            lanza = true;
            return proxy;
          };
        }
        if (typeof prop === "symbol") return undefined;
        // Cualquier modificador (.select, .eq, .single, .returns…) sigue la cadena.
        return () => proxy;
      },
      // El wrapper de auditoría de client.ts reemplaza `then` para registrar la
      // escritura: se ignora, así el intento bloqueado no se audita como hecho.
      set: () => true,
    },
  );
  return proxy;
}

let instalado = false;

/**
 * Instala el guard (una sola vez, solo en el navegador). `activo()` dice si en
 * este momento rige el modo lectura; se evalúa en cada llamada.
 */
export function instalarGuardEscritura(activo: () => boolean) {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cliente = supabase as any;
    const rest = cliente.rest;

    // 1) Tablas: el prototipo del query builder (insert/update/upsert/delete).
    const protoQuery = Object.getPrototypeOf(rest.from("entidades"));
    for (const metodo of ["insert", "update", "upsert", "delete"] as const) {
      const original = protoQuery[metodo];
      if (typeof original !== "function") continue;
      protoQuery[metodo] = function (this: { url?: URL }, ...args: unknown[]) {
        if (activo()) {
          const tabla = this?.url?.pathname?.split("/").pop() ?? "?";
          return respuestaBloqueada(`${metodo} ${tabla}`);
        }
        return original.apply(this, args);
      };
    }

    // 2) RPC: lista blanca explícita.
    const rpcOriginal = rest.rpc.bind(rest);
    rest.rpc = (fn: string, ...args: unknown[]) => {
      if (activo() && !RPC_PERMITIDAS.has(fn)) return respuestaBloqueada(`rpc ${fn}`);
      return rpcOriginal(fn, ...args);
    };

    // 3) Edge Functions: todas bloqueadas en lectura.
    const protoFn = Object.getPrototypeOf(cliente.functions);
    const invokeOriginal = protoFn.invoke;
    if (typeof invokeOriginal === "function") {
      protoFn.invoke = function (this: unknown, nombre: string, ...args: unknown[]) {
        if (activo()) return Promise.resolve(respuestaBloqueada(`función ${nombre}`));
        return invokeOriginal.call(this, nombre, ...args);
      };
    }
  } catch (e) {
    instalado = false;
    console.error("[solo lectura] no se pudo instalar el guard de escritura", e);
  }
}
