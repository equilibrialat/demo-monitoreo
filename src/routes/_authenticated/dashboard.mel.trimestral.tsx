import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { MelPeriodConsolidated } from "@/components/mel-period-consolidated";
import { FinancieroTrimestralEstado } from "@/components/financiero-trimestral-estado";
import { currentQuarter, fetchAllEntidades } from "@/lib/mel-shared";
import { fetchEstadosTecnicos } from "@/lib/admin-descargas-tecnicos";
import { estilosInformeLegible, seccionInformeLegible, type BloqueWord } from "@/lib/trimestral-tecnico-word";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TrimestralView } from "./dashboard.entidad.trimestral";
import { demoDocxBlob } from "@/lib/demo-renombrar";

export const Route = createFileRoute("/_authenticated/dashboard/mel/trimestral")({
  component: Page,
  head: () => ({ meta: [{ title: "Trimestral consolidado · Monitoreo" }] }),
});

/** Tiempo máximo para que el trimestral de una entidad arme su informe. */
const TOPE_INFORME_MS = 120_000;

function Page() {
  const cur = currentQuarter();
  const year = Number(cur.split("-")[0]);
  const opts = [year - 1, year].flatMap((y) => ["Q1", "Q2", "Q3", "Q4"].map((q) => `${y}-${q}`));
  const [p, setP] = useState(cur);
  const [mec, setMec] = useState<"todos" | "A" | "B">("todos");

  // MEL-TRIM-02: consolidado de trimestrales = suma de los informes por entidad.
  // Cada informe es el mismo Word que descarga la entidad (formato de Monitoreo,
  // MEL-TRIM-01): se genera montando su TrimestralView oculto, de a una entidad,
  // y sus bloques van a una sección propia del documento (una tras otra, cada
  // entidad por separado, sin mezclar tablas). Mec A y Mec B, mismo código.
  const [avance, setAvance] = useState<{ hecho: number; total: number; actual: string } | null>(null);
  const [montaje, setMontaje] = useState<{ key: string; entidadId: string; periodo: string } | null>(null);
  const espera = useRef<{ resolver: (b: BloqueWord[] | null) => void; bloques: BloqueWord[] | null } | null>(null);
  const secuencia = useRef(0);

  /** Monta el trimestral de una entidad y espera sus bloques (null si falla o se pasa del tope). */
  const generarBloques = (entidadId: string, periodo: string) =>
    new Promise<BloqueWord[] | null>((resolve) => {
      const tope = setTimeout(() => terminar(null), TOPE_INFORME_MS);
      function terminar(b: BloqueWord[] | null) {
        clearTimeout(tope);
        espera.current = null;
        setMontaje(null);
        resolve(b);
      }
      espera.current = { resolver: terminar, bloques: null };
      secuencia.current += 1;
      setMontaje({ key: `${entidadId}|${periodo}|${secuencia.current}`, entidadId, periodo });
    });
  const alRecibirBloques = (b: BloqueWord[]) => {
    if (espera.current) espera.current.bloques = b;
  };
  const alTerminar = (ok: boolean) => {
    const e = espera.current;
    if (!e) return;
    e.resolver(ok ? e.bloques : null);
  };

  async function descargarConsolidado() {
    if (avance) return;
    const periodo = p;
    try {
      const entidades = await fetchAllEntidades();
      const scope = mec === "todos" ? entidades : entidades.filter((e) => e.mecanismo === mec);
      if (!scope.length) { toast.info("No hay entidades en este mecanismo."); return; }
      const estados = await fetchEstadosTecnicos("trimestral", scope.map((e) => e.id), periodo);
      const docx = await import("docx");
      const { Document, Packer, Paragraph, HeadingLevel, TextRun } = docx;

      const informes: Array<{ nombre: string; mecanismo: string; bloques: BloqueWord[] }> = [];
      const sinReporte: Array<{ nombre: string; mecanismo: string }> = [];
      const fallidas: string[] = [];
      for (let i = 0; i < scope.length; i++) {
        const e = scope[i]!;
        setAvance({ hecho: i, total: scope.length, actual: e.nombre });
        if ((estados.get(e.id) ?? "sin_avance") === "sin_avance") {
          sinReporte.push({ nombre: e.nombre, mecanismo: e.mecanismo });
          continue;
        }
        const bloques = await generarBloques(e.id, periodo);
        if (bloques) informes.push({ nombre: e.nombre, mecanismo: e.mecanismo, bloques });
        else fallidas.push(e.nombre);
      }

      const portada: BloqueWord[] = [
        new Paragraph({ text: `Consolidado de informes trimestrales técnicos · ${periodo}`, heading: HeadingLevel.HEADING_1 }),
        new Paragraph({ children: [new TextRun({
          text: `Mecanismo: ${mec === "todos" ? "A y B" : mec} · ${informes.length} informes de ${scope.length} entidades`,
          italics: true, color: "555555",
        })] }),
        new Paragraph({ text: "Informes incluidos (cada uno en su propia sección, en este orden)", heading: HeadingLevel.HEADING_2 }),
        ...(informes.length
          ? informes.map((x) => new Paragraph({ bullet: { level: 0 }, text: `${x.nombre} (Mec. ${x.mecanismo})` }))
          : [new Paragraph({ text: "—" })]),
      ];
      if (sinReporte.length) {
        portada.push(new Paragraph({ text: "Sin reporte en el período", heading: HeadingLevel.HEADING_2 }));
        sinReporte.forEach((s) => portada.push(new Paragraph({ bullet: { level: 0 }, text: `${s.nombre} (Mec. ${s.mecanismo})` })));
      }
      if (fallidas.length) {
        portada.push(new Paragraph({ text: "No se pudieron generar (volver a intentar)", heading: HeadingLevel.HEADING_2 }));
        fallidas.forEach((n) => portada.push(new Paragraph({ bullet: { level: 0 }, text: n })));
      }

      // Una sección por entidad: cada informe empieza en página nueva.
      const sec = seccionInformeLegible(docx);
      const doc = new Document({
        styles: estilosInformeLegible(),
        sections: [
          { properties: sec, children: portada },
          ...informes.map((x) => ({ properties: sec, children: x.bloques })),
        ],
      });
      const blob = await demoDocxBlob(await Packer.toBlob(doc));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `consolidado-trimestral-${periodo}${mec === "todos" ? "" : `-mec${mec}`}.docx`;
      a.click();
      URL.revokeObjectURL(url);
      if (fallidas.length) toast.warning(`Consolidado descargado sin ${fallidas.length} entidades (ver portada).`);
      else toast.success(`Consolidado descargado: ${informes.length} informes.`);
    } catch (err) {
      console.error(err);
      toast.error("No se pudo generar el consolidado");
    } finally {
      setAvance(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-sm text-muted-foreground">Trimestre:</label>
          <Select value={p} onValueChange={setP}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>{opts.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
          </Select>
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
        <Button onClick={descargarConsolidado} disabled={!!avance} className="ml-auto" variant="outline">
          {avance ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
          {avance ? `Generando ${avance.hecho + 1} de ${avance.total}: ${avance.actual}` : "Descargar consolidado del trimestre"}
        </Button>
      </div>
      {/* REC-04: estado + etapa del motor de no-objeción, técnico y financiero por
          separado (cabeceras independientes). Solo lectura. */}
      <MelPeriodConsolidated
        title="Consolidación trimestral"
        subtitle="Estado y etapa por entidad, técnico y financiero, en el flujo de no objeción"
        periodo={p}
        mecanismo={mec}
        showEntityDrilldown
        motorTipos={["trimestral", "trimestral_financiero"]}
      />
      {/* FE-C1: sin panel de aprobación (MEL no visa ni observa). FE-B3: el
          financiero, en lectura desde v_financiero_trimestral_estado. */}
      <FinancieroTrimestralEstado mecanismo={mec === "todos" ? undefined : mec} />
      {montaje ? (
        <div aria-hidden style={{ display: "none" }}>
          <TrimestralView
            key={montaje.key}
            entidadId={montaje.entidadId}
            canEdit={false}
            initialPeriodo={montaje.periodo}
            autoDescargarWord
            onWordBloques={alRecibirBloques}
            onAutoDescarga={alTerminar}
          />
        </div>
      ) : null}
    </div>
  );
}