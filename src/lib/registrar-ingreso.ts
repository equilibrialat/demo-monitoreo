import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { hoyLima } from "./fecha";

// ─────────────────────────────────────────────────────────────────────────────
// Evento INGRESO: una fila por usuario y por día (hora de Lima) en
// trazabilidad_actividad, con el MISMO mecanismo que usa el wrapper del
// cliente para las escrituras: la RPC `registrar_actividad_query`
// (trazabilidad_actividad solo deja escribir a admin por RLS).
//
// "Ver como…" no cuenta: la impersonación entra con un magic link
// (admin.functions → generateLink type "magiclink"), y el login normal es
// solo con contraseña (signInWithPassword). El JWT trae en `amr` cómo se
// autenticó la sesión y se conserva al refrescar el token, así que solo se
// registra si la sesión vino de una contraseña.
//
// Nunca rompe la app: cualquier falla se traga y se reintenta en la próxima
// apertura.
// ─────────────────────────────────────────────────────────────────────────────

const enCurso = new Set<string>();

function metodosAmr(accessToken: string): string[] {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return [];
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=")));
    const amr = Array.isArray(json?.amr) ? json.amr : [];
    return amr
      .map((a: unknown) => (typeof a === "string" ? a : (a as { method?: string })?.method))
      .filter((m: unknown): m is string => typeof m === "string");
  } catch {
    return [];
  }
}

/** true si la sesión vino de una contraseña (login normal); false en "Ver
 *  como…" (magic link). */
export function sesionPorContrasena(session: Session): boolean {
  return metodosAmr(session.access_token).includes("password");
}

function leerMarca(clave: string): boolean {
  try {
    return window.localStorage.getItem(clave) === "1";
  } catch {
    return false;
  }
}

function escribirMarca(clave: string, on: boolean) {
  try {
    if (on) window.localStorage.setItem(clave, "1");
    else window.localStorage.removeItem(clave);
  } catch {
    // almacenamiento bloqueado: queda el guard en memoria de esta pestaña
  }
}

export async function registrarIngresoDelDia(session: Session): Promise<void> {
  try {
    if (typeof window === "undefined") return;
    if (!sesionPorContrasena(session)) return;

    const dia = hoyLima();
    const clave = `sc-ingreso:${session.user.id}:${dia}`;
    if (enCurso.has(clave) || leerMarca(clave)) return;

    // La marca va antes de la llamada: dos efectos o dos pestañas casi a la
    // vez no duplican la fila. Si falla, se borra para reintentar luego.
    enCurso.add(clave);
    escribirMarca(clave, true);

    const { error } = await supabase.rpc("registrar_actividad_query", {
      p_accion: "INGRESO",
      p_recurso: "sesion",
      p_detalles: { dia },
    });
    if (error) {
      escribirMarca(clave, false);
      enCurso.delete(clave);
      console.warn("[ingreso] no se pudo registrar:", error.message);
    }
  } catch (e) {
    console.warn("[ingreso] no se pudo registrar:", e);
  }
}
