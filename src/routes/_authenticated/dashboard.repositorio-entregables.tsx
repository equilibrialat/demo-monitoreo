import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Building2, Check, ChevronsUpDown, ExternalLink, Lock, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { PERFIL_DASHBOARD, type PerfilUsuario } from "@/lib/perfiles";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { hrefExterno } from "@/components/contratos-tablero";

export const Route = createFileRoute("/_authenticated/dashboard/repositorio-entregables")({
  component: Page,
  head: () => ({ meta: [{ title: "Repositorio de entregables — Monitoreo demo" }] }),
});

// Repositorio de entregables — pantalla única read-only de seguimiento técnico
// de entregables (productos de contrato). Jerarquía en acordeón, colapsada por
// defecto: Entidad › Contrato › Producto. Fuente ÚNICA de datos: la vista
// `v_repositorio_entregables` (security_invoker=on). Es un repositorio puramente
// técnico: NO muestra nada financiero (montos, saldos, fuente, tipo de gasto).
// La visibilidad efectiva la gobierna la RLS de la vista (p. ej. el CORE solo ve
// su roster Mec B); este archivo no crea ni altera datos ni policies.

type Mecanismo = "A" | "B";

// La vista no está en los tipos generados de Supabase → cast local con
// `(supabase as any)`, sin regenerar tipos (regla de oro: el FE no toca la BD).
type RepoRow = {
  entidad_id: string;
  entidad: string;
  mecanismo: Mecanismo;
  contrato_id: string;
  num_contrato: string;
  contrato_producto_id: string;
  num_producto: number;
  producto: string | null;
  url_entregable: string | null;
  remitido: boolean;
  is_demo: boolean;
};

// Mecanismo fijo por rol (el filtro NO es elegible para estos perfiles): el CORE
// y el coordinador de cadenas ven Mec B; la asesora de políticas ve Mec A.
const MEC_FIJO: Partial<Record<PerfilUsuario, Mecanismo>> = {
  coordinador_regional: "B", // CORE — su roster Mec B (RLS lo acota)
  coordinador_cadenas_valor: "B", // Iván — todo Mec B
  asesora_politicas_publicas: "A", // Claudia — todo Mec A
};

// Roles con toggle A/B (ven ambos mecanismos, uno a la vez): MEL, Administración,
// Dirección General, y el admin de plataforma (superusuario).
const ROLES_TOGGLE: PerfilUsuario[] = [
  "responsable_mel",
  "responsable_administracion",
  "direccion_general",
  "admin",
];

const ROLES_CONSUMIDORES: PerfilUsuario[] = [
  "coordinador_regional",
  "coordinador_cadenas_valor",
  "asesora_politicas_publicas",
  ...ROLES_TOGGLE,
];

function Page() {
  const { usuario } = useAuth();
  // Gate de frontend por rol (visibilidad); la protección real de datos es RLS.
  // El resto de roles llega por URL directa → se redirige a su dashboard.
  if (usuario && !ROLES_CONSUMIDORES.includes(usuario.perfil)) {
    return <Navigate to={PERFIL_DASHBOARD[usuario.perfil]} replace />;
  }
  if (!usuario) return null;
  return <Repositorio perfil={usuario.perfil} />;
}

type ContratoGrupo = {
  contrato_id: string;
  num_contrato: string;
  productos: RepoRow[];
  remitidos: number;
};
type EntidadGrupo = {
  entidad_id: string;
  entidad: string;
  contratos: ContratoGrupo[];
  totalProductos: number;
  remitidos: number;
};

function plural(n: number, sing: string, plur: string) {
  return `${n} ${n === 1 ? sing : plur}`;
}

