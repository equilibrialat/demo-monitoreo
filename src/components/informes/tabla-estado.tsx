import { Fragment, type CSSProperties, type ReactNode } from "react";
import {
  TIPOS_INFORME,
  claveInforme,
  lineaEstado,
  normalizarMecanismo,
  tituloInforme,
  type InformeEstado,
  type TipoInforme,
} from "@/lib/informes";
import { C } from "./estilo";

// Tabla entidad × periodo de la pantalla "Informes" 1B. Medidas de la maqueta:
// columna de entidad 150 px; casilla mensual 30 × 26, trimestral y semestral
// 36 × 26, anual 44 × 26; 4 px entre casillas y 10 px entre grupos. Con 8
// columnas o menos, las casillas pasan a 236 × 34 px con el texto completo.

type Columna = { periodoNum: number; etiqueta: string };
type Grupo = { tipo: TipoInforme; etiqueta: string; columnas: Columna[] };
type FilaEntidad = {
  entidadId: string;
  entidad: string;
  mecanismo: string;
  /** Una casilla por columna visible, en el orden de los grupos. */
  celdas: (InformeEstado | null)[][];
};

export type TablaArmada = {
  grupos: Grupo[];
  filas: FilaEntidad[];
  ancha: boolean;
  /** Informes visibles, fila por fila, de izquierda a derecha. */
  visibles: InformeEstado[];
};

const MAX_COLUMNAS_ANCHAS = 8;

/**
 * Arma los grupos de columnas y las filas a partir de `v_informe_estado`.
 * `tipo` = null muestra los cinco grupos; `posicionPeriodo` = null muestra todos
 * los periodos del tipo (la posición es el índice de la columna, desde 0).
 */
export function armarTabla(
  datos: InformeEstado[],
  tipo: TipoInforme | null,
  posicionPeriodo: number | null,
): TablaArmada {
  const grupos: Grupo[] = [];
  for (const t of TIPOS_INFORME) {
    if (tipo && t.valor !== tipo) continue;
    const porNum = new Map<number, string>();
    for (const f of datos) {
      if (f.tipo_informe === t.valor && !porNum.has(f.periodo_num)) {
        porNum.set(f.periodo_num, f.periodo_etiqueta);
      }
    }
    let columnas = [...porNum.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([periodoNum, etiqueta]) => ({ periodoNum, etiqueta }));
    if (posicionPeriodo !== null && columnas.length > 0) {
      columnas = [columnas[Math.min(posicionPeriodo, columnas.length - 1)]];
    }
    if (columnas.length > 0) grupos.push({ tipo: t.valor, etiqueta: t.etiqueta, columnas });
  }

  const porEntidad = new Map<
    string,
    { entidad: string; mecanismo: string; idx: Map<string, InformeEstado> }
  >();
  for (const f of datos) {
    let e = porEntidad.get(f.entidad_id);
    if (!e) {
      const mec = normalizarMecanismo(f.mecanismo);
      e = { entidad: f.entidad, mecanismo: mec ? `Mec ${mec}` : "", idx: new Map() };
      porEntidad.set(f.entidad_id, e);
    }
    e.idx.set(`${f.tipo_informe}|${f.periodo_num}`, f);
  }

  const visibles: InformeEstado[] = [];
  const filas: FilaEntidad[] = [...porEntidad.entries()].map(([entidadId, e]) => {
    const celdas = grupos.map((g) =>
      g.columnas.map((c) => {
        const f = e.idx.get(`${g.tipo}|${c.periodoNum}`) ?? null;
        if (f) visibles.push(f);
        return f;
      }),
    );
    return { entidadId, entidad: e.entidad, mecanismo: e.mecanismo, celdas };
  });

  const nColumnas = grupos.reduce((n, g) => n + g.columnas.length, 0);
  return { grupos, filas, ancha: nColumnas <= MAX_COLUMNAS_ANCHAS, visibles };
}

function anchoCasilla(tipo: TipoInforme, ancha: boolean): number {
  if (ancha) return 236;
  if (tipo === "mensual") return 30;
  if (tipo === "anual") return 44;
  return 36;
}

function textoCompleto(f: InformeEstado): string {
  switch (f.estado) {
    case "aprobado":
      return "Aprobado";
    case "observado":
      return "Observado";
    case "en_elaboracion":
      return "En elaboración";
    case "enviado":
      return f.con_quien_rol ?? "Enviado";
    default:
      return "Sin iniciar";
  }
}

function textoCorto(f: InformeEstado): string {
  if (f.estado === "enviado") return f.con_quien_codigo ?? "";
  if (f.estado === "observado") return f.con_quien_codigo ?? "EI";
  return "";
}

function fondoCasilla(f: InformeEstado): CSSProperties {
  switch (f.estado) {
    case "aprobado":
      return { background: C.aprobado, color: "#fff", border: 0 };
    case "enviado":
      return { background: C.enviado, color: "#fff", border: 0 };
    case "observado":
      return { background: C.observado, color: "#fff", border: 0 };
    case "en_elaboracion":
      return { background: C.enElaboracion, color: C.texto, border: 0 };
    default:
      return { background: "#fff", color: C.texto, border: `1px solid ${C.bordeControl}` };
  }
}

