import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";
import { useCoreEntidad, VALOR_TODOS_CORE } from "@/lib/core-entidad";
import { alcanceVerComo, VER_COMO_TITULO, type Mecanismo } from "@/lib/ver-como-entidad";
import { C, FUENTE, INTER_LINKS } from "@/components/informes/estilo";

/**
 * ML-01 · Selector de "Ver como entidad" (maqueta MAQUETA_modo_lectura_por_entidad).
 * Solo sirve para entrar a ver: sin estados de reportes ni semáforo.
 * El alcance por rol se aplica aquí (cadenas solo B, asesora solo A); el CORE ya
 * llega acotado por la RLS. El mecanismo que el rol no ve no aparece.
 */
export const Route = createFileRoute("/_authenticated/dashboard/ver-como-entidad/")({
  component: Selector,
  head: () => ({
    meta: [{ title: `${VER_COMO_TITULO} · Monitoreo demo` }],
    links: INTER_LINKS,
  }),
});

type Fila = { id: string; nombre: string; mecanismo: Mecanismo };
type FiltroMec = "" | Mecanismo;

function Selector() {
  const { usuario } = useAuth();
  const alcance = alcanceVerComo(usuario?.perfil);
  if (!usuario) return null;
  if (!alcance) return <Navigate to={PERFIL_DASHBOARD[usuario.perfil]} />;
  return (
    <SelectorBody
      mecanismos={alcance.mecanismos}
      textoAlcance={alcance.texto}
      esCore={usuario.perfil === "coordinador_regional"}
    />
  );
}

