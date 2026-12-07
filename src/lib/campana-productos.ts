import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { formatFechaNumerica, parseFechaLocal } from "@/lib/fecha";
import {
  fetchAlertasProducto,
  etapaLabel,
  QK_KANBAN_ALERTAS,
  type AlertaProductoInicio,
} from "@/lib/contratos-kanban";

// ─────────────────────────────────────────────────────────────────────────────
// Sección "Productos" de la campana-hub. SOLO LECTURA de v_alertas_producto_inicio.
// Sin tabla nueva, sin RPC, sin correo: el ítem existe mientras la vista lo
// reporte y desaparece al mover la etapa. Mismo comportamiento derivado que la
// sección de Reportes (src/lib/campana-reportes.ts).
//
// El destinatario lo decide la vista, no el cliente: la entidad ve lo suyo, el
// equipo del programa (CORE, cadenas de valor y dirección) ve lo que le toca. Para
// los demás perfiles la query ni se dispara.
//
// LA TARJETA conserva su estructura de siempre. Arriba, el producto:
//   "C-012 · Producto 3"
// Abajo, la línea secundaria, con el nombre del producto cerrándola:
//   etapa · TRAMO DE DÍAS · nombre del producto
// Todos los segmentos se separan con el mismo "·": la raya que antes colgaba el
// nombre del producto se fue, para que la línea se lea pareja de punta a punta.
//
// EL TRAMO DEL MEDIO ES LO ÚNICO QUE CAMBIA SEGÚN EL PÚBLICO. La vista es un
// UNION ALL de dos ramas y cada una es una alerta distinta sobre el mismo
// producto, con su propio reloj:
//   · Rama `entidad` (primera alerta): trae `por_vencer` y `vencido` tal como
//     vienen de v_kanban_productos. Sin vencer, el tramo es la cuenta regresiva
//     de siempre ("en 6 días"); vencido, pasa a "Vencido hace N días" — cuánto
//     hace que se pasó la fecha de entrega.
//   · Rama `helvetas` (segunda alerta): la vista solo la emite cuando el
//     producto lleva vencido al menos `contratos.alerta_helvetas_dias_habiles`
//     días hábiles sin llegar a Conforme ni a En espera de no objeción. El tramo
//     suma un segundo segmento — "Vencido hace N días · M días hábiles sin
//     conformidad" —: además del atraso corrido, el reloj con el que la base
//     escaló el aviso.
//
// OJO con `estado_alerta`: la rama `helvetas` NO dice 'vencido' sino
// 'vencido_sin_entrega'. Por eso el vencimiento se detecta por subcadena
// ('vencid') y no por igualdad, que dejaría a todo el Programa sin marca roja.
// ─────────────────────────────────────────────────────────────────────────────

// Ruta del tablero por perfil. Literales `as const` para que <Link to=...> las
// acepte como rutas conocidas del router (mismo patrón que RUTA_REVISOR).
// Exportada porque la sección "Contratos" de la campana
// (src/lib/campana-avisos-contrato.ts) apunta al mismo tablero: un solo mapa,
// no dos copias del literal que se desincronicen.
export const RUTA_KANBAN = {
  entidad_implementadora: "/dashboard/entidad/kanban",
  coordinador_regional: "/dashboard/coordinador-regional/kanban",
  coordinador_cadenas_valor: "/dashboard/coordinador-cadenas/kanban",
  direccion_general: "/dashboard/direccion/kanban",
  asesora_politicas_publicas: "/dashboard/asesora/kanban",
} as const;

type PerfilConKanban = keyof typeof RUTA_KANBAN;

/** Perfiles que revisan un solo mecanismo. Los demás ven lo que la RLS les deje. */
const MECANISMO_DE_PERFIL: Record<string, "A" | "B"> = {
  asesora_politicas_publicas: "A",
  coordinador_cadenas_valor: "B",
};

function esPerfilConKanban(perfil: string): perfil is PerfilConKanban {
  return perfil in RUTA_KANBAN;
}

/** Qué destinatario le corresponde a cada perfil. La entidad ve sus propios
 *  avisos; los tres perfiles del equipo ven los del equipo. */
function destinatarioDePerfil(perfil: PerfilConKanban): "entidad" | "helvetas" {
  return perfil === "entidad_implementadora" ? "entidad" : "helvetas";
}

