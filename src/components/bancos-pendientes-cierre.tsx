import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FechaDmaInput } from "@/components/fecha-dma-input";
import { formatFechaNumerica } from "@/lib/fecha";
import {
  descargarPlantillaPendientes,
  importarPendientes,
  leerArchivoPendientes,
  type FilaPendiente,
  type ResultadoImportacionPendientes,
} from "@/lib/importar-pendientes";

/**
 * FE-B9 — Cuentas por pagar y por cobrar al cierre (solo Mec B, P81).
 *
 * CRUD sobre `auxiliar_bancos_pendiente` y recuadro de `v_saldo_a_rendir`:
 *   saldo libro bancos − cuentas por pagar + cuentas por cobrar = saldo a rendir.
 * La RLS acota a la entidad. Ni la tabla ni la vista están aún en types.ts:
 * se leen y escriben con cast. Columnas y códigos verificados contra la base
 * (P81 y P83, 8-nov-2026): num_documento, importe_soles y las categorías de
 * chk_abp_categoria. El saldo del libro bancos es saldo_segun_auxiliar.
 */

type Tipo = "por_cobrar" | "por_pagar";

const CATEGORIAS: Record<Tipo, { value: string; label: string }[]> = {
  por_cobrar: [
    { value: "igv_por_recuperar", label: "IGV por recuperar" },
    { value: "viaticos_por_rendir", label: "Viáticos por rendir" },
    { value: "anticipo_por_depositar", label: "Anticipo por depositar" },
    { value: "costo_cuestionado", label: "Costo cuestionado" },
    { value: "beneficios_sociales_por_devolver", label: "Beneficios sociales por devolver" },
    { value: "otro", label: "Otro" },
  ],
  por_pagar: [
    { value: "impuestos_retenidos_sunat", label: "Impuestos retenidos SUNAT" },
    { value: "remuneraciones_por_pagar", label: "Remuneraciones o RHP por pagar" },
    { value: "otro", label: "Otro" },
  ],
};

const TIPO_LABEL: Record<Tipo, string> = { por_cobrar: "Por cobrar", por_pagar: "Por pagar" };

type Pendiente = {
  id: string;
  entidad_id: string;
  tipo: Tipo;
  categoria: string;
  fecha: string | null;
  num_documento: string | null;
  razon_social: string | null;
  concepto: string | null;
  importe_soles: number | null;
  fecha_subsanacion: string | null;
  url_sustento: string | null;
};

type Borrador = Omit<Pendiente, "id" | "entidad_id" | "importe_soles"> & { importe_soles: string };

const VACIO: Borrador = {
  tipo: "por_cobrar",
  categoria: "igv_por_recuperar",
  fecha: null,
  num_documento: "",
  razon_social: "",
  concepto: "",
  importe_soles: "",
  fecha_subsanacion: null,
  url_sustento: "",
};

