// DEMO: ingreso directo de un clic a los 4 perfiles de la demo.
// Las contraseñas NO están en el código: el servidor las lee de secretos del
// Worker de Cloudflare (DEMO_CLAVE_SOCIO, DEMO_CLAVE_MONITOREO,
// DEMO_CLAVE_ADMINISTRACION, DEMO_CLAVE_DONANTE) e inicia sesión con la llave
// pública. Al navegador solo vuelven los tokens de la sesión.
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

export const PERFILES_INGRESO = ["socio", "monitoreo", "administracion", "donante"] as const;
export type PerfilIngreso = (typeof PERFILES_INGRESO)[number];

const CUENTAS: Record<PerfilIngreso, { email: string; secreto: string }> = {
  socio: { email: "entidad.a@demo-monitoreo.test", secreto: "DEMO_CLAVE_SOCIO" },
  monitoreo: { email: "monitoreo@demo-monitoreo.test", secreto: "DEMO_CLAVE_MONITOREO" },
  administracion: {
    email: "administracion@demo-monitoreo.test",
    secreto: "DEMO_CLAVE_ADMINISTRACION",
  },
  donante: { email: "donante@demo-monitoreo.test", secreto: "DEMO_CLAVE_DONANTE" },
};

// Lee un secreto del Worker: primero el env que src/server.ts deja en
// globalThis.__WORKER_ENV__ y, si no está, process.env. Nunca devuelve el valor
// al navegador.
async function leerSecreto(nombre: string): Promise<string | undefined> {
  const env = (globalThis as { __WORKER_ENV__?: Record<string, unknown> }).__WORKER_ENV__;
  const v = env?.[nombre];
  if (typeof v === "string" && v) return v;
  return typeof process !== "undefined" ? process.env?.[nombre] : undefined;
}

export const ingresoDemo = createServerFn({ method: "POST" })
  .inputValidator((i) => z.object({ perfil: z.enum(PERFILES_INGRESO) }).parse(i))
  .handler(async ({ data }) => {
    const cuenta = CUENTAS[data.perfil];
    const clave = await leerSecreto(cuenta.secreto);
    // URL y llave pública: las mismas que usa el navegador (se fijan al compilar).
    const url = import.meta.env.VITE_SUPABASE_URL || (await leerSecreto("SUPABASE_URL"));
    const llave =
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      (await leerSecreto("SUPABASE_PUBLISHABLE_KEY"));
    if (!clave) {
      throw new Error(`El ingreso directo no encuentra ${cuenta.secreto} en Cloudflare.`);
    }
    if (!url || !llave) {
      throw new Error("El ingreso directo no encuentra la URL o la llave pública de Supabase.");
    }
    const sb = createClient(url, llave, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: ses, error } = await sb.auth.signInWithPassword({
      email: cuenta.email,
      password: clave,
    });
    if (error || !ses.session) {
      throw new Error("No se pudo ingresar a la demo. Inténtalo de nuevo.");
    }
    return {
      access_token: ses.session.access_token,
      refresh_token: ses.session.refresh_token,
    };
  });
