import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export type Nivel = "impacto" | "final" | "intermedio" | "producto";
export const NIVEL_LABEL: Record<Nivel, string> = {
  impacto: "Resultado de impacto",
  final: "Resultado final",
  intermedio: "Resultados intermedios",
  producto: "Productos",
};
export const NIVEL_ORDER: Nivel[] = ["impacto", "final", "intermedio", "producto"];

export type MatrizRow = {
  indicador_id: string;
  entidad_id: string;
  nivel: Nivel;
  nivel_orden: number | null;
  resultado_id: string | null;
  producto_id: string | null;
  nivel_codigo: string | null;
  nivel_desc: string | null;
  codigo_indicador: string;
  descripcion: string;
  unidad_medida: string | null;
  linea_base: string | null;
  meta: string | null;
  medio_verificacion: string | null;
  supuesto: string | null;
};

// Mensaje amable ante un rechazo de RLS/permiso (p. ej. un rol no habilitado por
// las policies supervisor_alta / supervisor_edita que llega por URL). PostgREST
// devuelve 42501 / "violates row-level security policy" para el INSERT/UPDATE negado.
function mensajeError(e: any): string {
  const code = e?.code ?? "";
  const msg = String(e?.message ?? "");
  if (code === "42501" || /row-level security|permission|permiso|policy/i.test(msg)) {
    return "No tienes permiso para gestionar indicadores de esta entidad.";
  }
  return msg || "Error al guardar el indicador";
}

/**
 * Alta o edición de un indicador de resultado (definición) sobre
 * `indicador_resultado`. El `entidadId` es la entidad DESTINO — hoy lo usa el
 * panel de supervisor (B1-03) con la entidad seleccionada. Sin `editRow` el
 * diálogo hace INSERT (alta); con `editRow` prefilla los campos y hace UPDATE
 * sobre ese registro. La escritura la habilitan las policies supervisor_alta
 * (INSERT) y supervisor_edita (UPDATE); la entidad ya no crea definiciones.
 */
