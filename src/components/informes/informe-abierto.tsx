import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AvanceEntidad } from "@/components/avance-entidad";
import { AvanceTrimestralBarras } from "@/components/avance-trimestral-barras";
import { useAuth } from "@/lib/auth-context";
import { formatFechaNumerica, hoyLima } from "@/lib/fecha";
import {
  MECANISMO_FIJO_POR_PERFIL,
  ROL_POR_PERFIL,
  SECCIONES_ENTIDAD,
  normalizarMecanismo,
  useInformeBandeja,
  useInformeDe,
  useInformeEstado,
  useInformeHistorial,
  usePasoPendiente,
  type BusquedaInformeAbierto,
  type InformeEstado,
  type InformeHistorialNodo,
  type SeccionEntidad,
  type TipoInforme,
} from "@/lib/informes";
import { observarPaso, visarPaso } from "@/lib/no-objecion";
import { FichaBody } from "@/routes/_authenticated/dashboard.coordinador-regional.entidad.$entidadId.index";
import { AnualView } from "@/routes/_authenticated/dashboard.entidad.anual";
import { MensualView } from "@/routes/_authenticated/dashboard.entidad.mensual";
import { PlanificacionView } from "@/routes/_authenticated/dashboard.entidad.planificacion";
import { PresupuestoView } from "@/routes/_authenticated/dashboard.entidad.presupuesto";
import { SemestralEntidadView } from "@/routes/_authenticated/dashboard.entidad.semestral";
import { TrimestralView } from "@/routes/_authenticated/dashboard.entidad.trimestral";
import { C, FUENTE, tarjeta } from "./estilo";

/**
 * Informe abierto: lo que abren "Validación", "Leer" y "Abrir informe completo".
 * Es la entidad completa en solo lectura, con las mismas pantallas que usa la
 * Asesora en Iniciativas, tal cual y con sus propios controles (periodo,
 * técnico / financiero, descargas). El marco solo agrega "← Informes", el
 * selector de Entidad, las 8 pestañas, la franja de ruta y la columna derecha
 * (panel de validación o aviso, e historial vertical con todas las vueltas).
 * Nunca un resumen armado aparte. Compartido Mec A / Mec B.
 */

const ES_ENTIDAD = "entidad_implementadora";
const fecha = (s: string | null | undefined) => (s ? formatFechaNumerica(s, "") : "");

function tipoDeSeccion(
  seccion: SeccionEntidad,
  tipo: BusquedaInformeAbierto["tipo"],
): TipoInforme | null {
  if (seccion === "mensual" || seccion === "semestral" || seccion === "anual") return seccion;
  if (seccion === "trimestral") return tipo ?? "trimestral";
  return null;
}

// ── Franja de ruta ───────────────────────────────────────────────────────────

type Etapa = { rol: string; texto: string; clase: "hecho" | "actual" | "observado" | "pendiente" };

const ETAPA: Record<Etapa["clase"], CSSProperties> = {
  hecho: { background: "#E5F3EA", color: "#14532D" },
  actual: { background: C.azul, color: "#fff" },
  observado: { background: "#FDF0E1", color: "#7A3306" },
  pendiente: { background: C.grisSuave, color: C.textoApoyo },
};

