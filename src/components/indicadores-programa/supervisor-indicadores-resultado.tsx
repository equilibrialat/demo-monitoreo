import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AddIndicadorDialog,
  NIVEL_LABEL,
  NIVEL_ORDER,
  type Nivel,
  type MatrizRow,
} from "@/components/indicadores-programa/add-indicador-dialog";

// Roles que las policies supervisor_alta (INSERT) y supervisor_edita (UPDATE)
// habilitan sobre indicador_resultado: asesora_politicas_publicas (Mec A) y
// coordinador_cadenas_valor (Mec B). Solo estos ven los botones de alta/edición;
// el resto (si llega por URL) ve la matriz en solo lectura. La protección real
// es RLS.
const SUPERVISOR_PERFILES = [
  "asesora_politicas_publicas",
  "coordinador_cadenas_valor",
] as const;

type Entidad = { id: string; nombre: string; mecanismo: "A" | "B" | null };

type Bucket = { codigo: string; desc: string; rows: MatrizRow[] };

/**
 * B1-03 — Alta de indicadores de resultado ADICIONALES por el supervisor.
 * El supervisor elige una entidad (lista recortada por RLS), ve su matriz de
 * resultado en solo lectura (sin avance) y agrega indicadores adicionales,
 * reusando AddIndicadorDialog. El INSERT va a indicador_resultado.
 */
