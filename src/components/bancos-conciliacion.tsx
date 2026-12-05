import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { fetchCabecera } from "@/lib/no-objecion";
import { periodoDesdeFecha } from "@/lib/fecha";
import { ESTADO_EN_RUTA_LABEL } from "@/components/importar-comprobantes-ui";
import { useAuth } from "@/lib/auth-context";

const FUENTE = "SECO" as const;
type Categoria = "deposito_transito" | "pago_pendiente_mes" | "pago_anterior" | "por_regularizar";
const CAT_LABEL: Record<Categoria, string> = {
  deposito_transito: "Depósito en tránsito",
  pago_pendiente_mes: "Pago pendiente del mes",
  pago_anterior: "Pago de mes anterior",
  por_regularizar: "Por regularizar",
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
function ymRange(year: number) {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}
function currentYM() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

type Cuadre = {
  id: string | null;
  fecha_corte: string | null;
  saldo_segun_banco: number;
  total_pagos_pendientes: number;
  saldo_segun_auxiliar: number;
  diferencia: number;
  estado: "pendiente" | "conciliado";
};
type Partida = {
  id: string;
  fecha: string | null;
  num_comprobante: string | null;
  razon_social: string | null;
  concepto: string | null;
  categoria: Categoria;
  importe: number;
};
type NewPart = {
  fecha: string;
  num_comprobante: string;
  razon_social: string;
  concepto: string;
  categoria: Categoria;
  importe: string;
};
const emptyPart = (periodo: string): NewPart => ({
  fecha: `${periodo}-01`,
  num_comprobante: "",
  razon_social: "",
  concepto: "",
  categoria: "pago_pendiente_mes",
  importe: "",
});

export function BancosConciliacion({
  entidadId,
  readOnly = false,
}: {
  entidadId: string;
  readOnly?: boolean;
}) {
  const { usuario } = useAuth();
  const now = currentYM();
  const [periodo, setPeriodo] = useState(now);
  const [year, setYear] = useState(Number(now.split("-")[0]));
  const [cab, setCab] = useState<{
    id: string | null;
    fecha_corte: string;
    saldo_segun_banco: string;
    estado: "pendiente" | "conciliado";
  }>({ id: null, fecha_corte: `${now}-01`, saldo_segun_banco: "0", estado: "pendiente" });
  const [cuadre, setCuadre] = useState<Cuadre | null>(null);
  const [partidas, setPartidas] = useState<Partida[]>([]);
  const [nuevo, setNuevo] = useState<NewPart>(emptyPart(periodo));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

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
    const cabRes = await supabase
      .from("conciliacion_bancaria")
      .select("id, fecha_corte, saldo_segun_banco, estado")
      .eq("entidad_id", entidadId)
      .eq("fuente", FUENTE)
      .eq("periodo", periodo)
      .maybeSingle();
    const cabData = cabRes.data;
    setCab({
      id: cabData?.id ?? null,
      fecha_corte: cabData?.fecha_corte ?? `${periodo}-01`,
      saldo_segun_banco: String(cabData?.saldo_segun_banco ?? 0),
      estado: (cabData?.estado as "pendiente" | "conciliado") ?? "pendiente",
    });
    const [cuRes, paRes] = await Promise.all([
      supabase
        .from("v_conciliacion_cuadre")
        .select("*")
        .eq("entidad_id", entidadId)
        .eq("fuente", FUENTE)
        .eq("periodo", periodo)
        .maybeSingle(),
      cabData?.id
        ? supabase
            .from("conciliacion_partida")
            .select("id, fecha, num_comprobante, razon_social, concepto, categoria, importe")
            .eq("conciliacion_id", cabData.id)
            .order("fecha", { ascending: true })
        : Promise.resolve({ data: [] as Partida[], error: null }),
    ]);
    setCuadre((cuRes.data as Cuadre | null) ?? null);
    setPartidas((paRes as { data: Partida[] | null }).data ?? []);
    setLoading(false);
  }
  useEffect(() => {
    setNuevo(emptyPart(periodo));
    load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [entidadId, periodo]);

  async function saveCab() {
    const monto = Number(cab.saldo_segun_banco);
    if (Number.isNaN(monto) || monto < 0) {
      toast.error("Saldo banco inválido");
      return;
    }
    if (!cab.fecha_corte) {
      toast.error("Fecha de corte requerida");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("conciliacion_bancaria").upsert(
      {
        entidad_id: entidadId,
        fuente: FUENTE,
        periodo,
        fecha_corte: cab.fecha_corte,
        saldo_segun_banco: monto,
      },
      { onConflict: "entidad_id,fuente,periodo" },
    );
    setSaving(false);
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    toast.success("Cabecera guardada");
    load();
  }

  async function addPartida() {
    if (!cab.id) {
      toast.error("Guarda primero la cabecera (saldo según banco)");
      return;
    }
    const monto = Number(nuevo.importe);
    if (Number.isNaN(monto) || monto <= 0) {
      toast.error("Importe debe ser > 0");
      return;
    }
    const { error } = await supabase.from("conciliacion_partida").insert({
      conciliacion_id: cab.id,
      fecha: nuevo.fecha || null,
      num_comprobante: nuevo.num_comprobante || null,
      razon_social: nuevo.razon_social || null,
      concepto: nuevo.concepto || null,
      categoria: nuevo.categoria,
      importe: monto,
    });
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    toast.success("Partida agregada");
    setNuevo(emptyPart(periodo));
    load();
  }

  async function deletePartida(id: string) {
    if (!confirm("¿Eliminar partida?")) return;
    const { error } = await supabase.from("conciliacion_partida").delete().eq("id", id);
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    load();
  }

  async function marcarConciliado() {
    if (!cab.id) return;
    const { error } = await supabase
      .from("conciliacion_bancaria")
      .update({
        estado: "conciliado",
        conciliado_por: usuario?.id ?? null,
        fecha_conciliacion: new Date().toISOString(),
      })
      .eq("id", cab.id);
    if (error) {
      console.error(error);
      toast.error(error.message);
      return;
    }
    toast.success("Marcado como conciliado");
    load();
  }

  const diferencia = Number(cuadre?.diferencia ?? 0);
  const conciliadoOk = Math.abs(diferencia) < 0.005;
  const yearsOpts = [year - 1, year, year + 1];

  return (
    <div className="space-y-4">
      {bloqueado && (
        <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            El financiero de {trimestreMes} está {ESTADO_EN_RUTA_LABEL[estadoFin]}. No se puede
            modificar la conciliación de {ymToLabel(periodo)} hasta que la ruta de aprobación lo
            observe y lo devuelva.
          </span>
        </div>
      )}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Período</CardTitle>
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
            <Label>Fecha de corte</Label>
            <Input
              type="date"
              value={cab.fecha_corte}
              onChange={(e) => setCab({ ...cab, fecha_corte: e.target.value })}
              disabled={readOnly || bloqueado}
            />
          </div>
          <div>
            <Label>Saldo del extracto bancario (S/)</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={cab.saldo_segun_banco}
              onChange={(e) => setCab({ ...cab, saldo_segun_banco: e.target.value })}
              disabled={readOnly || bloqueado}
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              El saldo que figura en el estado de cuenta del banco a la fecha de corte.
            </p>
          </div>
          <div className="md:col-span-4 flex items-center gap-3">
            {!readOnly && (
              <Button onClick={saveCab} disabled={saving || bloqueado}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}Guardar cabecera
              </Button>
            )}
            <Badge variant={cab.estado === "conciliado" ? "default" : "secondary"}>
              {cab.estado === "conciliado" ? "Conciliado" : "Pendiente"}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Cuadre · {ymToLabel(periodo)}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-4 text-sm">
            <div className="rounded border p-3">
              <div className="text-muted-foreground text-xs">Saldo del extracto bancario</div>
              <div className="text-lg font-semibold">S/ {fmt(cuadre?.saldo_segun_banco)}</div>
            </div>
            <div className="rounded border p-3">
              <div className="text-muted-foreground text-xs">Total pagos pendientes</div>
              <div className="text-lg font-semibold">S/ {fmt(cuadre?.total_pagos_pendientes)}</div>
            </div>
            <div className="rounded border p-3">
              <div className="text-muted-foreground text-xs">Saldo según auxiliar</div>
              <div className="text-lg font-semibold">S/ {fmt(cuadre?.saldo_segun_auxiliar)}</div>
            </div>
            <div
              className={`rounded border p-3 ${conciliadoOk ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}
            >
              <div className="text-muted-foreground text-xs">Diferencia</div>
              <div className="text-lg font-semibold">S/ {fmt(diferencia)}</div>
            </div>
          </div>
          {!readOnly && (
            <div className="mt-4 flex justify-end">
              <Button
                onClick={marcarConciliado}
                disabled={bloqueado || !cab.id || !conciliadoOk || cab.estado === "conciliado"}
              >
                <CheckCircle2 className="h-4 w-4" /> Marcar como conciliado
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Partidas conciliatorias</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-32">Fecha</TableHead>
                <TableHead>N° Comprobante</TableHead>
                <TableHead>Razón social</TableHead>
                <TableHead>Concepto</TableHead>
                <TableHead className="w-44">Categoría</TableHead>
                <TableHead className="text-right w-32">Importe</TableHead>
                <TableHead className="w-10"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-6">
                    Cargando…
                  </TableCell>
                </TableRow>
              ) : partidas.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-6">
                    Sin partidas.
                  </TableCell>
                </TableRow>
              ) : (
                partidas.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{p.fecha ?? "—"}</TableCell>
                    <TableCell>{p.num_comprobante ?? "—"}</TableCell>
                    <TableCell>{p.razon_social ?? "—"}</TableCell>
                    <TableCell>{p.concepto ?? "—"}</TableCell>
                    <TableCell>{CAT_LABEL[p.categoria]}</TableCell>
                    <TableCell className="text-right">{fmt(p.importe)}</TableCell>
                    <TableCell>
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deletePartida(p.id)}
                          disabled={bloqueado}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
              {!readOnly && (
              <TableRow className="bg-muted/30">
                <TableCell>
                  <Input
                    type="date"
                    value={nuevo.fecha}
                    onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={nuevo.num_comprobante}
                    onChange={(e) => setNuevo({ ...nuevo, num_comprobante: e.target.value })}
                    placeholder="Opc."
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={nuevo.razon_social}
                    onChange={(e) => setNuevo({ ...nuevo, razon_social: e.target.value })}
                    placeholder="Opc."
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={nuevo.concepto}
                    onChange={(e) => setNuevo({ ...nuevo, concepto: e.target.value })}
                    placeholder="Concepto"
                  />
                </TableCell>
                <TableCell>
                  <Select
                    value={nuevo.categoria}
                    onValueChange={(v: Categoria) => setNuevo({ ...nuevo, categoria: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CAT_LABEL) as Categoria[]).map((k) => (
                        <SelectItem key={k} value={k}>
                          {CAT_LABEL[k]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={nuevo.importe}
                    onChange={(e) => setNuevo({ ...nuevo, importe: e.target.value })}
                    placeholder="S/"
                    className="text-right"
                  />
                </TableCell>
                <TableCell>
                  <Button size="icon" onClick={addPartida} disabled={!cab.id || bloqueado}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
              )}
            </TableBody>
          </Table>
          {!readOnly && !cab.id && (
            <p className="mt-2 text-xs text-muted-foreground">
              Guarda la cabecera antes de agregar partidas.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
