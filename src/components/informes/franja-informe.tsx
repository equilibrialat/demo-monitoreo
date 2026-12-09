import type { CSSProperties } from "react";
import { useAuth } from "@/lib/auth-context";
import { formatFechaNumerica } from "@/lib/fecha";
import {
  lineaEstado,
  tituloInforme,
  useInformeHistorial,
  type InformeEstado,
  type InformeHistorialNodo,
} from "@/lib/informes";
import { C } from "./estilo";

// Franja del informe elegido, debajo de la tabla: título, estado con la fecha
// del último estado, los dos botones y el historial en línea horizontal. Los
// nodos salen de `v_informe_historial` en su orden (`secuencia`); la ruta no se
// arma en el front. Un informe nunca enviado no tiene historial en la base: se
// muestra solo el nodo de la entidad.

type Clase = "enviado" | "hecho" | "observado" | "revision" | "elaboracion" | "pendiente";

/** Punto, fondo y texto de la etiqueta de cada clase de nodo (maqueta 1B). */
const CLASE: Record<Clase, { punto: string; fondo: string; texto: string }> = {
  enviado: { punto: "#1F4E79", fondo: "#EAF1F8", texto: "#1F4E79" },
  hecho: { punto: "#1E7A46", fondo: "#E5F3EA", texto: "#14532D" },
  observado: { punto: "#B54708", fondo: "#FDF0E1", texto: "#7A3306" },
  revision: { punto: "#005F5A", fondo: "#005F5A", texto: "#FFFFFF" },
  elaboracion: { punto: "#64748B", fondo: "#F1F5F9", texto: "#334155" },
  pendiente: { punto: "#CBD5E1", fondo: "#FFFFFF", texto: "#475569" },
};

type Nodo = { clase: Clase; estado: string; quien: string; fecha: string };

const ES_ENTIDAD = "entidad_implementadora";

function verbo(etiqueta: string | null): string {
  if (etiqueta === "Validado") return " validó";
  if (etiqueta === "Aprobación final") return " dio la aprobación final";
  return " aprobó";
}

/** `miPerfil`: perfil de quien mira; sus pasos llevan "(tú)". */
function nodoDeVista(n: InformeHistorialNodo, miPerfil: string): Nodo {
  const rol = `${n.rol ?? ""}${!!n.perfil && n.perfil === miPerfil ? " (tú)" : ""}`;
  const fecha = n.fecha ? formatFechaNumerica(n.fecha, "") : "";
  if (n.tipo_nodo === "por_llegar") {
    return {
      clase: "pendiente",
      estado: n.etiqueta_estado ?? "Pendiente",
      quien: rol,
      fecha: "Todavía no le llega",
    };
  }
  if (n.tipo_nodo === "lo_tiene") {
    if (n.perfil === ES_ENTIDAD) {
      return {
        clase: "elaboracion",
        estado: n.etiqueta_estado ?? "En elaboración",
        quien: `${rol} corrige`,
        fecha: fecha ? `Desde el ${fecha}` : "",
      };
    }
    return {
      clase: "revision",
      estado: n.etiqueta_estado ?? "En revisión",
      quien: rol,
      fecha: fecha ? `Lo tiene desde el ${fecha}` : "",
    };
  }
  if (n.accion === "enviado") {
    return {
      clase: "enviado",
      estado: n.etiqueta_estado ?? "Enviado",
      quien: `${rol} envió`,
      fecha,
    };
  }
  if (n.accion === "observado") {
    return {
      clase: "observado",
      estado: n.etiqueta_estado ?? "Observado",
      quien: `${rol} observó`,
      fecha,
    };
  }
  return {
    clase: "hecho",
    estado: n.etiqueta_estado ?? "Aprobado",
    quien: `${rol}${verbo(n.etiqueta_estado)}`,
    fecha,
  };
}

/** Informe sin historial en la base (nunca enviado): solo el nodo de la entidad. */
function nodoSinEnvio(f: InformeEstado): Nodo {
  if (f.estado === "en_elaboracion") {
    const fecha = f.fecha_ultimo_estado ? formatFechaNumerica(f.fecha_ultimo_estado, "") : "";
    return {
      clase: "elaboracion",
      estado: "En elaboración",
      quien: "Entidad implementadora",
      fecha: fecha ? `Último cambio el ${fecha}` : "",
    };
  }
  return {
    clase: "pendiente",
    estado: "Sin iniciar",
    quien: "Entidad implementadora",
    fecha: "",
  };
}

const botonBase: CSSProperties = {
  padding: "10px 18px",
  borderRadius: 8,
  fontWeight: 600,
  fontSize: 15,
  fontFamily: "inherit",
  cursor: "pointer",
  lineHeight: 1.45,
};