export function SupervisorIndicadoresResultadoPanel() {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const [entidadId, setEntidadId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState<Nivel | null>(null);
  const [editRow, setEditRow] = useState<MatrizRow | null>(null);

  const esSupervisor = !!usuario && (SUPERVISOR_PERFILES as readonly string[]).includes(usuario.perfil);

  // Lista de entidades recortada por RLS (puede_ver_entidad()); no se hardcodea
  // rol -> mecanismo.
  const { data: entidades = [], isLoading: loadingEnt } = useQuery({
    queryKey: ["sup-ir-entidades"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo")
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as Entidad[];
    },
  });

  const selId = entidadId ?? entidades[0]?.id ?? null;
  const entidadSel = useMemo(() => entidades.find((e) => e.id === selId) ?? null, [entidades, selId]);

  const { data: matriz = [], isLoading: loadingMatriz } = useQuery({
    queryKey: ["sup-ir-matriz", selId],
    enabled: !!selId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_matriz_indicadores")
        .select("*")
        .eq("entidad_id", selId!)
        .order("nivel_orden", { ascending: true })
        .order("nivel_codigo", { ascending: true, nullsFirst: false })
        .order("codigo_indicador", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MatrizRow[];
    },
  });

  // Resultados / productos de la entidad seleccionada: alimentan los selects del
  // diálogo (nivel intermedio -> resultado; nivel producto -> producto).
  const { data: resultados = [] } = useQuery({
    queryKey: ["sup-ir-resultados", selId],
    enabled: !!selId,
    queryFn: async () => {
      const { data } = await supabase
        .from("resultados")
        .select("id, codigo, descripcion")
        .eq("entidad_id", selId!)
        .order("codigo");
      return data ?? [];
    },
  });
  const resultadoIds = useMemo(() => resultados.map((r) => r.id), [resultados]);
  const { data: productos = [] } = useQuery({
    queryKey: ["sup-ir-productos", resultadoIds],
    enabled: resultadoIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("productos")
        .select("id, codigo, descripcion, resultado_id")
        .in("resultado_id", resultadoIds)
        .order("codigo");
      return data ?? [];
    },
  });

  const grouped = useMemo(() => {
    const by: Record<Nivel, MatrizRow[]> = { impacto: [], final: [], intermedio: [], producto: [] };
    matriz.forEach((m) => { by[m.nivel]?.push(m); });
    return by;
  }, [matriz]);

  const bucketsFor = (nivel: Nivel): Bucket[] => {
    const rows = grouped[nivel];
    if (!rows.length) return [];
    if (nivel === "intermedio" || nivel === "producto") {
      const keyOf = (m: MatrizRow) => (nivel === "intermedio" ? m.resultado_id : m.producto_id) ?? "_";
      const map = new Map<string, Bucket>();
      rows.forEach((m) => {
        const k = keyOf(m);
        const prev = map.get(k) ?? { codigo: m.nivel_codigo ?? "", desc: m.nivel_desc ?? "", rows: [] };
        prev.rows.push(m);
        map.set(k, prev);
      });
      return Array.from(map.values());
    }
    return [{ codigo: rows[0].nivel_codigo ?? "", desc: rows[0].nivel_desc ?? "", rows }];
  };

  return (
    <div className="p-6 space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Indicadores de resultado (adicionales)</h1>
          <p className="text-sm text-muted-foreground max-w-3xl">
            Elige una entidad para ver su matriz de indicadores de resultado (definición, solo
            lectura) y agregar indicadores adicionales. El avance lo reporta la entidad en su
            reporte semestral.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground">Entidad</label>
          <Select value={selId ?? ""} onValueChange={(v) => setEntidadId(v)} disabled={loadingEnt || entidades.length === 0}>
            <SelectTrigger className="w-[280px]"><SelectValue placeholder="Seleccionar entidad…" /></SelectTrigger>
            <SelectContent>
              {entidades.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.nombre}{e.mecanismo ? ` · Mec ${e.mecanismo}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>

      {loadingEnt ? (
        <div className="text-sm text-muted-foreground p-6">Cargando entidades…</div>
      ) : entidades.length === 0 ? (
        <div className="text-sm text-muted-foreground p-6 border rounded-md text-center">
          No hay entidades visibles para tu perfil.
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            {entidadSel?.mecanismo && (
              <Badge variant="outline" className="text-[10px]">Mec {entidadSel.mecanismo}</Badge>
            )}
            <span className="text-sm font-medium">{entidadSel?.nombre ?? "—"}</span>
          </div>

          {loadingMatriz ? (
            <div className="text-sm text-muted-foreground p-6">Cargando matriz…</div>
          ) : (
            NIVEL_ORDER.map((nivel) => {
              const buckets = bucketsFor(nivel);
              return (
                <Card key={nivel}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm uppercase tracking-wide">{NIVEL_LABEL[nivel]}</span>
                        <span className="text-xs text-muted-foreground">({grouped[nivel].length})</span>
                      </div>
                      {esSupervisor && (
                        <Button size="sm" variant="ghost" onClick={() => setAddOpen(nivel)} disabled={!selId}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> Agregar
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  {buckets.length > 0 && (
                    <CardContent className="space-y-4">
                      {buckets.map((b, bi) => (
                        <div key={bi} className="space-y-2">
                          {(b.codigo || b.desc) && (
                            <div className="text-xs font-semibold bg-muted/40 px-2 py-1 rounded">
                              {b.codigo}{b.desc ? ` — ${b.desc}` : ""}
                            </div>
                          )}
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="bg-muted/30 text-left">
                                  <th className="border p-1 min-w-[200px]">Indicador</th>
                                  <th className="border p-1 w-20">Unidad</th>
                                  <th className="border p-1 w-20">L. base</th>
                                  <th className="border p-1 w-20">Meta</th>
                                  <th className="border p-1 min-w-[160px]">Medio verif.</th>
                                  <th className="border p-1 min-w-[140px]">Supuestos</th>
                                  {esSupervisor && <th className="border p-1 w-10"></th>}
                                </tr>
                              </thead>
                              <tbody>
                                {b.rows.map((m) => (
                                  <tr key={m.indicador_id} className="align-top">
                                    <td className="border p-1">
                                      <div className="font-medium">{m.codigo_indicador}</div>
                                      <div className="whitespace-pre-wrap text-muted-foreground">{m.descripcion || "—"}</div>
                                    </td>
                                    <td className="border p-1">{m.unidad_medida ?? "—"}</td>
                                    <td className="border p-1">{m.linea_base ?? "—"}</td>
                                    <td className="border p-1">{m.meta ?? "—"}</td>
                                    <td className="border p-1 whitespace-pre-wrap">{m.medio_verificacion ?? "—"}</td>
                                    <td className="border p-1 whitespace-pre-wrap">{m.supuesto ?? "—"}</td>
                                    {esSupervisor && (
                                      <td className="border p-1 text-center">
                                        <Button
                                          size="icon"
                                          variant="ghost"
                                          className="h-6 w-6"
                                          title="Editar indicador"
                                          onClick={() => setEditRow(m)}
                                        >
                                          <Pencil className="h-3 w-3" />
                                        </Button>
                                      </td>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  )}
                </Card>
              );
            })
          )}
        </>
      )}

      {esSupervisor && selId && (
        <AddIndicadorDialog
          open={addOpen !== null || editRow !== null}
          nivel={addOpen}
          editRow={editRow}
          onClose={() => { setAddOpen(null); setEditRow(null); }}
          entidadId={selId}
          resultados={resultados}
          productos={productos}
          matriz={matriz}
          onCreated={() => {
            setAddOpen(null);
            setEditRow(null);
            qc.invalidateQueries({ queryKey: ["sup-ir-matriz", selId] });
          }}
        />
      )}
    </div>
  );
}
