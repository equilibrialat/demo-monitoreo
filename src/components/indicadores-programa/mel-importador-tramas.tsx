/**
 * IND-03 — Importador de tramas XLSX (MEL).
 *
 * Flujo: elegir indicador (con `esquema_detalle` cargado en F0) y período →
 * subir el Excel de trama del equipo → validación contra el esquema (cabeceras
 * exactas, obligatorios, tipos) → mapeo COD_PROY → entidad → importación:
 *   1. upsert de la cabecera `contribucion_indicador_programa` por entidad y
 *      período (estado `aprobado`: la trama es la fuente oficial de MEL),
 *   2. reemplazo del detalle de ESA trama (`contribucion_indicador_detalle`,
 *      `tipo_registro` = id de trama; otras tramas del indicador no se tocan),
 *   3. recálculo automático del valor agregado (reglas por indicador/trama:
 *      count / sum / none) sumando todas las tramas ya cargadas.
 *
 * RLS: INSERT/UPDATE de cabecera y detalle permitidos a `es_rol_mel_o_admin`
 * (migración 20260612050042). Solo lectura para el resto de perfiles.
 */
import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FileSpreadsheet, Upload, CheckCircle2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFechaBD } from "@/lib/fecha";
import { anioDeTrama, anioMasReciente } from "@/lib/indicadores-dashboards";

// ── Tipos del esquema (formato F0 en esquema_detalle) ──────────────────────
type CampoDef = { campo: string; tipo: "texto" | "numero" | "fecha"; obligatorio?: boolean };
type TramaDef = { id: string; titulo: string; archivo_origen: string; hoja_origen: string; campos: CampoDef[] };
type EsquemaDetalle = { version: number; tramas: TramaDef[] };
type CatRow = {
  codigo: string;
  denominacion: string;
  frecuencia_tipo: "trimestral" | "semestral" | "anual";
  esquema_detalle: EsquemaDetalle | null;
};
type EntidadRow = { id: string; nombre: string; mecanismo: "A" | "B" };

type TipoPeriodo = "trimestral" | "semestral" | "anual";

// ── Reglas de agregación por indicador/trama ───────────────────────────────
// count: nº de filas · sum: suma de un campo (solo el año más reciente si la
// trama trae columna de año) · none: el valor del indicador no
// se deriva de la trama (variaciones %, ratios) — solo se guarda el detalle.
type Regla = { op: "count" | "sum" | "none"; campo?: string };
const AGREGACION: Record<string, Record<string, Regla>> = {
  "I.I.1": { exportacion: { op: "none" }, mercado_nacional: { op: "none" } },
  "I.I.2": { principal: { op: "sum", campo: "TOTAL DE N_EMPLEOS" } },
  "I.I.4": { campo: { op: "none" }, exportable: { op: "none" } },
  "R1.I1": {
    financiamiento: { op: "sum", campo: "MONTO_FACILITADO_TOTAL" },
    servicios_rpe: { op: "sum", campo: "VALOR_FINANCIAMIENTO_SERV_PUB_ESP" },
  },
  "R1.I2": { principal: { op: "sum", campo: "NRO_DE_ORGANIZACIONES_FINANCIADAS" } },
  "R2.I4": { ventas: { op: "none" }, atractivos: { op: "none" } },
  "R2.I5": { principal: { op: "sum", campo: "CUMPLE_INDICADOR" } },
};
function reglaDe(codigo: string, tramaId: string): Regla {
  return AGREGACION[codigo]?.[tramaId] ?? { op: "count" };
}

