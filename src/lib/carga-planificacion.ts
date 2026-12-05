import { supabase } from "@/integrations/supabase/client";

// Módulo Admin · Carga de planificación.
// Helpers PUROS de validación + preview del JSON del extractor, y el wrapper
// del único RPC de escritura (fn_cargar_planificacion). El preview NO toca la
// BD: todo se calcula del propio archivo subido. La firma del RPC fue auditada
// contra la BD viva (types.ts + migración 20260622121528):
//   fn_cargar_planificacion(p_entidad_id uuid, p_payload jsonb) -> jsonb
// La función es idempotente (upsert por entidad+código): re-subir NO duplica.

export const CLAVES_PLANIFICACION = ["a6_1", "a6_2", "a6_3", "a6_4", "perfiles"] as const;

export type ActividadA61 = {
  rc?: string | null;
  rd?: string | null;
  pc?: string | null;
  pd?: string | null;
  ac?: string | null;
  ad?: string | null;
  medio?: string | null;
  unidad?: string | null;
  meta?: unknown;
  cronograma?: Record<string, number> | null;
};

export type LineaFuente = {
  ac?: string | null;
  fuente?: string | null;
  socio?: string | null;
  tg_label?: string | null;
  tg_cat?: string | null;
  unidad?: string | null;
  costo?: number | null;
  cant?: number | null;
  total?: number | null;
  trimestral?: Record<string, unknown> | null;
};

export type PerfilLinea = {
  entidad?: string | null;
  tipo_puesto?: string | null;
  puesto?: string | null;
  perfil_acad?: string | null;
  perfil_prof?: string | null;
  funciones?: string | null;
  pct?: number | null;
  tipo_contrato?: string | null;
  unidad?: string | null;
  cant?: number | null;
  costo?: number | null;
  total?: number | null;
};

export type PayloadPlanificacion = {
  a6_1: ActividadA61[];
  a6_2: LineaFuente[];
  a6_3: LineaFuente[];
  a6_4: LineaFuente[];
  perfiles: PerfilLinea[];
};

export type ValidacionArchivo =
  | { ok: true; payload: PayloadPlanificacion }
  | { ok: false; error: string };

// Valida en cliente que el JSON tenga las 5 claves y que las 5 sean arreglos.
// No valida el contenido de cada línea (eso lo hace fn_cargar_planificacion).
export function validarPayload(raw: unknown): ValidacionArchivo {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "El archivo no es un objeto JSON." };
  }
  const obj = raw as Record<string, unknown>;
  const faltantes = CLAVES_PLANIFICACION.filter((k) => !(k in obj));
  if (faltantes.length) {
    return { ok: false, error: `Faltan claves: ${faltantes.join(", ")}.` };
  }
  const noArray = CLAVES_PLANIFICACION.filter((k) => !Array.isArray(obj[k]));
  if (noArray.length) {
    return { ok: false, error: `Estas claves no son arreglos: ${noArray.join(", ")}.` };
  }
  return { ok: true, payload: obj as unknown as PayloadPlanificacion };
}

// ---- Preview (checksum de display, NO validación dura) ----

export type FuenteKey = "SECO" | "CM" | "CNM";

export type CuadreFuente = { fuente: FuenteKey; lineas: number; total: number };

export type Preview = {
  conteos: {
    actividades: number;
    seco: number;
    cm: number;
    cnm: number;
    perfiles: number;
  };
  cuadre: CuadreFuente[];
  avisos: {
    metasNoNumericas: { ac: string | null; meta: unknown }[];
    totalNull: { fuente: FuenteKey; ac: string | null; tg_label: string | null }[];
    socios: { fuente: FuenteKey; nombres: string[] }[];
  };
};

// null se trata como 0 en la suma. Algunas líneas traen total: null con
// presupuesto trimestral, así que el gran total puede no cuadrar: por eso el
// aviso de total null lista esas líneas para revisión manual.
function sumarTotal(lineas: LineaFuente[]): number {
  return lineas.reduce((acc, l) => acc + (typeof l.total === "number" ? l.total : 0), 0);
}

function rosterSocios(lineas: LineaFuente[]): string[] {
  const set = new Set<string>();
  for (const l of lineas) {
    if (typeof l.socio === "string" && l.socio.trim() !== "") set.add(l.socio.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "es"));
}

function totalesNull(lineas: LineaFuente[], fuente: FuenteKey) {
  return lineas
    .filter((l) => l.total === null || l.total === undefined)
    .map((l) => ({ fuente, ac: l.ac ?? null, tg_label: l.tg_label ?? null }));
}

export function construirPreview(p: PayloadPlanificacion): Preview {
  const fuentes: { key: FuenteKey; lineas: LineaFuente[] }[] = [
    { key: "SECO", lineas: p.a6_2 },
    { key: "CM", lineas: p.a6_3 },
    { key: "CNM", lineas: p.a6_4 },
  ];

  return {
    conteos: {
      actividades: p.a6_1.length,
      seco: p.a6_2.length,
      cm: p.a6_3.length,
      cnm: p.a6_4.length,
      perfiles: p.perfiles.length,
    },
    cuadre: fuentes.map((f) => ({
      fuente: f.key,
      lineas: f.lineas.length,
      total: sumarTotal(f.lineas),
    })),
    avisos: {
      metasNoNumericas: p.a6_1
        .filter((a) => typeof a.meta !== "number")
        .map((a) => ({ ac: a.ac ?? null, meta: a.meta })),
      totalNull: fuentes.flatMap((f) => totalesNull(f.lineas, f.key)),
      socios: fuentes.map((f) => ({ fuente: f.key, nombres: rosterSocios(f.lineas) })),
    },
  };
}

// ---- Confirmación: único RPC de escritura ----

// Devuelve el JSON que retorna la función (insertadas/actualizadas por bloque).
// Forma exacta desconocida en cliente: la pantalla la renderiza de forma
// genérica. Lanza si el RPC devuelve error.
export async function cargarPlanificacion(
  entidadId: string,
  payload: PayloadPlanificacion,
): Promise<unknown> {
  const { data, error } = await supabase.rpc("fn_cargar_planificacion", {
    p_entidad_id: entidadId,
    p_payload: payload as never,
  });
  if (error) throw new Error(error.message);
  return data;
}
