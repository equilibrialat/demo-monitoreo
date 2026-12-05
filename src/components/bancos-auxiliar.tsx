import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, Download, AlertTriangle, Pencil, Check, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { fetchCabecera } from "@/lib/no-objecion";
import { hoyFechaBD, periodoDesdeFecha } from "@/lib/fecha";
import { FechaDmaInput } from "@/components/fecha-dma-input";
import { ESTADO_EN_RUTA_LABEL } from "@/components/importar-comprobantes-ui";
import { downloadExcel, type ExcelSheet, safeSlug, todayStamp } from "@/lib/export";

const FUENTE = "SECO" as const;

type SaldoRow = {
  id: string;
  periodo: string;
  fecha: string;
  num_operacion: string | null;
  razon_social: string | null;
  concepto: string;
  ingreso: number;
  salida: number;
  saldo: number;
};
type ResumenMes = {
  periodo: string;
  saldo_apertura: number;
  total_ingresos: number;
  total_salidas: number;
  saldo_cierre: number;
};

function fmt(n: number | null | undefined) {
  return new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n ?? 0));
}
function ymToLabel(p: string) {
  const [y, m] = p.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, 1).toLocaleDateString("es-PE", {
    year: "numeric",
    month: "long",
  });
}
function currentYM() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function ymRange(year: number) {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}
function quarterMonths(year: number, q: number) {
  const start = (q - 1) * 3;
  return [0, 1, 2].map((o) => `${year}-${String(start + o + 1).padStart(2, "0")}`);
}

type NewRow = {
  fecha: string;
  num_operacion: string;
  razon_social: string;
  concepto: string;
  tipo_mov: "ingreso" | "egreso";
  monto_soles: string;
};
const emptyRow = (periodo: string): NewRow => ({
  fecha: `${periodo}-01`,
  num_operacion: "",
  razon_social: "",
  concepto: "",
  tipo_mov: "ingreso",
  monto_soles: "",
});

/** Validación común de agregar y editar. Devuelve el mensaje de error o null. */
function validarMovimiento(m: NewRow): string | null {
  const monto = Number(m.monto_soles);
  if (!m.fecha) return "Fecha requerida";
  if (!m.concepto.trim()) return "Concepto requerido";
  if (Number.isNaN(monto) || monto <= 0) return "Monto debe ser > 0";
  return null;
}

/** Celdas del formulario de movimiento: las mismas para agregar y para editar. */
function MovimientoCeldas({ value, onChange }: { value: NewRow; onChange: (v: NewRow) => void }) {
  return (
    <>
      <TableCell>
        <FechaDmaInput
          value={value.fecha}
          max={hoyFechaBD()}
          onChange={(iso) => onChange({ ...value, fecha: iso })}
        />
      </TableCell>
      <TableCell>
        <Input
          value={value.num_operacion}
          onChange={(e) => onChange({ ...value, num_operacion: e.target.value })}
          placeholder="Opc."
        />
      </TableCell>
      <TableCell>
        <Input
          value={value.razon_social}
          onChange={(e) => onChange({ ...value, razon_social: e.target.value })}
          placeholder="Opc."
        />
      </TableCell>
      <TableCell>
        <Input
          value={value.concepto}
          onChange={(e) => onChange({ ...value, concepto: e.target.value })}
          placeholder="Concepto"
        />
      </TableCell>
      <TableCell colSpan={2}>
        <div className="flex gap-2">
          <Select
            value={value.tipo_mov}
            onValueChange={(v: "ingreso" | "egreso") => onChange({ ...value, tipo_mov: v })}
          >
            <SelectTrigger className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ingreso">Ingreso</SelectItem>
              <SelectItem value="egreso">Salida</SelectItem>
            </SelectContent>
          </Select>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={value.monto_soles}
            onChange={(e) => onChange({ ...value, monto_soles: e.target.value })}
            placeholder="Monto S/"
          />
        </div>
      </TableCell>
    </>
  );
}

