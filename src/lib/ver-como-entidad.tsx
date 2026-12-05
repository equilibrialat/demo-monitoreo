import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import type { PerfilUsuario } from "@/lib/perfiles";
import { instalarGuardEscritura } from "@/lib/guard-escritura";

/**
 * ML-01 · "Ver como entidad" (modo lectura por entidad).
 *
 * Los roles de monitoreo eligen una entidad y navegan sus mismas pantallas, con
 * sus datos, sin poder escribir. Nunca se cambia la sesión ni el usuario: lo
 * único que cambia es DE DÓNDE sale la entidad. Fuera de este modo, la entidad
 * sale del usuario conectado (`usuario.entidad_id`), como siempre.
 *
 * El alcance por rol se aplica aquí, en el front (decisión de Luva, 4-dic-2026):
 * la BD (`puede_ver_entidad`) no se toca. El CORE ya llega acotado por la RLS.
 */

export const VER_COMO_URL = "/dashboard/ver-como-entidad";
export const VER_COMO_TITULO = "Ver como entidad";

export type Mecanismo = "A" | "B";

export type AlcanceVerComo = {
  /** Mecanismos que el rol puede ver. */
  mecanismos: Mecanismo[];
  /** Texto de "Puedes ver: …". */
  texto: string;
};

const ALCANCE: Partial<Record<PerfilUsuario, AlcanceVerComo>> = {
  responsable_mel: { mecanismos: ["A", "B"], texto: "todas las entidades" },
  direccion_general: { mecanismos: ["A", "B"], texto: "todas las entidades" },
  responsable_administracion: { mecanismos: ["A", "B"], texto: "todas las entidades" },
  coordinador_cadenas_valor: { mecanismos: ["B"], texto: "solo Mecanismo B" },
  asesora_politicas_publicas: { mecanismos: ["A"], texto: "solo Mecanismo A" },
  // La RLS (core_entidad) ya le devuelve solo sus entidades asignadas, de A o B.
  coordinador_regional: { mecanismos: ["A", "B"], texto: "tus entidades asignadas" },
};

/** Alcance del rol, o null si el rol no ve el ítem (gestor, SECO, entidad, admin). */
export function alcanceVerComo(perfil: PerfilUsuario | null | undefined): AlcanceVerComo | null {
  return perfil ? (ALCANCE[perfil] ?? null) : null;
}

/** id de la entidad si la ruta es de modo lectura (`/dashboard/ver-como-entidad/<id>/…`). */
export function entidadIdDeRutaLectura(pathname: string): string | null {
  const m = pathname.match(/^\/dashboard\/ver-como-entidad\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** true mientras la ruta abierta es de "Ver como entidad". */
export function modoLecturaActivo(): boolean {
  return typeof window !== "undefined" && entidadIdDeRutaLectura(window.location.pathname) !== null;
}

// ML-02 · Red de seguridad: en modo lectura se rechaza en el cliente toda
// escritura (ver guard-escritura.ts). Se decide por la URL en cada llamada, así
// cubre también efectos que corran antes de montar el contexto.
instalarGuardEscritura(modoLecturaActivo);

export function baseLectura(entidadId: string): string {
  return `${VER_COMO_URL}/${entidadId}`;
}

export type EntidadLectura = { id: string; nombre: string; mecanismo: Mecanismo };

/** La entidad de lectura tal como la devuelve la RLS (null si no la puede ver). */
export function useEntidadLecturaQuery(entidadId: string | null) {
  return useQuery({
    queryKey: ["ver-como-entidad", entidadId],
    enabled: !!entidadId,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<EntidadLectura | null> => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo")
        .eq("id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return { id: data.id, nombre: data.nombre, mecanismo: data.mecanismo as Mecanismo };
    },
  });
}

// ── Contexto de entidad activa ───────────────────────────────────────────────

type Ctx = { entidad: EntidadLectura; base: string };

const EntidadLecturaContext = createContext<Ctx | null>(null);

export function EntidadLecturaProvider({
  entidad,
  children,
}: {
  entidad: EntidadLectura;
  children: ReactNode;
}) {
  return (
    <EntidadLecturaContext.Provider value={{ entidad, base: baseLectura(entidad.id) }}>
      {children}
    </EntidadLecturaContext.Provider>
  );
}

export type EntidadActiva = {
  /** Entidad de la pantalla: la de lectura si la hay; si no, la del usuario. */
  entidadId: string | null;
  /** true dentro de "Ver como entidad": no se renderiza nada que escriba. */
  soloLectura: boolean;
  /** Datos de la entidad de lectura (null fuera del modo lectura). */
  lectura: EntidadLectura | null;
  /** Base de rutas de la entidad: la de lectura o "/dashboard/entidad". */
  base: string;
};

/**
 * Punto central: de dónde sale la entidad en las pantallas de la entidad.
 * Fuera del modo lectura devuelve exactamente lo de siempre.
 */
export function useEntidadActiva(): EntidadActiva {
  const ctx = useContext(EntidadLecturaContext);
  const { usuario } = useAuth();
  if (ctx) {
    return { entidadId: ctx.entidad.id, soloLectura: true, lectura: ctx.entidad, base: ctx.base };
  }
  return {
    entidadId: usuario?.entidad_id ?? null,
    soloLectura: false,
    lectura: null,
    base: "/dashboard/entidad",
  };
}

/** Atajo: true dentro de "Ver como entidad". */
export function useSoloLectura(): boolean {
  return useContext(EntidadLecturaContext) !== null;
}

// ── Menú de la entidad en modo lectura ───────────────────────────────────────

/**
 * Pantallas de la entidad disponibles en modo lectura, como ruta relativa a la
 * base ("" = Inicio). ML-01 (S1): Inicio, Mensual y Alertas. ML-02 (S2): todo
 * el resto del menú real de la entidad, salvo SOLO_ESCRITURA. "presupuesto" no
 * está en el menú, pero tiene ruta de lectura.
 */
export const PANTALLAS_LECTURA = new Set<string>([
  "",
  "mensual",
  "alertas",
  "planificacion",
  "reasignaciones/historial",
  "avance",
  "presupuesto",
  "trimestral",
  "semestral",
  "anual",
  "remesas",
  "saldo-remesas",
  "bancos/auxiliar",
  "bancos/conciliacion",
  "contratos",
  "tdr",
  "kanban",
  "indicadores-programa/anual",
]);

/**
 * Entradas del menú de la entidad que solo existen para escribir: nunca se
 * muestran en modo lectura.
 */
export const SOLO_ESCRITURA = new Set<string>([
  "reasignaciones/nueva",
  "contratos-nuevo",
  "importar-comprobantes",
  "importar-comprobantes-mec-a",
  "importar-cnm",
  "bancos/importar",
]);
