import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Bell, Download, HandCoins } from "lucide-react";
import { fetchEntidades, fmtSoles } from "@/lib/admin-shared";

// REC-10: pantalla maqueta (datos simulados, sin backend real). Se oculta a
// nivel de interfaz: retirada del menú y ruta gateada por URL directa. Se
// conserva el código (limpieza real = REC-17); no se toca BD.
export const Route = createFileRoute("/_authenticated/dashboard/administracion/contrapartidas")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/administracion" });
  },
  component: Page,
  head: () => ({ meta: [{ title: "Contrapartidas — Administración" }] }),
});

function Page() {
  const { data: entidades = [] } = useQuery({ queryKey: ["adm-cp-ent"], queryFn: fetchEntidades });
  const mecB = entidades.filter((e) => e.mecanismo === "B");
  const mecA = entidades.filter((e) => e.mecanismo === "A");

  const rowB = mecB.map((e, i) => {
    const req = Number(e.contrapartida_comprometida ?? 0) || (30000 + i * 5000);
    const acred = /COOPAIN/i.test(e.nombre) ? req - 3867 : Math.round(req * (0.6 + (i % 4) * 0.1));
    const pct = Math.min(100, Math.round((acred / req) * 100));
    const tipo = i % 3 === 0 ? "Especie" : i % 3 === 1 ? "Monetaria" : "Mixta";
    const estado = acred < req * 0.6 ? "Déficit" : acred < req ? "Acreditación pendiente" : "Conforme";
    return { ...e, req, acred, pct, tipo, estado };
  });

  const rowA = mecA.map((e) => ({ ...e, tipo: "Institucional", estado: "Carta de compromiso" }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Contrapartidas</h1>
        <p className="text-sm text-muted-foreground">Seguimiento por entidad y mecanismo.</p>
      </div>

      <Card><CardContent className="p-4">
        <div className="text-sm font-semibold mb-2">Mecanismo B ({rowB.length})</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b text-left">
                <th className="py-2 px-2">Entidad</th>
                <th className="py-2 px-2">Requerida</th>
                <th className="py-2 px-2">Acreditada</th>
                <th className="py-2 px-2 w-56">Avance</th>
                <th className="py-2 px-2">Tipo</th>
                <th className="py-2 px-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rowB.map((r) => {
                const tone = r.estado === "Déficit" ? "bg-red-100 text-red-800"
                  : r.estado === "Acreditación pendiente" ? "bg-amber-100 text-amber-800"
                  : "bg-marca-claro text-primary";
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-2 px-2 font-medium">{r.nombre}</td>
                    <td className="py-2 px-2">{fmtSoles(r.req)}</td>
                    <td className="py-2 px-2">{fmtSoles(r.acred)}</td>
                    <td className="py-2 px-2">
                      <div className="text-xs">{r.pct}%</div>
                      <Progress value={r.pct} className="h-1.5 mt-1" />
                    </td>
                    <td className="py-2 px-2 text-xs">{r.tipo}</td>
                    <td className="py-2 px-2"><Badge variant="outline" className={tone}>{r.estado}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent></Card>

      <Card><CardContent className="p-4">
        <div className="text-sm font-semibold mb-2">Mecanismo A ({rowA.length}) · Contrapartida institucional</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b text-left">
                <th className="py-2 px-2">Entidad</th>
                <th className="py-2 px-2">Tipo</th>
                <th className="py-2 px-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {rowA.map((r) => (
                <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="py-2 px-2 font-medium">{r.nombre}</td>
                  <td className="py-2 px-2 text-xs">{r.tipo}</td>
                  <td className="py-2 px-2"><Badge variant="outline" className="bg-acompana-claro text-acompana">{r.estado}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent></Card>

      <div className="flex flex-wrap gap-2">
        <Button size="sm"><Bell className="h-3.5 w-3.5 mr-1" />Notificar déficits</Button>
        <Button size="sm" variant="outline"><HandCoins className="h-3.5 w-3.5 mr-1" />Registrar acreditación</Button>
        <Button size="sm" variant="outline"><Download className="h-3.5 w-3.5 mr-1" />Exportar</Button>
      </div>
    </div>
  );
}