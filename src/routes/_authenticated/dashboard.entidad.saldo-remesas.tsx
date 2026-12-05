import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useEntidadActiva } from "@/lib/ver-como-entidad";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFechaCorta } from "@/lib/fecha";
import {
  Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/saldo-remesas")({
  component: SaldoRemesasEntidadPage,
  head: () => ({ meta: [{ title: "Estado de desembolsos — Entidad Implementadora · Monitoreo demo" }] }),
});

type SaldoRemesaRow = {
  desembolso_id: string;
  entidad_id: string;
  num_remesa: string | null;
  fecha: string | null;
  requisito: string | null;
  tc_remesa: number | null;
  monto_soles: number | null;
  monto_usd: number | null;
  soles_liquidado: number | null;
  usd_liquidado: number | null;
  saldo_usd: number | null;
  saldo_soles_equiv: number | null;
};

type SaldoGlobalRow = {
  entidad_id: string;
  remesas_usd: number | null;
  liquidado_neto_usd: number | null;
  saldo_global_usd: number | null;
};

function fmtPEN(n: number | null | undefined) {
  if (n == null) return "—";
  return "S/ " + new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}
function fmtUSD(n: number | null | undefined) {
  if (n == null) return "—";
  return "USD " + new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
}
function fmtTC(n: number | null | undefined) {
  if (n == null) return "—";
  return Number(n).toFixed(4);
}

function useMecanismo(entidadId: string | null) {
  return useQuery({
    // ML-02: key propia. ["entidad-mec", id] lo usan remesas y bancos con otra
    // forma ("A" | "B"); compartirla mostraba un estado equivocado al navegar.
    queryKey: ["entidad-mec-nombre", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades").select("nombre, mecanismo").eq("id", entidadId!).maybeSingle();
      if (error) throw error;
      return { mecanismo: (data?.mecanismo as "A" | "B") ?? null, nombre: data?.nombre ?? null };
    },
  });
}

