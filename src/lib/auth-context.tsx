import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { PerfilUsuario } from "./perfiles";
import { purgeAllDrafts, purgeExpiredDrafts } from "./use-autosave";

export interface UsuarioRow {
  id: string;
  email: string;
  nombre: string | null;
  perfil: PerfilUsuario;
  entidad_id: string | null;
  region: string | null;
}

export type ProfileStatus = "loading" | "ready" | "missing" | "error";

interface AuthContextValue {
  session: Session | null;
  usuario: UsuarioRow | null;
  loading: boolean;
  profileStatus: ProfileStatus;
  profileError: string | null;
  reloadUsuario: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const PROFILE_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`Tiempo de espera agotado al ${label}. Reintenta.`)),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function loadUsuario(userId: string): Promise<UsuarioRow | null> {
  const { data, error } = await supabase
    .from("usuarios")
    .select("id, email, nombre, perfil, entidad_id, region")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("Error cargando usuario:", error);
    throw new Error(error.message || "No se pudo cargar tu perfil.");
  }
  return data as UsuarioRow | null;
}

/** Borra el token de Supabase guardado en el navegador (sb-<ref>-auth-token). */
function limpiarSesionGuardada() {
  if (typeof window === "undefined") return;
  try {
    const ls = window.localStorage;
    for (let i = ls.length - 1; i >= 0; i--) {
      const k = ls.key(i);
      if (k && k.startsWith("sb-") && k.includes("-auth-token")) ls.removeItem(k);
    }
  } catch {
    /* almacenamiento bloqueado: no hay nada que borrar */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [usuario, setUsuario] = useState<UsuarioRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileStatus, setProfileStatus] = useState<ProfileStatus>("loading");
  const [profileError, setProfileError] = useState<string | null>(null);

  const fetchProfile = async (userId: string) => {
    setProfileStatus("loading");
    setProfileError(null);
    try {
      const u = await withTimeout(loadUsuario(userId), PROFILE_TIMEOUT_MS, "cargar el perfil");
      setUsuario(u);
      setProfileStatus(u ? "ready" : "missing");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error desconocido al cargar el perfil.";
      console.error("[auth] perfil:", msg);
      setUsuario(null);
      setProfileStatus("error");
      setProfileError(msg);
    }
  };

  const reloadUsuario = async () => {
    if (!session?.user) {
      setProfileStatus("missing");
      return;
    }
    await fetchProfile(session.user.id);
  };

  useEffect(() => {
    let cancelled = false;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (cancelled) return;
      setSession(newSession);
      if (newSession?.user) {
        setTimeout(() => {
          if (cancelled) return;
          void fetchProfile(newSession.user.id);
          void purgeExpiredDrafts();
        }, 0);
      } else {
        setUsuario(null);
        setProfileStatus("missing");
        setProfileError(null);
      }
    });

    // getSession con timeout para no quedar colgados si la red está saturada.
    withTimeout(supabase.auth.getSession(), PROFILE_TIMEOUT_MS, "iniciar sesión")
      .then(async ({ data }) => {
        if (cancelled) return;
        setSession(data.session);
        if (data.session?.user) {
          await fetchProfile(data.session.user.id);
        } else {
          setProfileStatus("missing");
        }
      })
      .catch((e) => {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : "Error al iniciar sesión.";
        console.error("[auth] sesión:", msg);
        setProfileStatus("error");
        setProfileError(msg);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  // Cerrar sesión nunca debe quedarse colgado. Antes esperaba a la red
  // (signOut global) y al candado interno de Supabase, que se demora si hay
  // consultas o un refresco de token en curso; si fallaba, no se navegaba.
  // Ahora: cierre local con tope de 3 s, se borra la sesión guardada pase lo
  // que pase y se recarga la portada (limpia también la caché de consultas).
  const signOut = async () => {
    try {
      await withTimeout(purgeAllDrafts(), 1_500, "limpiar borradores");
    } catch {
      /* seguir */
    }
    try {
      await withTimeout(supabase.auth.signOut({ scope: "local" }), 3_000, "cerrar sesión");
    } catch (e) {
      console.warn("[auth] signOut:", e);
    }
    limpiarSesionGuardada();
    setSession(null);
    setUsuario(null);
    setProfileStatus("missing");
    if (typeof window !== "undefined") window.location.replace("/");
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        usuario,
        loading,
        profileStatus,
        profileError,
        reloadUsuario,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}