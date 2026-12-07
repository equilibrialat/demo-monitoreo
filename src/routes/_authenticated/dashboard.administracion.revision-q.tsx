import { createFileRoute, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, CheckCircle2, AlertTriangle, Send, ShieldAlert } from "lucide-react";
import { fetchEntidades, currentQuarter, fmtSoles } from "@/lib/admin-shared";
import { ExportButton } from "@/components/export-button";
import { todayStamp } from "@/lib/export";

// REC-06b-B: pantalla MAQUETA (inventa lo financiero en cliente por regex del
// nombre; botones sin handlers). El flujo real de no objeción trimestral lo hace
// "No objeción trimestral". Se retira del menú de Administración y su ruta queda gateada
// por URL directa (redirect), igual que Compromisos/Contrapartidas en REC-10. Se
// conserva el código del componente (limpieza real = REC-17); no se toca BD.
export const Route = createFileRoute("/_authenticated/dashboard/administracion/revision-q")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/administracion" });
  },
  component: Page,
  head: () => ({ meta: [{ title: "Revisión trimestral — Administración" }] }),
});

const hojasInforme = [
  { id: "9.1", nombre: "Resumen ejecución" },
  { id: "9.2", nombre: "Detalle por actividad" },
  { id: "9.3", nombre: "Comprobantes" },
  { id: "9.4", nombre: "Conciliación bancaria" },
  { id: "9.5", nombre: "Contrapartida" },
  { id: "9.6", nombre: "Contratos" },
  { id: "9.7", nombre: "Notas" },
];

function Page() {
  const q = currentQuarter();
  const { data: entidades = [] } = useQuery({ queryKey: ["adm-rev-ent"], queryFn: fetchEntidades });

  const mecB = entidades.filter((e) => e.mecanismo === "B");
  const mecA = entidades.filter((e) => e.mecanismo === "A");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Revisión trimestral · {q}</h1>
        <p className="text-sm text-muted-foreground">Validación del informe financiero trimestral de cada modalidad.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm"><CheckCircle2 className="h-3.5 w-3.5 mr-1" />Aprobar revisión</Button>
        <Button size="sm" variant="outline"><Send className="h-3.5 w-3.5 mr-1" />Enviar observación</Button>
        <Button size="sm" variant="outline"><ShieldAlert className="h-3.5 w-3.5 mr-1" />Escalar a Dirección</Button>
        <ExportButton
          kind="excel"
          label="Exportar estado financiero"
          filename={`revision_${q}_${todayStamp()}`}
          build={() => [{
            name: "Revisión Q",
            columns: [
              { header: "Entidad", key: "nombre", width: 36 },
              { header: "Mecanismo", key: "mec", width: 12 },
              { header: "Región", key: "region", width: 16 },
              { header: "Cadena", key: "cadena", width: 22 },
              { header: "Estado", key: "estado", width: 16 },
            ],
            rows: entidades.map((e) => ({
              nombre: e.nombre, mec: e.mecanismo, region: e.region ?? "",
              cadena: e.cadena_valor ?? "", estado: e.estado,
            })),
          }]}
        />
      </div>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">Modalidad Productiva — informe financiero ({mecB.length})</h2>
        <div className="space-y-2">
          {mecB.map((e, idx) => <EntidadMecB key={e.id} entidad={e} simulateDescuadre={idx === 0 || /APAGAM/i.test(e.nombre) ? 1840 : /COOPAIN/i.test(e.nombre) ? 3867 : 0} esContrapartidaDef={/COOPAIN/i.test(e.nombre)} />)}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">Modalidad Institucional — informe financiero ({mecA.length})</h2>
        <div className="space-y-2">
          {mecA.map((e) => <EntidadMecA key={e.id} entidad={e} pendiente={/COFIDE/i.test(e.nombre)} />)}
        </div>
      </section>
    </div>
  );
}

function EntidadMecB({ entidad, simulateDescuadre, esContrapartidaDef }: any) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <button className="w-full text-left px-4 py-3 flex items-center justify-between hover:bg-muted/30">
            <div>
              <div className="font-medium text-sm">{entidad.nombre}</div>
              <div className="text-xs text-muted-foreground">{entidad.cadena_valor ?? "—"} · {entidad.region ?? "—"}</div>
            </div>
            <div className="flex items-center gap-2">
              {simulateDescuadre > 0 ? <Badge className="bg-red-100 text-red-800">Descuadre {fmtSoles(simulateDescuadre)}</Badge>
               : <Badge className="bg-emerald-100 text-emerald-800">Conforme</Badge>}
              <ChevronDown className={`h-4 w-4 transition-transform ${open?"rotate-180":""}`} />
            </div>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="px-4 pb-4">
          <div className="rounded-md border bg-muted/20 p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Checklist del informe financiero</div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm">
              {hojasInforme.map((h) => {
                const fail = simulateDescuadre > 0 && h.id === "9.4";
                const failCp = esContrapartidaDef && h.id === "9.5";
                return (
                  <li key={h.id} className="flex items-center gap-2">
                    {fail || failCp ? <AlertTriangle className="h-4 w-4 text-red-600" /> : <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                    <span className={fail||failCp?"text-red-700":""}>{h.id} {h.nombre}{fail?` · descuadre ${fmtSoles(simulateDescuadre)}`:""}{failCp?` · déficit ${fmtSoles(3867)}`:""}</span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <Fuente label="Ejecución declarada" valor={fmtSoles(42000)} />
              <Fuente label="Saldo bancario" valor={fmtSoles(40160)} warn={simulateDescuadre>0} />
              <Fuente label="Último desembolso" valor={fmtSoles(45000)} />
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function EntidadMecA({ entidad, pendiente }: any) {
  const [open, setOpen] = useState(false);
  const comps = [
    { k: "Operativo", ok: true },
    { k: "Financiero", ok: true },
    { k: "Contratos", ok: true },
    { k: "Contrapartida (institucional)", ok: !pendiente },
  ];
  return (
    <Card>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <button className="w-full text-left px-4 py-3 flex items-center justify-between hover:bg-muted/30">
            <div>
              <div className="font-medium text-sm">{entidad.nombre}</div>
              <div className="text-xs text-muted-foreground">Mec. A</div>
            </div>
            <div className="flex items-center gap-2">
              {pendiente ? <Badge className="bg-amber-100 text-amber-800">Contrapartida pendiente de documentación</Badge> : <Badge className="bg-emerald-100 text-emerald-800">Conforme</Badge>}
              <ChevronDown className={`h-4 w-4 transition-transform ${open?"rotate-180":""}`} />
            </div>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="px-4 pb-4">
          <div className="rounded-md border bg-muted/20 p-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Componentes del informe financiero</div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm">
              {comps.map((c) => (
                <li key={c.k} className="flex items-center gap-2">
                  {c.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
                  <span className={!c.ok?"text-amber-700":""}>{c.k}</span>
                </li>
              ))}
            </ul>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function Fuente({ label, valor, warn }: { label: string; valor: string; warn?: boolean }) {
  return (
    <div className={`rounded-md border bg-background p-2 ${warn?"border-red-300":""}`}>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-sm font-medium ${warn?"text-red-700":""}`}>{valor}</div>
    </div>
  );
}