export type NotiProducto = {
  key: string;
  /** Línea principal: "C-012 · Producto 3". */
  titulo: string;
  /** Línea secundaria ya resuelta según el público (ver cabecera del módulo). */
  subtitulo: string;
  /** true si el aviso es por vencimiento cumplido (se pinta en rojo). */
  vencido: boolean;
  /** true si el aviso es 'recibido_sin_registro' (ámbar, nunca rojo). */
  advertencia?: boolean;
  to: string;
};

export interface CampanaProductos {
  items: NotiProducto[];
  count: number;
  isLoading: boolean;
}

// ── Días hábiles sin conformidad ─────────────────────────────────────────────
// M SALE DE LA VISTA, y solo de la rama `helvetas`. Ahí `dias_habiles_vencido`
// es `fn_dias_habiles(plazo_limite_entrega, hoy)` — la MISMA función y el mismo
// número con el que el WHERE de esa rama decide si el aviso se escala. Usar otra
// cuenta mostraría un número distinto del que disparó la alerta.
//
// En la rama `entidad` esa columna es el literal `0`: un relleno para alinear el
// UNION, no un dato. Por eso este cálculo se consulta únicamente para
// destinatario `helvetas` (ver `subtituloDe`), y nunca para la entidad, que de
// todos modos no muestra M.
//
// El cálculo de abajo es solo la red por si la fila llegara sin el número (null,
// o la columna ausente en una vista más vieja: la query es `select("*")` y el
// tipo está escrito a mano, así que esa ausencia no la ve TypeScript). Hoy el
// WHERE de la rama `helvetas` la vuelve inalcanzable, porque una fila con
// `fn_dias_habiles` en NULL no pasa la comparación `>= limite` y ni siquiera se
// emite. La red replica la regla de la leyenda del tablero — "vencido desde el
// día siguiente" — contando lunes a viernes en (fecha_vencimiento, hoy]. NO
// contempla feriados ni usa la hora de Lima que sí usa la vista: por eso es red
// y no fuente. NADA de esto toca la base.

/** Días hábiles (lunes a viernes) en el rango (desde, hasta]. 0 si `hasta` no es
 *  posterior a `desde`. */
function diasHabilesEntre(desde: Date, hasta: Date): number {
  const ini = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate());
  const fin = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate());
  const corridos = Math.round((fin.getTime() - ini.getTime()) / 86400000);
  if (corridos <= 0) return 0;

  // Semanas completas aportan 5 hábiles cada una; el resto (≤ 6 días) se camina
  // día por día arrancando en el día siguiente a `desde`.
  const semanas = Math.floor(corridos / 7);
  const resto = corridos % 7;
  let habiles = semanas * 5;
  for (let i = 1; i <= resto; i++) {
    const dow = (ini.getDay() + i) % 7; // 0 = domingo, 6 = sábado
    if (dow !== 0 && dow !== 6) habiles++;
  }
  return habiles;
}

/** Días hábiles de vencido de una fila de la rama `helvetas`. Prefiere el número
 *  de la vista; si no vino, lo calcula desde `fecha_vencimiento`. Null si no hay
 *  ni lo uno ni lo otro.
 *
 *  NO llamar con una fila de la rama `entidad`: ahí la columna es un `0` de
 *  relleno y devolvería "0 días hábiles" como si fuera un dato medido. */
function diasHabilesSinConformidad(r: AlertaProductoInicio): number | null {
  const deLaVista = r.dias_habiles_vencido;
  if (typeof deLaVista === "number" && Number.isFinite(deLaVista)) {
    return Math.max(0, Math.trunc(deLaVista));
  }
  const vencimiento = parseFechaLocal(r.fecha_vencimiento);
  if (!vencimiento) return null;
  return diasHabilesEntre(vencimiento, new Date());
}

// ── Línea secundaria ─────────────────────────────────────────────────────────

function plural(n: number, singular: string, plural_: string): string {
  return `${n} ${n === 1 ? singular : plural_}`;
}

/** Días legibles de un aviso NO vencido: cuenta regresiva hasta la entrega. */
function cuentaRegresiva(r: AlertaProductoInicio): string | null {
  const d = r.dias_restantes;
  if (d == null || d < 0) return null;
  return d === 0 ? "vence hoy" : `en ${plural(d, "día", "días")}`;
}

/** El tramo del medio de la línea: lo único que cambia según el público. Los
 *  extremos (etapa al inicio, nombre del producto al final) son iguales para
 *  todos. Puede traer uno o dos tramos; cada uno es un segmento propio de la
 *  línea, no una frase con subseparadores. */
