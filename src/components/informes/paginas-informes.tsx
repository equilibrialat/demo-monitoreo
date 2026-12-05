import { Link, useNavigate } from "@tanstack/react-router";
import { busquedaParaAbrir, type BusquedaInformeAbierto, type RutaInformes } from "@/lib/informes";
import { C } from "./estilo";
import { InformeAbierto } from "./informe-abierto";
import { InformesPantalla } from "./informes-pantalla";

// Páginas de la pantalla "Informes" 1B, comunes a todas las rutas que la montan
// (`/dashboard/mel/informes` para el Responsable MEL y `/dashboard/informes`
// para los demás roles). Lo único que cambia entre rutas es la base.

export function PaginaInformes({ base }: { base: RutaInformes }) {
  const navigate = useNavigate();
  return (
    <InformesPantalla
      onAbrir={(r) =>
        navigate({
          to: `${base}/entidad/$entidadId`,
          params: { entidadId: r.entidad_id },
          search: busquedaParaAbrir(r),
        })
      }
    />
  );
}

export function PaginaInformeAbierto({
  base,
  entidadId,
  busqueda,
}: {
  base: RutaInformes;
  entidadId: string;
  busqueda: BusquedaInformeAbierto;
}) {
  const navigate = useNavigate();
  return (
    <div
      className="-m-3 sm:-m-6 print:m-0"
      style={{ background: C.fondo, minHeight: "calc(100vh - 56px)" }}
    >
      <div
        style={{ maxWidth: 1400, margin: "0 auto", padding: "24px 32px", boxSizing: "border-box" }}
      >
        <InformeAbierto
          entidadId={entidadId}
          busqueda={busqueda}
          onBusqueda={(b, reemplazar) =>
            navigate({
              to: `${base}/entidad/$entidadId`,
              params: { entidadId },
              search: b,
              replace: !!reemplazar,
            })
          }
          onEntidad={(id) =>
            navigate({
              to: `${base}/entidad/$entidadId`,
              params: { entidadId: id },
              search: busqueda,
            })
          }
          enlaceVolver={
            <Link to={base} style={{ color: C.azul, textDecoration: "none" }}>
              ← Informes
            </Link>
          }
        />
      </div>
    </div>
  );
}
