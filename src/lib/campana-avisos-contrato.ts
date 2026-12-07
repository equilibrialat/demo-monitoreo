import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { RUTA_KANBAN } from "@/lib/campana-productos";

// ─────────────────────────────────────────────────────────────────────────────
// Sección "Contratos" de la campana-hub. SOLO LECTURA de `v_avisos_contrato`,
// que reporta dos cosas que el equipo del programa necesita ver apenas pasan:
//   contrato_directo → un contrato del Mec B registrado sin TDR de origen.
//   cruce_tramo      → un contrato por encima de lo que el TDR tenía aprobado.
//
// La vista NO está en los tipos generados de Supabase (se creó en Lovable), así
// que la lectura va casteada (`as never` / `as unknown as`), igual que el
// tablero de productos (src/lib/contratos-kanban.ts) y el flujo de TDR
// (src/lib/tdr.ts). El tipo de abajo está escrito a mano y es el ÚNICO lugar
// donde vive la forma de esas filas.
//
// Dos cosas que NO hace el cliente y no debe hacer:
//   · No filtra fechas. La vigencia del aviso la resuelve la vista.
//   · No filtra por entidad. El alcance lo da la RLS.
// Lo único que se filtra acá es `perfil_destinatario`, que es a quién le habla
// cada fila — mismo criterio que el `destinatario` de la sección de Productos.
//
// Estos avisos son INFORMATIVOS: se listan pero NO suman al contador del bell,
// igual que los reportes aprobados de src/lib/campana-reportes.ts. No hay nada
// que hacer con ellos desde la campana; son noticia, no tarea.
// ─────────────────────────────────────────────────────────────────────────────

export const QK_AVISOS_CONTRATO = "avisos-contrato";

/** Los dos tipos que reporta la vista. El fallback a `string` deja pasar uno
 *  nuevo sin romper el render: si aparece, se ignora en vez de explotar. */
export type TipoAvisoContrato = "cruce_tramo" | "contrato_directo";

/** Fila de `v_avisos_contrato`. */
export type AvisoContrato = {
  tipo_aviso: TipoAvisoContrato | string;
  contrato_id: string;
  num_contrato: string | null;
  entidad_id: string;
  entidad: string | null;
  proveedor_nombre: string | null;
  monto_contrato_soles: number | null;
  tramo_contrato: number | null;
  tdr_id: string | null;
  tdr_numero: number | null;
  tramo_aprobado: number | null;
  monto_aprobado_soles: number | null;
  perfil_destinatario: string;
  registrado_at: string | null;
};

/** Perfiles que reciben estos avisos. La entidad implementadora NO está: el
 *  cruce y el registro directo son noticia para quien supervisa, no para quien
 *  registró. Para cualquier otro perfil la query ni se dispara. */
const PERFILES_DESTINATARIOS = [
  "coordinador_regional",
  "coordinador_cadenas_valor",
  "direccion_general",
] as const;

type PerfilDestinatario = (typeof PERFILES_DESTINATARIOS)[number];

function esPerfilDestinatario(perfil: string): perfil is PerfilDestinatario {
  return (PERFILES_DESTINATARIOS as readonly string[]).includes(perfil);
}

export type NotiContrato = {
  key: string;
  /** Línea ya resuelta, tal como se lee en la campana. */
  titulo: string;
  to: string;
};

export interface CampanaAvisosContrato {
  items: NotiContrato[];
  /** Cantidad listada, SOLO para el encabezado de la sección. No va al bell:
   *  estos avisos son informativos (ver nota de cabecera). */
  count: number;
  isLoading: boolean;
}

/** Monto en soles tal como lo lee la campana: "S/ 12,345.00". */
function fmtSoles(n: number | null | undefined): string {
  if (n == null) return "—";
  return `S/ ${new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n))}`;
}

/** Lee `v_avisos_contrato` para el perfil del usuario. */
async function fetchAvisosContrato(perfil: string): Promise<AvisoContrato[]> {
  const { data, error } = await supabase
    .from("v_avisos_contrato" as never)
    .select("*")
    .eq("perfil_destinatario", perfil);
  if (error) throw error;
  return (data ?? []) as unknown as AvisoContrato[];
}

/** Deriva los ítems de la sección "Contratos" según el perfil del usuario. */
export function useCampanaAvisosContrato(): CampanaAvisosContrato {
  const { usuario } = useAuth();
  const perfil = usuario?.perfil ?? null;
  const aplica = !!perfil && esPerfilDestinatario(perfil);

  const q = useQuery({
    queryKey: [QK_AVISOS_CONTRATO, perfil],
    enabled: aplica,
    queryFn: () => fetchAvisosContrato(perfil!),
  });

  return useMemo<CampanaAvisosContrato>(() => {
    if (!aplica || !perfil) return { items: [], count: 0, isLoading: false };

    // Enlace estático al tablero de productos del perfil: el mismo literal
    // `as const` que usa la sección de Productos, para que <Link to=...> lo
    // acepte como ruta conocida del router.
    const to = RUTA_KANBAN[perfil as PerfilDestinatario];

    const items: NotiContrato[] = [];
    for (const r of q.data ?? []) {
      const entidad = r.entidad ?? "Entidad";
      const num = r.num_contrato ?? "sin número";
      const monto = fmtSoles(r.monto_contrato_soles);

      if (r.tipo_aviso === "contrato_directo") {
        items.push({
          key: `directo-${r.contrato_id}`,
          titulo: `${entidad}: contrato ${num} registrado sin TDR, ${monto}`,
          to,
        });
        continue;
      }
      if (r.tipo_aviso === "cruce_tramo") {
        items.push({
          key: `cruce-${r.contrato_id}`,
          titulo:
            `${entidad}: contrato ${num} por ${monto} supera lo aprobado en el ` +
            `TDR ${r.tdr_numero ?? "—"} (${fmtSoles(r.monto_aprobado_soles)})`,
          to,
        });
      }
      // Un `tipo_aviso` desconocido se ignora: la campana no inventa un texto
      // para algo cuya semántica no conoce.
    }

    return { items, count: items.length, isLoading: q.isLoading };
  }, [aplica, perfil, q.data, q.isLoading]);
}
