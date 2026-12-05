import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import {
  sobregiroLinea,
  textoSobregiro,
  type FuenteCaptura,
  type LineaSaldo,
} from "@/lib/use-socios-entidad";

/**
 * SOCIOS-F1 — Aviso cuando no hay línea presupuestal para la combinación
 * elegida (actividad + fuente [+ socio] [+ tipo]). La línea se abre desde una
 * reasignación.
 */
/**
 * REAS-F3e — Lo que el formulario de captura ya tiene elegido; se precarga en
 * la reasignación como destino. `tipo` es el código de tipo_gasto_catalogo.
 */
export type ReasignarDestino = {
  fuente?: string | null;
  socio?: string | null;
  actividad?: string | null;
  tipo?: string | null;
};

function destinoSearch(d?: ReasignarDestino) {
  const f = d?.fuente;
  return {
    fuente: f === "SECO" || f === "CM" || f === "CNM" ? (f as FuenteCaptura) : undefined,
    // SECO no lleva socio.
    socio: f !== "SECO" && d?.socio ? d.socio : undefined,
    actividad: d?.actividad || undefined,
    tipo: d?.tipo || undefined,
  };
}

// Estilo de advertencia ámbar compartido por el aviso y el enlace.
const AVISO_AMBAR_CLS =
  "flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/20 p-2 text-xs text-amber-900 dark:text-amber-200";

export function SinLineaAviso({
  className,
  destino,
}: {
  className?: string;
  destino?: ReasignarDestino;
}) {
  return (
    <div className={`${AVISO_AMBAR_CLS} ${className ?? ""}`}>
      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>
        No existe la línea: primero reasigna.{" "}
        <Link
          to="/dashboard/entidad/reasignaciones/nueva"
          search={destinoSearch(destino)}
          className="underline font-medium"
        >
          Nueva reasignación
        </Link>
      </span>
    </div>
  );
}

/**
 * SOCIOS-F1c — Enlace SIEMPRE visible debajo del selector de tipo (todas las
 * fuentes), para cuando la línea no existe o no alcanza. FE-LOTE1-MECA:
 * precarga fuente, socio y actividad (y el tipo si ya está elegido).
 */
export function ReasignarEnlace({
  className,
  destino,
}: {
  className?: string;
  destino?: ReasignarDestino;
}) {
  // SOCIOS-F1d: advertencia amarilla, mismo estilo que SinLineaAviso.
  return (
    <div className={`${AVISO_AMBAR_CLS} ${className ?? ""}`}>
      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>
        ¿No está la línea o no alcanza?{" "}
        <Link
          to="/dashboard/entidad/reasignaciones/nueva"
          search={destinoSearch(destino)}
          className="underline font-medium"
        >
          Reasigna / abre línea
        </Link>
      </span>
    </div>
  );
}

/**
 * REAS-F3b-6 — Tipos cuya línea existe pero está en cero y sin movimiento
 * (vigente 0 y avance 0): no se ofrecen para registrar. Cada uno enlaza a la
 * reasignación con ese tipo precargado como destino.
 */
export function SinPresupuestoAviso({
  className,
  tipos,
  destino,
}: {
  className?: string;
  tipos: Array<{ codigo: string; etiqueta: string }>;
  destino?: ReasignarDestino;
}) {
  if (tipos.length === 0) return null;
  return (
    <div className={`${AVISO_AMBAR_CLS} ${className ?? ""}`}>
      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
      <span>
        Sin presupuesto: primero reasigna.{" "}
        {tipos.map((t, i) => (
          <span key={t.codigo}>
            {i > 0 ? " · " : ""}
            <Link
              to="/dashboard/entidad/reasignaciones/nueva"
              search={destinoSearch({ ...destino, tipo: t.codigo })}
              className="underline font-medium"
            >
              {t.etiqueta}
            </Link>
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * REAS-F3b-7 — Línea elegida con saldo negativo: "Sobregirada: USD X" en rojo.
 * Solo informa; no cambia ninguna validación.
 */
export function SobregiroAviso({ className, saldo }: { className?: string; saldo?: LineaSaldo }) {
  const sg = saldo ? sobregiroLinea(saldo) : null;
  if (sg == null) return null;
  return (
    <div className={`text-xs font-medium text-destructive ${className ?? ""}`}>
      {textoSobregiro(sg)}
    </div>
  );
}