function etapas(
  informe: InformeEstado | null,
  nodos: InformeHistorialNodo[],
  miPerfil: string,
): Etapa[] {
  const ultimaVersion = nodos.reduce((m, n) => Math.max(m, n.version ?? 1), 1);
  const vuelta = nodos.filter((n) => (n.version ?? 1) === ultimaVersion);
  if (vuelta.length === 0) {
    const elaborando = informe?.estado === "en_elaboracion";
    return [
      {
        rol: "Entidad implementadora",
        texto: elaborando ? "En elaboración" : "Sin iniciar",
        clase: elaborando ? "actual" : "pendiente",
      },
    ];
  }
  const nombre = (n: InformeHistorialNodo) =>
    `${n.rol ?? ""}${n.perfil === miPerfil ? " (tú)" : ""}`;
  const lista: Etapa[] = vuelta.map((n) => {
    const f = fecha(n.fecha);
    if (n.tipo_nodo === "por_llegar")
      return { rol: nombre(n), texto: "Todavía no le llega", clase: "pendiente" };
    if (n.tipo_nodo === "lo_tiene") {
      const hace =
        n.perfil === ES_ENTIDAD
          ? "Corrige"
          : n.funcion === "Validación"
            ? "Por validar"
            : "Por aprobar";
      const d =
        n.dias === null || n.dias === undefined
          ? ""
          : ` · ${n.dias} ${n.dias === 1 ? "día" : "días"}`;
      return { rol: nombre(n), texto: `${hace}${d}`, clase: "actual" };
    }
    if (n.accion === "enviado") return { rol: nombre(n), texto: `Envió el ${f}`, clase: "hecho" };
    if (n.accion === "observado")
      return { rol: nombre(n), texto: `Observó el ${f}`, clase: "observado" };
    const hizo =
      n.etiqueta_estado === "Validado"
        ? "Validó"
        : n.etiqueta_estado === "Aprobación final"
          ? "Aprobación final"
          : "Aprobó";
    return { rol: nombre(n), texto: `${hizo} el ${f}`, clase: "hecho" };
  });
  const ultimo = vuelta[vuelta.length - 1];
  if (informe?.estado_ruta === "observado" && ultimo.accion === "observado") {
    lista.push({
      rol: "Entidad implementadora",
      texto: `Corrige desde el ${fecha(ultimo.fecha)}`,
      clase: "actual",
    });
  }
  return lista;
}

function FranjaRuta({ lista }: { lista: Etapa[] }) {
  return (
    <ol
      aria-label="Etapa en que se encuentra"
      style={{
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        fontFamily: FUENTE,
        fontSize: 15,
        lineHeight: 1.5,
      }}
    >
      {lista.map((e, i) => (
        <li
          key={i}
          style={{ flex: "1 1 150px", padding: "10px 12px", borderRadius: 8, ...ETAPA[e.clase] }}
        >
          <div style={{ fontWeight: 700 }}>{e.rol}</div>
          <div style={{ fontSize: 13 }}>{e.texto}</div>
        </li>
      ))}
    </ol>
  );
}

// ── Columna derecha ──────────────────────────────────────────────────────────

const COLOR_EVENTO: Record<string, { punto: string; fondo: string; texto: string }> = {
  enviado: { punto: "#1F4E79", fondo: "#EAF1F8", texto: "#1F4E79" },
  observado: { punto: "#B54708", fondo: "#FDF0E1", texto: "#7A3306" },
  hecho: { punto: "#1E7A46", fondo: "#E5F3EA", texto: "#14532D" },
};