export function BancosAuxiliar({
  entidadId,
  entidadNombre,
  readOnly = false,
}: {
  entidadId: string;
  entidadNombre?: string | null;
  readOnly?: boolean;
}) {
  const now = currentYM();
  const [periodo, setPeriodo] = useState(now);
  const [year, setYear] = useState(Number(now.split("-")[0]));
  const [apertura, setApertura] = useState<string>("0");
  const [aperturaSaved, setAperturaSaved] = useState<number>(0);
  const [rows, setRows] = useState<SaldoRow[]>([]);
  const [resumen, setResumen] = useState<ResumenMes | null>(null);
  const [loading, setLoading] = useState(false);
  const [nuevo, setNuevo] = useState<NewRow>(emptyRow(periodo));
  const [saving, setSaving] = useState(false);
  const [trimestre, setTrimestre] = useState<number>(
    Math.floor((Number(now.split("-")[1]) - 1) / 3) + 1,
  );
  const [downloading, setDownloading] = useState(false);
  // Edición inline de una línea: id en edición y valores del formulario.
  const [editId, setEditId] = useState<string | null>(null);
  const [edicion, setEdicion] = useState<NewRow>(emptyRow(periodo));
  const [cargandoEdicion, setCargandoEdicion] = useState<string | null>(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  // REC-07 — Candado visible (solo presentación; el candado real es el trigger
  // de la BD): cabecera del financiero del trimestre del mes elegido, misma
  // queryKey que el trimestral y los importadores. Administración (readOnly)
  // no lo consulta.
  const trimestreMes = periodoDesdeFecha(`${periodo}-01`);
  const cabFinQ = useQuery({
    queryKey: ["tri-gob-fin", entidadId, trimestreMes],
    enabled: !readOnly && !!trimestreMes,
    queryFn: () => fetchCabecera(entidadId, "trimestral_financiero", trimestreMes),
  });
  const estadoFin = String(cabFinQ.data?.estado ?? "");
  const bloqueado = !readOnly && estadoFin in ESTADO_EN_RUTA_LABEL;

  async function load() {
    setLoading(true);
    const [aRes, mRes, sRes] = await Promise.all([
      supabase
        .from("auxiliar_bancos_apertura")
        .select("saldo_apertura")
        .eq("entidad_id", entidadId)
        .eq("fuente", FUENTE)
        .eq("periodo", periodo)
        .maybeSingle(),
      supabase
        .from("v_auxiliar_bancos_resumen_mes")
        .select("*")
        .eq("entidad_id", entidadId)
        .eq("fuente", FUENTE)
        .eq("periodo", periodo)
        .maybeSingle(),
      supabase
        .from("v_auxiliar_bancos_saldo")
        .select("id, periodo, fecha, num_operacion, razon_social, concepto, ingreso, salida, saldo")
        .eq("entidad_id", entidadId)
        .eq("fuente", FUENTE)
        .eq("periodo", periodo)
        // Mismo orden que la ventana del saldo corrido de la vista.
        .order("fecha", { ascending: true })
        .order("orden", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
    ]);
    const sa = Number(aRes.data?.saldo_apertura ?? 0);
    setApertura(String(sa));
    setAperturaSaved(sa);
    setResumen((mRes.data as ResumenMes | null) ?? null);
    setRows((sRes.data as SaldoRow[] | null) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    setNuevo(emptyRow(periodo));
    setEditId(null);
    load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [entidadId, periodo]);

  async function saveApertura() {
    const n = Number(apertura);
    if (Number.isNaN(n) || n < 0) {
      toast.error("Saldo de apertura inválido");
      return;
    }
    const { error } = await supabase
      .from("auxiliar_bancos_apertura")
      .upsert(
        { entidad_id: entidadId, fuente: FUENTE, periodo, saldo_apertura: n },
        { onConflict: "entidad_id,fuente,periodo" },
      );
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    toast.success("Saldo de apertura guardado");
    setAperturaSaved(n);
    load();
  }

  async function addRow() {
    const monto = Number(nuevo.monto_soles);
    const invalido = validarMovimiento(nuevo);
    if (invalido) {
      toast.error(invalido);
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("auxiliar_bancos").insert({
      entidad_id: entidadId,
      fuente: FUENTE,
      periodo,
      fecha: nuevo.fecha,
      num_operacion: nuevo.num_operacion || null,
      razon_social: nuevo.razon_social || null,
      concepto: nuevo.concepto,
      tipo_mov: nuevo.tipo_mov,
      monto_soles: monto,
    });
    setSaving(false);
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    toast.success("Movimiento agregado");
    setNuevo(emptyRow(periodo));
    load();
  }

  async function deleteRow(id: string) {
    if (!confirm("¿Eliminar movimiento?")) return;
    const { error } = await supabase.from("auxiliar_bancos").delete().eq("id", id);
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    toast.success("Eliminado");
    load();
  }

  // Precarga desde la tabla (no desde la vista): tipo_mov y monto_soles tal
  // como están guardados.
  async function startEdit(id: string) {
    setCargandoEdicion(id);
    const { data, error } = await supabase
      .from("auxiliar_bancos")
      .select("fecha, num_operacion, razon_social, concepto, tipo_mov, monto_soles")
      .eq("id", id)
      .maybeSingle();
    setCargandoEdicion(null);
    if (error || !data) {
      if (error) console.error(error);
      toast.error(error?.message ?? "No se encontró el movimiento");
      return;
    }
    setEdicion({
      fecha: data.fecha,
      num_operacion: data.num_operacion ?? "",
      razon_social: data.razon_social ?? "",
      concepto: data.concepto,
      tipo_mov: data.tipo_mov,
      monto_soles: String(data.monto_soles),
    });
    setEditId(id);
  }

  async function saveEdit() {
    if (!editId) return;
    const invalido = validarMovimiento(edicion);
    if (invalido) {
      toast.error(invalido);
      return;
    }
    // El período sale de la fecha nueva: si cambia de mes, el movimiento pasa
    // a ese mes. Los demás campos (fuente, orden, vínculos) no se tocan.
    const periodoNuevo = edicion.fecha.slice(0, 7);
    setGuardandoEdicion(true);
    const { data, error } = await supabase
      .from("auxiliar_bancos")
      .update({
        fecha: edicion.fecha,
        num_operacion: edicion.num_operacion.trim() || null,
        razon_social: edicion.razon_social || null,
        concepto: edicion.concepto,
        tipo_mov: edicion.tipo_mov,
        monto_soles: Number(edicion.monto_soles),
        periodo: periodoNuevo,
      })
      .eq("id", editId)
      .select("id");
    setGuardandoEdicion(false);
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    if (!data || data.length === 0) {
      toast.error("No se pudo guardar: el movimiento no existe o no tienes permiso para editarlo.");
      return;
    }
    if (periodoNuevo !== periodo) {
      toast.success(`Movimiento actualizado. El movimiento pasó a ${ymToLabel(periodoNuevo)}.`);
    } else {
      toast.success("Movimiento actualizado");
    }
    setEditId(null);
    // El saldo corrido lo recalcula la vista al leer: el mes actual se relee
    // acá y el mes destino se lee fresco al abrirlo.
    load();
  }

  async function downloadTrimestral() {
    setDownloading(true);
    try {
      const meses = quarterMonths(year, trimestre);
      const sheets: ExcelSheet[] = [];
      for (const mes of meses) {
        const mesLabel = ymToLabel(mes);
        const [aRes, sRes, cRes, pRes] = await Promise.all([
          supabase
            .from("auxiliar_bancos_apertura")
            .select("saldo_apertura")
            .eq("entidad_id", entidadId)
            .eq("fuente", FUENTE)
            .eq("periodo", mes)
            .maybeSingle(),
          supabase
            .from("v_auxiliar_bancos_saldo")
            .select("fecha, num_operacion, razon_social, concepto, ingreso, salida, saldo")
            .eq("entidad_id", entidadId)
            .eq("fuente", FUENTE)
            .eq("periodo", mes)
            .order("fecha", { ascending: true })
            .order("orden", { ascending: true })
            .order("created_at", { ascending: true })
            .order("id", { ascending: true }),
          supabase
            .from("v_conciliacion_cuadre")
            .select("*")
            .eq("entidad_id", entidadId)
            .eq("fuente", FUENTE)
            .eq("periodo", mes)
            .maybeSingle(),
          supabase
            .from("v_conciliacion_partida_export")
            .select("fecha, num_comprobante, razon_social, concepto, categoria, importe")
            .eq("entidad_id", entidadId)
            .eq("fuente", FUENTE)
            .eq("periodo", mes)
            .order("fecha", { ascending: true }),
        ]);
        const apert = Number(aRes.data?.saldo_apertura ?? 0);
        const movs = (sRes.data ?? []) as SaldoRow[];
        const ti = movs.reduce((a, r) => a + Number(r.ingreso || 0), 0);
        const ts = movs.reduce((a, r) => a + Number(r.salida || 0), 0);
        sheets.push({
          name: `Aux ${mes.slice(5)} ${mes.slice(2, 4)}`.slice(0, 31),
          columns: [
            { header: "Fecha", key: "fecha", width: 12 },
            { header: "N° Operación", key: "num_operacion", width: 14 },
            { header: "Razón social", key: "razon_social", width: 26 },
            { header: "Concepto", key: "concepto", width: 36 },
            { header: "Ingreso", key: "ingreso", width: 12 },
            { header: "Salida", key: "salida", width: 12 },
            { header: "Saldo", key: "saldo", width: 14 },
          ],
          rows: [
            {
              fecha: "",
              num_operacion: "",
              razon_social: "",
              concepto: `AUXILIAR DE BANCOS — ${mesLabel} — ${entidadNombre ?? ""}`,
              ingreso: "",
              salida: "",
              saldo: "",
            },
            {
              fecha: "",
              num_operacion: "",
              razon_social: "",
              concepto: "Saldo de apertura",
              ingreso: "",
              salida: "",
              saldo: apert.toFixed(2),
            },
            ...movs.map((r) => ({
              fecha: r.fecha,
              num_operacion: r.num_operacion ?? "",
              razon_social: r.razon_social ?? "",
              concepto: r.concepto,
              ingreso: Number(r.ingreso || 0).toFixed(2),
              salida: Number(r.salida || 0).toFixed(2),
              saldo: Number(r.saldo || 0).toFixed(2),
            })),
            {
              fecha: "",
              num_operacion: "",
              razon_social: "",
              concepto: "TOTALES",
              ingreso: ti.toFixed(2),
              salida: ts.toFixed(2),
              saldo: (apert + ti - ts).toFixed(2),
            },
          ],
        });
        const c = cRes.data as {
          saldo_segun_banco: number;
          total_pagos_pendientes: number;
          saldo_segun_auxiliar: number;
          diferencia: number;
          estado: string;
          fecha_corte: string;
        } | null;
        const partidas = (pRes.data ?? []) as {
          fecha: string | null;
          num_comprobante: string | null;
          razon_social: string | null;
          concepto: string | null;
          categoria: string;
          importe: number;
        }[];
        sheets.push({
          name: `Conc ${mes.slice(5)} ${mes.slice(2, 4)}`.slice(0, 31),
          columns: [
            { header: "Fecha", key: "fecha", width: 12 },
            { header: "N° Comprobante", key: "num_comprobante", width: 16 },
            { header: "Razón social", key: "razon_social", width: 26 },
            { header: "Concepto", key: "concepto", width: 36 },
            { header: "Categoría", key: "categoria", width: 22 },
            { header: "Importe", key: "importe", width: 14 },
          ],
          rows: [
            {
              fecha: "",
              num_comprobante: "",
              razon_social: "",
              concepto: `CONCILIACIÓN BANCARIA — ${mesLabel} — ${entidadNombre ?? ""}`,
              categoria: "",
              importe: "",
            },
            {
              fecha: "",
              num_comprobante: "",
              razon_social: "",
              concepto: "Saldo según estado de cuenta",
              categoria: "",
              importe: Number(c?.saldo_segun_banco ?? 0).toFixed(2),
            },
            {
              fecha: "",
              num_comprobante: "",
              razon_social: "",
              concepto: "Fecha de corte",
              categoria: "",
              importe: c?.fecha_corte ?? "",
            },
            ...partidas.map((p) => ({
              fecha: p.fecha ?? "",
              num_comprobante: p.num_comprobante ?? "",
              razon_social: p.razon_social ?? "",
              concepto: p.concepto ?? "",
              categoria: p.categoria,
              importe: Number(p.importe || 0).toFixed(2),
            })),
            {
              fecha: "",
              num_comprobante: "",
              razon_social: "",
              concepto: "Total pagos pendientes",
              categoria: "",
              importe: Number(c?.total_pagos_pendientes ?? 0).toFixed(2),
            },
            {
              fecha: "",
              num_comprobante: "",
              razon_social: "",
              concepto: "Saldo según auxiliar",
              categoria: "",
              importe: Number(c?.saldo_segun_auxiliar ?? 0).toFixed(2),
            },
            {
              fecha: "",
              num_comprobante: "",
              razon_social: "",
              concepto: "DIFERENCIA",
              categoria: "",
              importe: Number(c?.diferencia ?? 0).toFixed(2),
            },
            {
              fecha: "",
              num_comprobante: "",
              razon_social: "",
              concepto: "Estado",
              categoria: "",
              importe: c?.estado ?? "pendiente",
            },
          ],
        });
      }
      downloadExcel(
        sheets,
        `bancos_${safeSlug(entidadNombre ?? "entidad")}_${year}_T${trimestre}_${todayStamp()}.xlsx`,
      );
      toast.success("Reporte trimestral generado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error al generar");
    } finally {
      setDownloading(false);
    }
  }

  const yearsOpts = useMemo(() => {
    const y = new Date().getFullYear();
    return [y - 1, y, y + 1];
  }, []);

  return (
    <div className="space-y-4">
      {bloqueado && (
        <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            El financiero de {trimestreMes} está {ESTADO_EN_RUTA_LABEL[estadoFin]}. No se pueden
            registrar, editar ni eliminar movimientos ni la apertura de {ymToLabel(periodo)} hasta
            que la ruta de aprobación lo observe y lo devuelva.
          </span>
        </div>
      )}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Período y apertura</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-4 items-end">
          <div>
            <Label>Año</Label>
            <Select
              value={String(year)}
              onValueChange={(v) => {
                const ny = Number(v);
                setYear(ny);
                const m = periodo.split("-")[1];
                setPeriodo(`${ny}-${m}`);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearsOpts.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Mes</Label>
            <Select value={periodo} onValueChange={setPeriodo}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ymRange(year).map((p) => (
                  <SelectItem key={p} value={p}>
                    {ymToLabel(p)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Saldo de apertura (S/)</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={apertura}
              onChange={(e) => setApertura(e.target.value)}
              disabled={readOnly || bloqueado}
            />
          </div>
          {!readOnly && (
            <div>
              <Button
                onClick={saveApertura}
                disabled={bloqueado || Number(apertura) === aperturaSaved}
              >
                Guardar apertura
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-base">Movimientos · {ymToLabel(periodo)}</CardTitle>
          <div className="flex items-end gap-2">
            <div>
              <Label className="text-xs">Trimestre</Label>
              <Select value={String(trimestre)} onValueChange={(v) => setTrimestre(Number(v))}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4].map((q) => (
                    <SelectItem key={q} value={String(q)}>
                      T{q}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" size="sm" onClick={downloadTrimestral} disabled={downloading}>
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span className="ml-1.5">Reporte trimestral (bancos)</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-32">Fecha</TableHead>
                <TableHead>N° Operación</TableHead>
                <TableHead>Razón social</TableHead>
                <TableHead>Concepto</TableHead>
                <TableHead className="text-right">Ingreso</TableHead>
                <TableHead className="text-right">Salida</TableHead>
                <TableHead className="text-right">Saldo</TableHead>
                <TableHead className="w-20"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow className="bg-muted/40">
                <TableCell colSpan={6} className="font-medium">
                  Saldo de apertura
                </TableCell>
                <TableCell className="text-right font-medium">{fmt(aperturaSaved)}</TableCell>
                <TableCell></TableCell>
              </TableRow>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-6">
                    Cargando…
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-6">
                    Sin movimientos en este mes.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) =>
                  editId === r.id ? (
                    <TableRow key={r.id} className="bg-amber-50/60">
                      <MovimientoCeldas value={edicion} onChange={setEdicion} />
                      <TableCell className="text-right">{fmt(r.saldo)}</TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button
                            size="icon"
                            onClick={saveEdit}
                            disabled={guardandoEdicion || bloqueado}
                            title="Guardar"
                          >
                            {guardandoEdicion ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setEditId(null)}
                            disabled={guardandoEdicion}
                            title="Cancelar"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    <TableRow key={r.id}>
                      <TableCell>{r.fecha}</TableCell>
                      <TableCell>{r.num_operacion ?? "—"}</TableCell>
                      <TableCell>{r.razon_social ?? "—"}</TableCell>
                      <TableCell>{r.concepto}</TableCell>
                      <TableCell className="text-right">
                        {Number(r.ingreso) > 0 ? fmt(r.ingreso) : ""}
                      </TableCell>
                      <TableCell className="text-right">
                        {Number(r.salida) > 0 ? fmt(r.salida) : ""}
                      </TableCell>
                      <TableCell className="text-right">{fmt(r.saldo)}</TableCell>
                      <TableCell>
                        {!readOnly && (
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => startEdit(r.id)}
                              disabled={bloqueado || cargandoEdicion !== null}
                              title={
                                bloqueado
                                  ? `Bloqueado: el financiero de ${trimestreMes} está ${ESTADO_EN_RUTA_LABEL[estadoFin]}`
                                  : "Editar"
                              }
                            >
                              {cargandoEdicion === r.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Pencil className="h-4 w-4" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => deleteRow(r.id)}
                              disabled={bloqueado}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ),
                )
              )}
              {!readOnly && (
                <TableRow className="bg-muted/30">
                  <MovimientoCeldas value={nuevo} onChange={setNuevo} />
                  <TableCell></TableCell>
                  <TableCell>
                    <Button size="icon" onClick={addRow} disabled={saving || bloqueado}>
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                    </Button>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4} className="font-semibold">
                  Totales del mes
                </TableCell>
                <TableCell className="text-right font-semibold">
                  {fmt(resumen?.total_ingresos)}
                </TableCell>
                <TableCell className="text-right font-semibold">
                  {fmt(resumen?.total_salidas)}
                </TableCell>
                <TableCell className="text-right font-semibold">
                  {fmt(resumen?.saldo_cierre)}
                </TableCell>
                <TableCell></TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
