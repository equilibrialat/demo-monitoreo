import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Search, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type MecFilter = "Todos" | "A" | "B";

type EntidadRow = {
  id: string;
  nombre: string;
  mecanismo: "A" | "B";
  region: string | null;
  cadena_valor: string | null;
};

// Destino del drill-in al elegir una entidad. "conciliacion" aterriza en la ruta
// índice del shell (pestaña de aterrizaje = Conciliación); "bancos" aterriza
// directamente en la pestaña Auxiliar de bancos.
export type DestinoEntidad = "conciliacion" | "bancos";

const DESTINO_TO: Record<DestinoEntidad, string> = {
  conciliacion: "/dashboard/administracion/entidad/$entidadId",
  bancos: "/dashboard/administracion/entidad/$entidadId/bancos",
};

/**
 * Lista/selector de entidades para el rol Administración (Persona C). Fuente
 * única, parametrizada por `destino`: la reutilizan las tres entradas planas del
 * sidebar (Entidades, Auxiliar de bancos, Conciliación bancaria) para aterrizar
 * en la pestaña correspondiente del shell con el mínimo de clics. Solo SELECT;
 * degrada a estado vacío limpio si el RLS no devuelve filas.
 */
export function AdministracionEntidadesLista({
  destino,
  titulo,
  subtitulo,
}: {
  destino: DestinoEntidad;
  titulo: string;
  subtitulo: string;
}) {
  const [mec, setMec] = useState<MecFilter>("Todos");
  const [q, setQ] = useState("");

  const { data = [], isLoading } = useQuery<EntidadRow[]>({
    queryKey: ["admin-entidades-lector"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entidades")
        .select("id, nombre, mecanismo, region, cadena_valor, is_demo")
        .order("nombre", { ascending: true });
      if (error) throw error;
      return ((data ?? []) as Array<EntidadRow & { is_demo: boolean }>)
        .filter((e) => !e.is_demo)
        .map(({ is_demo: _omit, ...rest }) => rest);
    },
  });

  const filtradas = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.filter((e) => {
      if (mec !== "Todos" && String(e.mecanismo).toUpperCase() !== mec) return false;
      if (!needle) return true;
      return [e.nombre, e.region, e.cadena_valor]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(needle));
    });
  }, [data, mec, q]);

  const to = DESTINO_TO[destino];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{titulo}</h1>
        <p className="text-sm text-muted-foreground">{subtitulo}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre, región o cadena…"
            className="pl-8"
          />
        </div>
        <Select value={mec} onValueChange={(v) => setMec(v as MecFilter)}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Todos">Todos los mecanismos</SelectItem>
            <SelectItem value="A">Mecanismo A</SelectItem>
            <SelectItem value="B">Mecanismo B</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 text-sm text-muted-foreground">Cargando entidades…</div>
          ) : data.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">Sin datos visibles para este rol.</div>
          ) : filtradas.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">
              Ninguna entidad coincide con la búsqueda.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {filtradas.map((e) => (
                <li key={e.id}>
                  <Link
                    to={to}
                    params={{ entidadId: e.id }}
                    className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-accent/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-foreground">{e.nombre}</span>
                        <Badge variant="outline" className="shrink-0">
                          Mec. {e.mecanismo}
                        </Badge>
                      </div>
                      {(e.region || e.cadena_valor) && (
                        <p className="truncate text-xs text-muted-foreground">
                          {[e.region, e.cadena_valor].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">{filtradas.length} entidad(es).</p>
    </div>
  );
}