// ── Normalización y alias COD_PROY → entidad ───────────────────────────────
function norm(s: unknown): string {
  return String(s ?? "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z0-9]+/g, "");
}
// Alias observados en las tramas reales (lado izquierdo normalizado).
const ALIAS: Record<string, string> = {
  MARKAHUAMA: "MARKAHUAMACHUCO",
  MIDAGRIAGROINNOVA: "AGROINNOVA",
  MIDAGRIFINANCIAMIENTO: "MIDAGRI",
  MIDAGRI01FIN: "MIDAGRI",
  MIDAGRI02DIG: "MIDAGRI",
  MINCETUR01RPE: "MINCETURRPE",
  MINCETUR: "MINCETURRPE",
  MINCETURAFC: "MINCETURAFC",
};
function autoMatch(cod: string, entidades: EntidadRow[]): string | null {
  const n = ALIAS[norm(cod)] ?? norm(cod);
  const exacto = entidades.find((e) => norm(e.nombre) === n);
  if (exacto) return exacto.id;
  const prefijo = entidades.find((e) => norm(e.nombre).startsWith(n) || n.startsWith(norm(e.nombre)));
  return prefijo?.id ?? null;
}

// ── Utilidades de archivo ───────────────────────────────────────────────────
function normHeader(h: unknown): string {
  return String(h ?? "").replace(/\s+/g, " ").trim();
}
function esFechaValida(v: unknown): boolean {
  if (v instanceof Date) return true;
  const s = String(v).trim();
  return /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s) || /^\d{4}-\d{2}-\d{2}/.test(s);
}
function esNumero(v: unknown): boolean {
  if (typeof v === "number") return true;
  const s = String(v).trim().replace(/,/g, "");
  return s !== "" && Number.isFinite(Number(s));
}
function aNumero(v: unknown): number {
  return typeof v === "number" ? v : Number(String(v).trim().replace(/,/g, ""));
}
function serializa(v: unknown): string | number | boolean | null {
  if (v == null) return null;
  // Celda de fecha (cellDates): SheetJS entrega medianoche LOCAL, a veces con
  // unos segundos/minutos de deriva por el huso histórico. Se redondea al día
  // (+12 h) y se serializa con componentes locales; `toISOString()` pasaba por
  // UTC y en husos positivos devolvía el día anterior.
  if (v instanceof Date) return formatFechaBD(new Date(v.getTime() + 12 * 3600_000));
  if (typeof v === "number" || typeof v === "boolean") return v;
  return String(v);
}

type Fila = Record<string, unknown>;
type Validacion = {
  cabecerasFaltantes: string[];
  erroresFila: string[]; // primeras N descripciones
  nErrores: number;
  filasValidas: Fila[];
};

function validar(filas: Fila[], trama: TramaDef): Validacion {
  const headers = filas.length > 0 ? Object.keys(filas[0]) : [];
  const setHeaders = new Set(headers.map(normHeader));
  const cabecerasFaltantes = trama.campos
    .filter((c) => !setHeaders.has(c.campo))
    .map((c) => c.campo);
  const errores: string[] = [];
  let nErrores = 0;
  const validas: Fila[] = [];
  filas.forEach((f, i) => {
    let filaOk = true;
    for (const c of trama.campos) {
      const v = f[c.campo];
      const vacio = v == null || String(v).trim() === "";
      if (c.obligatorio && vacio) {
        filaOk = false;
        nErrores++;
        if (errores.length < 30) errores.push(`Fila ${i + 2}: falta ${c.campo}`);
        continue;
      }
      if (vacio) continue;
      if (c.tipo === "numero" && !esNumero(v)) {
        nErrores++;
        if (errores.length < 30) errores.push(`Fila ${i + 2}: ${c.campo} no es numérico ("${String(v).slice(0, 20)}")`);
      } else if (c.tipo === "fecha" && !esNumero(v) && !esFechaValida(v)) {
        nErrores++;
        if (errores.length < 30) errores.push(`Fila ${i + 2}: ${c.campo} no es fecha ("${String(v).slice(0, 20)}")`);
      }
    }
    if (filaOk) validas.push(f);
  });
  return { cabecerasFaltantes, erroresFila: errores, nErrores, filasValidas: validas };
}

function agregar(filas: Fila[], regla: Regla): number | null {
  if (regla.op === "none") return null;
  if (regla.op === "count") return filas.length;
  // IND-MEL-04: si la trama trae columna de año, "sum" toma solo las filas del
  // año más reciente (no se suman años). Sin columna de año, suma todo.
  const ultimo = anioMasReciente(filas);
  let s = 0;
  for (const f of filas) {
    if (ultimo != null && anioDeTrama(f) !== ultimo) continue;
    const v = f[regla.campo!];
    if (v != null && esNumero(v)) s += aNumero(v);
  }
  return s;
}

function extraer(f: Fila, patrones: string[]): string | null {
  for (const k of Object.keys(f)) {
    const ku = k.toUpperCase();
    if (patrones.some((p) => ku.includes(p))) {
      const v = f[k];
      if (v != null && String(v).trim() !== "") return String(v).trim().slice(0, 80);
    }
  }
  return null;
}
function normGenero(v: string | null): string | null {
  if (!v) return null;
  const u = v.toUpperCase();
  if (u.startsWith("F")) return "F";
  if (u.startsWith("M")) return "M";
  return null;
}

