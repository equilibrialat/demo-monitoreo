/**
 * IND-05 — Leyenda de reporte de indicadores de programa.
 *
 * Matriz indicador → rol responsable → periodicidad, según las fichas
 * técnicas. Visible SOLO para el equipo interno (todas los perfiles menos
 * entidad implementadora); editable SOLO por MEL/admin (la política RLS
 * `catalogo_mel_admin_escribe` protege la escritura en BD).
 * Indicador sin responsable asignado = lo completa MEL (huérfanos → MEL).
 */
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft } from "lucide-react";
import { META_POR_DEFINIR } from "@/components/indicadores-programa/use-avance-programa";
import { fmtValorIndicador } from "@/lib/indicadores-dashboards";

export const Route = createFileRoute("/_authenticated/dashboard/indicadores/leyenda")({
  component: Page,
  head: () => ({ meta: [{ title: "Leyenda de reporte · SeCompetitivo" }] }),
});

type Nivel = "impacto" | "resultado" | "producto";
type Row = {
  codigo: string;
  nivel: Nivel;
  denominacion: string;
  unidad_medida: string | null;
  meta_programa: string | null;
  meta_numerica: number | null;
  frecuencia_tipo: "trimestral" | "semestral" | "anual";
  rol_responsable: string | null;
  nota_responsable: string | null;
  esquema_detalle: unknown | null;
};

// Roles que pueden ser responsables de reporte de indicadores de programa.
const ROLES: { value: string; label: string }[] = [
  { value: "responsable_mel", label: "MEL (Helvetas)" },
  { value: "asesora_politicas_publicas", label: "Asesora de Políticas Públicas (Mec. A)" },
  { value: "coordinador_cadenas_valor", label: "Coordinador de Cadenas de Valor (Mec. B)" },
  { value: "gestor_mecanismo_a", label: "Coordinador de Mecanismo A" },
  { value: "coordinador_regional", label: "Coordinador Regional" },
];
const ROL_LABEL = Object.fromEntries(ROLES.map((r) => [r.value, r.label]));

const NIVEL_ORDER: Nivel[] = ["impacto", "resultado", "producto"];
const NIVEL_TITULO: Record<Nivel, string> = {
  impacto: "Impacto",
  resultado: "Resultado",
  producto: "Producto",
};

/**
 * IND-MEL-02: texto del campo "Meta numérica" → valor a guardar.
 * Vacío = null (Meta por definir). Acepta decimales con punto o coma (0.15 o
 * 0,15). Devuelve undefined si lo escrito no es un número válido o es ambiguo.
 * IND-MEL-02b: un separador seguido de exactamente 3 dígitos (15.000, 1.500)
 * puede ser de miles, y más de un separador tampoco se acepta: no se guarda.
 */
function leerMetaNumerica(texto: string): number | null | undefined {
  const t = texto.trim().replace(/\s/g, "");
  if (t === "") return null;
  if (!/^\d+([.,]\d+)?$/.test(t)) return undefined;
  if (/[.,]\d{3}$/.test(t)) return undefined;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}

// Pantallas que calculan el % contra la meta: se refrescan al guardar una meta.
const CONSULTAS_CON_META = [
  "leyenda-catalogo",
  "tab-catalogo",
  "dash-cat",
  "mel-ipg-cat",
  "dg-ipg-cat",
  "coord-ipg-cat",
  "donante-cat",
  "cap-catalogo",
];

function Page() {
  const { usuario } = useAuth();
  if (!usuario || usuario.perfil === "entidad_implementadora") {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        La leyenda de reporte es una vista interna del equipo SeCompetitivo.
      </div>
    );
  }
  return <Leyenda editable={["responsable_mel", "admin"].includes(usuario.perfil)} />;
}

