import { useMemo, useState, type CSSProperties } from "react";
import { formatFechaNumerica } from "@/lib/fecha";
import {
  FUNCION_POR_PERFIL,
  UMBRAL_ALERTA_DIAS,
  conRol,
  normalizarMecanismo,
  useInformeBandeja,
  type InformeBandeja,
  type Mecanismo,
  type TipoInforme,
} from "@/lib/informes";
import type { PerfilUsuario } from "@/lib/perfiles";
import { nombreConCortes } from "./tabla-estado";
import { C, tarjeta } from "./estilo";
import { claveDescarga } from "./descarga-informe";

// Bloque de validación (dos pestañas) y lista plegada "En la cadena", sobre
// `v_informe_bandeja`. La función del usuario (Validación, Aprobación,
// Aprobación final) viene de la vista en `mi_funcion`.

const COLOR_TIPO: Record<TipoInforme, { fondo: string; texto: string }> = {
  mensual: { fondo: "#F1F5F9", texto: "#334155" },
  trimestral: { fondo: "#EAF1F8", texto: "#1F4E79" },
  trimestral_financiero: { fondo: "#EAF1F8", texto: "#1F4E79" },
  semestral: { fondo: "#F3E8F7", texto: "#6B2C80" },
  anual: { fondo: "#FDECEA", texto: "#8F1D14" },
};

const PERFILES_QUE_VALIDAN = ["responsable_mel", "responsable_administracion"];

const fecha = (s: string | null) => (s ? formatFechaNumerica(s, "") : "");
const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const dias = (n: number | null, sufijo: string) =>
  n === null || n === undefined ? "" : `${n} ${n === 1 ? "día" : "días"} ${sufijo}`;

/** Qué pasó antes de que el informe llegara a quien lo tiene. */
function previo(r: InformeBandeja): string {
  const f = fecha(r.previo_fecha);
  const el = f ? ` el ${f}` : "";
  if (
    !r.previo_rol ||
    r.previo_accion === "enviado" ||
    r.previo_perfil === "entidad_implementadora"
  ) {
    return `Envió la entidad implementadora${el}`;
  }
  const verbo = PERFILES_QUE_VALIDAN.includes(r.previo_perfil ?? "") ? "Validó" : "Aprobó";
  return `${verbo} ${conRol(r.previo_rol)}${el}`;
}

function detalleEspera(r: InformeBandeja): string {
  return r.reenviado_tras_mi_observacion
    ? `Reenviado después de tu observación · ${minuscula(previo(r))}`
    : previo(r);
}

function detalleResuelto(r: InformeBandeja): string {
  const f = fecha(r.mi_fecha);
  const hice =
    r.mi_accion === "observado"
      ? "Observaste"
      : r.mi_funcion === "Validación"
        ? "Validaste"
        : r.mi_funcion === "Aprobación final"
          ? "Diste la aprobación final"
          : "Aprobaste";
  const ahora =
    r.estado === "enviado" && r.con_quien_rol
      ? `ahora con ${conRol(r.con_quien_rol)}`
      : r.estado === "aprobado"
        ? "aprobado"
        : r.estado === "observado"
          ? "con la entidad implementadora, para corregir"
          : "";
  return [`${hice}${f ? ` el ${f}` : ""}`, ahora].filter(Boolean).join(" · ");
}

function detalleCadena(r: InformeBandeja): string {
  const con = r.con_quien_rol ? `con ${conRol(r.con_quien_rol)}` : "";
  const enviadoPorEntidad =
    !r.previo_rol || r.previo_accion === "enviado" || r.previo_perfil === "entidad_implementadora";
  return [enviadoPorEntidad ? "Enviado" : previo(r).replace(/ el \d{2}\/\d{2}\/\d{4}$/, ""), con]
    .filter(Boolean)
    .join(" · ");
}

function periodoFila(r: InformeBandeja): string {
  return r.tipo_informe === "mensual" ? `${r.periodo_etiqueta} ${r.anio}` : r.periodo;
}

const botonDescargar: CSSProperties = {
  border: `1px solid ${C.bordeControl}`,
  color: C.texto,
  background: "#fff",
  textAlign: "center",
  padding: "9px 0",
  borderRadius: 8,
  fontWeight: 600,
  fontSize: 14,
  fontFamily: "inherit",
  cursor: "pointer",
};