function HistorialVertical({
  nodos,
  entidad,
  miPerfil,
  cargando,
  error,
}: {
  nodos: InformeHistorialNodo[];
  entidad: string;
  miPerfil: string;
  cargando: boolean;
  error: boolean;
}) {
  // Todas las vueltas, del evento más reciente al más antiguo.
  const eventos = nodos.filter((n) => n.tipo_nodo === "evento").reverse();
  return (
    <div style={{ ...tarjeta, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ fontWeight: 700, fontSize: 17 }}>Historial del informe</div>
      {cargando ? (
        <div style={{ color: C.textoApoyo }}>Cargando…</div>
      ) : error ? (
        <div style={{ color: C.rojo }}>No se pudo cargar el historial del informe.</div>
      ) : (
        <ol
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {eventos.map((n, i) => {
            const c =
              COLOR_EVENTO[n.accion === "enviado" || n.accion === "observado" ? n.accion : "hecho"];
            const reenvio = n.accion === "enviado" && (n.version ?? 1) > 1;
            const quien =
              n.accion === "enviado"
                ? `${entidad} ${reenvio ? "reenvió" : "envió"} el informe`
                : `${n.rol ?? ""}${n.perfil === miPerfil ? " (tú)" : ""}`;
            return (
              <li
                key={n.secuencia}
                style={{ display: "grid", gridTemplateColumns: "18px minmax(0,1fr)", gap: 12 }}
              >
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: "50%",
                      marginTop: 4,
                      flex: "none",
                      background: c.punto,
                    }}
                  />
                  <span
                    style={{
                      flex: 1,
                      width: 2,
                      background: i === eventos.length - 1 ? "transparent" : C.bordeTarjeta,
                    }}
                  />
                </div>
                <div
                  style={{ paddingBottom: 18, display: "flex", flexDirection: "column", gap: 5 }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <span
                      style={{
                        padding: "2px 9px",
                        borderRadius: 6,
                        fontSize: 13,
                        fontWeight: 700,
                        background: c.fondo,
                        color: c.texto,
                      }}
                    >
                      {n.etiqueta_estado}
                    </span>
                    <span style={{ fontSize: 13, color: C.textoApoyo }}>
                      {fecha(n.fecha)} · versión {n.version ?? 1}
                    </span>
                  </div>
                  <div style={{ fontWeight: 600 }}>{quien}</div>
                  {n.comentarios && (
                    <div
                      style={{
                        background: C.grisSuave,
                        borderRadius: 8,
                        padding: "10px 12px",
                        fontSize: 14,
                        whiteSpace: "pre-line",
                      }}
                    >
                      {n.comentarios}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

const botonPanel: CSSProperties = {
  minHeight: 46,
  borderRadius: 8,
  fontWeight: 700,
  fontSize: 15,
  cursor: "pointer",
  fontFamily: "inherit",
};

function PanelDecision({
  cabeceraId,
  funcion,
  miPerfil,
  siguienteRol,
}: {
  cabeceraId: string;
  /** `mi_funcion` de la vista: Validación | Aprobación | Aprobación final. */
  funcion: string;
  miPerfil: string;
  /**
   * Rol del peldaño que sigue en la ruta; `null` si este es el último;
   * `undefined` si el historial todavía no se pudo leer.
   */
  siguienteRol: string | null | undefined;
}) {
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const pasoQ = usePasoPendiente(cabeceraId, miPerfil, true);
  const pasoId = pasoQ.data ?? null;
  const verbo =
    funcion === "Validación"
      ? "Validar"
      : funcion === "Aprobación final"
        ? "Aprobación final"
        : "Aprobar";

  const decidir = useMutation({
    mutationFn: async (accion: "visar" | "observar") => {
      if (!pasoId) throw new Error("No se encontró el paso pendiente de este informe.");
      if (accion === "visar") await visarPaso(pasoId, texto.trim() || null);
      // Observación en bloque: un solo texto, sin sección.
      else await observarPaso(pasoId, texto.trim(), null);
      return accion;
    },
    onSuccess: async (accion) => {
      toast.success(
        accion === "visar"
          ? "Listo. El informe sigue su ruta."
          : "El informe volvió a la entidad con tu observación.",
      );
      setTexto("");
      await qc.invalidateQueries();
    },
    onSettled: () => setConfirmando(false),
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "No se pudo registrar tu decisión."),
  });

  const ocupado = decidir.isPending || pasoQ.isLoading;
  // La pregunta sigue la función del peldaño (`mi_funcion`), no su posición: un
  // último peldaño que valida o aprueba no da "aprobación final".
  const pasaA = siguienteRol ? ` Pasará a ${siguienteRol}.` : "";
  const pregunta =
    funcion === "Aprobación final"
      ? "¿Dar la aprobación final a este informe?"
      : `¿${verbo} este informe?${pasaA}`;
  const si =
    funcion === "Aprobación final" ? "Sí, dar la aprobación final" : `Sí, ${verbo.toLowerCase()}`;
  return (
    <div
      style={{
        background: "#fff",
        border: `2px solid ${C.texto}`,
        borderRadius: 12,
        padding: 18,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 17 }}>
        Tu {funcion.toLowerCase()} · {ROL_POR_PERFIL[miPerfil] ?? ""}
      </div>
      <label
        style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}
      >
        Comentarios u observaciones
        <textarea
          rows={8}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Escribe aquí todo lo que la entidad debe corregir o tus comentarios."
          style={{
            border: `1px solid ${C.bordeControl}`,
            borderRadius: 8,
            padding: 10,
            fontSize: 15,
            fontWeight: 400,
            resize: "vertical",
            fontFamily: "inherit",
            color: C.texto,
            background: "#fff",
          }}
        />
      </label>
      {confirmando ? (
        <div
          role="alertdialog"
          aria-label={pregunta}
          style={{
            border: `1px solid ${C.bordeControl}`,
            borderRadius: 8,
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 600 }}>{pregunta}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              autoFocus
              disabled={ocupado || !pasoId}
              onClick={() => decidir.mutate("visar")}
              style={{ ...botonPanel, flex: 1, background: C.aprobado, color: "#fff", border: 0 }}
            >
              {si}
            </button>
            <button
              type="button"
              disabled={decidir.isPending}
              onClick={() => setConfirmando(false)}
              style={{
                ...botonPanel,
                flex: 1,
                background: "#fff",
                color: C.texto,
                border: `1px solid ${C.bordeControl}`,
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            disabled={ocupado || !pasoId}
            onClick={() => setConfirmando(true)}
            style={{ ...botonPanel, background: C.aprobado, color: "#fff", border: 0 }}
          >
            {verbo}
          </button>
          <button
            type="button"
            disabled={ocupado || !pasoId}
            onClick={() => {
              if (!texto.trim()) {
                toast.error("Escribe tu observación antes de devolver el informe.");
                return;
              }
              decidir.mutate("observar");
            }}
            style={{
              ...botonPanel,
              background: "#fff",
              color: "#7A3306",
              border: `1px solid ${C.observado}`,
            }}
          >
            Observar y devolver a la entidad
          </button>
        </>
      )}
      <div style={{ fontSize: 13, color: C.textoApoyo }}>
        Si observas, el informe vuelve a la entidad con tu texto completo. La entidad corrige y lo
        reenvía.
      </div>
      {!pasoQ.isLoading && !pasoId && (
        <div style={{ fontSize: 13, color: C.rojo }}>
          No se encontró el paso pendiente de este informe.
        </div>
      )}
    </div>
  );
}

function Aviso({
  tono,
  titulo,
  children,
}: {
  tono: "verde" | "azul";
  titulo: string;
  children: ReactNode;
}) {
  const t =
    tono === "verde"
      ? { fondo: "#E5F3EA", borde: "#9BCBAE", titulo: "#14532D" }
      : { fondo: "#EAF1F8", borde: "#A9C1DA", titulo: "#1F4E79" };
  return (
    <div
      style={{
        background: t.fondo,
        border: `1px solid ${t.borde}`,
        borderRadius: 12,
        padding: 18,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 17, color: t.titulo }}>{titulo}</div>
      <div style={{ fontSize: 14 }}>{children}</div>
    </div>
  );
}

// ── Marco ────────────────────────────────────────────────────────────────────

export function InformeAbierto({
  entidadId,
  busqueda,
  onBusqueda,
  onEntidad,
  enlaceVolver,
}: {
  entidadId: string;
  busqueda: BusquedaInformeAbierto;
  /** Cambia pestaña, tipo o periodo (va a la URL). `reemplazar`: sin entrada nueva en el historial. */
  onBusqueda: (b: BusquedaInformeAbierto, reemplazar?: boolean) => void;
  onEntidad: (entidadId: string) => void;
  /** Enlace "← Informes" (lo arma la ruta de cada rol). */
  enlaceVolver: ReactNode;
}) {
  const { usuario } = useAuth();
  const miPerfil = usuario?.perfil ?? "";
  const mecFijo = usuario ? (MECANISMO_FIJO_POR_PERFIL[usuario.perfil] ?? null) : null;

  const seccion: SeccionEntidad = busqueda.seccion ?? "ficha";
  const tipo = tipoDeSeccion(seccion, busqueda.tipo);
  const periodo = tipo ? busqueda.periodo : undefined;

  // Lista de entidades: las mismas de la tabla (alcance de la base y recorte de mecanismo).
  const anioActual = Number(hoyLima().slice(0, 4));
  const estadoQ = useInformeEstado(anioActual);
  const entidades = useMemo(() => {
    const m = new Map<string, { id: string; nombre: string; mec: string | null }>();
    for (const f of estadoQ.data ?? []) {
      const mec = normalizarMecanismo(f.mecanismo);
      if (mecFijo && mec !== mecFijo) continue;
      if (!m.has(f.entidad_id)) m.set(f.entidad_id, { id: f.entidad_id, nombre: f.entidad, mec });
    }
    return [...m.values()];
  }, [estadoQ.data, mecFijo]);
  const entidad = entidades.find((e) => e.id === entidadId) ?? null;

  const informeQ = useInformeDe(entidadId, tipo, periodo);
  const informe = informeQ.data ?? null;
  const historialQ = useInformeHistorial(informe?.cabecera_id);
  const nodos = informe?.cabecera_id ? (historialQ.data ?? []) : [];
  // Peldaño que sigue al mío en la última vuelta, para la confirmación de Validar.
  const siguienteRol = (() => {
    if (!historialQ.data) return undefined;
    const ultimaVersion = nodos.reduce((m, n) => Math.max(m, n.version ?? 1), 1);
    const vuelta = nodos.filter((n) => (n.version ?? 1) === ultimaVersion);
    const mio = vuelta.findIndex((n) => n.tipo_nodo === "lo_tiene" && n.perfil === miPerfil);
    if (mio < 0) return undefined;
    const sigue = vuelta.slice(mio + 1).find((n) => n.tipo_nodo === "por_llegar");
    return sigue ? (sigue.rol ?? undefined) : null;
  })();
  const bandejaQ = useInformeBandeja();
  const filasBandeja = (bandejaQ.data ?? []).filter(
    (r) => !!informe?.cabecera_id && r.cabecera_id === informe.cabecera_id,
  );
  const enEspera = filasBandeja.find((r) => r.bandeja === "espera") ?? null;
  const resuelto = enEspera
    ? null
    : (filasBandeja
        .filter((r) => r.bandeja === "resuelto")
        .sort((a, b) => (b.mi_fecha ?? "").localeCompare(a.mi_fecha ?? ""))[0] ?? null);

  const cambiarPeriodo = (p: string) => {
    if (p !== busqueda.periodo) onBusqueda({ ...busqueda, seccion, periodo: p }, true);
  };

  if (estadoQ.isLoading)
    return <div style={{ color: C.textoApoyo, fontFamily: FUENTE }}>Cargando…</div>;
  if (!entidad) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 16,
          fontFamily: FUENTE,
          fontSize: 15,
        }}
      >
        <div style={{ fontWeight: 600 }}>{enlaceVolver}</div>
        <div style={{ color: C.textoApoyo }}>No hay informes con este filtro.</div>
      </div>
    );
  }

  let pantalla: ReactNode;
  switch (seccion) {
    case "planificacion":
      pantalla = <PlanificacionView entidadId={entidadId} canEdit={false} />;
      break;
    case "presupuesto":
      pantalla = (
        <PresupuestoView
          entidadId={entidadId}
          canEdit={false}
          titulo="Ejecución presupuestal por actividad"
          subtitulo="Resumen financiero acumulado - desglose por actividad"
        />
      );
      break;
    case "avance":
      pantalla = <AvanceEntidad entidadId={entidadId} />;
      break;
    case "mensual":
      pantalla = (
        <MensualView
          entidadId={entidadId}
          canEdit={false}
          initialPeriodo={busqueda.periodo}
          onPeriodoChange={cambiarPeriodo}
        />
      );
      break;
    case "trimestral":
      pantalla = (
        <TrimestralView
          entidadId={entidadId}
          canEdit={false}
          initialPeriodo={busqueda.periodo}
          initialTab={busqueda.tipo === "trimestral_financiero" ? "financiero" : "tecnico"}
          onPeriodoChange={cambiarPeriodo}
          onTabChange={(t) => {
            const nuevo = t === "financiero" ? "trimestral_financiero" : "trimestral";
            if (nuevo !== (busqueda.tipo ?? "trimestral"))
              onBusqueda({ ...busqueda, seccion, tipo: nuevo }, true);
          }}
        />
      );
      break;
    case "semestral":
      pantalla = (
        <SemestralEntidadView
          entidadId={entidadId}
          initialPeriodo={busqueda.periodo}
          onPeriodoChange={cambiarPeriodo}
        />
      );
      break;
    case "anual":
      pantalla = (
        <AnualView
          entidadId={entidadId}
          soloLectura
          initialAnio={busqueda.periodo ? Number(busqueda.periodo) : undefined}
          onAnioChange={(a) => cambiarPeriodo(String(a))}
        />
      );
      break;
    default:
      pantalla = (
        <div className="space-y-4">
          <AvanceTrimestralBarras entidadId={entidadId} />
          <FichaBody entidadId={entidadId} />
        </div>
      );
  }

  const marco: CSSProperties = {
    fontFamily: FUENTE,
    color: C.texto,
    fontSize: 15,
    lineHeight: 1.5,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ ...marco, fontWeight: 600 }} className="print:hidden">
        {enlaceVolver}
      </div>

      <header
        className="print:hidden"
        style={{
          ...marco,
          ...tarjeta,
          padding: "18px 24px 0",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <label
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            fontSize: 13,
            fontWeight: 600,
            color: C.textoApoyo,
            alignSelf: "flex-start",
          }}
        >
          Entidad
          <select
            value={entidadId}
            onChange={(e) => onEntidad(e.target.value)}
            style={{
              minHeight: 44,
              minWidth: 240,
              border: `1px solid ${C.bordeControl}`,
              borderRadius: 8,
              padding: "0 10px",
              fontSize: 17,
              fontWeight: 700,
              color: C.texto,
              background: "#fff",
              fontFamily: "inherit",
            }}
          >
            {entidades.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
                {e.mec ? ` (Mec ${e.mec})` : ""}
              </option>
            ))}
          </select>
        </label>
        <div
          role="tablist"
          aria-label="Secciones de la entidad"
          style={{ display: "flex", flexWrap: "wrap", gap: 2 }}
        >
          {SECCIONES_ENTIDAD.map((s) => {
            const activa = s.valor === seccion;
            return (
              <button
                key={s.valor}
                type="button"
                role="tab"
                aria-selected={activa}
                onClick={() => onBusqueda({ seccion: s.valor })}
                style={{
                  minHeight: 44,
                  padding: "0 14px",
                  border: 0,
                  background: "none",
                  cursor: "pointer",
                  fontSize: 14,
                  fontFamily: "inherit",
                  fontWeight: activa ? 700 : 500,
                  color: activa ? C.texto : C.textoApoyo,
                  borderBottom: `3px solid ${activa ? C.texto : "transparent"}`,
                }}
              >
                {s.etiqueta}
              </button>
            );
          })}
        </div>
      </header>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 18, alignItems: "flex-start" }}>
        <main
          style={{
            ...tarjeta,
            flex: "999 1 560px",
            minWidth: 0,
            padding: "22px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          {tipo && (
            <div className="print:hidden">
              <FranjaRuta lista={etapas(informe, nodos, miPerfil)} />
            </div>
          )}
          {/* La pantalla de la entidad, tal cual, en solo lectura. */}
          <div key={`${entidadId}-${seccion}`} style={{ minWidth: 0 }}>
            {pantalla}
          </div>
        </main>

        {tipo && (
          <aside
            className="print:hidden"
            style={{
              ...marco,
              flex: "1 1 320px",
              maxWidth: 380,
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            {enEspera && informe?.cabecera_id ? (
              <PanelDecision
                key={informe.cabecera_id}
                cabeceraId={informe.cabecera_id}
                funcion={enEspera.mi_funcion ?? "Validación"}
                miPerfil={miPerfil}
                siguienteRol={siguienteRol}
              />
            ) : resuelto ? (
              <Aviso
                tono="verde"
                titulo={`${
                  resuelto.mi_accion === "observado"
                    ? "Observado"
                    : resuelto.mi_funcion === "Validación"
                      ? "Validado"
                      : resuelto.mi_funcion === "Aprobación final"
                        ? "Aprobación final dada"
                        : "Aprobado"
                } por ti · ${fecha(resuelto.mi_fecha)}`}
              >
                Puedes volver a leerlo y descargarlo cuando quieras. Ya no se edita.
              </Aviso>
            ) : (
              <Aviso tono="azul" titulo="Solo lectura">
                Puedes leerlo completo y descargarlo.
              </Aviso>
            )}
            <HistorialVertical
              nodos={nodos}
              entidad={entidad.nombre}
              miPerfil={miPerfil}
              cargando={!!informe?.cabecera_id && historialQ.isLoading}
              error={!!informe?.cabecera_id && historialQ.isError}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
