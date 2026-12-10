import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Upload, FileJson, CheckCircle2, AlertTriangle, RotateCcw } from "lucide-react";
import { fetchEntidades } from "@/lib/admin-shared";
import {
  validarPayload,
  construirPreview,
  cargarPlanificacion,
  type PayloadPlanificacion,
  type Preview,
} from "@/lib/carga-planificacion";

export const Route = createFileRoute("/_authenticated/dashboard/admin/carga-planificacion")({
  component: Page,
  head: () => ({ meta: [{ title: "Carga de planificación · Admin" }] }),
});

function fmtNum(n: number): string {
  return n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function Page() {
  const { data: entidades = [], isLoading: cargandoEnt } = useQuery({
    queryKey: ["admin-carga-planif-entidades"],
    queryFn: fetchEntidades,
  });

  const [entidadId, setEntidadId] = useState<string>("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [payload, setPayload] = useState<PayloadPlanificacion | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState<unknown | null>(null);
  const [resultadoError, setResultadoError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const entidadSel = useMemo(
    () => entidades.find((e) => e.id === entidadId) ?? null,
    [entidades, entidadId],
  );

  const preview: Preview | null = useMemo(
    () => (payload ? construirPreview(payload) : null),
    [payload],
  );

  function resetArchivo() {
    setFileName(null);
    setPayload(null);
    setParseError(null);
    setResultado(null);
    setResultadoError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    setResultado(null);
    setResultadoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setPayload(null);
    setParseError(null);
    try {
      const texto = await file.text();
      let raw: unknown;
      try {
        raw = JSON.parse(texto);
      } catch {
        setParseError("El archivo no es un JSON válido.");
        return;
      }
      const res = validarPayload(raw);
      if (!res.ok) {
        setParseError(res.error);
        return;
      }
      setPayload(res.payload);
    } catch {
      setParseError("No se pudo leer el archivo.");
    }
  }

  async function onConfirmar() {
    if (!entidadId || !payload) return;
    setConfirmando(true);
    setResultado(null);
    setResultadoError(null);
    try {
      const data = await cargarPlanificacion(entidadId, payload);
      setResultado(data);
      toast.success("Planificación cargada");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setResultadoError(msg);
      toast.error(msg);
    } finally {
      setConfirmando(false);
    }
  }

  const puedeConfirmar = Boolean(entidadId) && Boolean(payload) && !confirmando;

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Carga de planificación</h1>
        <p className="text-sm text-muted-foreground">
          Sube el archivo JSON que genera el extractor de planificación, revisa los conteos y el
          cuadre en la vista previa, y confirma. Si vuelves a subir la misma entidad, sus datos no se duplican.
        </p>
      </div>

      {/* Paso 1 — Entidad */}
      <Card>
        <CardContent className="p-4 space-y-2">
          <div className="flex items-center gap-2">
            <StepBadge n={1} />
            <span className="font-semibold text-sm">Elige la entidad</span>
          </div>
          <select
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={entidadId}
            onChange={(e) => setEntidadId(e.target.value)}
            disabled={cargandoEnt}
          >
            <option value="">
              {cargandoEnt ? "Cargando entidades…" : "— Selecciona una entidad —"}
            </option>
            {entidades.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre} · Mec {e.mecanismo}
              </option>
            ))}
          </select>
          {entidadSel && (
            <div className="text-xs text-muted-foreground">
              <Badge variant="outline" className="mr-1">
                Mec {entidadSel.mecanismo}
              </Badge>
              <span className="font-mono">{entidadSel.id}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Paso 2 — Archivo */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <StepBadge n={2} />
            <span className="font-semibold text-sm">Sube el archivo JSON</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".json,application/json"
              onChange={onFile}
              className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-accent"
            />
            {fileName && (
              <Button variant="ghost" size="sm" onClick={resetArchivo} className="shrink-0">
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Limpiar
              </Button>
            )}
          </div>
          {fileName && (
            <div className="flex items-center gap-2 text-sm">
              <FileJson className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">{fileName}</span>
              {payload && (
                <Badge variant="outline" className="border-emerald-300 text-emerald-700">
                  Estructura válida
                </Badge>
              )}
            </div>
          )}
          {parseError && (
            <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Debe contener las claves <code>a6_1, a6_2, a6_3, a6_4, perfiles</code>.
          </p>
        </CardContent>
      </Card>

      {/* Paso 3 — Preview + Confirmar */}
      {preview && (
        <Card>
          <CardContent className="p-4 space-y-4">
            <div className="flex items-center gap-2">
              <StepBadge n={3} />
              <span className="font-semibold text-sm">Previsualización</span>
              <span className="text-xs text-muted-foreground">(no toca la base de datos)</span>
            </div>

            <PreviewBloque preview={preview} />

            <div className="flex items-center gap-3 pt-1">
              <Button onClick={onConfirmar} disabled={!puedeConfirmar}>
                <Upload className="h-4 w-4 mr-1.5" />
                {confirmando ? "Cargando…" : "Confirmar carga"}
              </Button>
              {!entidadId && (
                <span className="text-xs text-amber-700">Elige una entidad para confirmar.</span>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Resultado */}
      {(resultado != null || resultadoError) && (
        <ResultadoBloque resultado={resultado} error={resultadoError} />
      )}
    </div>
  );
}

function StepBadge({ n }: { n: number }) {
  return (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
      {n}
    </span>
  );
}

function PreviewBloque({ preview }: { preview: Preview }) {
  const { conteos, cuadre, avisos } = preview;
  const totalAvisos = avisos.metasNoNumericas.length + avisos.totalNull.length;

  return (
    <div className="space-y-4">
      {/* Conteos */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <Metric label="Actividades" value={conteos.actividades} />
        <Metric label="Líneas SECO" value={conteos.seco} />
        <Metric label="Líneas CM" value={conteos.cm} />
        <Metric label="Líneas CNM" value={conteos.cnm} />
        <Metric label="Perfiles" value={conteos.perfiles} />
      </div>

      {/* Cuadre */}
      <div>
        <div className="text-xs font-semibold uppercase text-muted-foreground mb-1">
          Cuadre (suma de <code>total</code> por fuente)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2 text-left">Fuente</th>
                <th className="p-2 text-right">Líneas</th>
                <th className="p-2 text-right">Suma total</th>
              </tr>
            </thead>
            <tbody>
              {cuadre.map((c) => (
                <tr key={c.fuente} className="border-t">
                  <td className="p-2 font-medium">{c.fuente}</td>
                  <td className="p-2 text-right">{c.lineas}</td>
                  <td className="p-2 text-right font-mono">{fmtNum(c.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1">
          Checksum de display: las líneas con <code>total: null</code> cuentan como 0, así que el
          gran total puede no cuadrar. Revisa los avisos.
        </p>
      </div>

      {/* Avisos */}
      <div>
        <div className="text-xs font-semibold uppercase text-muted-foreground mb-1">
          Avisos {totalAvisos > 0 && <Badge variant="outline">{totalAvisos}</Badge>}
        </div>
        <div className="space-y-3 text-sm">
          {/* Metas no numéricas */}
          {avisos.metasNoNumericas.length > 0 ? (
            <Aviso tono="amber" titulo={`Metas no numéricas (${avisos.metasNoNumericas.length})`}>
              <ul className="list-disc pl-5 space-y-0.5">
                {avisos.metasNoNumericas.map((m, i) => (
                  <li key={i}>
                    <span className="font-mono">{m.ac ?? "—"}</span>: meta ={" "}
                    <code>{JSON.stringify(m.meta)}</code>
                  </li>
                ))}
              </ul>
            </Aviso>
          ) : (
            <p className="text-xs text-muted-foreground">
              ✓ Todas las metas de A6.1 son numéricas.
            </p>
          )}

          {/* Totales null */}
          {avisos.totalNull.length > 0 ? (
            <Aviso tono="amber" titulo={`Líneas con total: null (${avisos.totalNull.length})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="pr-3 text-left">Fuente</th>
                      <th className="pr-3 text-left">Actividad</th>
                      <th className="text-left">Tipo de gasto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {avisos.totalNull.map((t, i) => (
                      <tr key={i}>
                        <td className="pr-3">{t.fuente}</td>
                        <td className="pr-3 font-mono">{t.ac ?? "—"}</td>
                        <td>{t.tg_label ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Aviso>
          ) : (
            <p className="text-xs text-muted-foreground">✓ Ninguna línea con total nulo.</p>
          )}

          {/* Roster de socios */}
          <div className="rounded-md border border-border bg-muted/20 px-3 py-2">
            <div className="text-xs font-semibold mb-1">Socios por fuente (revisar nombres)</div>
            <div className="space-y-1">
              {avisos.socios.map((s) => (
                <div key={s.fuente} className="text-xs">
                  <span className="font-medium">{s.fuente}:</span>{" "}
                  {s.nombres.length ? (
                    s.nombres.map((n, i) => (
                      <Badge key={i} variant="outline" className="mr-1 mb-1 font-normal">
                        {n}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-muted-foreground">sin socios</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2 text-center">
      <div className="text-lg font-bold text-foreground">{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
    </div>
  );
}

function Aviso({
  tono,
  titulo,
  children,
}: {
  tono: "amber";
  titulo: string;
  children: React.ReactNode;
}) {
  const cls =
    tono === "amber" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-border bg-muted/20";
  return (
    <div className={`rounded-md border px-3 py-2 ${cls}`}>
      <div className="flex items-center gap-1.5 text-xs font-semibold mb-1">
        <AlertTriangle className="h-3.5 w-3.5" />
        {titulo}
      </div>
      {children}
    </div>
  );
}

function ResultadoBloque({ resultado, error }: { resultado: unknown; error: string | null }) {
  const ok = !error;
  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          {ok ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-red-600" />
          )}
          <span className="font-semibold text-sm">
            {ok ? "Carga confirmada" : "La carga falló"}
          </span>
        </div>
        {error ? (
          <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </div>
        ) : (
          <ResultadoDetalle data={resultado} />
        )}
      </CardContent>
    </Card>
  );
}

// Renderiza el JSON devuelto por la función de forma genérica (su forma exacta
// no se conoce en cliente). Si es un objeto de bloques {clave: {...}}, lo
// aplana a una tabla; si no, muestra el JSON crudo.
function ResultadoDetalle({ data }: { data: unknown }) {
  const filas = useMemo(() => aplanarResultado(data), [data]);
  return (
    <div className="space-y-2">
      {filas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2 text-left">Bloque</th>
                <th className="p-2 text-left">Campo</th>
                <th className="p-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={i} className="border-t">
                  <td className="p-2 font-medium">{f.bloque}</td>
                  <td className="p-2 text-muted-foreground">{f.campo}</td>
                  <td className="p-2 text-right font-mono">{f.valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground">Ver JSON crudo</summary>
        <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted/40 p-2 text-xs">
          {JSON.stringify(data, null, 2)}
        </pre>
      </details>
    </div>
  );
}

type FilaResultado = { bloque: string; campo: string; valor: string };

function aplanarResultado(data: unknown): FilaResultado[] {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return [];
  const filas: FilaResultado[] = [];
  for (const [bloque, val] of Object.entries(data as Record<string, unknown>)) {
    if (val !== null && typeof val === "object" && !Array.isArray(val)) {
      for (const [campo, v] of Object.entries(val as Record<string, unknown>)) {
        filas.push({ bloque, campo, valor: formatVal(v) });
      }
    } else {
      filas.push({ bloque, campo: "—", valor: formatVal(val) });
    }
  }
  return filas;
}

function formatVal(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
