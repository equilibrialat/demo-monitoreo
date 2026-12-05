import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ContratoTcSelector } from "@/components/contrato-tc-selector";
import {
  etiquetaRemesa,
  fmtTc,
  fmtUsd2,
  seleccionTcCompleta,
  textoTcContrato,
  type ContratoTc,
  type ContratoTcAviso,
  type RemesaConSaldo,
  type SeleccionTc,
  type TcRemesaEnUso,
} from "@/lib/contrato-tc";

// TC del contrato Mec B en el detalle de la tabla de contratos: texto del TC
// guardado, franja ámbar cuando la remesa del contrato se agotó y, solo para la
// entidad dueña, los botones "Actualizar TC a la Remesa N" y "Cambiar TC".
//
// La BD decide todo: el aviso sale de v_contrato_tc_aviso y el cambio lo hace
// fn_actualizar_tc_contrato. Si la BD rechaza (p. ej. sobrecompromiso), su
// mensaje se muestra tal cual.

/** Lo que la tabla de contratos necesita para el TC del Mec B. */
export type TcContratoB = {
  /** num_remesa y saldo por desembolso_id (v_saldo_remesa). */
  remesaPorId?: Map<string, RemesaConSaldo>;
  /** Avisos por contrato (v_contrato_tc_aviso). */
  avisos?: Map<string, ContratoTcAviso>;
  /** Solo la entidad dueña: acciones de cambio de TC. */
  gestion?: {
    remesas: RemesaConSaldo[];
    enUso: TcRemesaEnUso | null | undefined;
    cargando: boolean;
    /** Llama a fn_actualizar_tc_contrato; rechaza con el mensaje de la BD. */
    onActualizar: (args: {
      contratoId: string;
      remesaId?: string | null;
      tc?: number | null;
      nota?: string | null;
    }) => Promise<unknown>;
  };
};

export function TcContratoDetalle({
  contrato,
  tcB,
}: {
  contrato: ContratoTc & { id: string; num_contrato: string };
  tcB: TcContratoB;
}) {
  const texto = textoTcContrato(contrato, tcB.remesaPorId);
  const aviso = tcB.avisos?.get(contrato.id);
  const gestion = tcB.gestion;
  const [actualizando, setActualizando] = useState(false);
  const [dlgAbierto, setDlgAbierto] = useState(false);

  const actualizarAEnUso = async () => {
    if (!gestion) return;
    setActualizando(true);
    try {
      await gestion.onActualizar({ contratoId: contrato.id });
      toast.success("Tipo de cambio del contrato actualizado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo actualizar el tipo de cambio");
    } finally {
      setActualizando(false);
    }
  };

  return (
    <div className="mb-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted-foreground">
          {texto ?? "Sin tipo de cambio de referencia registrado."}
        </p>
        {gestion && (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[11px]"
            onClick={() => setDlgAbierto(true)}
          >
            Cambiar TC
          </Button>
        )}
      </div>

      {aviso?.aviso_remesa_agotada && (
        <div className="flex flex-wrap items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1">
            La remesa de este contrato ({etiquetaRemesa(aviso.remesa_contrato)}) ya no tiene saldo.
            Los pagos siguientes irán con {etiquetaRemesa(aviso.remesa_en_uso)} (TC{" "}
            {fmtTc(aviso.tc_en_uso)}). Reservado: {fmtUsd2(aviso.reservado_usd)}; al TC nuevo serían{" "}
            {fmtUsd2(aviso.usd_al_tc_en_uso)} (diferencia {fmtUsd2(aviso.dif_usd)}).
          </p>
          {gestion && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 border-amber-300 bg-white text-xs text-amber-900 hover:bg-amber-100"
              disabled={actualizando}
              onClick={() => void actualizarAEnUso()}
            >
              <RefreshCw className="mr-1 h-3 w-3" />
              {actualizando
                ? "Actualizando…"
                : `Actualizar TC a ${etiquetaRemesa(aviso.remesa_en_uso)}`}
            </Button>
          )}
        </div>
      )}

      {gestion && (
        <CambiarTcDialog
          abierto={dlgAbierto}
          onCerrar={() => setDlgAbierto(false)}
          contrato={contrato}
          gestion={gestion}
        />
      )}
    </div>
  );
}

function seleccionInicial(c: ContratoTc): SeleccionTc {
  if (c.tc_origen === "remesa" && c.tc_remesa_id) return { modo: "remesa", remesaId: c.tc_remesa_id };
  if (c.tc_origen === "manual" && c.tc_referencia != null)
    return { modo: "manual", tc: String(c.tc_referencia), nota: c.tc_nota ?? "" };
  return { modo: "" };
}

function CambiarTcDialog({
  abierto,
  onCerrar,
  contrato,
  gestion,
}: {
  abierto: boolean;
  onCerrar: () => void;
  contrato: ContratoTc & { id: string; num_contrato: string };
  gestion: NonNullable<TcContratoB["gestion"]>;
}) {
  const [sel, setSel] = useState<SeleccionTc>(() => seleccionInicial(contrato));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cada vez que se abre, arranca desde el TC guardado del contrato.
  useEffect(() => {
    if (!abierto) return;
    setSel(seleccionInicial(contrato));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  const guardar = async () => {
    if (!seleccionTcCompleta(sel)) return;
    setGuardando(true);
    setError(null);
    try {
      if (sel.modo === "remesa") {
        await gestion.onActualizar({ contratoId: contrato.id, remesaId: sel.remesaId });
      } else if (sel.modo === "manual") {
        await gestion.onActualizar({
          contratoId: contrato.id,
          tc: Number(sel.tc),
          nota: sel.nota.trim(),
        });
      }
      toast.success("Tipo de cambio del contrato actualizado");
      onCerrar();
    } catch (e) {
      // Mensaje de la BD tal cual (p. ej. sobrecompromiso de la línea).
      setError(e instanceof Error ? e.message : "No se pudo cambiar el tipo de cambio");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog
      open={abierto}
      onOpenChange={(o) => {
        if (!o && !guardando) onCerrar();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cambiar TC del contrato N° {contrato.num_contrato}</DialogTitle>
          <DialogDescription>
            Funciona aunque el contrato ya tenga comprobantes: solo cambia la reserva en dólares de
            los productos pendientes. Lo ya registrado no se toca.
          </DialogDescription>
        </DialogHeader>
        <ContratoTcSelector
          idPrefix={`cambiar-tc-${contrato.id}`}
          remesas={gestion.remesas}
          enUso={gestion.enUso}
          value={sel}
          onChange={setSel}
          cargando={gestion.cargando}
        />
        {error && (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive whitespace-pre-wrap">
            {error}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" disabled={guardando} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button disabled={!seleccionTcCompleta(sel) || guardando} onClick={() => void guardar()}>
            {guardando ? "Guardando…" : "Cambiar TC"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
