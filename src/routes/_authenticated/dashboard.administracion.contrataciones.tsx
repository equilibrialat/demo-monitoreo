import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Bell, Download, FileSignature } from "lucide-react";
import { fmtSoles } from "@/lib/admin-shared";
import { diasHastaFecha } from "@/lib/fecha";

export const Route = createFileRoute("/_authenticated/dashboard/administracion/contrataciones")({
  component: Page,
  head: () => ({ meta: [{ title: "Contrataciones — Administración" }] }),
});

function Page() {
  const { data: contratos = [] } = useQuery({
    queryKey: ["adm-contratos-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("contratos")
        .select("id, nombre_consultor, objetivo, num_contrato, fecha_inicio, fecha_fin, ppto_soles, ppto_comprometido, estado_producto, fecha_no_objecion, actividad_id");
      return data ?? [];
    },
  });

  // Resolver entidad por actividad
  const { data: entMap = {} } = useQuery({
    queryKey: ["adm-cont-entmap", contratos.map((c)=>c.actividad_id).join(",")],
    enabled: contratos.length > 0,
    queryFn: async () => {
      const actIds = Array.from(new Set(contratos.map((c) => c.actividad_id).filter(Boolean)));
      const { data: acts } = await supabase.from("actividades").select("id, producto_id").in("id", actIds);
      const prodIds = (acts ?? []).map((a) => a.producto_id);
      const { data: prods } = prodIds.length ? await supabase.from("productos").select("id, resultado_id").in("id", prodIds) : { data: [] };
      const resIds = (prods ?? []).map((p) => p.resultado_id);
      const { data: res } = resIds.length ? await supabase.from("resultados").select("id, entidad_id").in("id", resIds) : { data: [] };
      const { data: ents } = await supabase.from("entidades").select("id, nombre, mecanismo");
      const eById = Object.fromEntries((ents ?? []).map((e) => [e.id, e]));
      const rById = Object.fromEntries((res ?? []).map((r) => [r.id, r]));
      const pById = Object.fromEntries((prods ?? []).map((p) => [p.id, p]));
      const m: Record<string, any> = {};
      (acts ?? []).forEach((a) => {
        const r = rById[pById[a.producto_id]?.resultado_id];
        m[a.id] = r ? eById[r.entidad_id] : null;
      });
      return m;
    },
  });

  // `fecha_fin` es una columna `date`: los días hasta el vencimiento se cuentan
  // con `diasHastaFecha` (src/lib/fecha.ts), que normaliza los dos extremos a
  // medianoche LOCAL. `new Date('YYYY-MM-DD')` leía el literal como medianoche
  // UTC y, comparado contra la hora actual, corría el corte un día.
  const vigentes = contratos.length;
  const proxVen = contratos.filter((c) => {
    const d = diasHastaFecha(c.fecha_fin);
    return d >= 0 && d <= 30;
  }).length;
  const entrPend = contratos.filter((c) => !c.estado_producto || c.estado_producto === "pendiente").length;
  const monto = contratos.reduce((a, c) => a + Number(c.ppto_comprometido ?? c.ppto_soles ?? 0), 0);

  const conAlerta = contratos.filter((c) => {
    if (!c.fecha_fin) return false;
    return diasHastaFecha(c.fecha_fin) <= 30 || (!c.estado_producto || c.estado_producto === "pendiente");
  });

  const byMec: Record<"A"|"B", typeof conAlerta> = { A: [], B: [] };
  conAlerta.forEach((c) => {
    const e = (entMap as any)[c.actividad_id];
    const mec = e?.mecanismo ?? "B";
    byMec[mec as "A"|"B"].push(c);
  });

  const renderAlerta = (c: any) => {
    if (!c.fecha_fin) return <Badge variant="outline">OK</Badge>;
    const d = diasHastaFecha(c.fecha_fin);
    if (d < 0) return <Badge className="bg-red-100 text-red-800">Vencido</Badge>;
    if (d <= 30) return <Badge className="bg-amber-100 text-amber-800">Vence pronto</Badge>;
    return <Badge className="bg-emerald-100 text-emerald-800">OK</Badge>;
  };

  // REC-10: se retira la columna "No Objeción" sobre entregables de contrato
  // (la vieja no-objeción por entregable), fuera del alcance de la reconexión de
  // aprobaciones. No es el motor de no objeción de reportes (REC-01), que queda
  // intacto. Solo se oculta la columna; el resto de la vista no cambia.
  const Section = ({ title, list }: any) => (
    <Card><CardContent className="p-4">
      <div className="text-sm font-semibold mb-2">{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase tracking-wide text-muted-foreground">
            <tr className="border-b text-left">
              <th className="py-2 px-2">Entidad</th>
              <th className="py-2 px-2">Consultor/Contrato</th>
              <th className="py-2 px-2">Monto</th>
              <th className="py-2 px-2">Inicio</th>
              <th className="py-2 px-2">Vencimiento</th>
              <th className="py-2 px-2">Entregable</th>
              <th className="py-2 px-2">Alerta</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c: any) => {
              const e = (entMap as any)[c.actividad_id];
              return (
                <tr key={c.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="py-2 px-2 font-medium">{e?.nombre ?? "—"}</td>
                  <td className="py-2 px-2">
                    <div>{c.nombre_consultor}</div>
                    <div className="text-xs text-muted-foreground">{c.num_contrato ?? c.objetivo ?? "—"}</div>
                  </td>
                  <td className="py-2 px-2">{fmtSoles(c.ppto_comprometido ?? c.ppto_soles)}</td>
                  <td className="py-2 px-2 text-xs">{c.fecha_inicio ?? "—"}</td>
                  <td className="py-2 px-2 text-xs">{c.fecha_fin ?? "—"}</td>
                  <td className="py-2 px-2 text-xs">{c.estado_producto ?? "pendiente"}</td>
                  <td className="py-2 px-2">{renderAlerta(c)}</td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={7} className="py-4 text-center text-sm text-muted-foreground">Sin contratos con alertas.</td></tr>}
          </tbody>
        </table>
      </div>
    </CardContent></Card>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Contrataciones</h1>
        <p className="text-sm text-muted-foreground">Seguimiento de contratos vigentes y alertas.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KPI label="Vigentes" value={vigentes} />
        <KPI label="Vencen ≤ 30 días" value={proxVen} color="text-amber-700" />
        <KPI label="Entregable pendiente" value={entrPend} color="text-violet-700" />
        <KPI label="Monto comprometido" value={fmtSoles(monto)} />
      </div>

      <Section title={`Mec. B — Contratos con alertas (${byMec.B.length})`} list={byMec.B} />
      <Section title={`Mec. A — Contratos con alertas (${byMec.A.length})`} list={byMec.A} />

      <div className="flex flex-wrap gap-2">
        <Button size="sm"><Bell className="h-3.5 w-3.5 mr-1" />Notificar vencimientos</Button>
        <Button size="sm" variant="outline"><FileSignature className="h-3.5 w-3.5 mr-1" />Registrar pago</Button>
        <Button size="sm" variant="outline"><Download className="h-3.5 w-3.5 mr-1" />Exportar</Button>
      </div>
    </div>
  );
}

function KPI({ label, value, color }: any) {
  return <Card><CardContent className="p-4">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className={`mt-2 text-2xl font-semibold ${color ?? ""}`}>{value}</div>
  </CardContent></Card>;
}