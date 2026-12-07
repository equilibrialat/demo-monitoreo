import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { AlertTriangle, Download, RefreshCw, ArrowLeftRight, ShieldAlert } from "lucide-react";
import { fetchEntidades, fmtSoles } from "@/lib/admin-shared";

// REC-10: pantalla maqueta (datos simulados, sin backend real). Se oculta a
// nivel de interfaz: retirada del menú y ruta gateada por URL directa. Se
// conserva el código (limpieza real = REC-17); no se toca BD.
export const Route = createFileRoute("/_authenticated/dashboard/administracion/compromisos")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/administracion" });
  },
  component: Page,
  head: () => ({ meta: [{ title: "Compromisos vs Gastos — Administración" }] }),
});

function Page() {
  const { data: entidades = [] } = useQuery({ queryKey: ["adm-cvg-ent"], queryFn: fetchEntidades });
  const mecB = entidades.filter((e) => e.mecanismo === "B");

  const { data: contratos = [] } = useQuery({
    queryKey: ["adm-cvg-cont"],
    queryFn: async () => {
      const { data } = await supabase
        .from("contratos")
        .select("ppto_soles, ppto_comprometido, importe_comprobante, actividad_id");
      return data ?? [];
    },
  });

  // simulación: agregamos compromisos/pagos por entidad usando proporción
  const rows = mecB.map((e, i) => {
    const ppto = 100000 + i * 18000;
    const pagado = Math.round(ppto * (0.35 + ((i % 5) * 0.1)));
    const comprometido = Math.round((ppto - pagado) * 0.6);
    const saldo = ppto - pagado - comprometido;
    const sobreflag = /PALMITO/i.test(e.nombre) ? -11000 : /COOPAIN/i.test(e.nombre) ? -3600 : saldo;
    const riesgo = sobreflag < 0 ? "Sobregiro" : saldo < ppto * 0.1 ? "Ajustado" : "Sin riesgo";
    return { ...e, ppto, pagado, comprometido, saldo: sobreflag, riesgo };
  });

  const totPpto = rows.reduce((a, r) => a + r.ppto, 0);
  const totPag = rows.reduce((a, r) => a + r.pagado, 0);
  const totComp = rows.reduce((a, r) => a + r.comprometido, 0);
  const totSaldo = totPpto - totPag - totComp;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Compromisos vs Gastos · Mecanismo B</h1>
        <p className="text-sm text-muted-foreground">Saldo real disponible considerando contratos activos.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI label="Presupuesto SECO total" value={fmtSoles(totPpto)} />
        <KPI label="Gastos pagados" value={fmtSoles(totPag)} color="text-emerald-700" />
        <KPI label="Compromisos activos" value={fmtSoles(totComp)} color="text-violet-700" />
        <KPI label="Saldo real disponible" value={fmtSoles(totSaldo)} color={totSaldo<0?"text-red-600":"text-foreground"} />
      </div>

      <div className="rounded-md border border-red-300 bg-red-50 px-4 py-3">
        <div className="text-sm font-semibold text-red-900">Brecha del sistema actual</div>
        <div className="text-xs text-red-900 mt-0.5">
          El informe financiero sólo registra <b>gastos pagados</b>; los <b>compromisos contractuales</b> no aparecen, lo que oculta sobregiros reales. Esta vista los reconcilia.
        </div>
      </div>

      <Card><CardContent className="p-4">
        <div className="text-sm font-semibold mb-2">Por entidad</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b text-left">
                <th className="py-2 px-2">Entidad</th>
                <th className="py-2 px-2">Ppto. SECO</th>
                <th className="py-2 px-2 w-56">Gasto pagado</th>
                <th className="py-2 px-2">Compromisos</th>
                <th className="py-2 px-2">Saldo real</th>
                <th className="py-2 px-2">Riesgo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pctPag = Math.min(100, Math.round((r.pagado / r.ppto) * 100));
                const tone = r.riesgo === "Sobregiro" ? "bg-red-100 text-red-800"
                  : r.riesgo === "Ajustado" ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800";
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-2 px-2 font-medium">{r.nombre}</td>
                    <td className="py-2 px-2">{fmtSoles(r.ppto)}</td>
                    <td className="py-2 px-2">
                      <div className="text-xs">{fmtSoles(r.pagado)} ({pctPag}%)</div>
                      <Progress value={pctPag} className="h-1.5 mt-1" />
                    </td>
                    <td className="py-2 px-2">{fmtSoles(r.comprometido)}</td>
                    <td className={`py-2 px-2 font-medium ${r.saldo<0?"text-red-700":""}`}>{fmtSoles(r.saldo)}</td>
                    <td className="py-2 px-2"><Badge variant="outline" className={tone}>{r.riesgo}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent></Card>

      <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
        <div className="text-sm font-semibold mb-1 flex items-center gap-1"><AlertTriangle className="h-4 w-4" />Notas de gestión</div>
        <ul className="list-disc pl-5 space-y-0.5">
          <li><b>PALMITO UNICA</b> — sobregiro estimado de S/ 11,000. Requiere reasignación inmediata.</li>
          <li><b>COOPAIN</b> — sobregiro de S/ 3,600 agravado por contrapartida insuficiente (déficit S/ 3,867).</li>
        </ul>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="destructive"><ShieldAlert className="h-3.5 w-3.5 mr-1" />Escalar sobregiros</Button>
        <Button size="sm" variant="outline"><ArrowLeftRight className="h-3.5 w-3.5 mr-1" />Iniciar reasignación</Button>
        <Button size="sm" variant="outline"><Download className="h-3.5 w-3.5 mr-1" />Exportar</Button>
        <Button size="sm" variant="outline"><RefreshCw className="h-3.5 w-3.5 mr-1" />Actualizar</Button>
      </div>
    </div>
  );
}

function KPI({ label, value, color }: any) {
  return <Card><CardContent className="p-4">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className={`mt-2 text-xl font-semibold ${color ?? ""}`}>{value}</div>
  </CardContent></Card>;
}