function botonAccion(principal: boolean): CSSProperties {
  return {
    textAlign: "center",
    padding: "9px 0",
    borderRadius: 8,
    fontWeight: 600,
    fontSize: 15,
    fontFamily: "inherit",
    cursor: "pointer",
    ...(principal
      ? { background: C.azul, color: "#fff", border: `1px solid ${C.azul}` }
      : { background: "transparent", color: C.azul, border: `1px solid ${C.azul}` }),
  };
}

type Lista = "espera" | "resuelto" | "en_cadena";

function Filas({
  lista,
  filas,
  onAbrir,
  onDescargar,
  descargaEnCurso,
}: {
  lista: Lista;
  filas: InformeBandeja[];
  onAbrir?: (r: InformeBandeja) => void;
  onDescargar?: (r: InformeBandeja) => void;
  descargaEnCurso: string | null;
}) {
  return (
    <div style={{ borderTop: `1px solid ${C.bordeTarjeta}`, overflowX: "auto" }}>
      {filas.map((r) => {
        const color = COLOR_TIPO[r.tipo_informe];
        const mec = normalizarMecanismo(r.mecanismo);
        const alerta = lista === "espera" && (r.dias ?? 0) > UMBRAL_ALERTA_DIAS;
        return (
          <div
            key={`${lista}-${r.cabecera_id}`}
            style={{
              display: "grid",
              gridTemplateColumns: "190px minmax(130px,1fr) minmax(180px,1.7fr) 80px 104px 120px",
              gap: 14,
              alignItems: "center",
              padding: "12px 20px",
              borderBottom: `1px solid ${C.divisor}`,
              minWidth: 880,
            }}
          >
            <div>
              <span
                style={{
                  display: "inline-block",
                  textAlign: "center",
                  padding: "5px 12px",
                  borderRadius: 999,
                  fontSize: 14,
                  fontWeight: 700,
                  background: color.fondo,
                  color: color.texto,
                }}
              >
                {r.tipo_etiqueta}
              </span>
              <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4, paddingLeft: 4 }}>
                {periodoFila(r)}
              </div>
            </div>
            {/* El nombre no sale de su columna (ENTIDAD_NOMBRE_LARGO en pantallas angostas). */}
            <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              <div style={{ fontWeight: 600, fontSize: 16 }}>{nombreConCortes(r.entidad)}</div>
              <div style={{ color: C.textoApoyo, fontSize: 13 }}>{mec ? `Mec ${mec}` : ""}</div>
            </div>
            <div style={{ fontSize: 14, color: C.textoSecundario }}>
              {lista === "espera"
                ? detalleEspera(r)
                : lista === "resuelto"
                  ? detalleResuelto(r)
                  : detalleCadena(r)}
            </div>
            <div
              style={{ fontSize: 14, fontWeight: 600, color: alerta ? C.rojo : C.textoSecundario }}
            >
              {lista === "espera"
                ? dias(r.dias, "contigo")
                : lista === "resuelto"
                  ? fecha(r.mi_fecha)
                  : dias(r.dias, "ahí")}
            </div>
            <button
              type="button"
              onClick={() => onAbrir?.(r)}
              style={botonAccion(lista === "espera")}
            >
              {lista === "espera" ? (r.mi_funcion ?? "Validación") : "Leer"}
            </button>
            <button
              type="button"
              onClick={() => onDescargar?.(r)}
              disabled={descargaEnCurso !== null}
              aria-busy={descargaEnCurso === claveDescarga(r)}
              style={botonDescargar}
            >
              Descargar
            </button>
          </div>
        );
      })}
      {filas.length === 0 && (
        <div style={{ padding: "14px 20px", color: C.textoApoyo }}>
          No hay informes con este filtro.
        </div>
      )}
    </div>
  );
}