export function FranjaInforme({
  informe,
  onAbrir,
  onDescargar,
  descargando = false,
}: {
  informe: InformeEstado;
  onAbrir?: (f: InformeEstado) => void;
  onDescargar?: (f: InformeEstado) => void;
  /** Hay una descarga en curso: el botón Descargar espera. */
  descargando?: boolean;
}) {
  const { usuario } = useAuth();
  const miPerfil = usuario?.perfil ?? "";
  const historialQ = useInformeHistorial(informe.cabecera_id);
  const todas = informe.cabecera_id ? (historialQ.data ?? []) : [];
  const cargando = !!informe.cabecera_id && historialQ.isLoading;
  // La franja muestra solo la última vuelta (la versión más alta); el historial
  // completo, con todas las vueltas, va en vertical en el informe abierto.
  const ultimaVersion = todas.reduce((m, n) => Math.max(m, n.version ?? 1), 1);
  const filas = todas.filter((n) => (n.version ?? 1) === ultimaVersion);
  const nodos: Nodo[] =
    filas.length > 0 ? filas.map((n) => nodoDeVista(n, miPerfil)) : [nodoSinEnvio(informe)];

  const ultimaObs = [...filas].reverse().find((n) => n.accion === "observado");
  // Informe observado: la vista termina en "Observado". La pantalla agrega el
  // nodo final de la entidad que corrige, sin peldaños pendientes después.
  const ultimo = filas[filas.length - 1];
  if (informe.estado_ruta === "observado" && ultimo?.accion === "observado") {
    const desde = formatFechaNumerica(ultimaObs?.fecha ?? informe.fecha_ultimo_estado, "");
    nodos.push({
      clase: "elaboracion",
      estado: "En elaboración",
      quien: "Entidad implementadora corrige",
      fecha: desde ? `Desde el ${desde}` : "",
    });
  }
  const hayObs = informe.estado === "observado" && !!informe.observacion_texto;

  return (
    <div
      style={{
        background: C.grisSuave,
        border: `1px solid ${C.bordeTarjeta}`,
        borderRadius: 12,
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 17 }}>{tituloInforme(informe)}</div>
          <div style={{ fontSize: 14, color: C.textoSecundario }}>{lineaEstado(informe)}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => onAbrir?.(informe)}
            style={{
              ...botonBase,
              background: C.azul,
              color: "#fff",
              border: `1px solid ${C.azul}`,
            }}
          >
            Abrir informe completo
          </button>
          <button
            type="button"
            onClick={() => onDescargar?.(informe)}
            disabled={descargando}
            style={{
              ...botonBase,
              background: "#fff",
              color: C.texto,
              border: `1px solid ${C.bordeControl}`,
            }}
          >
            Descargar
          </button>
        </div>
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.textoApoyo }}>
        HISTORIAL DEL INFORME
      </div>
      {cargando ? (
        <div style={{ color: C.textoApoyo }}>Cargando…</div>
      ) : historialQ.isError && informe.cabecera_id ? (
        <div style={{ color: C.rojo }}>No se pudo cargar el historial del informe.</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <ol
            style={{
              listStyle: "none",
              margin: 0,
              padding: "0 0 4px",
              display: "flex",
              minWidth: 640,
            }}
          >
            {nodos.map((n, i) => {
              const c = CLASE[n.clase];
              const tramoHecho = n.clase === "enviado" || n.clase === "hecho";
              return (
                <li
                  key={i}
                  style={{
                    flex: "1 1 0",
                    minWidth: 150,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    paddingRight: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
                    <span
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: "50%",
                        flex: "none",
                        boxSizing: "border-box",
                        ...(n.clase === "pendiente"
                          ? { background: "#fff", border: `2px solid ${c.punto}` }
                          : { background: c.punto }),
                      }}
                    />
                    <span
                      style={{
                        flex: 1,
                        height: 3,
                        background:
                          i === nodos.length - 1
                            ? "transparent"
                            : tramoHecho
                              ? "#1E7A46"
                              : "#E2E8F0",
                      }}
                    />
                  </div>
                  <div>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 9px",
                        borderRadius: 6,
                        fontSize: 13,
                        fontWeight: 700,
                        background: c.fondo,
                        color: c.texto,
                        ...(n.clase === "pendiente"
                          ? { border: `1px solid ${C.bordeControl}` }
                          : {}),
                      }}
                    >
                      {n.estado}
                    </span>
                  </div>
                  <div style={{ fontWeight: 600 }}>{n.quien}</div>
                  <div style={{ fontSize: 13, color: C.textoApoyo }}>{n.fecha}</div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {hayObs && (
        <div
          style={{
            background: "#FDF0E1",
            borderRadius: 8,
            padding: "10px 14px",
            fontSize: 14,
            color: "#7A3306",
            whiteSpace: "pre-line",
          }}
        >
          <b>{ultimaObs?.rol ? `Observación de ${ultimaObs.rol}:` : "Observación:"}</b>{" "}
          {informe.observacion_texto}
        </div>
      )}
    </div>
  );
}
