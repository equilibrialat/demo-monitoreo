import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { hoyLima } from "@/lib/fecha";
import {
  ANIO_INICIAL_INFORMES,
  MECANISMO_FIJO_POR_PERFIL,
  TIPOS_INFORME,
  claveInforme,
  filtrarAlcanceInformes,
  normalizarMecanismo,
  useInformeEstado,
  type InformeEstado,
  type InformeRef,
  type Mecanismo,
  type TipoInforme,
} from "@/lib/informes";
import { C, FUENTE, etiquetaSelector, ficha, selector, tarjeta } from "./estilo";
import { BandejaInformes } from "./bandeja-informes";
import { DescargaEstadoExcel } from "./descarga-estado-excel";
import { useDescargaInforme } from "./descarga-informe";
import { FranjaInforme } from "./franja-informe";
import { TablaEstado, armarTabla } from "./tabla-estado";

/**
 * Pantalla "Informes" 1B (una sola entrada de menú). La misma pantalla sirve a
 * todos los roles: cambian el alcance (lo da la base, más el recorte de
 * mecanismo de `MECANISMO_FIJO_POR_PERFIL`) y la función (viene en las vistas).
 * Compartida Mec A / Mec B: el mecanismo es un campo de cada fila.
 */

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Setiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/** Selector de periodo según el tipo; sin entrada (Anual, Todos) no hay selector. */
const PERIODOS_POR_TIPO: Partial<Record<TipoInforme, { etiqueta: string; opciones: string[] }>> = {
  mensual: { etiqueta: "Mes", opciones: MESES },
  trimestral: { etiqueta: "Trimestre", opciones: ["Q1", "Q2", "Q3", "Q4"] },
  trimestral_financiero: { etiqueta: "Trimestre", opciones: ["Q1", "Q2", "Q3", "Q4"] },
  semestral: { etiqueta: "Semestre", opciones: ["S1", "S2"] },
};

/** Cuadro "Con quién está": orden y nombres del diseño. El código sale de la
 *  vista (`con_quien_codigo`) cuando hay datos; el de aquí es el de respaldo. */
const CON_QUIEN: { perfil: string; codigo: string; rol: string; color: string }[] = [
  {
    perfil: "entidad_implementadora",
    codigo: "EI",
    rol: "Entidad implementadora",
    color: C.observado,
  },
  {
    perfil: "coordinador_regional",
    codigo: "CO",
    rol: "Coordinador Regional (CORE)",
    color: C.enviado,
  },
  {
    perfil: "coordinador_cadenas_valor",
    codigo: "CA",
    rol: "Coordinador de Cadenas de Valor",
    color: C.enviado,
  },
  {
    perfil: "asesora_politicas_publicas",
    codigo: "AS",
    rol: "Asesora de Políticas Públicas",
    color: C.enviado,
  },
  {
    perfil: "responsable_administracion",
    codigo: "AD",
    rol: "Responsable de Administración",
    color: C.enviado,
  },
  { perfil: "responsable_mel", codigo: "ME", rol: "Responsable MEL", color: C.enviado },
  { perfil: "direccion_general", codigo: "DI", rol: "Dirección General", color: C.enviado },
];

const LEYENDA: { texto: string; estilo: React.CSSProperties }[] = [
  { texto: "Aprobado", estilo: { background: C.aprobado } },
  { texto: "Enviado (con quién está)", estilo: { background: C.enviado } },
  { texto: "Observado", estilo: { background: C.observado } },
  { texto: "En elaboración", estilo: { background: C.enElaboracion } },
  {
    texto: "Sin iniciar",
    estilo: { border: `1px solid ${C.bordeControl}`, boxSizing: "border-box" },
  },
];

type FiltroMec = "todos" | Mecanismo;