export function AddIndicadorDialog({
  open, nivel, onClose, entidadId, resultados, productos, matriz, onCreated, editRow,
}: {
  open: boolean; nivel: Nivel | null; onClose: () => void; entidadId: string;
  resultados: { id: string; codigo: string; descripcion: string }[];
  productos: { id: string; codigo: string; descripcion: string; resultado_id: string }[];
  matriz: MatrizRow[]; onCreated: () => void;
  /** Si viene, el diálogo edita ese indicador (UPDATE) en vez de crear uno nuevo. */
  editRow?: MatrizRow | null;
}) {
  // En modo edición el nivel lo fija el registro; en alta lo trae la prop.
  const nivelEfectivo: Nivel | null = editRow ? editRow.nivel : nivel;
  const [codigo, setCodigo] = useState("");
  const [desc, setDesc] = useState("");
  const [resultadoId, setResultadoId] = useState<string>("");
  const [productoId, setProductoId] = useState<string>("");
  const [resultadoDesc, setResultadoDesc] = useState("");
  const [unidad, setUnidad] = useState("");
  const [meta, setMeta] = useState("");
  const [lineaBase, setLineaBase] = useState("");
  const [medio, setMedio] = useState("");
  const [supuesto, setSupuesto] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editRow) {
      // Modo edición: prefillar con los valores actuales del indicador.
      setCodigo(editRow.codigo_indicador ?? "");
      setDesc(editRow.descripcion ?? "");
      setResultadoId(editRow.resultado_id ?? "");
      setProductoId(editRow.producto_id ?? "");
      setResultadoDesc(
        editRow.nivel === "impacto" || editRow.nivel === "final" ? editRow.nivel_desc ?? "" : "",
      );
      setUnidad(editRow.unidad_medida ?? "");
      setMeta(editRow.meta ?? "");
      setLineaBase(editRow.linea_base ?? "");
      setMedio(editRow.medio_verificacion ?? "");
      setSupuesto(editRow.supuesto ?? "");
    } else {
      setCodigo(""); setDesc(""); setResultadoId(""); setProductoId("");
      setResultadoDesc(""); setUnidad(""); setMeta(""); setLineaBase(""); setMedio(""); setSupuesto("");
    }
  }, [open, nivel, editRow]);

  const crear = useMutation({
    mutationFn: async () => {
      const nv = nivelEfectivo;
      if (!nv) throw new Error("Nivel requerido");
      if (!codigo.trim()) throw new Error("Código del indicador requerido");
      if (!desc.trim()) throw new Error("Descripción requerida");
      // El código no puede chocar con otro indicador de la entidad (excepto el
      // que se está editando).
      if (matriz.some((m) =>
        m.codigo_indicador.toLowerCase() === codigo.trim().toLowerCase() &&
        m.indicador_id !== editRow?.indicador_id)) {
        throw new Error("Ese código de indicador ya existe en esta entidad");
      }
      if (nv === "intermedio" && !resultadoId) throw new Error("Selecciona un resultado");
      if (nv === "producto" && !productoId) throw new Error("Selecciona un producto");
      if ((nv === "impacto" || nv === "final")) {
        if (!resultadoDesc.trim()) throw new Error("Texto del nivel requerido");
        // Solo puede existir un impacto / final por entidad (excepto el propio).
        if (matriz.some((m) => m.nivel === nv && m.indicador_id !== editRow?.indicador_id)) {
          throw new Error(`Ya existe un ${NIVEL_LABEL[nv]} para esta entidad`);
        }
      }
      const payload: any = {
        entidad_id: entidadId,
        nivel: nv,
        codigo_indicador: codigo.trim(),
        descripcion: desc.trim(),
        unidad_medida: unidad || null,
        meta: meta || null,
        linea_base: lineaBase || null,
        medio_verificacion: medio || null,
        supuesto: supuesto || null,
        resultado_id: nv === "intermedio" ? resultadoId : null,
        producto_id: nv === "producto" ? productoId : null,
        resultado_desc: (nv === "impacto" || nv === "final") ? resultadoDesc.trim() : null,
      };
      if (editRow) {
        const { error } = await supabase
          .from("indicador_resultado")
          .update(payload)
          .eq("id", editRow.indicador_id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("indicador_resultado").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editRow ? "Indicador actualizado" : "Indicador agregado");
      onCreated();
    },
    onError: (e: any) => toast.error(mensajeError(e)),
  });

  if (!nivelEfectivo) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{editRow ? "Editar" : "Agregar"} indicador — {NIVEL_LABEL[nivelEfectivo]}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <div className="md:col-span-2">
            <label className="text-xs font-medium">Código del indicador</label>
            <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="RI1, RF1, R11, P1.1..." />
          </div>
          {nivelEfectivo === "intermedio" && (
            <div className="md:col-span-2">
              <label className="text-xs font-medium">Resultado intermedio</label>
              <Select value={resultadoId} onValueChange={setResultadoId}>
                <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                <SelectContent>
                  {resultados.map((r) => <SelectItem key={r.id} value={r.id}>{r.codigo} — {r.descripcion}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {nivelEfectivo === "producto" && (
            <div className="md:col-span-2">
              <label className="text-xs font-medium">Producto</label>
              <Select value={productoId} onValueChange={setProductoId}>
                <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                <SelectContent>
                  {productos.map((p) => <SelectItem key={p.id} value={p.id}>{p.codigo} — {p.descripcion}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {(nivelEfectivo === "impacto" || nivelEfectivo === "final") && (
            <div className="md:col-span-2">
              <label className="text-xs font-medium">Texto del {NIVEL_LABEL[nivelEfectivo].toLowerCase()}</label>
              <Textarea rows={3} value={resultadoDesc} onChange={(e) => setResultadoDesc(e.target.value)} />
            </div>
          )}
          <div className="md:col-span-2">
            <label className="text-xs font-medium">Descripción del indicador</label>
            <Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium">Unidad de medida</label>
            <Input value={unidad} onChange={(e) => setUnidad(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium">Línea de base</label>
            <Input value={lineaBase} onChange={(e) => setLineaBase(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium">Meta</label>
            <Input value={meta} onChange={(e) => setMeta(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium">Medio de verificación</label>
            <Input value={medio} onChange={(e) => setMedio(e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium">Supuestos</label>
            <Textarea rows={2} value={supuesto} onChange={(e) => setSupuesto(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => crear.mutate()} disabled={crear.isPending}>{editRow ? "Guardar" : "Agregar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