function SelectorBody({
  mecanismos,
  textoAlcance,
  esCore,
}: {
  mecanismos: Mecanismo[];
  textoAlcance: string;
  esCore: boolean;
}) {
  const [mecElegido, setMecElegido] = useState<FiltroMec>("");
  const [q, setQ] = useState("");
  const [fCore, setFCore] = useState<string>(VALOR_TODOS_CORE);

  const entidadesQ = useQuery({
    queryKey: ["ver-como-entidad-lista"],
    queryFn: async (): Promise<Fila[]> => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo, is_demo")
        .order("nombre", { ascending: true });
      if (error) throw error;
      return (data ?? [])
        .filter((e) => !e.is_demo)
        .map((e) => ({ id: e.id, nombre: e.nombre, mecanismo: e.mecanismo as Mecanismo }));
    },
  });

  // Etiqueta y filtro de CORE: si el perfil no puede leer core_entidad, la
  // consulta falla o vuelve vacía y simplemente no aparecen (sin error).
  const coreQ = useCoreEntidad();
  const mapaCore = coreQ.isError ? undefined : coreQ.data;

  // Alcance por rol: solo los mecanismos que el rol ve.
  const lista = useMemo(
    () => (entidadesQ.data ?? []).filter((e) => mecanismos.includes(e.mecanismo)),
    [entidadesQ.data, mecanismos],
  );
  const nA = lista.filter((e) => e.mecanismo === "A").length;
  const nB = lista.filter((e) => e.mecanismo === "B").length;
  const ambos = nA > 0 && nB > 0;
  // Con un solo mecanismo no hay "Todas": queda fijo en el que hay.
  const mec: FiltroMec = ambos ? mecElegido : nA > 0 ? "A" : nB > 0 ? "B" : "";

  const coresDe = (entidadId: string): string[] => {
    if (!mapaCore) return [];
    return (mapaCore.coresDeEntidad.get(entidadId) ?? []).map(
      (id) => mapaCore.cores.find((c) => c.usuarioId === id)?.nombre ?? "CORE",
    );
  };

  // Solo los CORE que tienen alguna entidad de la lista.
  const opcionesCore = useMemo(() => {
    if (!mapaCore) return [];
    const ids = new Set<string>();
    for (const e of lista) for (const id of mapaCore.coresDeEntidad.get(e.id) ?? []) ids.add(id);
    return mapaCore.cores.filter((c) => ids.has(c.usuarioId));
  }, [mapaCore, lista]);

  const verFiltroCore = !esCore && opcionesCore.length > 0 && mec !== "A";
  const filtroCore = verFiltroCore ? fCore : VALOR_TODOS_CORE;

  const filtradas = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return lista.filter((e) => {
      if (mec && e.mecanismo !== mec) return false;
      if (needle && !e.nombre.toLowerCase().includes(needle)) return false;
      if (filtroCore !== VALOR_TODOS_CORE) {
        const ids = mapaCore?.coresDeEntidad.get(e.id) ?? [];
        if (!ids.includes(filtroCore)) return false;
      }
      return true;
    });
  }, [lista, mec, q, filtroCore, mapaCore]);

  const pildora = (k: FiltroMec, texto: string, n: number) => {
    const activa = mec === k;
    return (
      <button
        key={k || "todas"}
        type="button"
        onClick={() => setMecElegido(k)}
        aria-pressed={activa}
        style={{
          height: 44,
          padding: "0 20px",
          borderRadius: 999,
          cursor: "pointer",
          fontSize: 15,
          fontWeight: 600,
          fontFamily: "inherit",
          display: "flex",
          alignItems: "center",
          gap: 8,
          ...(activa
            ? { background: C.texto, border: `1px solid ${C.texto}`, color: "#fff" }
            : { background: C.tarjeta, border: `1px solid ${C.bordeControl}`, color: C.texto }),
        }}
      >
        {texto}
        <span
          style={{ fontSize: 13, fontWeight: 500, color: activa ? C.bordeControl : C.textoApoyo }}
        >
          {n}
        </span>
      </button>
    );
  };

  const control = {
    border: `1px solid ${C.bordeControl}`,
    borderRadius: 8,
    minHeight: 40,
    padding: "0 12px",
    fontSize: 15,
    background: "#fff",
    color: C.texto,
    fontFamily: "inherit",
  } as const;

  return (
    <div
      className="-m-3 px-4 py-6 sm:-m-6 sm:px-9 sm:py-7"
      style={{
        background: C.fondo,
        color: C.texto,
        fontFamily: FUENTE,
        fontSize: 15,
        lineHeight: 1.45,
        minHeight: "calc(100vh - 56px)",
      }}
    >
      <div style={{ maxWidth: 1260 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: "0 0 18px" }}>{VER_COMO_TITULO}</h1>

        <div
          style={{
            display: "flex",
            gap: 14,
            alignItems: "flex-start",
            background: C.tarjeta,
            border: `1px solid ${C.bordeTarjeta}`,
            borderRadius: 12,
            padding: "18px 20px",
            marginBottom: 18,
          }}
        >
          <span aria-hidden style={{ fontSize: 24, lineHeight: 1 }}>
            👁
          </span>
          <div>
            <b style={{ display: "block", fontSize: 17, fontWeight: 700, marginBottom: 4 }}>
              ¿Qué es «Ver como entidad»?
            </b>
            <p style={{ margin: 0, fontSize: 15, color: C.textoSecundario }}>
              Entras a la plataforma tal como la ve esa entidad: su mismo menú y sus mismas
              pantallas, con todo lo que ha cargado hasta hoy, incluidos borradores y alertas. Solo
              puedes mirar y descargar, y nada se guarda, se envía ni se borra. Para dar la no
              objeción u observar, usa tu menú de Informes.
            </p>
          </div>
        </div>

        {lista.length > 0 && (
          <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
            {ambos && pildora("", "Todas", lista.length)}
            {nA > 0 && pildora("A", "Mecanismo A", nA)}
            {nB > 0 && pildora("B", "Mecanismo B", nB)}
          </div>
        )}

        <div
          style={{
            display: "flex",
            gap: 10,
            alignItems: "center",
            marginBottom: 18,
            flexWrap: "wrap",
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar entidad"
            aria-label="Buscar entidad"
            style={{ ...control, width: 280, maxWidth: "100%" }}
          />
          {verFiltroCore && (
            <select
              value={fCore}
              onChange={(e) => setFCore(e.target.value)}
              aria-label="Filtrar por CORE"
              style={control}
            >
              <option value={VALOR_TODOS_CORE}>CORE: todos</option>
              {opcionesCore.map((c) => (
                <option key={c.usuarioId} value={c.usuarioId}>
                  {c.nombre}
                </option>
              ))}
            </select>
          )}
          <span style={{ fontSize: 14, color: C.textoApoyo, marginLeft: "auto" }}>
            Puedes ver: <b style={{ color: C.texto }}>{textoAlcance}</b>
          </span>
        </div>

        {entidadesQ.isLoading ? (
          <p style={{ color: C.textoApoyo }}>Cargando entidades…</p>
        ) : entidadesQ.isError ? (
          <p style={{ color: C.rojo }}>No se pudieron cargar las entidades. Vuelve a intentarlo.</p>
        ) : filtradas.length === 0 ? (
          <p style={{ color: C.textoApoyo }}>Sin entidades con esos filtros.</p>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))",
              gap: 18,
            }}
          >
            {filtradas.map((e) => (
              <TarjetaEntidad key={e.id} entidad={e} cores={coresDe(e.id)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TarjetaEntidad({ entidad, cores }: { entidad: Fila; cores: string[] }) {
  const [hover, setHover] = useState(false);
  return (
    <div
      style={{
        background: C.tarjeta,
        border: `1px solid ${C.bordeTarjeta}`,
        borderRadius: 12,
        padding: 20,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ fontSize: 16, fontWeight: 600 }}>{entidad.nombre}</div>
      <span
        style={{
          display: "inline-block",
          fontSize: 12,
          fontWeight: 700,
          padding: "3px 10px",
          borderRadius: 999,
          width: "max-content",
          background: C.grisSuave,
          color: C.textoSecundario,
        }}
      >
        Mecanismo {entidad.mecanismo}
      </span>
      {(entidad.mecanismo === "A" || cores.length > 0) && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "auto 1fr",
            gap: "4px 12px",
            fontSize: 14,
          }}
        >
          {entidad.mecanismo === "A" && (
            <>
              <span style={{ color: C.textoApoyo }}>Zona</span>
              <span>Nacional</span>
            </>
          )}
          {cores.length > 0 && (
            <>
              <span style={{ color: C.textoApoyo }}>CORE</span>
              <span>{cores.join(" · ")}</span>
            </>
          )}
        </div>
      )}
      <Link
        to="/dashboard/ver-como-entidad/$entidadId"
        params={{ entidadId: entidad.id }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          marginTop: "auto",
          background: hover ? C.azulHover : C.azul,
          color: "#fff",
          borderRadius: 8,
          minHeight: 44,
          fontSize: 15,
          fontWeight: 600,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          textDecoration: "none",
        }}
      >
        <span aria-hidden>👁</span> Ver como entidad
      </Link>
    </div>
  );
}