function Leyenda({ editable }: { editable: boolean }) {
  const qc = useQueryClient();
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [metas, setMetas] = useState<Record<string, string>>({});

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["leyenda-catalogo"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("indicadores_programa_catalogo")
        .select("codigo, nivel, denominacion, unidad_medida, meta_programa, meta_numerica, frecuencia_tipo, rol_responsable, nota_responsable, esquema_detalle")
        .eq("ficha_activa", true)
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const guardar = useMutation({
    mutationFn: async (patch: { codigo: string; campos: Record<string, string | number | null> }) => {
      const { error } = await (supabase as any)
        .from("indicadores_programa_catalogo")
        .update(patch.campos)
        .eq("codigo", patch.codigo);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Leyenda actualizada");
      for (const k of CONSULTAS_CON_META) qc.invalidateQueries({ queryKey: [k] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-2 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Leyenda de reporte</h1>
          <p className="text-sm text-muted-foreground">
            Qué rol completa cada indicador de programa y con qué periodicidad, según las fichas
            técnicas. Sin responsable asignado = lo completa MEL.
            {editable ? " Puedes editar los campos (solo MEL)." : " Solo lectura para tu perfil."}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/indicadores">
            <ArrowLeft className="h-4 w-4" /> Tablero de Indicadores
          </Link>
        </Button>
      </header>

      {isLoading && <p className="p-6 text-sm text-muted-foreground">Cargando…</p>}

      {NIVEL_ORDER.map((nivel) => {
        const grupo = rows.filter((r) => r.nivel === nivel);
        if (grupo.length === 0) return null;
        return (
          <Card key={nivel}>
            <CardHeader className="py-3">
              <CardTitle className="text-base">Indicadores de {NIVEL_TITULO[nivel]}</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="p-2 w-24">Código</th>
                      <th className="p-2 min-w-[260px]">Denominación</th>
                      <th className="p-2 min-w-[280px]">Meta numérica</th>
                      <th className="p-2">Fuente</th>
                      <th className="p-2 w-36">Periodicidad</th>
                      <th className="p-2 w-64">Rol responsable</th>
                      <th className="p-2 min-w-[180px]">Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.map((r) => {
                      const fuente = r.esquema_detalle ? "Trama XLSX" : "Fuente externa";
                      return (
                        <tr key={r.codigo} className="border-b align-top">
                          <td className="p-2 font-mono text-xs">{r.codigo}</td>
                          <td className="p-2 text-xs leading-relaxed">{r.denominacion}</td>
                          <td className="p-2">
                            <div className="flex items-start gap-2">
                              {editable ? (
                                <Input
                                  className="h-8 w-32 shrink-0 text-xs"
                                  inputMode="decimal"
                                  value={
                                    metas[r.codigo] ??
                                    (r.meta_numerica != null ? String(r.meta_numerica) : "")
                                  }
                                  placeholder={META_POR_DEFINIR}
                                  aria-label={`Meta numérica de ${r.codigo}`}
                                  onChange={(e) =>
                                    setMetas((s) => ({ ...s, [r.codigo]: e.target.value }))
                                  }
                                  onBlur={() => {
                                    const texto = metas[r.codigo];
                                    if (texto === undefined) return;
                                    const v = leerMetaNumerica(texto);
                                    if (v === undefined) {
                                      toast.error("Escribe la meta sin separador de miles, por ejemplo 15000");
                                      return;
                                    }
                                    const limpiar = () =>
                                      setMetas((s) => {
                                        const { [r.codigo]: _omit, ...resto } = s;
                                        return resto;
                                      });
                                    if (v === r.meta_numerica) {
                                      limpiar();
                                      return;
                                    }
                                    guardar.mutate(
                                      { codigo: r.codigo, campos: { meta_numerica: v } },
                                      { onSuccess: limpiar },
                                    );
                                  }}
                                />
                              ) : (
                                <span className="w-32 shrink-0 text-xs">
                                  {r.meta_numerica != null
                                    ? fmtValorIndicador(r.meta_numerica, r.unidad_medida)
                                    : META_POR_DEFINIR}
                                </span>
                              )}
                              <span className="text-[11px] leading-snug text-muted-foreground">
                                {r.meta_programa ?? "—"}
                              </span>
                            </div>
                          </td>
                          <td className="p-2">
                            <Badge variant="outline" className="text-[10px]">{fuente}</Badge>
                          </td>
                          <td className="p-2">
                            {editable ? (
                              <Select
                                value={r.frecuencia_tipo}
                                onValueChange={(v) =>
                                  guardar.mutate({ codigo: r.codigo, campos: { frecuencia_tipo: v } })
                                }
                              >
                                <SelectTrigger className="h-8 w-[130px] text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="trimestral">Trimestral</SelectItem>
                                  <SelectItem value="semestral">Semestral</SelectItem>
                                  <SelectItem value="anual">Anual</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <span className="text-xs capitalize">{r.frecuencia_tipo}</span>
                            )}
                          </td>
                          <td className="p-2">
                            {editable ? (
                              <Select
                                value={r.rol_responsable ?? "responsable_mel"}
                                onValueChange={(v) =>
                                  guardar.mutate({ codigo: r.codigo, campos: { rol_responsable: v } })
                                }
                              >
                                <SelectTrigger className="h-8 w-[250px] text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {ROLES.map((rol) => (
                                    <SelectItem key={rol.value} value={rol.value}>
                                      {rol.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <span className="text-xs">
                                {r.rol_responsable ? (ROL_LABEL[r.rol_responsable] ?? r.rol_responsable) : "MEL (por defecto)"}
                              </span>
                            )}
                          </td>
                          <td className="p-2">
                            {editable ? (
                              <div className="flex items-center gap-1">
                                <Input
                                  className="h-8 text-xs"
                                  value={notas[r.codigo] ?? r.nota_responsable ?? ""}
                                  placeholder="Nota…"
                                  onChange={(e) =>
                                    setNotas((s) => ({ ...s, [r.codigo]: e.target.value }))
                                  }
                                  onBlur={() => {
                                    const v = notas[r.codigo];
                                    if (v !== undefined && v !== (r.nota_responsable ?? "")) {
                                      guardar.mutate({
                                        codigo: r.codigo,
                                        campos: { nota_responsable: v || null },
                                      });
                                    }
                                  }}
                                />
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {r.nota_responsable ?? "—"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
