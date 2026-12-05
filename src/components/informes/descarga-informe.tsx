import { useCallback, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { normalizarMecanismo, type InformeRef } from "@/lib/informes";
import { MensualView } from "@/routes/_authenticated/dashboard.entidad.mensual";
import { TrimestralView } from "@/routes/_authenticated/dashboard.entidad.trimestral";
import { SemestralEntidadView } from "@/routes/_authenticated/dashboard.entidad.semestral";
import { AnualView } from "@/routes/_authenticated/dashboard.entidad.anual";

// Descarga rápida de un informe desde la pantalla "Informes". No hay generador
// nuevo: baja el mismo archivo que la entidad obtiene en su pantalla.
//   · Mensual, trimestral técnico, semestral y anual: el Word del informe. Se
//     monta la pantalla de la entidad oculta y en solo lectura, y ella genera el
//     archivo (mismo patrón que Descargas del administrador).
//   · Trimestral financiero: el Excel del informe financiero trimestral.

function nombreSeguro(entidad: string): string {
  return (
    entidad
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "entidad"
  );
}

function guardar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

const MENSAJE_ERROR = "No se pudo generar la descarga. Vuelve a intentarlo.";

function claveRef(r: InformeRef) {
  return `${r.entidad_id}|${r.tipo_informe}|${r.periodo}`;
}

export function useDescargaInforme(): {
  /** Clave del informe que se está generando, o null. */
  enCurso: string | null;
  descargar: (r: InformeRef) => void;
  /** Montaje oculto: hay que renderizarlo en la pantalla. */
  montaje: ReactNode;
} {
  const [pedido, setPedido] = useState<InformeRef | null>(null);
  const [enCurso, setEnCurso] = useState<string | null>(null);

  const terminar = useCallback((ok: boolean) => {
    if (!ok) toast.error(MENSAJE_ERROR);
    setPedido(null);
    setEnCurso(null);
  }, []);

  const descargar = useCallback(
    (r: InformeRef) => {
      if (enCurso) return;
      setEnCurso(claveRef(r));
      if (r.tipo_informe !== "trimestral_financiero") {
        setPedido(r);
        return;
      }
      const mecanismo = normalizarMecanismo(r.mecanismo);
      if (!mecanismo) {
        terminar(false);
        return;
      }
      void (async () => {
        try {
          const { armarInformeFinancieroTrimestral } =
            await import("@/lib/informe-financiero-trimestral");
          const { bytes } = await armarInformeFinancieroTrimestral({
            entidadId: r.entidad_id,
            entidadNombre: r.entidad,
            mecanismo,
            periodo: r.periodo,
          });
          guardar(
            new Blob([bytes as BlobPart], {
              type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            }),
            `Trimestral_financiero_${nombreSeguro(r.entidad)}_${r.periodo}.xlsx`,
          );
          terminar(true);
        } catch (e) {
          console.error(e);
          terminar(false);
        }
      })();
    },
    [enCurso, terminar],
  );

  let vista: ReactNode = null;
  if (pedido) {
    const key = claveRef(pedido);
    if (pedido.tipo_informe === "mensual") {
      vista = (
        <MensualView
          key={key}
          entidadId={pedido.entidad_id}
          canEdit={false}
          initialPeriodo={pedido.periodo}
          autoDescargarWord
          onAutoDescarga={terminar}
        />
      );
    } else if (pedido.tipo_informe === "trimestral") {
      vista = (
        <TrimestralView
          key={key}
          entidadId={pedido.entidad_id}
          canEdit={false}
          initialPeriodo={pedido.periodo}
          autoDescargarWord
          onWordBlob={(blob) =>
            guardar(
              blob,
              `Trimestral_tecnico_${nombreSeguro(pedido.entidad)}_${pedido.periodo}.docx`,
            )
          }
          onAutoDescarga={terminar}
        />
      );
    } else if (pedido.tipo_informe === "semestral") {
      vista = (
        <SemestralEntidadView
          key={key}
          entidadId={pedido.entidad_id}
          initialPeriodo={pedido.periodo}
          autoDescargarWord
          onAutoDescarga={terminar}
        />
      );
    } else if (pedido.tipo_informe === "anual") {
      vista = (
        <AnualView
          key={key}
          entidadId={pedido.entidad_id}
          soloLectura
          initialAnio={pedido.anio}
          autoDescargarWord
          onAutoDescarga={terminar}
        />
      );
    }
  }

  const montaje = vista ? (
    <div aria-hidden style={{ display: "none" }}>
      {vista}
    </div>
  ) : null;

  return { enCurso, descargar, montaje };
}

export { claveRef as claveDescarga };
