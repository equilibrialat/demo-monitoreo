import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FechaDmaInput } from "@/components/fecha-dma-input";
import { formatFechaNumerica, hoyFechaBD } from "@/lib/fecha";

// Columna "En revisión" (antes "Recibido") de la tabla de productos del detalle
// del contrato. TABLERO-F-03: cambió solo el rótulo; la marca es la misma
// (`fecha_recepcion`) que muestra el tablero de productos.
//
// Las reglas las aplica fn_marcar_producto_recibido; acá solo se decide qué
// control se ve habilitado:
//   · sin marca → al marcar se pide la fecha (hoy por defecto, máximo hoy).
//   · con marca → "dd/mm/aaaa" (+ "con N días de atraso"); clic en la fecha la
//     corrige (misma RPC con true).
//   · desmarcar: la casilla queda activa; si la base lo rechaza, se muestra su
//     mensaje (TABLERO-F-09, igual que en el tablero de productos).
//   · pre-corte: deshabilitado. Con el pago ya registrado dice "Registrado".
//   · solo la entidad dueña opera; los demás perfiles ven la fecha.

/** Lo que la tabla necesita para operar la marca (solo la entidad dueña). */
export type RecepcionControl = {
  /** Días de atraso por contrato_producto_id (v_kanban_productos). */
  diasAtraso?: Map<string, number | null>;
  /** true solo para el perfil entidad dueña: sin él la columna es de lectura. */
  puedeMarcar: boolean;
  /** Llama a fn_marcar_producto_recibido; rechaza con el mensaje de la BD. */
  onMarcar?: (productoId: string, recibido: boolean, fecha: string | null) => Promise<unknown>;
  /** Producto cuya marca está en vuelo. */
  productoEnCurso?: string | null;
};

export function RecibidoCelda({
  productoId,
  numProducto,
  etapa,
  fechaRecepcion,
  preCorte,
  control,
}: {
  productoId: string;
  numProducto: number;
  etapa: string | null;
  fechaRecepcion: string | null | undefined;
  preCorte: boolean;
  control?: RecepcionControl;
}) {
  const [dlg, setDlg] = useState(false);
  const [fecha, setFecha] = useState("");

  if (etapa === "reportado") {
    return <span className="text-muted-foreground">Registrado</span>;
  }

  const marcado = !!fechaRecepcion;
  const opera = !!control?.puedeMarcar && !!control.onMarcar && !preCorte;
  const enCurso = control?.productoEnCurso === productoId;
  const atraso = control?.diasAtraso?.get(productoId) ?? null;

  const abrirFecha = () => {
    setFecha(fechaRecepcion ?? hoyFechaBD());
    setDlg(true);
  };

  const onCheck = (v: boolean) => {
    if (!opera || !control?.onMarcar) return;
    if (v) abrirFecha();
    else void control.onMarcar(productoId, false, null).catch(() => {});
  };

  return (
    <div className="flex items-start gap-1.5">
      <span className="inline-flex pt-0.5">
        <Checkbox
          checked={marcado}
          disabled={!opera || enCurso}
          onCheckedChange={(v) => onCheck(v === true)}
          aria-label={`En revisión — producto P${numProducto}`}
        />
      </span>
      {marcado && (
        <div className="leading-tight">
          {opera ? (
            <button
              type="button"
              className="underline decoration-dotted underline-offset-2 hover:text-primary disabled:no-underline"
              disabled={enCurso}
              title="Corregir la fecha de recepción"
              onClick={abrirFecha}
            >
              {formatFechaNumerica(fechaRecepcion)}
            </button>
          ) : (
            <span>{formatFechaNumerica(fechaRecepcion)}</span>
          )}
          {atraso != null && atraso > 0 && (
            <div className="text-[10px] text-muted-foreground">
              con {atraso} {atraso === 1 ? "día" : "días"} de atraso
            </div>
          )}
        </div>
      )}

      {opera && (
        <Dialog open={dlg} onOpenChange={(o) => !enCurso && setDlg(o)}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>
                {marcado ? "Corregir fecha de recepción" : "Marcar en revisión"} · P{numProducto}
              </DialogTitle>
              <DialogDescription>
                Indica el día en que la entidad recibió el producto.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1">
              <label
                htmlFor={`recibido-${productoId}`}
                className="text-xs font-medium text-muted-foreground block"
              >
                Fecha de recepción<span className="text-destructive"> *</span>
              </label>
              <FechaDmaInput
                id={`recibido-${productoId}`}
                autoFocus
                value={fecha}
                onChange={setFecha}
                max={hoyFechaBD()}
              />
            </div>
            <DialogFooter>
              <Button variant="ghost" disabled={enCurso} onClick={() => setDlg(false)}>
                Cancelar
              </Button>
              <Button
                disabled={!fecha || enCurso}
                onClick={() => {
                  if (!control?.onMarcar || !fecha) return;
                  control.onMarcar(productoId, true, fecha).then(
                    () => setDlg(false),
                    () => {}, // el error de la BD lo muestra quien marca (toast)
                  );
                }}
              >
                {enCurso ? "Guardando…" : "Guardar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