// ── Componente ──────────────────────────────────────────────────────────────
export function MelImportadorTramas() {
  const { usuario } = useAuth();
  if (!usuario || !["responsable_mel", "admin"].includes(usuario.perfil)) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        La carga de tramas está reservada al responsable MEL.
      </div>
    );
  }
  return <Importador userId={usuario.id} />;
}

function Importador({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const now = new Date();
  const fileRef = useRef<HTMLInputElement>(null);

  const [codigo, setCodigo] = useState<string>("");
  const [tramaId, setTramaId] = useState<string>("");
  const [tipoPeriodo, setTipoPeriodo] = useState<TipoPeriodo>("anual");
  const [anio, setAnio] = useState<number>(now.getFullYear());
  const [numero, setNumero] = useState<number>(1);
  const [archivoNombre, setArchivoNombre] = useState<string>("");
  const [filas, setFilas] = useState<Fila[]>([]);
  const [hoja, setHoja] = useState<string>("");
  const [mapeo, setMapeo] = useState<Record<string, string>>({}); // cod → entidad_id | "omitir"
  const [entidadUnica, setEntidadUnica] = useState<string>("");
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState<string[]>([]);

  const { data: catalogo = [] } = useQuery({
    queryKey: ["imp-catalogo"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("indicadores_programa_catalogo")
        .select("codigo, denominacion, frecuencia_tipo, esquema_detalle")
        .not("esquema_detalle", "is", null)
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as unknown as CatRow[];
    },
  });
  const { data: entidades = [] } = useQuery({
    queryKey: ["imp-entidades"],
    queryFn: async () => {
      const { data, error } = await supabase.from("entidades").select("id, nombre, mecanismo").order("nombre");
      if (error) throw error;
      return (data ?? []) as EntidadRow[];
    },
  });

  const indicador = catalogo.find((c) => c.codigo === codigo) ?? null;
  const tramas = indicador?.esquema_detalle?.tramas ?? [];
  const trama = tramas.find((t) => t.id === tramaId) ?? null;

  // Columna de proyecto de la trama (si no existe, se asigna entidad única).
  const colProyecto = useMemo(() => {
    if (!trama) return null;
    return trama.campos.find((c) => /COD.*PROY|PROYECTO/i.test(c.campo))?.campo ?? null;
  }, [trama]);

  const validacion = useMemo(
    () => (trama && filas.length > 0 ? validar(filas, trama) : null),
    [trama, filas],
  );

  const codsDistintos = useMemo(() => {
    if (!colProyecto || !validacion) return [];
    const s = new Map<string, number>();
    for (const f of validacion.filasValidas) {
      const v = String(f[colProyecto] ?? "").trim();
      if (v) s.set(v, (s.get(v) ?? 0) + 1);
    }
    return [...s.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [colProyecto, validacion]);

  const elegirIndicador = (c: string) => {
    setCodigo(c);
    const cat = catalogo.find((x) => x.codigo === c);
    setTipoPeriodo(cat?.frecuencia_tipo ?? "anual");
    const ts = cat?.esquema_detalle?.tramas ?? [];
    setTramaId(ts.length === 1 ? ts[0].id : "");
    setFilas([]);
    setArchivoNombre("");
    setMapeo({});
    setResultado([]);
  };

  const leerArchivo = async (file: File) => {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { cellDates: true });
    if (!trama) return;
    // Elegir la hoja con mejor coincidencia de cabeceras contra el esquema.
    let mejor = { nombre: "", score: -1, filas: [] as Fila[] };
    for (const nombre of wb.SheetNames) {
      const js = XLSX.utils.sheet_to_json<Fila>(wb.Sheets[nombre], { defval: null });
      if (js.length === 0) continue;
      const headers = new Set(Object.keys(js[0]).map(normHeader));
      const score = trama.campos.filter((c) => headers.has(c.campo)).length;
      if (score > mejor.score) {
        // Re-mapear claves a cabecera normalizada (espacios colapsados).
        const filasNorm = js.map((f) => {
          const o: Fila = {};
          for (const [k, v] of Object.entries(f)) o[normHeader(k)] = v;
          return o;
        });
        mejor = { nombre, score, filas: filasNorm };
      }
    }
    setHoja(mejor.nombre);
    setFilas(mejor.filas);
    setArchivoNombre(file.name);
    setResultado([]);
    // Pre-mapeo automático de proyectos.
    if (colProyecto) {
      const auto: Record<string, string> = {};
      const cods = new Set(
        mejor.filas.map((f) => String(f[colProyecto] ?? "").trim()).filter(Boolean),
      );
      for (const c of cods) {
        const m = autoMatch(c, entidades);
        if (m) auto[c] = m;
      }
      setMapeo(auto);
    }
  };

  const gruposPorEntidad = useMemo(() => {
    if (!validacion) return new Map<string, Fila[]>();
    const g = new Map<string, Fila[]>();
    if (!colProyecto) {
      if (entidadUnica) g.set(entidadUnica, validacion.filasValidas);
      return g;
    }
    for (const f of validacion.filasValidas) {
      const cod = String(f[colProyecto] ?? "").trim();
      const ent = mapeo[cod];
      if (!ent || ent === "omitir") continue;
      if (!g.has(ent)) g.set(ent, []);
      g.get(ent)!.push(f);
    }
    return g;
  }, [validacion, colProyecto, mapeo, entidadUnica]);

  const sinMapear = codsDistintos.filter(([c]) => !mapeo[c]).map(([c]) => c);
  const numeroForDb = tipoPeriodo === "anual" ? null : numero;
  const listoParaImportar =
    !!trama &&
    !!validacion &&
    validacion.cabecerasFaltantes.length === 0 &&
    gruposPorEntidad.size > 0 &&
    sinMapear.length === 0;

  const importar = useMutation({
    mutationFn: async () => {
      if (!indicador || !trama || !validacion) return;
      setImportando(true);
      const log: string[] = [];
      for (const [entidadId, filasEnt] of gruposPorEntidad.entries()) {
        const nombreEnt = entidades.find((e) => e.id === entidadId)?.nombre ?? entidadId;
        // 1) Cabecera (upsert por entidad+período).
        const { data: cab, error: e1 } = await supabase
          .from("contribucion_indicador_programa")
          .upsert(
            {
              indicador_codigo: indicador.codigo,
              entidad_id: entidadId,
              tipo_periodo: tipoPeriodo,
              anio,
              numero_periodo: numeroForDb,
              estado: "aprobado",
              creado_por: userId,
              validado_por: userId,
              fecha_validacion: new Date().toISOString(),
              descripcion_avance: `Importado por MEL desde trama "${archivoNombre}" (hoja ${hoja}, ${filasEnt.length} filas, trama ${trama.id}).`,
            },
            { onConflict: "indicador_codigo,entidad_id,tipo_periodo,anio,numero_periodo" },
          )
          .select("id")
          .single();
        if (e1) throw new Error(`${nombreEnt}: ${e1.message}`);
        const contribucionId = (cab as { id: string }).id;

        // 2) Reemplazar el detalle de ESTA trama.
        const { error: e2 } = await supabase
          .from("contribucion_indicador_detalle")
          .delete()
          .eq("contribucion_id", contribucionId)
          .eq("tipo_registro", trama.id);
        if (e2) throw new Error(`${nombreEnt} (limpieza): ${e2.message}`);

        const registros = filasEnt.map((f) => {
          const campos: Record<string, string | number | boolean | null> = {};
          for (const [k, v] of Object.entries(f)) campos[k] = serializa(v);
          return {
            contribucion_id: contribucionId,
            tipo_registro: trama.id,
            campos_json: campos,
            region: extraer(f, ["REGION", "DEPARTAMENTO"]),
            genero: normGenero(extraer(f, ["GENERO", "GÉNERO"])),
            cod_resultado: extraer(f, ["COD_RESULTADO"]),
          };
        });
        for (let i = 0; i < registros.length; i += 150) {
          const { error: e3 } = await supabase
            .from("contribucion_indicador_detalle")
            .insert(registros.slice(i, i + 150));
          if (e3) throw new Error(`${nombreEnt} (detalle ${i}): ${e3.message}`);
        }

        // 3) Recalcular valor agregado con TODAS las tramas cargadas.
        const { data: todoDetalle, error: e4 } = await supabase
          .from("contribucion_indicador_detalle")
          .select("tipo_registro, campos_json")
          .eq("contribucion_id", contribucionId);
        if (e4) throw new Error(`${nombreEnt} (recálculo): ${e4.message}`);
        const porTrama = new Map<string, Fila[]>();
        for (const d of (todoDetalle ?? []) as { tipo_registro: string | null; campos_json: Fila }[]) {
          const t = d.tipo_registro ?? "principal";
          if (!porTrama.has(t)) porTrama.set(t, []);
          porTrama.get(t)!.push(d.campos_json);
        }
        let total: number | null = null;
        for (const [t, fs] of porTrama.entries()) {
          const parcial = agregar(fs, reglaDe(indicador.codigo, t));
          if (parcial != null) total = (total ?? 0) + parcial;
        }
        if (total != null) {
          const { error: e5 } = await supabase
            .from("contribucion_indicador_programa")
            .update({ valor_numerico: total })
            .eq("id", contribucionId);
          if (e5) throw new Error(`${nombreEnt} (valor): ${e5.message}`);
        }
        log.push(
          `${nombreEnt}: ${filasEnt.length} filas` +
            (total != null ? ` · valor agregado ${total.toLocaleString("es-PE")}` : " · sin agregado (regla none)"),
        );
      }
      return log;
    },
    onSuccess: (log) => {
      setResultado(log ?? []);
      toast.success("Trama importada");
      qc.invalidateQueries({ queryKey: ["ipg-contribs"] });
      qc.invalidateQueries({ queryKey: ["ipg-avance"] });
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => setImportando(false),
  });

  const periodOptions = tipoPeriodo === "trimestral" ? [1, 2, 3, 4] : [1, 2];

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-2 sm:p-4">
      <header>
        <h1 className="text-2xl font-semibold">Cargar trama de indicador</h1>
        <p className="text-sm text-muted-foreground">
          Importa el Excel de trama del equipo: valida contra el esquema del indicador, guarda el
          detalle nominal y recalcula el valor agregado por entidad y período.
        </p>
      </header>

      {/* Paso 1: indicador, trama y período */}
      <Card>
        <CardHeader className="py-3">
          <CardTitle className="text-base">1 · Indicador y período</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3 pt-0">
          <div className="flex min-w-[320px] flex-1 flex-col gap-1">
            <label className="text-xs text-muted-foreground">Indicador</label>
            <Select value={codigo} onValueChange={elegirIndicador}>
              <SelectTrigger>
                <SelectValue placeholder="Selecciona un indicador…" />
              </SelectTrigger>
              <SelectContent>
                {catalogo.map((c) => (
                  <SelectItem key={c.codigo} value={c.codigo}>
                    {c.codigo} — {c.denominacion.slice(0, 70)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {tramas.length > 1 && (
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Trama</label>
              <Select value={tramaId} onValueChange={(v) => { setTramaId(v); setFilas([]); }}>
                <SelectTrigger className="w-[240px]">
                  <SelectValue placeholder="Trama…" />
                </SelectTrigger>
                <SelectContent>
                  {tramas.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.titulo}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-muted-foreground">Período</label>
            <Select value={tipoPeriodo} onValueChange={(v) => setTipoPeriodo(v as TipoPeriodo)}>
              <SelectTrigger className="w-[130px]"><SelectValue /></SelectTrigger>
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
              <SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[now.getFullYear() + 1, now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {tipoPeriodo !== "anual" && (
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">N°</label>
              <Select value={String(numero)} onValueChange={(v) => setNumero(Number(v))}>
                <SelectTrigger className="w-[80px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {periodOptions.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {tipoPeriodo === "trimestral" ? `T${n}` : `S${n}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Paso 2: archivo */}
      {trama && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-base">2 · Archivo de trama</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.xlsm"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void leerArchivo(f);
                  e.target.value = "";
                }}
              />
              <Button variant="outline" onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4" /> Elegir Excel…
              </Button>
              {archivoNombre && (
                <span className="flex items-center gap-1.5 text-sm">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  {archivoNombre} <span className="text-muted-foreground">· hoja "{hoja}" · {filas.length} filas</span>
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Formato esperado: {trama.archivo_origen} (hoja {trama.hoja_origen}, {trama.campos.length} columnas).
            </p>
          </CardContent>
        </Card>
      )}

      {/* Paso 3: validación */}
      {validacion && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-base">3 · Validación</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0 text-sm">
            {validacion.cabecerasFaltantes.length > 0 ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3">
                <p className="flex items-center gap-1.5 font-medium text-destructive">
                  <AlertTriangle className="h-4 w-4" /> Faltan columnas del esquema — no se puede importar:
                </p>
                <p className="mt-1 text-xs">{validacion.cabecerasFaltantes.join(" · ")}</p>
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Cabeceras completas ({trama!.campos.length} columnas del esquema).
              </p>
            )}
            <p>
              {validacion.filasValidas.length} filas válidas de {filas.length}.{" "}
              {validacion.nErrores > 0 && (
                <span className="text-amber-700">{validacion.nErrores} observaciones de tipo/obligatorios.</span>
              )}
            </p>
            {validacion.erroresFila.length > 0 && (
              <ul className="max-h-32 list-inside list-disc overflow-auto rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
                {validacion.erroresFila.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {/* Paso 4: mapeo de proyectos */}
      {validacion && validacion.cabecerasFaltantes.length === 0 && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-base">4 · Proyectos / iniciativas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            {colProyecto ? (
              <div className="space-y-1.5">
                {codsDistintos.map(([cod, n]) => (
                  <div key={cod} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="min-w-[220px] font-mono text-xs">{cod}</span>
                    <span className="text-xs text-muted-foreground">({n} filas)</span>
                    <Select
                      value={mapeo[cod] ?? ""}
                      onValueChange={(v) => setMapeo((m) => ({ ...m, [cod]: v }))}
                    >
                      <SelectTrigger className={cn("w-[260px]", !mapeo[cod] && "border-amber-500")}>
                        <SelectValue placeholder="Asignar entidad…" />
                      </SelectTrigger>
                      <SelectContent>
                        {entidades.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.nombre} (Mec. {e.mecanismo})
                          </SelectItem>
                        ))}
                        <SelectItem value="omitir">— Omitir estas filas —</SelectItem>
                      </SelectContent>
                    </Select>
                    {mapeo[cod] && mapeo[cod] !== "omitir" && (
                      <Badge variant="outline" className="text-[10px]">ok</Badge>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Esta trama no trae columna de proyecto; asigna la entidad destino:</span>
                <Select value={entidadUnica} onValueChange={setEntidadUnica}>
                  <SelectTrigger className="w-[260px]">
                    <SelectValue placeholder="Entidad…" />
                  </SelectTrigger>
                  <SelectContent>
                    {entidades.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.nombre} (Mec. {e.mecanismo})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Paso 5: resumen e importación */}
      {validacion && validacion.cabecerasFaltantes.length === 0 && (
        <Card>
          <CardHeader className="py-3">
            <CardTitle className="text-base">5 · Resumen e importación</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-0 text-sm">
            <ul className="space-y-1">
              {[...gruposPorEntidad.entries()].map(([entId, fs]) => {
                const nombre = entidades.find((e) => e.id === entId)?.nombre ?? entId;
                const regla = reglaDe(codigo, tramaId || "principal");
                const agg = agregar(fs, regla);
                const anioAgg = regla.op === "sum" ? anioMasReciente(fs) : null;
                return (
                  <li key={entId}>
                    <span className="font-medium">{nombre}</span>: {fs.length} filas
                    {agg != null && <> · agregado de esta trama: <span className="font-medium">{agg.toLocaleString("es-PE")}</span>{anioAgg != null ? ` (solo año ${anioAgg})` : ""}</>}
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted-foreground">
              La importación reemplaza el detalle previo de esta trama para el período elegido
              ({tipoPeriodo}{numeroForDb ? ` ${tipoPeriodo === "trimestral" ? "T" : "S"}${numeroForDb}` : ""} {anio}),
              marca la contribución como aprobada por MEL y recalcula el valor agregado.
            </p>
            <Button disabled={!listoParaImportar || importando} onClick={() => importar.mutate()}>
              {importando ? "Importando…" : "Importar trama"}
            </Button>
            {sinMapear.length > 0 && (
              <p className="text-xs text-amber-700">Asigna entidad a: {sinMapear.join(", ")}</p>
            )}
            {resultado.length > 0 && (
              <div className="rounded-md border border-emerald-600/30 bg-emerald-50/50 p-3 text-xs dark:bg-emerald-950/20">
                <p className="mb-1 flex items-center gap-1.5 font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Importación completada
                </p>
                {resultado.map((l, i) => (
                  <p key={i}>{l}</p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
