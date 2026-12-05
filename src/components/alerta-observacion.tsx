import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

/**
 * Alerta de reporte observado que ve la entidad (filas 142 a 146 del archivo de
 * pedidos). Orden fijo: aviso, quién revisó y cuándo, comentario del revisor y
 * la indicación de corregir y reenviar. Empieza agrupada: solo se ve el aviso,
 * y al pulsarlo se expande el detalle (fila 144).
 */
export function AlertaObservacion({
  titulo,
  etiqueta,
  revisor,
  fecha,
  comentario,
  accion,
}: {
  /** "Tu informe trimestral financiero de 4to trimestre 2026 fue observado". */
  titulo: string;
  /** Marca junto al aviso (p. ej. la sección observada). */
  etiqueta?: ReactNode;
  revisor?: string | null;
  /** Fecha ya formateada (dd/mm/aaaa). */
  fecha?: string | null;
  comentario?: string | null;
  /** Enlace para ir al período observado. Solo navega; nunca envía. */
  accion?: { texto: string; onClick: () => void };
}) {
  const [abierta, setAbierta] = useState(false);
  return (
    <div className="space-y-1 rounded-md border border-l-4 border-red-500 bg-rose-50 px-4 py-3 text-red-950">
      <button
        type="button"
        aria-expanded={abierta}
        onClick={() => setAbierta((v) => !v)}
        className="flex w-full flex-wrap items-center gap-2 text-left text-base font-semibold"
      >
        {titulo}
        {etiqueta}
        <span className="ml-auto flex items-center gap-1 text-xs font-medium">
          {abierta ? "Agrupar" : "Ver observación"}
          {abierta ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
      </button>
      {abierta && (
        <>
          {revisor && (
            <p className="text-xs text-red-900">
              Revisó: {revisor}
              {fecha ? ` · ${fecha}` : ""}
            </p>
          )}
          {comentario && <p className="whitespace-pre-wrap text-sm">“{comentario}”</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-red-900">
            <span>Corrige lo observado y vuelve a enviar a revisión.</span>
            {accion && (
              <button
                type="button"
                className="font-medium underline"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  accion.onClick();
                }}
              >
                {accion.texto}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
