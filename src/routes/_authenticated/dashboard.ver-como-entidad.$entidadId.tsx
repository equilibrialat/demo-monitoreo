import { createFileRoute, Link, Navigate, Outlet } from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";
import {
  alcanceVerComo,
  EntidadLecturaProvider,
  useEntidadLecturaQuery,
  VER_COMO_TITULO,
  VER_COMO_URL,
} from "@/lib/ver-como-entidad";
import { C, FUENTE, INTER_LINKS } from "@/components/informes/estilo";

/**
 * ML-01 · Layout de "Ver como entidad". Valida el alcance del rol con la URL
 * (si alguien escribe la de una entidad fuera de su alcance, vuelve al
 * selector), pone la entidad activa de lectura en contexto y muestra la franja
 * fija de solo lectura. Las pantallas hijas son las de la entidad, tal cual.
 */
export const Route = createFileRoute("/_authenticated/dashboard/ver-como-entidad/$entidadId")({
  component: LayoutLectura,
  head: () => ({
    meta: [{ title: `${VER_COMO_TITULO} · Monitoreo demo` }],
    links: INTER_LINKS,
  }),
});

function LayoutLectura() {
  const { entidadId } = Route.useParams();
  const { usuario } = useAuth();
  const alcance = alcanceVerComo(usuario?.perfil);
  const entidadQ = useEntidadLecturaQuery(alcance ? entidadId : null);
  const entidad = entidadQ.data;

  // Fuera de alcance: la RLS no la devuelve, o el rol no ve ese mecanismo.
  const fueraDeAlcance =
    !!alcance &&
    (entidadQ.isError ||
      (entidadQ.isSuccess && (!entidad || !alcance.mecanismos.includes(entidad.mecanismo))));

  useEffect(() => {
    if (fueraDeAlcance) toast.error("Esa entidad no está dentro de lo que puedes ver.");
  }, [fueraDeAlcance]);

  if (!usuario) return null;
  if (!alcance) return <Navigate to={PERFIL_DASHBOARD[usuario.perfil]} />;
  if (fueraDeAlcance) return <Navigate to={VER_COMO_URL} />;
  if (!entidad) {
    return <p className="p-6 text-sm text-muted-foreground">Cargando entidad…</p>;
  }

  // ML-03: botón secundario pequeño de la franja (no enlace subrayado).
  const boton = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 32,
    padding: "0 12px",
    borderRadius: 8,
    border: `1px solid ${C.lecturaBorde}`,
    background: "#FFFFFF",
    color: C.lecturaTexto,
    fontSize: 14,
    fontWeight: 600,
    whiteSpace: "nowrap",
    textDecoration: "none",
  } as const;

  return (
    <EntidadLecturaProvider entidad={entidad}>
      {/* ML-03: en el flujo normal, arriba del contenido y con sus mismos
          márgenes; empuja la pantalla hacia abajo y nunca la tapa. (El sticky
          anterior se medía contra <main>, que no es el que hace scroll, y
          quedaba 56 px desplazado encima del título.) */}
      <div
        role="status"
        style={{
          background: C.lecturaFondo,
          border: `1px solid ${C.lecturaBorde}`,
          borderRadius: 11,
          color: C.lecturaTexto,
          padding: "10px 16px",
          marginBottom: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          columnGap: 14,
          rowGap: 8,
          flexWrap: "wrap",
          fontSize: 15,
          fontFamily: FUENTE,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "baseline", gap: 8, minWidth: 0 }}>
          <span aria-hidden>👁</span>
          <span>
            Viendo como: <b style={{ fontWeight: 700 }}>{entidad.nombre}</b> · Mecanismo{" "}
            {entidad.mecanismo} · <b style={{ fontWeight: 700 }}>Solo lectura</b>
          </span>
        </span>
        <span style={{ display: "inline-flex", gap: 8, flexShrink: 0 }}>
          <Link to={VER_COMO_URL} style={boton}>
            Cambiar entidad
          </Link>
          <Link to={PERFIL_DASHBOARD[usuario.perfil]} style={boton}>
            Salir
          </Link>
        </span>
      </div>
      <Outlet />
    </EntidadLecturaProvider>
  );
}
