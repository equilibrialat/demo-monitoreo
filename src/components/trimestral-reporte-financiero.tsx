import { montoUSD } from "@/lib/moneda";
import { fetchCnmSolesTc } from "@/lib/cnm-tc";
import { esPrevioAlCambio, LEYENDA_PREVIO_CAMBIO } from "@/lib/cnm-tipos";
import { useMemo, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { ChevronDown, ChevronRight, Download, ExternalLink, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatFechaCorta, formatRangoFechaCorta } from "@/lib/fecha";
import type { CnmDescargaRow } from "@/lib/cnm-tipos";
import { demoWb } from "@/lib/demo-renombrar";

type Fuente = "SECO" | "CM" | "CNM";
type FiltroFuente = "TODAS" | Fuente;

type ConsolRow = {
  fuente: string;
  entidad_id?: string;
  entidad: string | null;
  resultado: string | null;
  resultado_desc: string | null;
  producto: string | null;
  producto_desc: string | null;
  actividad: string | null;
  actividad_desc: string | null;
  tipo_gasto_cat: string | null;
  nivel: string;
  ppto_planificado_usd: number | null;
  ppto_vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
  pct_ejecucion: number | null;
  semaforo: string | null;
};

type ContrapRow = {
  fuente: "CM" | "CNM" | string;
  socio: string | null;
  vigente_usd: number | null;
  ejecutado_usd: number | null;
  comprometido_usd: number | null;
  saldo_usd: number | null;
};

export type SecoDetRow = Record<string, unknown> & {
  num_remesa: string | null; fecha: string | null; clase_doc: string | null; num_doc: string | null;
  ruc: string | null; proveedor: string | null; concepto: string | null;
  resultado: string | null; actividad: string | null; tipo_gasto: string | null;
  gasto_neto_soles: number | null; gasto_neto_usd: number | null; url_documento: string | null;
};
export type CmDetRow = Record<string, unknown> & {
  socio: string | null; fecha: string | null; clase_doc: string | null; num_doc: string | null;
  ruc: string | null; proveedor: string | null; glosa: string | null; actividad: string | null;
  tipo_gasto: string | null; gasto_neto_soles: number | null; gasto_usd: number | null; url_documento: string | null;
};
// Fila de v_descarga_cnm: tipo manual en lib/cnm-tipos.ts (retirar al
// regenerar types.ts).
type CnmDetRow = CnmDescargaRow;

function fmtUSD(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  return montoUSD(v, 0);
}
function fmtPEN(n: number | null | undefined): string {
  if (n == null) return "—";
  return Number(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtPct(n: number | null | undefined): string {
  if (n == null) return "—";
  return `${Number(n).toFixed(1)}%`;
}
function semCls(s: string | null | undefined): string {
  switch (s) {
    case "verde": return "bg-emerald-100 text-emerald-800 border-emerald-300";
    case "amarillo": return "bg-amber-100 text-amber-800 border-amber-300";
    case "rojo": return "bg-red-100 text-red-800 border-red-300";
    case "sin_ppto": return "bg-muted text-muted-foreground border-border";
    default: return "bg-muted text-muted-foreground border-border";
  }
}
function indentForLevel(nivel: string): string {
  switch (nivel) {
    case "total_fuente": return "pl-1 font-bold";
    case "entidad": return "pl-3 font-semibold";
    case "resultado": return "pl-5 font-semibold";
    case "producto": return "pl-8 font-medium";
    case "actividad": return "pl-12";
    case "detalle": return "pl-16 text-muted-foreground";
    default: return "";
  }
}
function rowBgForLevel(nivel: string): string {
  switch (nivel) {
    case "total_fuente": return "bg-slate-100";
    case "entidad": return "bg-slate-50";
    case "resultado": return "bg-sky-50/60";
    case "producto": return "bg-sky-50/30";
    default: return "";
  }
}

// REC-21d — tinte de columnas del desglose financiero (ayuda de lectura, sin lógica).
// Cada columna del desglose (vigente / ejecutado / comprometido / saldo) tiene un
// color propio y suave. Vigente=azul, Ejecutado=violeta, Comprometido=celeste,
// Saldo=rosa (para diferenciarlo del violeta de Ejecutado). Se evitan emerald/
// amber/red, reservados al semáforo.
const colHeadCls = {
  vigente: "bg-blue-100 text-blue-900",
  ejecutado: "bg-violet-100 text-violet-900",
  comprometido: "bg-cyan-100 text-cyan-900",
  saldo: "bg-pink-100 text-pink-900",
} as const;
const colCellCls = {
  vigente: "bg-blue-50",
  ejecutado: "bg-violet-50",
  comprometido: "bg-cyan-50",
  saldo: "bg-pink-50",
} as const;
function labelForRow(r: ConsolRow): string {
  switch (r.nivel) {
    case "total_fuente": return `TOTAL ${r.fuente}`;
    case "entidad": return r.entidad ?? "—";
    case "resultado": return `${r.resultado ?? ""} ${r.resultado_desc ?? ""}`.trim();
    case "producto": return `${r.producto ?? ""} ${r.producto_desc ?? ""}`.trim();
    case "actividad": return `${r.actividad ?? ""} ${r.actividad_desc ?? ""}`.trim();
    case "detalle": return r.tipo_gasto_cat ?? "—";
    default: return "";
  }
}

type DispRow = ConsolRow & { key: string; parentKey: string | null };

function buildDisplay(rows: ConsolRow[]): DispRow[] {
  const order = (n: string) =>
    ({ total_fuente: 0, entidad: 1, resultado: 2, producto: 3, actividad: 4, detalle: 5 } as Record<string, number>)[n] ?? 9;
  const sorted = [...rows].sort((a, b) => {
    const r = (a.resultado ?? "").localeCompare(b.resultado ?? "");
    if (r) return r;
    const p = (a.producto ?? "").localeCompare(b.producto ?? "");
    if (p) return p;
    const ac = (a.actividad ?? "").localeCompare(b.actividad ?? "");
    if (ac) return ac;
    return order(a.nivel) - order(b.nivel);
  });
  return sorted.map((r) => {
    const key = `${r.fuente}|${r.resultado ?? ""}|${r.producto ?? ""}|${r.actividad ?? ""}|${r.tipo_gasto_cat ?? ""}|${r.nivel}`;
    let parentKey: string | null = null;
    if (r.nivel === "detalle") parentKey = `${r.fuente}|${r.resultado ?? ""}|${r.producto ?? ""}|${r.actividad ?? ""}||actividad`;
    else if (r.nivel === "actividad") parentKey = `${r.fuente}|${r.resultado ?? ""}|${r.producto ?? ""}|||producto`;
    else if (r.nivel === "producto") parentKey = `${r.fuente}|${r.resultado ?? ""}||||resultado`;
    else if (r.nivel === "resultado") parentKey = `${r.fuente}|||||entidad`;
    else if (r.nivel === "entidad") parentKey = `${r.fuente}|||||total_fuente`;
    return { ...r, key, parentKey };
  });
}

function ConsolidadoTable({
  title, subtitle, rows, showSemaforo,
}: {
  title: string; subtitle?: string; rows: ConsolRow[]; showSemaforo: boolean;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const display = useMemo(() => buildDisplay(rows), [rows]);
  const visible = useMemo(() => display.filter((r) => {
    let p = r.parentKey;
    while (p) {
      if (open[p] === false) return false;
      const parent = display.find((x) => x.key === p);
      p = parent?.parentKey ?? null;
    }
    return true;
  }), [display, open]);
  const toggle = useCallback((k: string) => {
    setOpen((s) => ({ ...s, [k]: s[k] === false ? true : false }));
  }, []);

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="text-sm font-semibold">{title}</div>
        {subtitle && <div className="text-xs text-muted-foreground">{subtitle}</div>}
      </CardHeader>
      <CardContent>
        {display.length === 0 ? (
          <div className="text-sm text-muted-foreground p-4 text-center">Sin datos.</div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[280px]">Rubro</TableHead>
                  <TableHead className="text-right">Planificado</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.vigente)}>Vigente</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.ejecutado)}>Ejecutado</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.comprometido)}>Comprometido</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.saldo)}>Saldo</TableHead>
                  <TableHead className="text-right">% Ejec</TableHead>
                  {showSemaforo && <TableHead>Semáforo</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => {
                  const isOpen = open[r.key] !== false;
                  const canToggle = r.nivel !== "detalle";
                  return (
                    <TableRow key={r.key} className={cn(rowBgForLevel(r.nivel))}>
                      <TableCell className={cn("text-xs", indentForLevel(r.nivel))}>
                        <div className="flex items-center gap-1">
                          {canToggle ? (
                            <button onClick={() => toggle(r.key)} className="text-muted-foreground hover:text-foreground">
                              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                            </button>
                          ) : <span className="w-3.5 inline-block" />}
                          <span>{labelForRow(r)}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-xs">{fmtUSD(r.ppto_planificado_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.vigente)}>{fmtUSD(r.ppto_vigente_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.ejecutado)}>{fmtUSD(r.ejecutado_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.comprometido)}>{fmtUSD(r.comprometido_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.saldo)}>{fmtUSD(r.saldo_usd)}</TableCell>
                      <TableCell className="text-right text-xs">{fmtPct(r.pct_ejecucion)}</TableCell>
                      {showSemaforo && (
                        <TableCell>
                          <span className={cn("text-[10px] px-1.5 py-0.5 rounded border", semCls(r.semaforo))}>
                            {r.semaforo ?? "—"}
                          </span>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FlatConsolTable({
  title, subtitle, rows, nivel, showSemaforo,
}: {
  title: string; subtitle?: string; rows: ConsolRow[]; nivel: NivelSel; showSemaforo: boolean;
}) {
  const body = useMemo(() => rowsByLevel(rows, nivel), [rows, nivel]);
  const totals = useMemo(() => totalRows(rows), [rows]);
  const showCol = {
    resultado: nivel === "resultado" || nivel === "producto" || nivel === "actividad",
    producto:  nivel === "producto"  || nivel === "actividad",
    actividad: nivel === "actividad",
  };
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="text-sm font-semibold">{title}</div>
        {subtitle && <div className="text-xs text-muted-foreground">{subtitle}</div>}
      </CardHeader>
      <CardContent>
        {body.length === 0 && totals.length === 0 ? (
          <div className="text-sm text-muted-foreground p-4 text-center">Sin datos.</div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {showCol.resultado && <TableHead className="min-w-[220px]">Resultado</TableHead>}
                  {showCol.producto  && <TableHead className="min-w-[220px]">Producto</TableHead>}
                  {showCol.actividad && <TableHead className="min-w-[220px]">Actividad</TableHead>}
                  <TableHead className="text-right">Planificado</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.vigente)}>Vigente</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.ejecutado)}>Ejecutado</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.comprometido)}>Comprometido</TableHead>
                  <TableHead className={cn("text-right", colHeadCls.saldo)}>Saldo</TableHead>
                  <TableHead className="text-right">% Ejec</TableHead>
                  {showSemaforo && <TableHead>Semáforo</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {body.map((r, i) => (
                  <TableRow key={`${r.fuente}-${nivel}-${i}`}>
                    {showCol.resultado && <TableCell className="text-xs">{[r.resultado, r.resultado_desc].filter(Boolean).join(" · ") || "—"}</TableCell>}
                    {showCol.producto  && <TableCell className="text-xs">{[r.producto,  r.producto_desc ].filter(Boolean).join(" · ") || "—"}</TableCell>}
                    {showCol.actividad && <TableCell className="text-xs">{[r.actividad, r.actividad_desc].filter(Boolean).join(" · ") || "—"}</TableCell>}
                    <TableCell className="text-right text-xs">{fmtUSD(r.ppto_planificado_usd)}</TableCell>
                    <TableCell className={cn("text-right text-xs", colCellCls.vigente)}>{fmtUSD(r.ppto_vigente_usd)}</TableCell>
                    <TableCell className={cn("text-right text-xs", colCellCls.ejecutado)}>{fmtUSD(r.ejecutado_usd)}</TableCell>
                    <TableCell className={cn("text-right text-xs", colCellCls.comprometido)}>{fmtUSD(r.comprometido_usd)}</TableCell>
                    <TableCell className={cn("text-right text-xs", colCellCls.saldo)}>{fmtUSD(r.saldo_usd)}</TableCell>
                    <TableCell className="text-right text-xs">{fmtPct(r.pct_ejecucion)}</TableCell>
                    {showSemaforo && (
                      <TableCell>
                        <span className={cn("text-[10px] px-1.5 py-0.5 rounded border", semCls(r.semaforo))}>
                          {r.semaforo ?? "—"}
                        </span>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {totals.map((r, i) => {
                  const colCount = (showCol.resultado ? 1 : 0) + (showCol.producto ? 1 : 0) + (showCol.actividad ? 1 : 0);
                  return (
                    <TableRow key={`tot-${i}`} className="bg-slate-100 font-bold">
                      <TableCell colSpan={colCount} className="text-xs">TOTAL {r.fuente}</TableCell>
                      <TableCell className="text-right text-xs">{fmtUSD(r.ppto_planificado_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.vigente)}>{fmtUSD(r.ppto_vigente_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.ejecutado)}>{fmtUSD(r.ejecutado_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.comprometido)}>{fmtUSD(r.comprometido_usd)}</TableCell>
                      <TableCell className={cn("text-right text-xs", colCellCls.saldo)}>{fmtUSD(r.saldo_usd)}</TableCell>
                      <TableCell className="text-right text-xs">{fmtPct(r.pct_ejecucion)}</TableCell>
                      {showSemaforo && <TableCell />}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ───────────────────────── Sheet builders ─────────────────────────
const HEAD_CONSOL_SECO = ["Nivel","Fuente","Entidad","Resultado","Desc. Resultado","Producto","Desc. Producto","Actividad","Desc. Actividad","Tipo gasto","Planificado USD","Vigente USD","Ejecutado USD","Comprometido USD","Saldo USD","% Ejec","Semáforo"];
const HEAD_CONSOL_CP   = ["Nivel","Fuente","Entidad","Resultado","Desc. Resultado","Producto","Desc. Producto","Actividad","Desc. Actividad","Planificado USD","Vigente USD","Ejecutado USD","Comprometido USD","Saldo USD","% Ejec"];

function sheetConsolSeco(rows: ConsolRow[]): XLSX.WorkSheet {
  const data = buildDisplay(rows).map((r) => [
    r.nivel, r.fuente, r.entidad ?? "", r.resultado ?? "", r.resultado_desc ?? "",
    r.producto ?? "", r.producto_desc ?? "", r.actividad ?? "", r.actividad_desc ?? "",
    r.tipo_gasto_cat ?? "",
    Number(r.ppto_planificado_usd ?? 0), Number(r.ppto_vigente_usd ?? 0),
    Number(r.ejecutado_usd ?? 0), Number(r.comprometido_usd ?? 0),
    Number(r.saldo_usd ?? 0), r.pct_ejecucion ?? null, r.semaforo ?? "",
  ]);
  return XLSX.utils.aoa_to_sheet([HEAD_CONSOL_SECO, ...data]);
}
function sheetConsolCp(rows: ConsolRow[]): XLSX.WorkSheet {
  const data = buildDisplay(rows).map((r) => [
    r.nivel, r.fuente, r.entidad ?? "", r.resultado ?? "", r.resultado_desc ?? "",
    r.producto ?? "", r.producto_desc ?? "", r.actividad ?? "", r.actividad_desc ?? "",
    Number(r.ppto_planificado_usd ?? 0), Number(r.ppto_vigente_usd ?? 0),
    Number(r.ejecutado_usd ?? 0), Number(r.comprometido_usd ?? 0),
    Number(r.saldo_usd ?? 0), r.pct_ejecucion ?? null,
  ]);
  return XLSX.utils.aoa_to_sheet([HEAD_CONSOL_CP, ...data]);
}

type NivelSel = "resultado" | "producto" | "actividad";
const HEAD_LEVEL_SECO = ["Resultado","Desc. Resultado","Producto","Desc. Producto","Actividad","Desc. Actividad","Planificado USD","Vigente USD","Ejecutado USD","Comprometido USD","Saldo USD","% Ejec","Semáforo"];
const HEAD_LEVEL_CP   = ["Resultado","Desc. Resultado","Producto","Desc. Producto","Actividad","Desc. Actividad","Planificado USD","Vigente USD","Ejecutado USD","Comprometido USD","Saldo USD","% Ejec"];

function rowsByLevel(rows: ConsolRow[], nivel: NivelSel): ConsolRow[] {
  return rows.filter((r) => r.nivel === nivel).sort((a, b) => {
    const r1 = (a.resultado ?? "").localeCompare(b.resultado ?? ""); if (r1) return r1;
    const p1 = (a.producto ?? "").localeCompare(b.producto ?? "");   if (p1) return p1;
    return (a.actividad ?? "").localeCompare(b.actividad ?? "");
  });
}
function totalRows(rows: ConsolRow[]): ConsolRow[] {
  return rows.filter((r) => r.nivel === "total_fuente");
}
function sheetLevel(rows: ConsolRow[], nivel: NivelSel, withSemaforo: boolean): XLSX.WorkSheet {
  const head = withSemaforo ? HEAD_LEVEL_SECO : HEAD_LEVEL_CP;
  const body = [...rowsByLevel(rows, nivel), ...totalRows(rows)].map((r) => {
    const base = [
      r.nivel === "total_fuente" ? `TOTAL ${r.fuente}` : (r.resultado ?? ""),
      r.nivel === "total_fuente" ? "" : (r.resultado_desc ?? ""),
      r.producto ?? "", r.producto_desc ?? "",
      r.actividad ?? "", r.actividad_desc ?? "",
      Number(r.ppto_planificado_usd ?? 0), Number(r.ppto_vigente_usd ?? 0),
      Number(r.ejecutado_usd ?? 0), Number(r.comprometido_usd ?? 0),
      Number(r.saldo_usd ?? 0), r.pct_ejecucion ?? null,
    ];
    return withSemaforo ? [...base, r.semaforo ?? ""] : base;
  });
  return XLSX.utils.aoa_to_sheet([head, ...body]);
}
function appendLevelSheets(wb: XLSX.WorkBook, rows: ConsolRow[], withSemaforo: boolean) {
  XLSX.utils.book_append_sheet(wb, sheetLevel(rows, "resultado", withSemaforo), "Resultado");
  XLSX.utils.book_append_sheet(wb, sheetLevel(rows, "producto",  withSemaforo), "Producto");
  XLSX.utils.book_append_sheet(wb, sheetLevel(rows, "actividad", withSemaforo), "Actividad");
}
function sheetContrapSocio(rows: ContrapRow[]): XLSX.WorkSheet {
  const head = ["Fuente","Socio","Meta USD","Avance USD","Comprometido USD","Saldo USD"];
  const data = rows.map((r) => [r.fuente, r.socio ?? "", Number(r.vigente_usd ?? 0), Number(r.ejecutado_usd ?? 0), Number(r.comprometido_usd ?? 0), Number(r.saldo_usd ?? 0)]);
  return XLSX.utils.aoa_to_sheet([head, ...data]);
}
// Exportada para la descarga directa del tablero de Dirección (lib/dg-descargas).
// eslint-disable-next-line react-refresh/only-export-components
export function sheetDetSeco(rows: SecoDetRow[]): XLSX.WorkSheet {
  const head = ["N° Remesa","Período","Socio","Fecha","Clase doc","N° doc","RUC","Proveedor","Concepto","Resultado","Actividad","Desc. actividad","Tipo gasto","Moneda","Gasto neto S/","IGV S/","Total doc S/","Importe aplicado S/","TC remesa","TC pago","Valor cara USD","Dif. cambiario USD","Gasto neto USD","IGV USD info","URL Drive"];
  const data = rows.map((r: any) => [
    r.num_remesa ?? "", r.periodo ?? "", r.socio ?? "", r.fecha ?? "", r.clase_doc ?? "", r.num_doc ?? "",
    r.ruc ?? "", r.proveedor ?? "", r.concepto ?? "", r.resultado ?? "", r.actividad ?? "", r.actividad_desc ?? "",
    r.tipo_gasto ?? "", r.moneda ?? "", Number(r.gasto_neto_soles ?? 0), Number(r.igv_soles ?? 0),
    Number(r.total_documento_soles ?? 0), Number(r.importe_soles_aplicado ?? 0),
    Number(r.tc_remesa ?? 0), Number(r.tc_pago ?? 0), Number(r.valor_cara_usd ?? 0),
    Number(r.diferencial_cambiario_usd ?? 0), Number(r.gasto_neto_usd ?? 0),
    Number(r.igv_usd_informativo ?? 0), r.url_documento ?? "",
  ]);
  return XLSX.utils.aoa_to_sheet([head, ...data]);
}
// Exportada para la descarga directa del tablero de Dirección (lib/dg-descargas).
// eslint-disable-next-line react-refresh/only-export-components
export function sheetDetCm(rows: CmDetRow[]): XLSX.WorkSheet {
  const head = ["Socio","Período","Fecha","Clase doc","N° doc","RUC","Proveedor","Glosa","Resultado","Actividad","Desc. actividad","Tipo gasto","Moneda","Gasto neto S/","IGV S/","Total doc S/","TC","Gasto USD","URL Drive","Registro"];
  const data = [...rows].sort((a, b) => (a.socio ?? "").localeCompare(b.socio ?? "")).map((r: any) => [
    r.socio ?? "", r.periodo ?? "", r.fecha ?? "", r.clase_doc ?? "", r.num_doc ?? "",
    r.ruc ?? "", r.proveedor ?? "", r.glosa ?? "", r.resultado ?? "", r.actividad ?? "",
    r.actividad_desc ?? "", r.tipo_gasto ?? "", r.moneda ?? "",
    Number(r.gasto_neto_soles ?? 0), Number(r.igv_soles ?? 0), Number(r.total_documento_soles ?? 0),
    Number(r.tipo_cambio ?? 0), Number(r.gasto_usd ?? 0), r.url_documento ?? "",
    // FE-B8: CM sin TC = registro anterior al cambio del 8-nov-2026.
    Number(r.tipo_cambio ?? 0) > 0 ? "" : LEYENDA_PREVIO_CAMBIO,
  ]);
  return XLSX.utils.aoa_to_sheet([head, ...data]);
}
// Exportada: la reutiliza el botón "Descargar detalle financiero (Excel)" de
// Mec A y Mec B con el filtro CNM. Soles y TC vacíos cuando son nulos (el CNM
// se registra en USD, sin remesa); Cantidad y Gasto USD se mantienen.
// El aviso de react-refresh solo afecta el hot reload en desarrollo; se exporta
// desde aquí para no mover ni duplicar la función.
// eslint-disable-next-line react-refresh/only-export-components
// `itemPorId` (opcional, financiero trimestral): agrega la columna "Ítem" al
// inicio con el N° de la pantalla y ordena por ítem. Sin él (Reportes), igual
// que antes: por socio y sin columna Ítem.
export function sheetDetCnm(rows: CnmDetRow[], itemPorId?: Map<string, number | null>): XLSX.WorkSheet {
  const head = ["Socio","Período","Fecha inicio","Fecha fin","Cargo","Nombre de la persona","Descripción","Resultado","Actividad","Desc. actividad","Tipo gasto","Unidad","Costo unitario S/","Cantidad","Tipo de cambio","Gasto neto S/","N° remesa","TC remesa","Gasto USD","Registro"];
  const item = (r: any): number | null => itemPorId?.get(String(r.id)) ?? null;
  const ordenadas = itemPorId
    ? [...rows].sort((a, b) => {
        const x = item(a) ?? Infinity, y = item(b) ?? Infinity;
        return x === y ? 0 : x - y;
      })
    : [...rows].sort((a, b) => (a.socio ?? "").localeCompare(b.socio ?? ""));
  const data = ordenadas.map((r: any) => [
    ...(itemPorId ? [item(r) ?? ""] : []),
    r.socio ?? "", r.periodo ?? "", r.fecha_inicio ?? "", r.fecha_fin ?? "",
    r.cargo ?? "", r.nombre_persona ?? "", r.descripcion ?? "", r.resultado ?? "", r.actividad ?? "",
    r.actividad_desc ?? "", r.tipo_gasto ?? "", r.unidad_medida ?? "",
    r.costo_unitario_soles != null ? Number(r.costo_unitario_soles) : "", Number(r.cantidad ?? 0),
    r._tc != null ? Number(r._tc) : "",
    r.gasto_neto_soles != null ? Number(r.gasto_neto_soles) : "", r.num_remesa ?? "",
    r.tc_remesa != null ? Number(r.tc_remesa) : "", Number(r.gasto_usd ?? 0),
    esPrevioAlCambio(r.costo_unitario_soles, r._tc) ? LEYENDA_PREVIO_CAMBIO : "",
  ]);
  return XLSX.utils.aoa_to_sheet([itemPorId ? ["Ítem", ...head] : head, ...data]);
}

// ───────────────────────── Main component ─────────────────────────
export function TrimestralReporteFinanciero({
  entidadId, entidadNombre, periodo,
}: { entidadId: string; entidadNombre?: string | null; periodo: string }) {
  const [fuente, setFuente] = useState<FiltroFuente>("TODAS");
  const [nivel, setNivel] = useState<NivelSel>("producto");

  // Candado de contratos
  const { data: contratosCount = 0 } = useQuery({
    queryKey: ["rf-contratos-count", entidadId],
    queryFn: async () => {
      const { count, error } = await supabase.from("contrato")
        .select("id", { count: "exact", head: true })
        .eq("entidad_id", entidadId);
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Consolidado SECO (v_avance_consolidado_91, fuente SECO)
  const { data: consolSeco = [] } = useQuery<ConsolRow[]>({
    queryKey: ["rf-consol-seco", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_avance_consolidado_91" as never)
        .select("*").eq("entidad_id", entidadId);
      if (error) throw error;
      return ((data ?? []) as unknown as any[])
        .filter((r) => r.fuente === "SECO")
        .map((r) => ({
          fuente: r.fuente, entidad_id: r.entidad_id, entidad: r.entidad,
          resultado: r.resultado, resultado_desc: r.resultado_desc,
          producto: r.producto, producto_desc: r.producto_desc,
          actividad: r.actividad, actividad_desc: r.actividad_desc,
          tipo_gasto_cat: r.tipo_gasto_cat, nivel: r.nivel,
          ppto_planificado_usd: r.ppto_planificado_usd, ppto_vigente_usd: r.ppto_vigente_usd,
          ejecutado_usd: r.ejecutado_usd, comprometido_usd: r.comprometido_usd,
          saldo_usd: r.saldo_disponible_usd, pct_ejecucion: r.pct_ejecucion,
          semaforo: r.semaforo,
        })) as ConsolRow[];
    },
  });

  // Consolidado Contrapartida (v_consolidado_contrapartida; CM + CNM)
  const { data: consolContrap = [] } = useQuery<ConsolRow[]>({
    queryKey: ["rf-consol-contrap", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_consolidado_contrapartida" as never)
        .select("*").eq("entidad_id", entidadId);
      if (error) throw error;
      return ((data ?? []) as unknown as any[]).map((r) => ({
        fuente: r.fuente, entidad_id: r.entidad_id, entidad: r.entidad,
        resultado: r.resultado, resultado_desc: r.resultado_desc,
        producto: r.producto, producto_desc: r.producto_desc,
        actividad: r.actividad, actividad_desc: r.actividad_desc,
        tipo_gasto_cat: null, nivel: r.nivel,
        ppto_planificado_usd: r.ppto_planificado_usd, ppto_vigente_usd: r.ppto_vigente_usd,
        ejecutado_usd: r.ejecutado_usd, comprometido_usd: r.comprometido_usd,
        saldo_usd: r.saldo_usd, pct_ejecucion: r.pct_ejecucion, semaforo: null,
      })) as ConsolRow[];
    },
  });

  // Resumen contrapartida por socio
  const { data: contrap = [] } = useQuery<ContrapRow[]>({
    queryKey: ["rf-contrap", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_resumen_contrapartida" as never)
        .select("*").eq("entidad_id", entidadId);
      if (error) {
        const { data: d2 } = await supabase.from("v_resumen_contrapartida" as never).select("*");
        return (d2 ?? []) as unknown as ContrapRow[];
      }
      return (data ?? []) as unknown as ContrapRow[];
    },
  });

  // Detalles del trimestre
  const { data: detSeco = [] } = useQuery<SecoDetRow[]>({
    queryKey: ["rf-det-seco", entidadId, periodo],
    queryFn: async () => {
      // Filtra también por entidad: un perfil que ve varias entidades (Dirección,
      // MEL, revisores) recibía en el Excel los comprobantes de todas.
      const { data, error } = await supabase.from("v_descarga_comprobantes" as never)
        .select("*").eq("entidad_id", entidadId).eq("periodo", periodo);
      if (error) throw error;
      return (data ?? []) as unknown as SecoDetRow[];
    },
  });
  const { data: detCm = [] } = useQuery<CmDetRow[]>({
    queryKey: ["rf-det-cm", entidadId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_descarga_comprobantes_cm" as never)
        .select("*").eq("entidad_id", entidadId).eq("periodo", periodo);
      if (error) throw error;
      return (data ?? []) as unknown as CmDetRow[];
    },
  });
  const { data: detCnm = [] } = useQuery<CnmDetRow[]>({
    queryKey: ["rf-det-cnm", entidadId, periodo],
    queryFn: async () => {
      const { data, error } = await supabase.from("v_descarga_cnm" as never)
        .select("*").eq("entidad_id", entidadId).eq("periodo", periodo);
      if (error) throw error;
      const filas = (data ?? []) as unknown as (CnmDetRow & { id?: string; _tc?: number | null })[];
      // FE-B8: TC digitado de cada valorización (de la tabla, por id).
      try {
        const tcs = await fetchCnmSolesTc(filas.map((r) => String(r.id)));
        for (const r of filas) r._tc = tcs.get(String(r.id))?.tc ?? null;
      } catch {
        /* sin TC digitado: la columna queda vacía */
      }
      return filas;
    },
  });

  const consolCm  = useMemo(() => consolContrap.filter((r) => r.fuente === "CM"),  [consolContrap]);
  const consolCnm = useMemo(() => consolContrap.filter((r) => r.fuente === "CNM"), [consolContrap]);
  const contrapVisible = contrap.filter((r) =>
    (fuente === "TODAS" && (r.fuente === "CM" || r.fuente === "CNM")) ||
    (fuente === "CM" && r.fuente === "CM") ||
    (fuente === "CNM" && r.fuente === "CNM"),
  );

  const mostrarSeco = fuente === "TODAS" || fuente === "SECO";
  const mostrarCm   = fuente === "TODAS" || fuente === "CM";
  const mostrarCnm  = fuente === "TODAS" || fuente === "CNM";

  // ── Descargas ──────────────────────────────────────────────────────────
  const stem = `${(entidadNombre ?? "entidad").replace(/[^a-zA-Z0-9_-]+/g, "_")}_${periodo}`;

  function descargarSeco() {
    try {
      const wb = XLSX.utils.book_new();
      appendLevelSheets(wb, consolSeco, true);
      XLSX.utils.book_append_sheet(wb, sheetDetSeco(detSeco), "Detalle");
      XLSX.utils.book_append_sheet(wb, sheetConsolSeco(consolSeco), "Consolidado General");
      XLSX.writeFile(demoWb(wb), `Consolidado_Donante_${stem}.xlsx`);
      toast.success("Excel SECO generado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Error"); }
  }
  function descargarCm() {
    try {
      const wb = XLSX.utils.book_new();
      appendLevelSheets(wb, consolCm, false);
      XLSX.utils.book_append_sheet(wb, sheetDetCm(detCm), "Detalle");
      XLSX.utils.book_append_sheet(wb, sheetConsolCp(consolCm), "Consolidado General");
      XLSX.writeFile(demoWb(wb), `Contrapartida_Monetaria_${stem}.xlsx`);
      toast.success("Excel CM generado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Error"); }
  }
  function descargarCnm() {
    try {
      const wb = XLSX.utils.book_new();
      appendLevelSheets(wb, consolCnm, false);
      XLSX.utils.book_append_sheet(wb, sheetDetCnm(detCnm), "Detalle");
      XLSX.utils.book_append_sheet(wb, sheetConsolCp(consolCnm), "Consolidado General");
      XLSX.writeFile(demoWb(wb), `Contrapartida_No_Monetaria_${stem}.xlsx`);
      toast.success("Excel CNM generado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Error"); }
  }
  function descargarContrapAll() {
    try {
      const wb = XLSX.utils.book_new();
      appendLevelSheets(wb, consolContrap, false);
      XLSX.utils.book_append_sheet(wb, sheetContrapSocio(contrap.filter((r) => r.fuente === "CM" || r.fuente === "CNM")), "Resumen por socio");
      XLSX.utils.book_append_sheet(wb, sheetConsolCp(consolContrap), "Consolidado General");
      XLSX.writeFile(demoWb(wb), `Consolidado_Contrapartida_${stem}.xlsx`);
      toast.success("Excel Contrapartida generado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Error"); }
  }

  // ── Candado ────────────────────────────────────────────────────────────
  if (contratosCount === 0) {
    return (
      <Card>
        <CardContent className="p-8 flex flex-col items-center gap-3 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <div className="font-semibold">Consolidados para Aprobación bloqueados</div>
          <div className="text-sm text-muted-foreground max-w-md">
            Aún no hay contratos registrados para esta entidad. Registra los contratos del trimestre
            antes de generar los consolidados financieros.
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cabecera */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Consolidados para Aprobación</h2>
          <p className="text-xs text-muted-foreground max-w-2xl">
            El <strong>detalle de comprobantes</strong> corresponde al trimestre seleccionado.
            El <strong>consolidado de avance</strong> es acumulado a la fecha (vida de convenio).
            Son dos cortes temporales distintos en la misma pantalla.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Fuente:</span>
          <Select value={fuente} onValueChange={(v) => setFuente(v as FiltroFuente)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="TODAS">Todas</SelectItem>
              <SelectItem value="SECO">SECO</SelectItem>
              <SelectItem value="CM">Contrapartida Monetaria</SelectItem>
              <SelectItem value="CNM">Contrapartida No Monetaria</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground ml-2">Ver por:</span>
          <Select value={nivel} onValueChange={(v) => setNivel(v as NivelSel)}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="resultado">Resultado</SelectItem>
              <SelectItem value="producto">Producto</SelectItem>
              <SelectItem value="actividad">Actividad</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Botones de descarga: 4 archivos separados */}
      <Card>
        <CardContent className="p-4 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={descargarSeco}>
            <Download className="h-4 w-4 mr-1.5" /> Consolidado SECO
          </Button>
          <Button size="sm" variant="outline" onClick={descargarCm}>
            <Download className="h-4 w-4 mr-1.5" /> Contrapartida Monetaria
          </Button>
          <Button size="sm" variant="outline" onClick={descargarCnm}>
            <Download className="h-4 w-4 mr-1.5" /> Contrapartida No Monetaria
          </Button>
          <Button size="sm" onClick={descargarContrapAll}>
            <Download className="h-4 w-4 mr-1.5" /> Consolidado Contrapartida
          </Button>
        </CardContent>
      </Card>

      {/* Tabla 1 — Consolidados acumulados por fuente */}
      {mostrarSeco && (
        <FlatConsolTable
          title="Consolidado SECO · acumulado vida de convenio"
          subtitle="Cofinanciamiento SECO. Saldo real: ejecutado declarado + comprometido por contratos. Ref. interna: Anexo 9.1."
          rows={consolSeco}
          nivel={nivel}
          showSemaforo
        />
      )}
      {mostrarCm && (
        <FlatConsolTable
          title="Consolidado Contrapartida Monetaria · acumulado vida de convenio"
          subtitle="CM por socio. Ejecutado tomado del detalle de comprobantes CM."
          rows={consolCm}
          nivel={nivel}
          showSemaforo={false}
        />
      )}
      {mostrarCnm && (
        <FlatConsolTable
          title="Consolidado Contrapartida No Monetaria · acumulado vida de convenio"
          subtitle="CNM por socio. Ejecutado tomado de valorizaciones CNM."
          rows={consolCnm}
          nivel={nivel}
          showSemaforo={false}
        />
      )}

      {/* Tabla 1b — Contrapartida por socio */}
      {(mostrarCm || mostrarCnm) && (
        <Card>
          <CardHeader className="pb-2">
            <div className="text-sm font-semibold">Contrapartida por socio · acumulado vida de convenio</div>
            <div className="text-xs text-muted-foreground">
              CM/CNM tienen su propia meta, avance y saldo por socio. No mueven el avance SECO.
            </div>
          </CardHeader>
          <CardContent>
            {contrapVisible.length === 0 ? (
              <div className="text-sm text-muted-foreground p-4 text-center">Sin contrapartida para la fuente seleccionada.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fuente</TableHead>
                    <TableHead>Socio</TableHead>
                    <TableHead className="text-right">Meta</TableHead>
                    <TableHead className="text-right">Avance</TableHead>
                    <TableHead className="text-right">Comprometido</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contrapVisible.map((r, i) => (
                    <TableRow key={`${r.fuente}-${r.socio}-${i}`}>
                      <TableCell className="text-xs">{r.fuente}</TableCell>
                      <TableCell className="text-xs">{r.socio ?? "—"}</TableCell>
                      <TableCell className="text-right text-xs">{fmtUSD(r.vigente_usd)}</TableCell>
                      <TableCell className="text-right text-xs">{fmtUSD(r.ejecutado_usd)}</TableCell>
                      <TableCell className="text-right text-xs">{fmtUSD(r.comprometido_usd)}</TableCell>
                      <TableCell className="text-right text-xs">{fmtUSD(r.saldo_usd)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tabla 2 — Detalles del trimestre */}
      {mostrarSeco && (
        <Card>
          <CardHeader className="pb-2">
            <div className="text-sm font-semibold">Detalle SECO · {periodo}</div>
            <div className="text-xs text-muted-foreground">{detSeco.length} comprobante(s) · Ref. interna: Anexo 9.3</div>
          </CardHeader>
          <CardContent>
            {detSeco.length === 0 ? (
              <div className="text-sm text-muted-foreground p-4 text-center">Sin comprobantes SECO del trimestre.</div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Remesa</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Doc</TableHead>
                      <TableHead>Proveedor</TableHead>
                      <TableHead>Concepto</TableHead>
                      <TableHead>Actividad / Tipo gasto</TableHead>
                      <TableHead className="text-right">S/</TableHead>
                      <TableHead className="text-right">USD</TableHead>
                      <TableHead>Drive</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detSeco.map((r: any, i) => (
                      <TableRow key={`${r.imputacion_id ?? r.comprobante_id ?? i}`}>
                        <TableCell className="text-xs">{r.num_remesa ?? "—"}</TableCell>
                        <TableCell className="text-xs whitespace-nowrap">{formatFechaCorta(r.fecha)}</TableCell>
                        <TableCell className="text-xs">{r.clase_doc ?? ""} {r.num_doc ?? ""}</TableCell>
                        <TableCell className="text-xs">{r.proveedor ?? "—"}</TableCell>
                        <TableCell className="text-xs">{r.concepto ?? "—"}</TableCell>
                        <TableCell className="text-xs">{(r.actividad ?? "—")}{r.tipo_gasto ? ` · ${r.tipo_gasto}` : ""}</TableCell>
                        <TableCell className="text-right text-xs">{fmtPEN(r.gasto_neto_soles)}</TableCell>
                        <TableCell className="text-right text-xs">{fmtUSD(r.gasto_neto_usd)}</TableCell>
                        <TableCell className="text-xs">
                          {r.url_documento ? (
                            <a href={r.url_documento} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline inline-flex items-center gap-1">
                              <ExternalLink className="h-3 w-3" /> abrir
                            </a>
                          ) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {mostrarCm && (
        <Card>
          <CardHeader className="pb-2">
            <div className="text-sm font-semibold">Detalle Contrapartida Monetaria · {periodo}</div>
            <div className="text-xs text-muted-foreground">{detCm.length} comprobante(s) · Ref. interna: Anexo 9.7.2</div>
          </CardHeader>
          <CardContent>
            {detCm.length === 0 ? (
              <div className="text-sm text-muted-foreground p-4 text-center">Sin comprobantes CM del trimestre.</div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Socio</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Doc</TableHead>
                      <TableHead>Proveedor</TableHead>
                      <TableHead>Glosa</TableHead>
                      <TableHead>Actividad / Tipo gasto</TableHead>
                      <TableHead className="text-right">S/</TableHead>
                      <TableHead className="text-right">USD</TableHead>
                      <TableHead>Drive</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...detCm].sort((a,b) => (a.socio??"").localeCompare(b.socio??"")).map((r: any, i) => (
                      <TableRow key={`cm-${r.comprobante_id ?? i}`}>
                        <TableCell className="text-xs font-medium">{r.socio ?? "—"}</TableCell>
                        <TableCell className="text-xs whitespace-nowrap">{formatFechaCorta(r.fecha)}</TableCell>
                        <TableCell className="text-xs">{r.clase_doc ?? ""} {r.num_doc ?? ""}</TableCell>
                        <TableCell className="text-xs">{r.proveedor ?? "—"}</TableCell>
                        <TableCell className="text-xs">{r.glosa ?? "—"}</TableCell>
                        <TableCell className="text-xs">{(r.actividad ?? "—")}{r.tipo_gasto ? ` · ${r.tipo_gasto}` : ""}</TableCell>
                        <TableCell className="text-right text-xs">{fmtPEN(r.gasto_neto_soles)}</TableCell>
                        <TableCell className="text-right text-xs">{fmtUSD(r.gasto_usd)}</TableCell>
                        <TableCell className="text-xs">
                          {r.url_documento ? (
                            <a href={r.url_documento} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline inline-flex items-center gap-1">
                              <ExternalLink className="h-3 w-3" /> abrir
                            </a>
                          ) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {mostrarCnm && (
        <Card>
          <CardHeader className="pb-2">
            <div className="text-sm font-semibold">Detalle Contrapartida No Monetaria · {periodo}</div>
            <div className="text-xs text-muted-foreground">{detCnm.length} valorización(es) · Ref. interna: Anexo 9.8.2</div>
          </CardHeader>
          <CardContent>
            {detCnm.length === 0 ? (
              <div className="text-sm text-muted-foreground p-4 text-center">Sin valorizaciones CNM del trimestre.</div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Socio</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Cargo</TableHead>
                      <TableHead>Descripción</TableHead>
                      <TableHead>Actividad / Tipo gasto</TableHead>
                      <TableHead>Unidad</TableHead>
                      <TableHead className="text-right">Costo unit S/</TableHead>
                      <TableHead className="text-right">Cantidad</TableHead>
                      <TableHead className="text-right">S/</TableHead>
                      <TableHead className="text-right">USD</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...detCnm].sort((a,b) => (a.socio??"").localeCompare(b.socio??"")).map((r: any, i) => (
                      <TableRow key={`cnm-${r.id ?? i}`}>
                        <TableCell className="text-xs font-medium">{r.socio ?? "—"}</TableCell>
                        <TableCell className="text-xs whitespace-nowrap">{formatRangoFechaCorta(r.fecha_inicio, r.fecha_fin)}</TableCell>
                        <TableCell className="text-xs">{r.cargo ?? "—"}</TableCell>
                        <TableCell className="text-xs">{r.descripcion ?? "—"}</TableCell>
                        <TableCell className="text-xs">{(r.actividad ?? "—")}{r.tipo_gasto ? ` · ${r.tipo_gasto}` : ""}</TableCell>
                        <TableCell className="text-xs">{r.unidad_medida ?? "—"}</TableCell>
                        <TableCell className="text-right text-xs">{fmtPEN(r.costo_unitario_soles)}</TableCell>
                        <TableCell className="text-right text-xs">{r.cantidad ?? "—"}</TableCell>
                        <TableCell className="text-right text-xs">{fmtPEN(r.gasto_neto_soles)}</TableCell>
                        <TableCell className="text-right text-xs">{fmtUSD(r.gasto_usd)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}