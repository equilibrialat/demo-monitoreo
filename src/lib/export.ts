import jsPDF from "jspdf";
import autoTable, { type UserOptions } from "jspdf-autotable";
import * as XLSX from "xlsx";
import { demoWb, renombrarProfundo } from "@/lib/demo-renombrar";

export const BRAND_NAVY: [number, number, number] = [28, 42, 58]; // #134e4a
export const BRAND_LIGHT: [number, number, number] = [243, 244, 246];

export type PdfSection =
  | { kind: "text"; title?: string; body: string }
  | {
      kind: "table";
      title?: string;
      head: string[];
      body: (string | number)[][];
      columnStyles?: UserOptions["columnStyles"];
    }
  | { kind: "spacer"; size?: number };

export type PdfDocOptions = {
  title: string;
  subtitle?: string;
  meta?: { label: string; value: string }[];
  orientation?: "portrait" | "landscape";
  sections: PdfSection[];
  footer?: string;
};

function fmtNow() {
  return new Date().toLocaleString("es-PE", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Lima",
  });
}

export function generatePdf(optsOriginal: PdfDocOptions): jsPDF {
  const opts = renombrarProfundo(optsOriginal);
  const doc = new jsPDF({ orientation: opts.orientation ?? "portrait", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;

  // Header band
  doc.setFillColor(...BRAND_NAVY);
  doc.rect(0, 0, pageW, 64, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Programa (demo)", margin, 28);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(opts.title, margin, 46);
  if (opts.subtitle) {
    doc.setFontSize(9);
    doc.text(opts.subtitle, margin, 58);
  }
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text(fmtNow(), pageW - margin, 28, { align: "right" });

  let y = 84;
  doc.setTextColor(20, 20, 20);

  // Meta block
  if (opts.meta?.length) {
    doc.setFontSize(9);
    opts.meta.forEach((m) => {
      doc.setFont("helvetica", "bold");
      doc.text(`${m.label}:`, margin, y);
      doc.setFont("helvetica", "normal");
      doc.text(m.value, margin + 90, y);
      y += 13;
    });
    y += 6;
  }

  // Sections
  for (const s of opts.sections) {
    if (s.kind === "spacer") {
      y += s.size ?? 10;
      continue;
    }
    if (y > pageH - 80) {
      doc.addPage();
      y = margin;
    }
    if (s.kind === "text") {
      if (s.title) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(...BRAND_NAVY);
        doc.text(s.title, margin, y);
        y += 14;
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(40, 40, 40);
      const lines = doc.splitTextToSize(s.body || "—", pageW - margin * 2);
      doc.text(lines, margin, y);
      y += lines.length * 12 + 10;
      continue;
    }
    if (s.kind === "table") {
      if (s.title) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(...BRAND_NAVY);
        doc.text(s.title, margin, y);
        y += 8;
      }
      autoTable(doc, {
        startY: y + 4,
        head: [s.head],
        body: s.body,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8.5, cellPadding: 4, textColor: [30, 30, 30] },
        headStyles: { fillColor: BRAND_NAVY, textColor: 255, fontStyle: "bold" },
        alternateRowStyles: { fillColor: BRAND_LIGHT },
        columnStyles: s.columnStyles,
        theme: "grid",
      });
      // @ts-expect-error lastAutoTable is added by plugin
      y = doc.lastAutoTable.finalY + 16;
    }
  }

  // Footer on every page
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    const foot = opts.footer ?? `Generado por la Plataforma de monitoreo · ${fmtNow()}`;
    doc.text(foot, margin, pageH - 18);
    doc.text(`Página ${i} de ${total}`, pageW - margin, pageH - 18, { align: "right" });
  }
  return doc;
}

export function downloadPdf(opts: PdfDocOptions, filename: string) {
  const doc = generatePdf(opts);
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

export type ExcelSheet = {
  name: string;
  columns: { header: string; key: string; width?: number }[];
  rows: Record<string, unknown>[];
};

export function downloadExcel(sheets: ExcelSheet[], filename: string) {
  const wb = XLSX.utils.book_new();
  sheets.forEach((s) => {
    const aoa: unknown[][] = [s.columns.map((c) => c.header)];
    s.rows.forEach((r) => aoa.push(s.columns.map((c) => r[c.key] ?? "")));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = s.columns.map((c) => ({ wch: c.width ?? Math.max(12, c.header.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  });
  XLSX.writeFile(demoWb(wb), filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export function safeSlug(s: string) {
  return (s || "export")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").toLowerCase();
}

export function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}