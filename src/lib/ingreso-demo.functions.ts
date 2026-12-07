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

export const ingresoDemo = createServerFn({ method: "POST" })
  .inputValidator((i) => z.object({ perfil: z.enum(PERFILES_INGRESO) }).parse(i))
  .handler(async ({ data }) => {
    const cuenta = CUENTAS[data.perfil];
    const clave = process.env[cuenta.secreto];
    const url = process.env.SUPABASE_URL;
    const llave = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!clave || !url || !llave) {
      throw new Error("El ingreso directo todavía no está configurado para este perfil.");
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
