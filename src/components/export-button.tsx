import { useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  downloadPdf,
  downloadExcel,
  type PdfDocOptions,
  type ExcelSheet,
} from "@/lib/export";

type Common = {
  filename: string;
  label?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
  className?: string;
  disabled?: boolean;
};

type PdfProps = Common & {
  kind: "pdf";
  build: () => PdfDocOptions | Promise<PdfDocOptions>;
};
type ExcelProps = Common & {
  kind: "excel";
  build: () => ExcelSheet[] | Promise<ExcelSheet[]>;
};
export type ExportButtonProps = PdfProps | ExcelProps;

export function ExportButton(props: ExportButtonProps) {
  const [loading, setLoading] = useState(false);
  const Icon = props.kind === "pdf" ? FileText : FileSpreadsheet;
  const defaultLabel = props.kind === "pdf" ? "Descargar PDF" : "Exportar Excel";

  async function handle() {
    if (loading) return;
    setLoading(true);
    try {
      if (props.kind === "pdf") {
        const data = await props.build();
        downloadPdf(data, props.filename);
      } else {
        const sheets = await props.build();
        downloadExcel(sheets, props.filename);
      }
      toast.success(`${props.kind === "pdf" ? "PDF" : "Excel"} generado`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error al generar el archivo";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      onClick={handle}
      disabled={loading || props.disabled}
      variant={props.variant ?? "outline"}
      size={props.size ?? "sm"}
      className={props.className}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
      <span className="ml-1.5">{props.label ?? defaultLabel}</span>
    </Button>
  );
}

export { Download };