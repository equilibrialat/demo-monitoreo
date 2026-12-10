import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { MelPeriodConsolidated } from "@/components/mel-period-consolidated";
import { currentMonth, fetchAllEntidades } from "@/lib/mel-shared";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { demoDocxBlob } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/mel/mensual")({
  component: Page,
  head: () => ({ meta: [{ title: "Mensual consolidado · Monitoreo" }] }),
});

function Page() {
  const [m, setM] = useState(currentMonth());
  const [mec, setMec] = useState<"todos" | "A" | "B">("todos");
  const [descargando, setDescargando] = useState(false);

  // ZOOM-87: consolidado mensual = concatenación literal de los resúmenes
  // ejecutivos (avance_cabecera) del periodo, agrupados por mecanismo.
  // Sin IA, sin transformación del texto.
  async function descargarConsolidado() {
    setDescargando(true);
    try {
      const entidades = await fetchAllEntidades();
      const scope = mec === "todos" ? entidades : entidades.filter((e) => e.mecanismo === mec);
      const entIds = scope.map((e) => e.id);
      const cabRes = entIds.length
        ? await supabase
            .from("avance_cabecera")
            .select("entidad_id, resumen_ejecutivo, incidencias, prioridades, estado")
            .in("entidad_id", entIds)
            .eq("periodo", m)
        : { data: [] };
      const cabs = (cabRes.data ?? []) as Array<{ entidad_id: string; resumen_ejecutivo: string | null; incidencias: string | null; prioridades: string | null; estado: string }>;
      const cabPorEnt = new Map(cabs.map((c) => [c.entidad_id, c]));

      const docx = await import("docx");
      const { Document, Packer, Paragraph, HeadingLevel, TextRun } = docx;
      const children: InstanceType<typeof Paragraph>[] = [];
      children.push(new Paragraph({ text: `Consolidado mensual · ${m}`, heading: HeadingLevel.HEADING_1 }));
      children.push(new Paragraph({ children: [new TextRun({ text: `Mecanismo: ${mec === "todos" ? "A y B" : mec} · ${scope.length} entidades`, italics: true, color: "555555" })] }));

      const mecs: Array<"A" | "B"> = mec === "todos" ? ["A", "B"] : [mec];
      const sinReporte: Array<{ nombre: string; mecanismo: string }> = [];

      for (const mm of mecs) {
        const delMec = scope.filter((e) => e.mecanismo === mm).sort((a, b) => a.nombre.localeCompare(b.nombre));
        if (delMec.length === 0) continue;
        children.push(new Paragraph({ text: `Mecanismo ${mm}`, heading: HeadingLevel.HEADING_2 }));
        for (const e of delMec) {
          const cab = cabPorEnt.get(e.id);
          const tieneContenido = cab && (cab.resumen_ejecutivo || cab.incidencias || cab.prioridades);
          if (!tieneContenido) {
            sinReporte.push({ nombre: e.nombre, mecanismo: mm });
            continue;
          }
          children.push(new Paragraph({ text: e.nombre, heading: HeadingLevel.HEADING_3 }));
          if (cab?.resumen_ejecutivo) {
            children.push(new Paragraph({ text: "Resumen ejecutivo", heading: HeadingLevel.HEADING_4 }));
            for (const linea of String(cab.resumen_ejecutivo).split(/\n+/)) {
              children.push(new Paragraph({ text: linea || " " }));
            }
          }
          if (cab?.incidencias) {
            children.push(new Paragraph({ text: "Incidencias", heading: HeadingLevel.HEADING_4 }));
            for (const linea of String(cab.incidencias).split(/\n+/)) {
              children.push(new Paragraph({ text: linea || " " }));
            }
          }
          if (cab?.prioridades) {
            children.push(new Paragraph({ text: "Prioridades", heading: HeadingLevel.HEADING_4 }));
            for (const linea of String(cab.prioridades).split(/\n+/)) {
              children.push(new Paragraph({ text: linea || " " }));
            }
          }
        }
      }

      if (sinReporte.length > 0) {
        children.push(new Paragraph({ text: "Sin reporte a la fecha", heading: HeadingLevel.HEADING_2 }));
        for (const s of sinReporte) {
          children.push(new Paragraph({ text: `• ${s.nombre} (Mec. ${s.mecanismo})` }));
        }
      }

      const doc = new Document({ sections: [{ children }] });
      const blob = await demoDocxBlob(await Packer.toBlob(doc));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `consolidado-mensual-${m}${mec === "todos" ? "" : `-mec${mec}`}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      toast.error("No se pudo generar el consolidado");
    } finally {
      setDescargando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-sm text-muted-foreground">Mes:</label>
          <Input type="month" value={m} onChange={(e) => setM(e.target.value)} className="w-44" />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-muted-foreground">Mecanismo:</label>
          <Select value={mec} onValueChange={(v) => setMec(v as typeof mec)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="A">Mec. A</SelectItem>
              <SelectItem value="B">Mec. B</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {/* ZOOM-87: consolidado mensual descargable (Word) con los resúmenes ejecutivos del periodo. */}
        <Button onClick={descargarConsolidado} disabled={descargando} className="ml-auto" variant="outline">
          {descargando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
          Descargar consolidado del mes
        </Button>
      </div>
      {/* ZOOM-63/64 · REC-04: bandeja del mensual — estado + etapa (en manos de quién)
          leídos del MOTOR de no-objeción, misma fuente que la entidad y los revisores. */}
      <MelPeriodConsolidated
        title="Consolidación mensual"
        subtitle="Bandeja del mensual: estado y etapa por entidad en el flujo de no objeción"
        periodo={m}
        mecanismo={mec}
        showEntityDrilldown
        motorTipos={["mensual"]}
      />
    </div>
  );
}