function Repositorio({ perfil }: { perfil: PerfilUsuario }) {
  const mecFijo = MEC_FIJO[perfil] ?? null;
  const puedeAlternar = mecFijo === null;
  const [mecToggle, setMecToggle] = useState<Mecanismo>("A");
  const mecanismo: Mecanismo = mecFijo ?? mecToggle;

  // Filtros de la barra superior.
  const [entSel, setEntSel] = useState<string[]>([]); // entidad_id[] (multi)
  const [entPickerOpen, setEntPickerOpen] = useState(false);
  const [verRemitido, setVerRemitido] = useState(true);
  const [verNoRemitido, setVerNoRemitido] = useState(true);
  const [busqueda, setBusqueda] = useState("");

  // Estado de apertura del acordeón (por nivel). Arranca vacío → todo colapsado.
  const [openEnt, setOpenEnt] = useState<string[]>([]);
  const [openCon, setOpenCon] = useState<string[]>([]);

  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ["repo-entregables", mecanismo],
    queryFn: async (): Promise<RepoRow[]> => {
      const { data, error } = await (supabase as any)
        .from("v_repositorio_entregables")
        .select(
          "entidad_id, entidad, mecanismo, contrato_id, num_contrato, contrato_producto_id, num_producto, producto, url_entregable, remitido, is_demo",
        )
        .eq("is_demo", false)
        .eq("mecanismo", mecanismo)
        .order("entidad", { ascending: true })
        .order("num_contrato", { ascending: true })
        .order("num_producto", { ascending: true });
      if (error) throw error;
      return (data ?? []) as RepoRow[];
    },
  });

  // Opciones del selector de entidad: solo las que la vista devuelve para este
  // usuario (la RLS ya recorta). Derivadas del dataset del mecanismo activo,
  // independientes de los demás filtros para poder cambiar la selección.
  const entidadOpts = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) if (!m.has(r.entidad_id)) m.set(r.entidad_id, r.entidad);
    return Array.from(m, ([id, nombre]) => ({ id, nombre })).sort((a, b) =>
      a.nombre.localeCompare(b.nombre, "es"),
    );
  }, [rows]);

  // Filtrado por entidad / estado (chips) / búsqueda de texto.
  const q = busqueda.trim().toLowerCase();
  const filteredRows = useMemo(() => {
    const entSet = new Set(entSel);
    const anyStatus = verRemitido || verNoRemitido; // ambos off = mostrar todo
    return rows.filter((r) => {
      if (entSet.size > 0 && !entSet.has(r.entidad_id)) return false;
      if (anyStatus && !(r.remitido ? verRemitido : verNoRemitido)) return false;
      if (q) {
        const enProducto = (r.producto ?? "").toLowerCase().includes(q);
        const enContrato = r.num_contrato.toLowerCase().includes(q);
        if (!enProducto && !enContrato) return false;
      }
      return true;
    });
  }, [rows, entSel, verRemitido, verNoRemitido, q]);

  // Agrupación jerárquica Entidad › Contrato › Producto. La vista ya viene
  // ordenada por entidad, num_contrato y num_producto; preservamos ese orden.
  const grupos = useMemo<EntidadGrupo[]>(() => {
    const ents = new Map<string, EntidadGrupo>();
    const cons = new Map<string, ContratoGrupo>();
    for (const r of filteredRows) {
      let e = ents.get(r.entidad_id);
      if (!e) {
        e = { entidad_id: r.entidad_id, entidad: r.entidad, contratos: [], totalProductos: 0, remitidos: 0 };
        ents.set(r.entidad_id, e);
      }
      const conKey = `${r.entidad_id}::${r.contrato_id}`;
      let c = cons.get(conKey);
      if (!c) {
        c = { contrato_id: r.contrato_id, num_contrato: r.num_contrato, productos: [], remitidos: 0 };
        cons.set(conKey, c);
        e.contratos.push(c);
      }
      c.productos.push(r);
      e.totalProductos += 1;
      if (r.remitido) {
        c.remitidos += 1;
        e.remitidos += 1;
      }
    }
    return Array.from(ents.values());
  }, [filteredRows]);

  const totalEntidades = grupos.length;
  const totalContratos = useMemo(
    () => grupos.reduce((n, g) => n + g.contratos.length, 0),
    [grupos],
  );
  const totalProductos = filteredRows.length;
  const totalRemitidos = useMemo(
    () => filteredRows.filter((r) => r.remitido).length,
    [filteredRows],
  );

  // Con búsqueda activa, auto-expandir los nodos con coincidencias (si no, el
  // resultado quedaría escondido tras un acordeón colapsado). Sin búsqueda, el
  // acordeón respeta la apertura manual y arranca colapsado.
  const searchActive = q.length > 0;
  const entValue = searchActive ? grupos.map((g) => g.entidad_id) : openEnt;
  const conValue = searchActive
    ? grupos.flatMap((g) => g.contratos.map((c) => c.contrato_id))
    : openCon;

  const toggleEnt = (id: string) =>
    setEntSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold flex items-center gap-2">
          Repositorio de entregables
          <span className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
            <Lock className="h-3 w-3" /> Solo lectura
          </span>
        </h1>
        <p className="text-sm text-muted-foreground">
          Entregables (productos de contrato) por entidad y contrato. El enlace lleva al archivo
          remitido; los productos sin archivo figuran como no remitidos.
        </p>
      </header>

      {/* BARRA DE FILTROS */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* a. Mecanismo: toggle A/B solo para roles sin mecanismo fijo. */}
            {puedeAlternar ? (
              <div className="min-w-[160px]">
                <Select value={mecanismo} onValueChange={(v) => setMecToggle(v as Mecanismo)}>
                  <SelectTrigger aria-label="Mecanismo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="A">Mecanismo A</SelectItem>
                    <SelectItem value="B">Mecanismo B</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <Badge variant="secondary" className="h-9 px-3 text-sm">
                Mecanismo {mecanismo}
              </Badge>
            )}

            {/* b. Selector de entidad (multi-selección con búsqueda). Poblado solo
                con las entidades que la vista devuelve para este usuario. */}
            <Popover open={entPickerOpen} onOpenChange={setEntPickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="min-w-[220px] justify-between font-normal"
                >
                  <span className={entSel.length ? "" : "text-muted-foreground"}>
                    {entSel.length === 0
                      ? "Todas las entidades"
                      : plural(entSel.length, "entidad seleccionada", "entidades seleccionadas")}
                  </span>
                  <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0 ml-2" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="p-0 w-[320px]" align="start">
                <Command>
                  <CommandInput placeholder="Buscar entidad…" />
                  <CommandList>
                    <CommandEmpty>Sin coincidencias.</CommandEmpty>
                    <CommandGroup>
                      {entidadOpts.map((e) => {
                        const sel = entSel.includes(e.id);
                        return (
                          <CommandItem key={e.id} value={e.nombre} onSelect={() => toggleEnt(e.id)}>
                            <Check className={cn("mr-2 h-3.5 w-3.5", sel ? "opacity-100" : "opacity-0")} />
                            <span className="truncate">{e.nombre}</span>
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>

            {/* c. Chips de estado: remitido / no remitido. */}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={verRemitido ? "default" : "outline"}
                onClick={() => setVerRemitido((v) => !v)}
                aria-pressed={verRemitido}
              >
                Remitido
              </Button>
              <Button
                type="button"
                size="sm"
                variant={verNoRemitido ? "default" : "outline"}
                onClick={() => setVerNoRemitido((v) => !v)}
                aria-pressed={verNoRemitido}
              >
                No remitido
              </Button>
            </div>

            {/* d. Búsqueda por texto (nombre de producto o N° de contrato). */}
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar producto o N° de contrato…"
                className="pl-8"
              />
            </div>
          </div>

          {/* Chips de entidades seleccionadas (removibles). */}
          {entSel.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {entSel.map((id) => {
                const nombre = entidadOpts.find((e) => e.id === id)?.nombre ?? id;
                return (
                  <Badge key={id} variant="secondary" className="gap-1 font-normal">
                    {nombre}
                    <button
                      type="button"
                      onClick={() => toggleEnt(id)}
                      aria-label={`Quitar ${nombre}`}
                      className="rounded-sm hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                );
              })}
              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setEntSel([])}>
                Limpiar
              </Button>
            </div>
          )}

          {/* Resumen del recorte actual. */}
          <div className="text-xs text-muted-foreground">
            {plural(totalEntidades, "entidad", "entidades")} · {plural(totalContratos, "contrato", "contratos")}{" "}
            · {plural(totalProductos, "producto", "productos")} · {totalRemitidos} remitidos
          </div>
        </CardContent>
      </Card>

      {/* JERARQUÍA EN ACORDEÓN — colapsada por defecto */}
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : isError ? (
        <p className="text-sm text-red-700">
          No se pudieron cargar los entregables. Si el problema persiste, puede tratarse de un
          permiso de lectura (RLS) sobre las entidades visibles para tu rol.
        </p>
      ) : grupos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {rows.length === 0
            ? `Sin entregables visibles para tu rol en el Mecanismo ${mecanismo}.`
            : "Ningún entregable coincide con los filtros aplicados."}
        </p>
      ) : (
        <Accordion
          type="multiple"
          value={entValue}
          onValueChange={(v) => {
            if (!searchActive) setOpenEnt(v);
          }}
          className="rounded-md border divide-y"
        >
          {grupos.map((g) => (
            <AccordionItem key={g.entidad_id} value={g.entidad_id} className="border-b-0 px-3">
              <AccordionTrigger className="hover:no-underline">
                <div className="flex flex-1 items-center gap-2 pr-2 text-left">
                  <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="font-medium">{g.entidad}</span>
                  <span className="ml-auto text-xs font-normal text-muted-foreground">
                    {plural(g.contratos.length, "contrato", "contratos")} ·{" "}
                    {plural(g.totalProductos, "producto", "productos")} · {g.remitidos} remitidos
                  </span>
                </div>
              </AccordionTrigger>
              <AccordionContent className="pb-2">
                {/* Nivel 2: Contrato */}
                <Accordion
                  type="multiple"
                  value={conValue}
                  onValueChange={(v) => {
                    if (!searchActive) setOpenCon(v);
                  }}
                  className="ml-2 border-l pl-2"
                >
                  {g.contratos.map((c) => (
                    <AccordionItem key={c.contrato_id} value={c.contrato_id} className="border-b-0">
                      <AccordionTrigger className="py-2 hover:no-underline">
                        <div className="flex flex-1 items-center gap-2 pr-2 text-left">
                          <span className="font-mono text-sm">{c.num_contrato}</span>
                          <span className="ml-auto text-xs font-normal text-muted-foreground">
                            {plural(c.productos.length, "producto", "productos")} · {c.remitidos} remitidos
                          </span>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="pb-2">
                        {/* Nivel 3: Producto */}
                        <ul className="space-y-1">
                          {c.productos.map((p) => (
                            <li
                              key={p.contrato_producto_id}
                              className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-muted/50"
                            >
                              <span className="font-mono text-xs text-muted-foreground shrink-0">
                                P{p.num_producto}
                              </span>
                              <span className="text-sm flex-1 min-w-0 truncate">
                                {p.producto ?? "—"}
                              </span>
                              {p.remitido && p.url_entregable ? (
                                <a
                                  href={hrefExterno(p.url_entregable)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Ver entregable"
                                  className="inline-flex items-center gap-1 text-sm text-primary hover:underline shrink-0"
                                >
                                  Ver archivo
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : (
                                <Badge variant="outline" className="text-muted-foreground shrink-0">
                                  No remitido
                                </Badge>
                              )}
                            </li>
                          ))}
                        </ul>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}
