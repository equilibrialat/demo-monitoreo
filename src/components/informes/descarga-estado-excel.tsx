import { useEffect, useRef, useState } from "react";
import { hoyLima } from "@/lib/fecha";
import { toast } from "sonner";
import type { PerfilUsuario } from "@/lib/perfiles";
import {
  fetchEventosHistorial,
  fetchInformeEstado,
  fetchInformeEstadoMensual,
  filtrarAlcanceInformes,
} from "@/lib/informes";
import {
  cabecerasConDecision,
  escribirEstadoInformes,
  estadoExcel,
  nombreArchivoEstado,
  rolDecision,
  textoTrimestre,
  trimestresDisponibles,
} from "@/lib/informes-estado-excel";
import { C } from "./estilo";

// INFORMES-1B-11 / 1B-13. Botón "Descargar estado (Excel)" de la pantalla
// "Informes": abre un menú por año con los trimestres ya iniciados (hora de
// Lima, desde 2026), sin depender de los selectores de la pantalla. El Excel se arma en el momento del clic con lo que devuelven las
// vistas, con el MISMO alcance que la tabla de estado: lo que recorta la base
// (`puede_ver_entidad`) más `filtrarAlcanceInformes` (mecanismo por perfil). La
// ficha de mecanismo elegida en pantalla no recorta la descarga.

export function DescargaEstadoExcel({ perfil }: { perfil: PerfilUsuario | null }) {
  const [enCurso, setEnCurso] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);
  // Se recalcula al abrir el menú: un año o un Q nuevo aparece en cuanto empieza.
  const grupos = abierto ? trimestresDisponibles(hoyLima()) : [];

  useEffect(() => {
    if (!abierto) return;
    function alClicFuera(e: MouseEvent) {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    }
    function alTecla(e: KeyboardEvent) {
      if (e.key === "Escape") setAbierto(false);
    }
    document.addEventListener("mousedown", alClicFuera);
    document.addEventListener("keydown", alTecla);
    return () => {
      document.removeEventListener("mousedown", alClicFuera);
      document.removeEventListener("keydown", alTecla);
    };
  }, [abierto]);

  async function descargar(anio: number, q: number) {
    setAbierto(false);
    if (enCurso || !perfil) return;
    setEnCurso(true);
    try {
      const corte = new Date();
      const [delAnio, enero] = await Promise.all([
        fetchInformeEstado(anio),
        q === 4 ? fetchInformeEstadoMensual(anio + 1, 1) : Promise.resolve([]),
      ]);
      const filas = filtrarAlcanceInformes([...delAnio, ...enero], perfil);

      const ids = cabecerasConDecision(anio, q, filas);
      const eventos = ids.length ? await fetchEventosHistorial(ids) : new Map();
      const estadoPorCabecera = new Map(
        filas.filter((f) => f.cabecera_id).map((f) => [f.cabecera_id as string, estadoExcel(f)]),
      );
      const decisiones = new Map<string, string>();
      for (const id of ids) {
        const e = estadoPorCabecera.get(id);
        if (e !== "aprobado" && e !== "observado") continue;
        const rol = rolDecision(eventos.get(id) ?? [], e);
        if (rol) decisiones.set(id, rol);
      }

      const { cargarExcelJS, ordenarSheetPr, bajarXlsx } =
        await import("@/lib/informe-financiero-excel");
      const ExcelJS = await cargarExcelJS();
      const bytes = await escribirEstadoInformes(ExcelJS, { anio, q, corte, filas, decisiones });
      bajarXlsx(ordenarSheetPr(bytes), nombreArchivoEstado(q, anio, corte));
    } catch (e) {
      console.error(e);
      toast.error("No se pudo generar el Excel del estado de informes. Vuelve a intentarlo.");
    } finally {
      setEnCurso(false);
    }
  }

  return (
    <div ref={contenedor} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        disabled={enCurso || !perfil}
        aria-busy={enCurso}
        aria-haspopup="menu"
        aria-expanded={abierto}
        style={{
          minHeight: 40,
          padding: "0 14px",
          borderRadius: 8,
          fontWeight: 600,
          fontSize: 14,
          fontFamily: "inherit",
          cursor: enCurso ? "progress" : "pointer",
          background: "#fff",
          color: C.texto,
          border: `1px solid ${C.bordeControl}`,
          whiteSpace: "nowrap",
        }}
      >
        {enCurso ? "Generando Excel…" : "Descargar estado (Excel)"}
      </button>
      {abierto && (
        <div
          role="menu"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            zIndex: 20,
            minWidth: "100%",
            maxHeight: 360,
            overflowY: "auto",
            padding: "4px 0",
            background: "#fff",
            border: `1px solid ${C.bordeControl}`,
            borderRadius: 8,
            fontSize: 14,
            fontFamily: "inherit",
            color: C.texto,
            boxShadow: "0 4px 12px rgba(28,31,35,0.12)",
          }}
        >
          {grupos.map((g) => (
            <div key={g.anio} role="group" aria-label={String(g.anio)}>
              <div
                aria-hidden="true"
                style={{ padding: "6px 12px", fontWeight: 700, cursor: "default" }}
              >
                {g.anio}
              </div>
              {g.trimestres.map((q) => (
                <button
                  key={q}
                  type="button"
                  role="menuitem"
                  onClick={() => descargar(g.anio, q)}
                  onMouseEnter={(e) => (e.currentTarget.style.background = C.divisor)}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    padding: "6px 12px 6px 20px",
                    background: "transparent",
                    border: "none",
                    fontSize: 14,
                    fontFamily: "inherit",
                    color: C.texto,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {textoTrimestre(q)}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