export function InformesPantalla({
  onAbrir,
}: {
  /** Abre el informe de la entidad (lo resuelve la ruta de cada rol). */
  onAbrir?: (r: InformeRef) => void;
}) {
  const { usuario } = useAuth();
  const mecFijo = usuario ? (MECANISMO_FIJO_POR_PERFIL[usuario.perfil] ?? null) : null;

  const anioActual = Number(hoyLima().slice(0, 4));
  const anios = useMemo(() => {
    const hasta = Math.max(anioActual, ANIO_INICIAL_INFORMES);
    return Array.from(
      { length: hasta - ANIO_INICIAL_INFORMES + 1 },
      (_, i) => ANIO_INICIAL_INFORMES + i,
    );
  }, [anioActual]);

  const [mec, setMec] = useState<FiltroMec>(mecFijo ?? "todos");
  const [tipo, setTipo] = useState<"todos" | TipoInforme>("todos");
  const [periodo, setPeriodo] = useState("todos");
  const [anio, setAnio] = useState(anios[anios.length - 1]);
  const [entidadId, setEntidadId] = useState("todas");
  const [seleccion, setSeleccion] = useState<string | null>(null);

  const descarga = useDescargaInforme();
  const estadoQ = useInformeEstado(anio);
  const datos = useMemo(() => estadoQ.data ?? [], [estadoQ.data]);

  const mecEfectivo: FiltroMec = mecFijo ?? mec;
  // Alcance del perfil (mismo filtro que usa la descarga en Excel) y, encima,
  // la ficha de mecanismo elegida en pantalla.
  const datosAlcance = useMemo(
    () => filtrarAlcanceInformes(datos, usuario?.perfil),
    [datos, usuario?.perfil],
  );
  const datosMec = useMemo(
    () =>
      mecEfectivo === "todos"
        ? datosAlcance
        : datosAlcance.filter((f) => normalizarMecanismo(f.mecanismo) === mecEfectivo),
    [datosAlcance, mecEfectivo],
  );

  const entidades = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of datosMec) if (!m.has(f.entidad_id)) m.set(f.entidad_id, f.entidad);
    return [...m.entries()].map(([id, nombre]) => ({ id, nombre }));
  }, [datosMec]);

  const datosFiltrados = useMemo(
    () => (entidadId === "todas" ? datosMec : datosMec.filter((f) => f.entidad_id === entidadId)),
    [datosMec, entidadId],
  );

  const tabla = useMemo(
    () =>
      armarTabla(
        datosFiltrados,
        tipo === "todos" ? null : tipo,
        periodo === "todos" ? null : Number(periodo),
      ),
    [datosFiltrados, tipo, periodo],
  );

  // Si con los filtros la casilla elegida deja de estar visible, la selección
  // pasa al primer informe visible con movimiento.
  const elegido: InformeEstado | null = useMemo(() => {
    const actual = tabla.visibles.find((f) => claveInforme(f) === seleccion);
    if (actual) return actual;
    return tabla.visibles.find((f) => f.estado !== "sin_avance") ?? tabla.visibles[0] ?? null;
  }, [tabla, seleccion]);

  const codigos = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of datos) {
      if (f.con_quien_perfil && f.con_quien_codigo) m.set(f.con_quien_perfil, f.con_quien_codigo);
    }
    return m;
  }, [datos]);

  const selPeriodo = tipo === "todos" ? undefined : PERIODOS_POR_TIPO[tipo];
  // Fichas de mecanismo: ocultas para los perfiles de un solo mecanismo (Asesora,
  // Cadenas). El CORE las ve solo si sus entidades (las recorta la base) tienen
  // los dos mecanismos.
  const dosMecanismos = useMemo(
    () => new Set(datos.map((f) => normalizarMecanismo(f.mecanismo)).filter(Boolean)).size > 1,
    [datos],
  );
  const verFichasMec = !mecFijo && (usuario?.perfil !== "coordinador_regional" || dosMecanismos);
  const fichasMec: [FiltroMec, string][] = [
    ["todos", "Todos"],
    ["A", "Mec A"],
    ["B", "Mec B"],
  ];

  return (
    <div
      className="-m-3 sm:-m-6"
      style={{
        background: C.fondo,
        minHeight: "calc(100vh - 56px)",
        fontFamily: FUENTE,
        color: C.texto,
        fontSize: 15,
        lineHeight: 1.45,
      }}
    >
      <div
        style={{
          padding: "28px 36px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 18,
          maxWidth: 1260,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: "12px 28px",
            alignItems: "center",
          }}
        >
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>Informes</h1>
          {verFichasMec && (
            <div
              role="group"
              aria-label="Mecanismo"
              style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}
            >
              <span style={{ fontSize: 13, fontWeight: 600, color: C.textoApoyo }}>Mecanismo</span>
              {fichasMec.map(([id, etiqueta]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mecEfectivo === id}
                  onClick={() => {
                    setMec(id);
                    setEntidadId("todas");
                  }}
                  style={ficha(mecEfectivo === id)}
                >
                  {etiqueta}
                </button>
              ))}
            </div>
          )}
        </div>

        <section
          style={{ ...tarjeta, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              gap: 12,
              alignItems: "center",
            }}
          >
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>Estado de los informes</h2>
              <DescargaEstadoExcel perfil={usuario?.perfil ?? null} />
              <label style={etiquetaSelector}>
                Tipo de informe
                <select
                  value={tipo}
                  onChange={(e) => {
                    setTipo(e.target.value as "todos" | TipoInforme);
                    setPeriodo("todos");
                  }}
                  style={selector}
                >
                  <option value="todos">Todos</option>
                  {TIPOS_INFORME.map((t) => (
                    <option key={t.valor} value={t.valor}>
                      {t.etiqueta}
                    </option>
                  ))}
                </select>
              </label>
              {selPeriodo && (
                <label style={etiquetaSelector}>
                  {selPeriodo.etiqueta}
                  <select
                    value={periodo}
                    onChange={(e) => setPeriodo(e.target.value)}
                    style={selector}
                  >
                    <option value="todos">Todos</option>
                    {selPeriodo.opciones.map((o, i) => (
                      <option key={o} value={i}>
                        {o}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label style={etiquetaSelector}>
                Año
                <select
                  value={anio}
                  onChange={(e) => setAnio(Number(e.target.value))}
                  style={selector}
                >
                  {anios.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <label style={etiquetaSelector}>
                Iniciativa/Proyecto
                <select
                  value={entidadId}
                  onChange={(e) => setEntidadId(e.target.value)}
                  style={selector}
                >
                  <option value="todas">Todas</option>
                  {entidades.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div
              style={{
                display: "flex",
                gap: 12,
                flexWrap: "wrap",
                fontSize: 13,
                color: C.textoSecundario,
              }}
            >
              {LEYENDA.map((l) => (
                <span key={l.texto}>
                  <span
                    style={{
                      display: "inline-block",
                      width: 12,
                      height: 12,
                      borderRadius: 3,
                      verticalAlign: -1,
                      ...l.estilo,
                    }}
                  />{" "}
                  {l.texto}
                </span>
              ))}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "8px 18px",
              alignItems: "center",
              fontSize: 14,
              color: C.texto,
              border: `1px solid ${C.bordeTarjeta}`,
              borderRadius: 8,
              padding: "10px 14px",
            }}
          >
            <b>Con quién está:</b>
            {CON_QUIEN.map((q) => (
              <span key={q.perfil} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span
                  style={{
                    display: "inline-block",
                    minWidth: 30,
                    textAlign: "center",
                    padding: "3px 0",
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#fff",
                    background: q.color,
                  }}
                >
                  {codigos.get(q.perfil) ?? q.codigo}
                </span>
                {q.rol}
              </span>
            ))}
          </div>

          {estadoQ.isLoading ? (
            <div style={{ color: C.textoApoyo }}>Cargando…</div>
          ) : estadoQ.isError ? (
            <div style={{ color: C.rojo }}>No se pudo cargar el estado de los informes.</div>
          ) : tabla.filas.length === 0 ? (
            <div style={{ color: C.textoApoyo }}>No hay informes con este filtro.</div>
          ) : (
            <>
              <TablaEstado
                tabla={tabla}
                seleccion={elegido ? claveInforme(elegido) : null}
                onSeleccion={(f) => setSeleccion(claveInforme(f))}
              />
              {elegido && (
                <FranjaInforme
                  informe={elegido}
                  onAbrir={onAbrir}
                  onDescargar={descarga.descargar}
                  descargando={descarga.enCurso !== null}
                />
              )}
              <div style={{ fontSize: 13, color: C.textoApoyo }}>
                Haz clic en una casilla: el historial de arriba cambia al informe elegido.
              </div>
            </>
          )}
        </section>

        {usuario && (
          <BandejaInformes
            perfil={usuario.perfil}
            mecanismo={mecEfectivo}
            entidadId={entidadId}
            tipo={tipo}
            onAbrir={onAbrir}
            onDescargar={descarga.descargar}
            descargaEnCurso={descarga.enCurso}
          />
        )}
        {descarga.montaje}
      </div>
    </div>
  );
}