function useSaldoRemesa(entidadId: string | null) {
  return useQuery({
    queryKey: ["v_saldo_remesa", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<SaldoRemesaRow[]> => {
      const { data, error } = await (supabase as any)
        .from("v_saldo_remesa")
        .select("desembolso_id, entidad_id, num_remesa, fecha, requisito, tc_remesa, monto_soles, monto_usd, soles_liquidado, usd_liquidado, saldo_usd, saldo_soles_equiv")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      return (data ?? []) as SaldoRemesaRow[];
    },
  });
}

function useSaldoGlobal(entidadId: string | null) {
  return useQuery({
    queryKey: ["v_saldo_global", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<SaldoGlobalRow | null> => {
      const { data, error } = await (supabase as any)
        .from("v_saldo_global")
        .select("entidad_id, remesas_usd, liquidado_neto_usd, saldo_global_usd")
        .eq("entidad_id", entidadId!)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as SaldoGlobalRow | null;
    },
  });
}

function naturalCompare(a: string | null, b: string | null) {
  return (a ?? "").localeCompare(b ?? "", "es", { numeric: true, sensitivity: "base" });
}

// ML-02: exportada para "Ver como entidad" (pantalla sin escritura).
export function SaldoRemesasEntidadPage() {
  const { entidadId } = useEntidadActiva();
  const mecQ = useMecanismo(entidadId);
  const remesasQ = useSaldoRemesa(entidadId);
  const globalQ = useSaldoGlobal(entidadId);

  const rows = useMemo(() => {
    const r = [...(remesasQ.data ?? [])];
    r.sort((a, b) => naturalCompare(a.num_remesa, b.num_remesa));
    return r;
  }, [remesasQ.data]);

  const totalRecibidoSoles = useMemo(() => rows.reduce((s, r) => s + Number(r.monto_soles ?? 0), 0), [rows]);
  const totalRecibidoUSD = useMemo(() => rows.reduce((s, r) => s + Number(r.monto_usd ?? 0), 0), [rows]);
  const totalLiquidadoUSD = useMemo(() => rows.reduce((s, r) => s + Number(r.usd_liquidado ?? 0), 0), [rows]);
  const totalSaldoPorRemesaUSD = useMemo(() => rows.reduce((s, r) => s + Number(r.saldo_usd ?? 0), 0), [rows]);
  // Nota 1 (prueba 8-nov): todas las columnas con su equivalente en soles.
  const totalLiquidadoSoles = useMemo(() => rows.reduce((s, r) => s + Number(r.soles_liquidado ?? 0), 0), [rows]);
  const totalSaldoSoles = useMemo(() => rows.reduce((s, r) => s + Number(r.saldo_soles_equiv ?? 0), 0), [rows]);

  // Tres estados: cargando -> spinner; B -> render; otro -> no disponible.
  if (mecQ.isPending || mecQ.data?.mecanismo == null) {
    return <div className="max-w-6xl mx-auto p-6 text-sm text-muted-foreground">Cargando…</div>;
  }

  if (mecQ.data.mecanismo !== "B") {
    return (
      <div className="max-w-6xl mx-auto p-6">
        <Card>
          <CardHeader><CardTitle>Estado de desembolsos</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Esta sección aplica únicamente a entidades de Mecanismo B.
          </CardContent>
        </Card>
      </div>
    );
  }

  const saldoGlobal = globalQ.data?.saldo_global_usd ?? null;
  const recibidoGlobalUSD = globalQ.data?.remesas_usd ?? totalRecibidoUSD;
  const liquidadoGlobalUSD = globalQ.data?.liquidado_neto_usd ?? totalLiquidadoUSD;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch lg:justify-between">
        <div className="space-y-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Estado de desembolsos</h1>
            <p className="text-sm text-muted-foreground">
              Saldo pendiente por rendir y detalle de remesas recibidas del programa.
            </p>
          </div>
          <div className="w-72">
            <label className="text-xs font-medium text-muted-foreground">Entidad</label>
            <Select value={entidadId ?? ""} disabled>
              <SelectTrigger>
                <SelectValue placeholder="Entidad" />
              </SelectTrigger>
              <SelectContent>
                {entidadId && (
                  <SelectItem value={entidadId}>{mecQ.data?.nombre ?? "Mi entidad"}</SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Card className="lg:w-[380px] border-primary/30 bg-gradient-to-br from-primary/5 to-primary/10">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Saldo pendiente por rendir
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold tabular-nums text-primary">
              {globalQ.isLoading ? "…" : fmtUSD(saldoGlobal)}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Cifra oficial — saldo global acumulado (v_saldo_global).
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tarjetas resumen */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Recibido del programa
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums">{fmtUSD(recibidoGlobalUSD)}</div>
            <div className="mt-1 text-sm text-muted-foreground tabular-nums">{fmtPEN(totalRecibidoSoles)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Liquidado / aprobado
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums">{fmtUSD(liquidadoGlobalUSD)}</div>
            <div className="mt-1 text-sm text-muted-foreground tabular-nums">{fmtPEN(totalLiquidadoSoles)}</div>
            <div className="mt-1 text-xs text-muted-foreground">Valor de venta sin IGV.</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Saldo pendiente
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-semibold tabular-nums">{fmtUSD(saldoGlobal)}</div>
            <div className="mt-1 text-sm text-muted-foreground tabular-nums">{fmtPEN(totalSaldoSoles)}</div>
            <div className="mt-1 text-xs text-muted-foreground">Acumulado global (cascada). Soles al TC de cada remesa.</div>
          </CardContent>
        </Card>
      </div>

      {/* Tabla por remesa */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Detalle por remesa</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Remesa</TableHead>
                <TableHead>Requisito</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead className="text-right">Recibido S/</TableHead>
                <TableHead className="text-right">TC</TableHead>
                <TableHead className="text-right">Recibido USD</TableHead>
                <TableHead className="text-right">Liquidado S/</TableHead>
                <TableHead className="text-right">Liquidado USD</TableHead>
                <TableHead className="text-right">Saldo S/</TableHead>
                <TableHead className="text-right">Saldo USD</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {remesasQ.isLoading ? (
                <TableRow><TableCell colSpan={10} className="text-center text-sm text-muted-foreground py-6">Cargando…</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={10} className="text-center text-sm text-muted-foreground py-6">No hay remesas registradas.</TableCell></TableRow>
              ) : rows.map((r) => (
                <TableRow key={r.desembolso_id}>
                  <TableCell className="font-medium">{r.num_remesa ?? "—"}</TableCell>
                  <TableCell className="max-w-xs truncate text-sm text-muted-foreground">{r.requisito ?? "—"}</TableCell>
                  <TableCell className="text-sm">{formatFechaCorta(r.fecha)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPEN(r.monto_soles)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtTC(r.tc_remesa)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtUSD(r.monto_usd)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPEN(r.soles_liquidado)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtUSD(r.usd_liquidado)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPEN(r.saldo_soles_equiv)}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">{fmtUSD(r.saldo_usd)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            {rows.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={3} className="font-medium">Totales</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPEN(totalRecibidoSoles)}</TableCell>
                  <TableCell />
                  <TableCell className="text-right tabular-nums">{fmtUSD(totalRecibidoUSD)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPEN(totalLiquidadoSoles)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtLiquidadoFooter(totalLiquidadoUSD)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPEN(totalSaldoSoles)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtUSD(totalSaldoPorRemesaUSD)}</TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </CardContent>
      </Card>

      {/* Mini gráfico apilado por remesa */}
      {rows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Liquidado vs. pendiente por remesa (USD)</CardTitle>
          </CardHeader>
          <CardContent>
            <StackedBars rows={rows} />
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        Nota: si la suma de saldos por remesa difiere por redondeo, la cifra oficial es el
        saldo global de v_saldo_global. Modelo neto (valor de venta sin IGV).
      </p>
    </div>
  );
}

function fmtLiquidadoFooter(n: number) {
  return fmtUSD(n);
}

function StackedBars({ rows }: { rows: SaldoRemesaRow[] }) {
  const max = Math.max(
    1,
    ...rows.map((r) => Number(r.usd_liquidado ?? 0) + Number(r.saldo_usd ?? 0)),
  );
  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const liq = Number(r.usd_liquidado ?? 0);
        const sal = Number(r.saldo_usd ?? 0);
        const total = liq + sal;
        const wLiq = total > 0 ? (liq / max) * 100 : 0;
        const wSal = total > 0 ? (sal / max) * 100 : 0;
        return (
          <div key={r.desembolso_id} className="flex items-center gap-3 text-xs">
            <div className="w-24 shrink-0 truncate font-medium">{r.num_remesa ?? "—"}</div>
            <div className="flex h-5 flex-1 overflow-hidden rounded bg-muted">
              <div className="bg-primary" style={{ width: `${wLiq}%` }} title={`Liquidado ${fmtUSD(liq)}`} />
              <div className="bg-primary/30" style={{ width: `${wSal}%` }} title={`Pendiente ${fmtUSD(sal)}`} />
            </div>
            <div className="w-28 shrink-0 text-right tabular-nums text-muted-foreground">{fmtUSD(total)}</div>
          </div>
        );
      })}
      <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-primary" /> Liquidado</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-primary/30" /> Pendiente</span>
      </div>
    </div>
  );
}