function tramoDias(
  r: AlertaProductoInicio,
  vencido: boolean,
  destinatario: "entidad" | "helvetas",
): string[] {
  if (!vencido) {
    // Sin vencer no hay atraso que contar, solo la cuenta regresiva de siempre.
    const dias = cuentaRegresiva(r);
    return dias ? [dias] : [];
  }

  const corridos = r.dias_restantes != null ? Math.abs(r.dias_restantes) : null;
  // `dias_restantes` en 0 o ausente con la fila ya marcada vencida: se dice que
  // está vencido sin inventar un "hace 0 días".
  const atraso =
    corridos != null && corridos > 0
      ? `Vencido hace ${plural(corridos, "día", "días")}`
      : "Vencido";

  // La entidad se queda en el atraso corrido: los días hábiles son el reloj con
  // el que se escaló el aviso al Programa, y su columna acá es un 0 de relleno.
  if (destinatario === "entidad") return [atraso];

  const habiles = diasHabilesSinConformidad(r);
  if (habiles == null) return [atraso];
  return [atraso, `${plural(habiles, "día hábil", "días hábiles")} sin conformidad`];
}

/** Línea secundaria del ítem: etapa · tramo de días · nombre del producto.
 *
 *  Un solo separador para toda la línea — el "·" que ya separaba la etapa de los
 *  días —, así que el nombre del producto deja de colgar de una raya. Los
 *  segmentos vacíos no dejan separadores sueltos: un producto sin nombre o una
 *  fila sin días cierran la línea donde termina lo que sí hay. */
function subtituloDe(
  r: AlertaProductoInicio,
  vencido: boolean,
  destinatario: "entidad" | "helvetas",
): string {
  return [etapaLabel(r.etapa), ...tramoDias(r, vencido, destinatario), r.producto]
    .filter((t): t is string => !!t && t.trim() !== "")
    .join(" · ");
}

/** Deriva los ítems de la sección "Productos" según el perfil del usuario. */
export function useCampanaProductos(): CampanaProductos {
  const { usuario } = useAuth();
  const perfil = usuario?.perfil ?? null;
  const aplica = !!perfil && esPerfilConKanban(perfil);

  const q = useQuery({
    queryKey: [QK_KANBAN_ALERTAS, "campana", perfil],
    queryFn: fetchAlertasProducto,
    enabled: aplica,
  });

  return useMemo<CampanaProductos>(() => {
    if (!aplica || !perfil) return { items: [], count: 0, isLoading: false };

    const destinatario = destinatarioDePerfil(perfil as PerfilConKanban);
    const to = RUTA_KANBAN[perfil as PerfilConKanban];

    // Nota 32 (prueba 8-nov): la RLS deja a la asesora y a cadenas ver todas las
    // entidades; la campana se acota al mecanismo que cada uno revisa.
    const mecDelPerfil = MECANISMO_DE_PERFIL[perfil] ?? null;
    const items: NotiProducto[] = (q.data ?? [])
      .filter((r) => r.destinatario === destinatario)
      .filter((r) => !mecDelPerfil || r.mecanismo === mecDelPerfil)
      .map((r) => {
        const estado = (r.estado_alerta ?? "").toLowerCase();
        const num = r.num_producto != null ? `Producto ${r.num_producto}` : "Producto";
        // Nota 33 (prueba 8-nov): para el equipo el título empieza por la entidad;
        // los nombres de contrato se repiten entre entidades ("Contrato 1").
        const contrato = `${r.num_contrato ?? "Sin número"} · ${num}`;
        const titulo = destinatario === "helvetas" && r.entidad ? `${r.entidad} · ${contrato}` : contrato;
        // Recibido sin comprobante con el trimestre cerrado: ámbar, nunca rojo.
        // `fecha_vencimiento` es aquí la fecha de recepción.
        if (estado === "recibido_sin_registro") {
          return {
            key: `${r.contrato_producto_id}-recibido`,
            titulo,
            subtitulo: [
              `Recibido el ${formatFechaNumerica(r.fecha_vencimiento)}, sin comprobante registrado (su trimestre ya cerró)`,
              r.producto,
            ]
              .filter((t): t is string => !!t && t.trim() !== "")
              .join(" · "),
            vencido: false,
            advertencia: true,
            to,
          };
        }
        const vencido = estado.includes("vencid");
        return {
          key: r.contrato_producto_id,
          titulo,
          subtitulo: subtituloDe(r, vencido, destinatario),
          vencido,
          to,
        };
      });

    return { items, count: items.length, isLoading: q.isLoading };
  }, [aplica, perfil, q.data, q.isLoading]);
}