export function BandejaInformes({
  perfil,
  mecanismo,
  entidadId,
  tipo,
  onAbrir,
  onDescargar,
  descargaEnCurso,
}: {
  perfil: PerfilUsuario;
  /** Filtros de la pantalla: el de tipo filtra también estas listas. */
  mecanismo: "todos" | Mecanismo;
  entidadId: string;
  tipo: "todos" | TipoInforme;
  onAbrir?: (r: InformeBandeja) => void;
  onDescargar?: (r: InformeBandeja) => void;
  descargaEnCurso: string | null;
}) {
  const bandejaQ = useInformeBandeja();
  const [pestana, setPestana] = useState<"espera" | "resuelto">("espera");
  const [cadenaAbierta, setCadenaAbierta] = useState(false);
  const funcion = FUNCION_POR_PERFIL[perfil] ?? "validación";

  const listas = useMemo(() => {
    const todas = (bandejaQ.data ?? []).filter(
      (r) =>
        (mecanismo === "todos" || normalizarMecanismo(r.mecanismo) === mecanismo) &&
        (entidadId === "todas" || r.entidad_id === entidadId) &&
        (tipo === "todos" || r.tipo_informe === tipo),
    );
    const espera = todas
      .filter((r) => r.bandeja === "espera")
      .sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0));
    // Un informe que el perfil observó y la entidad reenvió va solo en "espera".
    const enEspera = new Set(espera.map((r) => r.cabecera_id));
    const vistos = new Set<string>();
    const resuelto = todas
      .filter((r) => r.bandeja === "resuelto" && !enEspera.has(r.cabecera_id))
      .sort((a, b) => (b.mi_fecha ?? "").localeCompare(a.mi_fecha ?? ""))
      .filter((r) => (vistos.has(r.cabecera_id) ? false : (vistos.add(r.cabecera_id), true)));
    const en_cadena = todas
      .filter((r) => r.bandeja === "en_cadena")
      .sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0));
    return { espera, resuelto, en_cadena };
  }, [bandejaQ.data, mecanismo, entidadId, tipo]);

  const aviso = bandejaQ.isLoading ? (
    <div
      style={{
        padding: "14px 20px",
        color: C.textoApoyo,
        borderTop: `1px solid ${C.bordeTarjeta}`,
      }}
    >
      Cargando…
    </div>
  ) : bandejaQ.isError ? (
    <div style={{ padding: "14px 20px", color: C.rojo, borderTop: `1px solid ${C.bordeTarjeta}` }}>
      No se pudo cargar la lista de informes.
    </div>
  ) : null;

  const pestanas: { id: "espera" | "resuelto"; texto: string }[] = [
    { id: "espera", texto: `Esperan tu ${funcion}` },
    { id: "resuelto", texto: "Resueltos por ti" },
  ];

  return (
    <>
      <section style={tarjeta}>
        <div
          role="tablist"
          style={{ display: "flex", flexWrap: "wrap", gap: 4, padding: "8px 12px 0" }}
        >
          {pestanas.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={pestana === p.id}
              onClick={() => setPestana(p.id)}
              style={{
                minHeight: 48,
                padding: "0 16px",
                background: "none",
                border: 0,
                cursor: "pointer",
                fontSize: 17,
                fontWeight: 700,
                fontFamily: "inherit",
                borderBottom: `3px solid ${pestana === p.id ? C.texto : "transparent"}`,
                color: pestana === p.id ? C.texto : C.textoApagado,
              }}
            >
              {p.texto}{" "}
              <span style={{ color: p.id === "espera" ? C.rojo : C.textoApoyo }}>
                · {listas[p.id].length}
              </span>
            </button>
          ))}
        </div>
        {aviso ?? (
          <Filas
            lista={pestana}
            filas={listas[pestana]}
            onAbrir={onAbrir}
            onDescargar={onDescargar}
            descargaEnCurso={descargaEnCurso}
          />
        )}
      </section>

      <section style={tarjeta}>
        <button
          type="button"
          aria-expanded={cadenaAbierta}
          onClick={() => setCadenaAbierta((v) => !v)}
          style={{
            width: "100%",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            padding: "16px 20px",
            background: "none",
            border: 0,
            cursor: "pointer",
            fontSize: 17,
            fontWeight: 700,
            fontFamily: "inherit",
            color: C.texto,
            textAlign: "left",
          }}
        >
          <span>
            En la cadena · todavía no llegan a tu {funcion}{" "}
            <span style={{ color: C.textoApoyo }}>· {listas.en_cadena.length}</span>
          </span>
          <span style={{ fontSize: 13, fontWeight: 500, color: C.textoApoyo }}>
            {cadenaAbierta ? "Ocultar" : "Mostrar"}
          </span>
        </button>
        {cadenaAbierta &&
          (aviso ?? (
            <Filas
              lista="en_cadena"
              filas={listas.en_cadena}
              onDescargar={onDescargar}
              onAbrir={onAbrir}
              descargaEnCurso={descargaEnCurso}
            />
          ))}
      </section>
    </>
  );
}