/** Nombre de entidad que puede partir después de cada guion bajo
 *  ("ENTIDAD_" / "NOMBRE_LARGO") en vez de salirse de su columna. */
export function nombreConCortes(nombre: string): ReactNode {
  return nombre.split("_").map((parte, i, partes) => (
    <Fragment key={i}>
      {parte}
      {i < partes.length - 1 && (
        <>
          _<wbr />
        </>
      )}
    </Fragment>
  ));
}

export function TablaEstado({
  tabla,
  seleccion,
  onSeleccion,
}: {
  tabla: TablaArmada;
  /** Clave (`claveInforme`) del informe elegido. */
  seleccion: string | null;
  onSeleccion: (f: InformeEstado) => void;
}) {
  const { grupos, filas, ancha } = tabla;
  const plantilla: CSSProperties = {
    display: "grid",
    gap: 4,
    alignItems: "center",
    gridTemplateColumns:
      "150px " +
      grupos
        .map((g) => `repeat(${g.columnas.length},${anchoCasilla(g.tipo, ancha)}px)`)
        .join(" 10px "),
  };
  const anchoMinimo =
    150 +
    grupos.reduce((n, g) => n + g.columnas.length * (anchoCasilla(g.tipo, ancha) + 4) + 14, 0);
  const alto = ancha ? 34 : 26;

  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ minWidth: anchoMinimo, display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={plantilla}>
          <span />
          {grupos.map((g, j) => (
            <GrupoCabecera
              key={g.tipo}
              conSeparador={j > 0}
              columnas={g.columnas.length}
              texto={g.etiqueta}
            />
          ))}
        </div>
        <div style={plantilla}>
          <span />
          {grupos.flatMap((g, j) => [
            ...(j > 0 ? [<span key={`sep-${g.tipo}`} />] : []),
            ...g.columnas.map((c) => (
              <span
                key={`${g.tipo}-${c.periodoNum}`}
                style={{ fontSize: 12, color: C.textoApoyo, fontWeight: 600, textAlign: "center" }}
              >
                {c.etiqueta}
              </span>
            )),
          ])}
        </div>
        {filas.map((fila) => (
          <div key={fila.entidadId} style={plantilla}>
            {/* El nombre no sale de su columna: un nombre largo sin espacios
                (ENTIDAD_NOMBRE_LARGO) parte después del guion bajo y, si aun así no
                cabe, donde haga falta. Antes se montaba sobre las casillas. */}
            <span style={{ fontWeight: 600, fontSize: 14, minWidth: 0, overflowWrap: "anywhere" }}>
              {nombreConCortes(fila.entidad)}{" "}
              <span
                style={{
                  color: C.textoApoyo,
                  fontWeight: 500,
                  fontSize: 12,
                  whiteSpace: "nowrap",
                }}
              >
                {fila.mecanismo}
              </span>
            </span>
            {grupos.flatMap((g, j) => [
              ...(j > 0 ? [<span key={`sep-${g.tipo}`} style={{ width: 10, height: 26 }} />] : []),
              ...g.columnas.map((c, k) => {
                const f = fila.celdas[j][k];
                const ancho = anchoCasilla(g.tipo, ancha);
                if (!f)
                  return (
                    <span
                      key={`${g.tipo}-${c.periodoNum}`}
                      style={{ width: ancho, height: alto }}
                    />
                  );
                const elegida = seleccion === claveInforme(f);
                return (
                  <button
                    key={`${g.tipo}-${c.periodoNum}`}
                    type="button"
                    onClick={() => onSeleccion(f)}
                    aria-label={`${tituloInforme(f)}: ${lineaEstado(f)}`}
                    aria-pressed={elegida}
                    style={{
                      height: alto,
                      width: ancho,
                      padding: 0,
                      borderRadius: 4,
                      fontSize: ancha ? 13 : 11,
                      fontWeight: 700,
                      cursor: "pointer",
                      boxSizing: "border-box",
                      fontFamily: "inherit",
                      overflow: "hidden",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                      ...fondoCasilla(f),
                      ...(elegida ? { outline: `3px solid ${C.texto}`, outlineOffset: 1 } : {}),
                    }}
                  >
                    {ancha ? textoCompleto(f) : textoCorto(f)}
                  </button>
                );
              }),
            ])}
          </div>
        ))}
      </div>
    </div>
  );
}

function GrupoCabecera({
  conSeparador,
  columnas,
  texto,
}: {
  conSeparador: boolean;
  columnas: number;
  texto: string;
}) {
  return (
    <>
      {conSeparador && <span />}
      <span
        style={{
          gridColumn: `span ${columnas}`,
          fontSize: 12,
          fontWeight: 700,
          borderBottom: `2px solid ${C.texto}`,
          paddingBottom: 2,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {texto}
      </span>
    </>
  );
}