const fmtSoles = (n: unknown) =>
  n === null || n === undefined || n === ""
    ? "—"
    : `S/ ${Number(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function etiquetaCategoria(tipo: Tipo, cat: string) {
  return CATEGORIAS[tipo]?.find((c) => c.value === cat)?.label ?? cat;
}

const num = (r: Record<string, unknown>, claves: string[]): number | null => {
  for (const k of claves) if (r[k] !== null && r[k] !== undefined) return Number(r[k]);
  return null;
};

export function BancosPendientesCierre({ entidadId, bloqueado = false }: { entidadId: string; bloqueado?: boolean }) {
  const qc = useQueryClient();
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Borrador | null>(null);
  // Nota 7: importación desde Excel (vista previa con la RPC en ensayo; se carga al confirmar).
  const [imp, setImp] = useState<{ filas: FilaPendiente[]; previa: ResultadoImportacionPendientes } | null>(null);
  const [impError, setImpError] = useState<string | null>(null);
  const [impBusy, setImpBusy] = useState(false);

  const alElegirArchivo = async (file: File | undefined) => {
    setImpError(null);
    setImp(null);
    if (!file) return;
    const lectura = leerArchivoPendientes(await file.arrayBuffer());
    if (!lectura.ok) {
      setImpError(lectura.error);
      return;
    }
    if (lectura.filas.length === 0) {
      setImpError("El archivo no tiene filas con datos.");
      return;
    }
    setImpBusy(true);
    try {
      const previa = await importarPendientes(entidadId, lectura.filas, true);
      setImp({ filas: lectura.filas, previa });
    } catch (e) {
      setImpError(e instanceof Error ? e.message : String(e));
    } finally {
      setImpBusy(false);
    }
  };

  const cargarImportacion = async () => {
    if (!imp) return;
    setImpBusy(true);
    try {
      const validas = new Set(imp.previa.filas.filter((f) => f.estado !== "error").map((f) => f.fila));
      const res = await importarPendientes(entidadId, imp.filas.filter((f) => validas.has(f.fila)), false);
      toast.success(`Se cargaron ${res.resumen.cargadas} operaciones`);
      setImp(null);
      invalidar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setImpBusy(false);
    }
  };

  const listaQ = useQuery({
    queryKey: ["aux-bancos-pendiente", entidadId],
    queryFn: async (): Promise<Pendiente[]> => {
      const { data, error } = await supabase
        .from("auxiliar_bancos_pendiente" as never)
        .select("*")
        .eq("entidad_id", entidadId)
        .order("fecha", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as Pendiente[];
    },
    retry: false,
  });

  const saldoQ = useQuery({
    queryKey: ["v-saldo-a-rendir", entidadId],
    queryFn: async (): Promise<Record<string, unknown> | null> => {
      const { data, error } = await supabase
        .from("v_saldo_a_rendir" as never)
        .select("*")
        .eq("entidad_id", entidadId);
      if (error) throw error;
      const filas = (data ?? []) as Record<string, unknown>[];
      // Si la vista trae una fila por período, se toma el más reciente.
      filas.sort((a, b) => String(b.periodo ?? "").localeCompare(String(a.periodo ?? "")));
      return filas[0] ?? null;
    },
    retry: false,
  });

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ["aux-bancos-pendiente", entidadId] });
    qc.invalidateQueries({ queryKey: ["v-saldo-a-rendir", entidadId] });
  };

  const guardar = useMutation({
    mutationFn: async (f: Borrador) => {
      const importe = Number(f.importe_soles);
      if (!f.fecha) throw new Error("Indica la fecha.");
      if (!(importe > 0)) throw new Error("El importe S/ debe ser mayor a 0.");
      if (!f.concepto?.trim()) throw new Error("Indica el concepto.");
      const payload = {
        entidad_id: entidadId,
        tipo: f.tipo,
        categoria: f.categoria,
        fecha: f.fecha,
        num_documento: f.num_documento?.trim() || null,
        razon_social: f.razon_social?.trim() || null,
        concepto: f.concepto.trim(),
        importe_soles: importe,
        fecha_subsanacion: f.fecha_subsanacion || null,
        url_sustento: f.url_sustento?.trim() || null,
      };
      if (editId) {
        const { error } = await supabase
          .from("auxiliar_bancos_pendiente" as never)
          .update(payload as never)
          .eq("id", editId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("auxiliar_bancos_pendiente" as never).insert(payload as never);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editId ? "Registro actualizado" : "Registro agregado");
      setForm(null);
      setEditId(null);
      invalidar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });

  const borrar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("auxiliar_bancos_pendiente" as never).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Registro eliminado");
      invalidar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });

  const filas = listaQ.data ?? [];
  const s = saldoQ.data;
  const libro = s ? num(s, ["saldo_segun_auxiliar"]) : null;
  const porPagar = s ? num(s, ["cuentas_por_pagar"]) : null;
  const porCobrar = s ? num(s, ["cuentas_por_cobrar"]) : null;
  const aRendir = s ? num(s, ["saldo_a_rendir"]) : null;

  const abrirNuevo = () => {
    setEditId(null);
    setForm({ ...VACIO });
  };
  const abrirEdicion = (r: Pendiente) => {
    setEditId(r.id);
    setForm({
      tipo: r.tipo,
      categoria: r.categoria,
      fecha: r.fecha,
      num_documento: r.num_documento ?? "",
      razon_social: r.razon_social ?? "",
      concepto: r.concepto ?? "",
      importe_soles: r.importe_soles != null ? String(r.importe_soles) : "",
      fecha_subsanacion: r.fecha_subsanacion,
      url_sustento: r.url_sustento ?? "",
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Cuentas por pagar y por cobrar al cierre</CardTitle>
        {!bloqueado && !form && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => descargarPlantillaPendientes()}>
              <Download className="mr-1 h-4 w-4" /> Plantilla Excel
            </Button>
            <label className="inline-flex">
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => {
                  void alElegirArchivo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <span className="inline-flex h-8 cursor-pointer items-center rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent">
                {impBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
                Importar Excel
              </span>
            </label>
            <Button size="sm" variant="outline" onClick={abrirNuevo}>
              <Plus className="mr-1 h-4 w-4" /> Agregar
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {impError && <div className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">{impError}</div>}
        {imp && (
          <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3 text-xs">
            <div className="font-medium text-foreground">
              Vista previa: {imp.previa.resumen.validas} de {imp.previa.resumen.total} filas se pueden cargar
              {imp.previa.resumen.rechazadas > 0 && `, ${imp.previa.resumen.rechazadas} con error (no se cargan)`}.
            </div>
            {imp.previa.filas.some((f) => f.estado === "error") && (
              <ul className="list-disc pl-5 text-red-800">
                {imp.previa.filas.filter((f) => f.estado === "error").map((f) => (
                  <li key={f.fila}>Fila {f.fila}: {f.motivo}</li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Button size="sm" disabled={impBusy || imp.previa.resumen.validas === 0} onClick={() => void cargarImportacion()}>
                {impBusy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                Cargar {imp.previa.resumen.validas} filas
              </Button>
              <Button size="sm" variant="outline" disabled={impBusy} onClick={() => setImp(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        )}
        {form && (
          <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-muted/20 p-3 text-xs md:grid-cols-3">
            <label className="space-y-1">
              <span className="text-muted-foreground">Tipo *</span>
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-2"
                value={form.tipo}
                onChange={(e) => {
                  const tipo = e.target.value as Tipo;
                  setForm({ ...form, tipo, categoria: CATEGORIAS[tipo][0].value });
                }}
              >
                <option value="por_cobrar">Por cobrar</option>
                <option value="por_pagar">Por pagar</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Categoría *</span>
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-2"
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value })}
              >
                {CATEGORIAS[form.tipo].map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Fecha *</span>
              <FechaDmaInput value={form.fecha ?? ""} onChange={(v) => setForm({ ...form, fecha: v || null })} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Documento</span>
              <Input value={form.num_documento ?? ""} onChange={(e) => setForm({ ...form, num_documento: e.target.value })} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Razón social</span>
              <Input value={form.razon_social ?? ""} onChange={(e) => setForm({ ...form, razon_social: e.target.value })} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Importe S/ *</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.importe_soles}
                onChange={(e) => setForm({ ...form, importe_soles: e.target.value })}
              />
            </label>
            <label className="space-y-1 md:col-span-3">
              <span className="text-muted-foreground">Concepto *</span>
              <Input value={form.concepto ?? ""} onChange={(e) => setForm({ ...form, concepto: e.target.value })} />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Fecha de subsanación</span>
              <FechaDmaInput
                value={form.fecha_subsanacion ?? ""}
                onChange={(v) => setForm({ ...form, fecha_subsanacion: v || null })}
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="text-muted-foreground">Enlace al sustento</span>
              <Input
                value={form.url_sustento ?? ""}
                onChange={(e) => setForm({ ...form, url_sustento: e.target.value })}
                placeholder="https://drive.google.com/..."
              />
            </label>
            <div className="flex gap-2 md:col-span-3">
              <Button size="sm" disabled={guardar.isPending} onClick={() => guardar.mutate(form)}>
                {guardar.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                {editId ? "Guardar cambios" : "Agregar"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setForm(null);
                  setEditId(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {listaQ.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
          </div>
        ) : listaQ.isError ? (
          <div className="text-xs text-red-700">
            No se pudieron leer las cuentas pendientes ({listaQ.error instanceof Error ? listaQ.error.message : "error"}).
          </div>
        ) : filas.length === 0 ? (
          <div className="text-xs text-muted-foreground">Sin cuentas por pagar ni por cobrar registradas.</div>
        ) : (
          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Tipo</th>
                  <th className="px-2 py-1.5 text-left font-medium">Categoría</th>
                  <th className="px-2 py-1.5 text-left font-medium">Fecha</th>
                  <th className="px-2 py-1.5 text-left font-medium">Documento</th>
                  <th className="px-2 py-1.5 text-left font-medium">Razón social</th>
                  <th className="px-2 py-1.5 text-left font-medium">Concepto</th>
                  <th className="px-2 py-1.5 text-right font-medium">Importe S/</th>
                  <th className="px-2 py-1.5 text-left font-medium">Fecha de subsanación</th>
                  <th className="px-2 py-1.5 text-left font-medium">Sustento</th>
                  <th className="px-2 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {filas.map((r) => (
                  <tr key={r.id} className="border-t border-border/50">
                    <td className="px-2 py-1.5">{TIPO_LABEL[r.tipo] ?? r.tipo}</td>
                    <td className="px-2 py-1.5">{etiquetaCategoria(r.tipo, r.categoria)}</td>
                    <td className="px-2 py-1.5 tabular-nums">{formatFechaNumerica(r.fecha)}</td>
                    <td className="px-2 py-1.5">{r.num_documento || "—"}</td>
                    <td className="px-2 py-1.5">{r.razon_social || "—"}</td>
                    <td className="px-2 py-1.5">{r.concepto || "—"}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{fmtSoles(r.importe_soles)}</td>
                    <td className="px-2 py-1.5 tabular-nums">{formatFechaNumerica(r.fecha_subsanacion)}</td>
                    <td className="px-2 py-1.5">
                      {r.url_sustento ? (
                        <a href={r.url_sustento} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                          Abrir
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      {!bloqueado && (
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => abrirEdicion(r)} aria-label="Editar">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={borrar.isPending}
                            onClick={() => {
                              if (confirm("¿Eliminar este registro?")) borrar.mutate(r.id);
                            }}
                            aria-label="Eliminar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
          <div className="mb-1 font-medium text-foreground">Saldo a rendir</div>
          {saldoQ.isLoading ? (
            <span className="text-muted-foreground">Calculando…</span>
          ) : saldoQ.isError ? (
            <span className="text-red-700">
              No se pudo leer el saldo a rendir ({saldoQ.error instanceof Error ? saldoQ.error.message : "error"}).
            </span>
          ) : !s ? (
            <span className="text-muted-foreground">Sin datos de saldo todavía.</span>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 tabular-nums">
              <span>Saldo del libro bancos (auxiliar) {fmtSoles(libro)}</span>
              <span>− Cuentas por pagar {fmtSoles(porPagar)}</span>
              <span>+ Cuentas por cobrar {fmtSoles(porCobrar)}</span>
              <span>=</span>
              <span className="font-semibold text-foreground">Saldo a rendir {fmtSoles(aRendir)}</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
