import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { Download, FileSpreadsheet, ShieldCheck, Globe2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { parseMeta, metaProgramadaLabel } from "./use-avance-programa";
import { demoWb } from "@/lib/demo-renombrar";

type TipoPeriodo = "trimestral" | "semestral" | "anual";

type CatRow = {
  codigo: string;
  nivel: "impacto" | "resultado" | "producto";
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  meta_numerica: number | null;
  vinculo_seco: string | null;
  frecuencia_tipo: TipoPeriodo;
};
type ConsolRow = {
  indicador_codigo: string;
  valor_consolidado: number | null;
  analisis_cualitativo: string | null;
  validado_mel: boolean;
  visible_seco: boolean;
  fecha_validacion: string | null;
};
type ExtRow = {
  indicador_codigo: string;
  anio: number;
  valor: number | null;
  fuente_externa: string | null;
  descripcion_cualitativa: string | null;
  region: string | null;
  updated_at: string;
};

function tipoLabel(t: TipoPeriodo) {
  return t === "trimestral" ? "Trimestral" : t === "semestral" ? "Semestral" : "Anual";
}
function periodoLabel(t: TipoPeriodo, n: number | null) {
  if (t === "anual") return "Anual";
  return t === "trimestral" ? `T${n}` : `S${n}`;
}

export function DonanteReporte() {
  const now = new Date();
  const [tipo, setTipo] = useState<TipoPeriodo>("semestral");
  const [anio, setAnio] = useState<number>(now.getFullYear());
  const periodOptions = tipo === "trimestral" ? [1, 2, 3, 4] : tipo === "semestral" ? [1, 2] : [1];
  const [numero, setNumero] = useState<number>(1);
  const numeroForDb = tipo === "anual" ? null : numero;

  const catQ = useQuery({
    queryKey: ["donante-cat", tipo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo,nivel,denominacion,unidad_medida,meta_programa,meta_numerica,vinculo_seco,frecuencia_tipo,ficha_activa")
        .eq("frecuencia_tipo", tipo)
        .eq("ficha_activa", true);
      if (error) throw error;
      return ((data ?? []) as CatRow[]).sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
  });

  const consolQ = useQuery({
    queryKey: ["donante-consol", tipo, anio, numeroForDb],
    queryFn: async () => {
      let q = supabase
        .from("consolidado_mel")
        .select("indicador_codigo,valor_consolidado,analisis_cualitativo,validado_mel,visible_seco,fecha_validacion")
        .eq("tipo_periodo", tipo)
        .eq("anio", anio)
        .eq("visible_seco", true);
      q = numeroForDb === null ? q.is("numero_periodo", null) : q.eq("numero_periodo", numeroForDb);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as ConsolRow[];
    },
  });

  const extQ = useQuery({
    queryKey: ["donante-ext", anio],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicador_externo_mel")
        .select("indicador_codigo,anio,valor,fuente_externa,descripcion_cualitativa,region,updated_at")
        .eq("anio", anio);
      if (error) throw error;
      return (data ?? []) as ExtRow[];
    },
  });

  const catByCode = useMemo(() => {
    const m = new Map<string, CatRow>();
    for (const c of catQ.data ?? []) m.set(c.codigo, c);
    return m;
  }, [catQ.data]);

  const consolRows = useMemo(() => {
    return (consolQ.data ?? [])
      .map((c) => {
        const cat = catByCode.get(c.indicador_codigo);
        if (!cat) return null;
        const metaNum = parseMeta(cat.meta_numerica);
        const valor = c.valor_consolidado != null ? Number(c.valor_consolidado) : null;
        const pct = valor != null && metaNum != null ? (valor / metaNum) * 100 : null;
        return { cat, c, metaNum, valor, pct };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.cat.codigo.localeCompare(b.cat.codigo));
  }, [consolQ.data, catByCode]);

  // Externos visible only on Anual (their natural reporting cadence)
  const showExternos = tipo === "anual";
  const extRows = useMemo(() => {
    if (!showExternos) return [];
    // Index by code keeping latest per (code,region)
    return (extQ.data ?? [])
      .slice()
      .sort((a, b) => a.indicador_codigo.localeCompare(b.indicador_codigo))
      .map((e) => ({ e, cat: catByCode.get(e.indicador_codigo) ?? null }));
  }, [extQ.data, catByCode, showExternos]);

  const loading = catQ.isLoading || consolQ.isLoading || (showExternos && extQ.isLoading);
  const error = catQ.error || consolQ.error || extQ.error;

  const exportXlsx = () => {
    const wb = XLSX.utils.book_new();

    const consolSheet = consolRows.map((r) => ({
      "Código": r.cat.codigo,
      "Nivel": r.cat.nivel,
      "Denominación": r.cat.denominacion,
      "Vínculo SECO": r.cat.vinculo_seco ?? "",
      "Meta programa": r.cat.meta_programa ?? "",
      "Valor consolidado": r.valor ?? "",
      "% Avance": r.pct != null ? r.pct / 100 : "",
      "Unidad": r.cat.unidad_medida ?? "",
      "Análisis MEL": r.c.analisis_cualitativo ?? "",
      "Validado MEL": r.c.validado_mel ? "Sí" : "No",
      "Fecha validación": r.c.fecha_validacion ? r.c.fecha_validacion.slice(0, 10) : "",
    }));
    if (consolSheet.length === 0) {
      consolSheet.push({
        "Código": "(Sin indicadores marcados visible_seco para este período)",
      } as unknown as (typeof consolSheet)[number]);
    }
    const ws1 = XLSX.utils.json_to_sheet(consolSheet);
    // % column index = 6
    const range1 = XLSX.utils.decode_range(ws1["!ref"]!);
    for (let R = 1; R <= range1.e.r; ++R) {
      const addr = XLSX.utils.encode_cell({ r: R, c: 6 });
      if (ws1[addr] && typeof ws1[addr].v === "number") ws1[addr].z = "0.0%";
    }
    XLSX.utils.book_append_sheet(wb, ws1, "Consolidado");

    if (showExternos && extRows.length > 0) {
      const extSheet = extRows.map((r) => ({
        "Código": r.e.indicador_codigo,
        "Denominación": r.cat?.denominacion ?? "",
        "Vínculo SECO": r.cat?.vinculo_seco ?? "",
        "Año": r.e.anio,
        "Valor": r.e.valor ?? "",
        "Unidad": r.cat?.unidad_medida ?? "",
        "Región": r.e.region ?? "Nacional",
        "Fuente externa": r.e.fuente_externa ?? "",
        "Descripción": r.e.descripcion_cualitativa ?? "",
        "Actualizado": r.e.updated_at.slice(0, 10),
      }));
      const ws2 = XLSX.utils.json_to_sheet(extSheet);
      XLSX.utils.book_append_sheet(wb, ws2, "Externos (MEL)");
    }

    const fname = `Reporte_donante_${tipoLabel(tipo)}_${periodoLabel(tipo, numero)}_${anio}.xlsx`;
    XLSX.writeFile(demoWb(wb), fname);
  };

  const validatedCount = consolRows.filter((r) => r.c.validado_mel).length;
  const avgPct = (() => {
    const vals = consolRows.map((r) => r.pct).filter((v): v is number => v != null);
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  })();

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Período del reporte</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Tipo</label>
            <Select value={tipo} onValueChange={(v) => { setTipo(v as TipoPeriodo); setNumero(1); }}>
              <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="trimestral">Trimestral</SelectItem>
                <SelectItem value="semestral">Semestral</SelectItem>
                <SelectItem value="anual">Anual</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Año</label>
            <Select value={String(anio)} onValueChange={(v) => setAnio(Number(v))}>
              <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {tipo !== "anual" && (
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Período</label>
              <Select value={String(numero)} onValueChange={(v) => setNumero(Number(v))}>
                <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {periodOptions.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {tipo === "trimestral" ? `T${n}` : `S${n}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="ml-auto">
            <Button onClick={exportXlsx} disabled={loading || !!error}>
              <Download className="h-4 w-4 mr-1" /> Exportar Excel
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>Error al cargar datos: {String((error as Error).message)}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="text-sm text-muted-foreground">Cargando datos del período…</div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="rounded-lg border bg-card px-3 py-2 text-sm">
              <span className="font-medium">{consolRows.length}</span>
              <span className="text-muted-foreground"> indicadores consolidados visibles para SECO</span>
            </div>
            <div className="rounded-lg border bg-card px-3 py-2 text-sm">
              <span className="font-medium text-emerald-700">{validatedCount}</span>
              <span className="text-muted-foreground"> validados por MEL</span>
            </div>
            <div className="rounded-lg border bg-card px-3 py-2 text-sm">
              <span className="font-medium">{avgPct != null ? `${avgPct.toFixed(1)}%` : "—"}</span>
              <span className="text-muted-foreground"> avance promedio</span>
            </div>
            {showExternos && (
              <div className="rounded-lg border bg-card px-3 py-2 text-sm">
                <span className="font-medium">{extRows.length}</span>
                <span className="text-muted-foreground"> indicadores externos (MEL) cargados</span>
              </div>
            )}
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Consolidado para SECO — {tipoLabel(tipo)} {periodoLabel(tipo, numero)} {anio}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {consolRows.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">
                  No hay indicadores marcados como visibles para SECO en este período.
                  MEL controla este filtro desde el panel de Indicadores de Programa.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase text-muted-foreground border-b">
                      <tr>
                        <th className="py-2 px-2 text-left">Código</th>
                        <th className="py-2 px-2 text-left">Denominación</th>
                        <th className="py-2 px-2 text-left">Vínculo SECO</th>
                        <th className="py-2 px-2 text-right">Meta</th>
                        <th className="py-2 px-2 text-right">Consolidado</th>
                        <th className="py-2 px-2 text-right">% Avance</th>
                        <th className="py-2 px-2 text-center">Validado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {consolRows.map((r) => (
                        <tr key={r.cat.codigo} className="border-b last:border-0">
                          <td className="py-2 px-2 font-mono text-xs">{r.cat.codigo}</td>
                          <td className="py-2 px-2">{r.cat.denominacion}</td>
                          <td className="py-2 px-2 text-xs">
                            {r.cat.vinculo_seco ? <Badge variant="secondary" className="text-[10px]">{r.cat.vinculo_seco}</Badge> : "—"}
                          </td>
                          <td className="py-2 px-2 text-right text-xs">{metaProgramadaLabel(r.cat.meta_numerica, r.cat.unidad_medida)}</td>
                          <td className="py-2 px-2 text-right">{r.valor != null ? r.valor.toLocaleString() : "—"}</td>
                          <td className="py-2 px-2 text-right">{r.pct != null ? `${r.pct.toFixed(1)}%` : "—"}</td>
                          <td className="py-2 px-2 text-center">
                            {r.c.validado_mel
                              ? <Badge variant="outline" className="bg-emerald-100 text-emerald-800 text-[10px]">Sí</Badge>
                              : <span className="text-muted-foreground text-xs">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {showExternos && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Globe2 className="h-4 w-4 text-sky-600" />
                  Indicadores externos (MEL) — {anio}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {extRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic">Sin valores externos cargados para {anio}.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs uppercase text-muted-foreground border-b">
                        <tr>
                          <th className="py-2 px-2 text-left">Código</th>
                          <th className="py-2 px-2 text-left">Denominación</th>
                          <th className="py-2 px-2 text-right">Valor</th>
                          <th className="py-2 px-2 text-left">Región</th>
                          <th className="py-2 px-2 text-left">Fuente</th>
                        </tr>
                      </thead>
                      <tbody>
                        {extRows.map((r, i) => (
                          <tr key={`${r.e.indicador_codigo}-${i}`} className="border-b last:border-0">
                            <td className="py-2 px-2 font-mono text-xs">{r.e.indicador_codigo}</td>
                            <td className="py-2 px-2">{r.cat?.denominacion ?? "—"}</td>
                            <td className="py-2 px-2 text-right">{r.e.valor != null ? r.e.valor.toLocaleString() : "—"}</td>
                            <td className="py-2 px-2 text-xs">{r.e.region ?? "Nacional"}</td>
                            <td className="py-2 px-2 text-xs text-muted-foreground">{r.e.fuente_externa ?? "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <div className="text-xs text-muted-foreground flex items-center gap-1">
            <FileSpreadsheet className="h-3 w-3" /> El reporte refleja exactamente los indicadores marcados visibles para SECO por MEL en
            el panel de Indicadores de Programa, más los indicadores externos del año cuando se exporta vista anual.
          </div>
        </>
      )}
    </div>
  );
}