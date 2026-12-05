import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  BloquesDia,
  BotonPdf,
  ComoLeer,
  DiasUso,
  EncabezadoImpresion,
  EncabezadosDias,
  EnQueTrabajo,
  EstadoCelda,
  EstiloImpresion,
  FilasEstado,
  FiltrosTabla,
  MecBadge,
  normalizar,
  PanelEntidadesUso,
  SelectorRango,
  useFiltrosEntidades,
  useImprimirPdf,
  useRangoUso,
} from "@/components/uso-vista";
import { BotonCompartirEnlace } from "@/components/uso-enlaces";
import { useAuth } from "@/lib/auth-context";
import { formatFechaNumerica } from "@/lib/fecha";
import { PERFIL_LABEL, type PerfilUsuario } from "@/lib/perfiles";
import {
  accionLegible,
  agruparPorDia,
  estadoPorDias,
  fetchUsoDiario,
  fetchUsoEntidad,
  fetchUsoEventosEntidad,
  fetchUsoUsuario,
  horaLima,
  tablaLegible,
  type Rango,
  type UsoEntidadRow,
  type UsoUsuarioRow,
} from "@/lib/uso-plataforma";

export const Route = createFileRoute("/_authenticated/dashboard/admin/uso")({
  component: Page,
  head: () => ({ meta: [{ title: "Uso de la plataforma · Admin" }] }),
});

function Page() {
  const { usuario } = useAuth();
  if (!usuario || usuario.perfil !== "admin") {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Esta pantalla corresponde al perfil Administrador de Plataforma.
      </div>
    );
  }
  return <UsoPlataforma />;
}

// Rango, filtros, gráficas, tops, notas, tabla y PDF son los de la vista
// compartida (components/uso-vista); aquí va lo que solo ve el admin: la
// columna Usuarios, la pestaña Equipo del Programa y el panel lateral con
// personas y eventos.
function UsoPlataforma() {
  const r = useRangoUso();
  const { rango, dias } = r;
  const filtros = useFiltrosEntidades();
  const filtrosEquipo = useFiltrosEntidades();
  const [entidadSel, setEntidadSel] = useState<UsoEntidadRow | null>(null);
  const [tab, setTab] = useState("entidades");
  const { imprimiendo, generadoEn, descargarPdf } = useImprimirPdf(() => {
    setEntidadSel(null);
    setTab("entidades");
  });

  const entidadesQ = useQuery({
    queryKey: ["uso-entidad", rango?.desde, rango?.hasta],
    enabled: !!rango,
    queryFn: () => fetchUsoEntidad(rango!),
  });
  const diarioQ = useQuery({
    queryKey: ["uso-diario", rango?.desde, rango?.hasta],
    enabled: !!rango,
    queryFn: () => fetchUsoDiario(rango!),
  });
  const usuariosQ = useQuery({
    queryKey: ["uso-usuario", rango?.desde, rango?.hasta],
    enabled: !!rango,
    queryFn: () => fetchUsoUsuario(rango!),
  });

  const equipoTodo = useMemo(
    () => (usuariosQ.data ?? []).filter((u) => !u.entidad_id),
    [usuariosQ.data],
  );
  const equipo = useMemo(() => {
    const q = normalizar(filtrosEquipo.busca.trim());
    const { estado, soloMov } = filtrosEquipo;
    return equipoTodo.filter(
      (u) =>
        (!q || normalizar(u.usuario).includes(q) || normalizar(u.email).includes(q)) &&
        (estado === "todos" ||
          estadoPorDias(u.dias_sin_movimiento, u.ultimo_movimiento) === estado) &&
        (!soloMov || u.dias_uso > 0),
    );
  }, [equipoTodo, filtrosEquipo]);
  const usuariosEntidad = useMemo(
    () =>
      (usuariosQ.data ?? []).filter((u) => entidadSel && u.entidad_id === entidadSel.entidad_id),
    [usuariosQ.data, entidadSel],
  );

  return (
    <TooltipProvider>
      <EstiloImpresion />
      <div className="uso-print space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              Uso de la plataforma
              <span className="hidden print:inline"> · Monitoreo demo</span>
            </h1>
            <p className="text-sm text-muted-foreground">
              En qué días entra y trabaja cada entidad. Se cuentan días, no guardados.
            </p>
            <EncabezadoImpresion rango={rango} filtros={filtros} generadoEn={generadoEn} />
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <BotonCompartirEnlace />
            <BotonPdf onClick={descargarPdf} disabled={!rango || imprimiendo} />
          </div>
        </div>

        <SelectorRango r={r} filtros={filtros} />

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="print:hidden">
            <TabsTrigger value="entidades">Entidades</TabsTrigger>
            <TabsTrigger value="equipo">Equipo del Programa</TabsTrigger>
          </TabsList>

          <TabsContent value="entidades">
            <PanelEntidadesUso
              rango={rango}
              dias={dias}
              entidadesTodas={entidadesQ.data}
              entidadesCargando={entidadesQ.isLoading}
              entidadesError={entidadesQ.error}
              diario={diarioQ.data}
              diarioCargando={diarioQ.isLoading}
              diarioError={diarioQ.error}
              filtros={filtros}
              onSelectEntidad={setEntidadSel}
              imprimiendo={imprimiendo}
              columnaUsuarios={{
                titulo: "Usuarios",
                celda: (e) => `${e.usuarios_con_uso}/${e.usuarios_total}`,
              }}
              notaClic="Clic en una entidad para ver sus usuarios y el detalle por día."
            />
          </TabsContent>

          <TabsContent value="equipo" className="space-y-3">
            <ComoLeer porPersona />
            <FiltrosTabla
              busca={filtrosEquipo.busca}
              setBusca={filtrosEquipo.setBusca}
              placeholder="Buscar persona…"
              estado={filtrosEquipo.estado}
              setEstado={filtrosEquipo.setEstado}
              soloMov={filtrosEquipo.soloMov}
              setSoloMov={filtrosEquipo.setSoloMov}
              contador={
                usuariosQ.data
                  ? `Mostrando ${equipo.length} de ${equipoTodo.length} personas`
                  : null
              }
            />
            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <TablaUsuarios
                  filas={equipo}
                  loading={usuariosQ.isLoading}
                  error={usuariosQ.error}
                  sinRango={!rango}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <Sheet open={!!entidadSel} onOpenChange={(o) => !o && setEntidadSel(null)}>
          <SheetContent className="w-full sm:max-w-3xl overflow-y-auto">
            {entidadSel && rango && (
              <PanelEntidad
                entidad={entidadSel}
                rango={rango}
                usuarios={usuariosEntidad}
                usuariosLoading={usuariosQ.isLoading}
              />
            )}
          </SheetContent>
        </Sheet>
      </div>
    </TooltipProvider>
  );
}

function PanelEntidad({
  entidad,
  rango,
  usuarios,
  usuariosLoading,
}: {
  entidad: UsoEntidadRow;
  rango: Rango;
  usuarios: UsoUsuarioRow[];
  usuariosLoading: boolean;
}) {
  const eventosQ = useQuery({
    queryKey: ["uso-eventos", entidad.entidad_id, rango.desde, rango.hasta],
    queryFn: () => fetchUsoEventosEntidad(entidad.entidad_id, rango),
  });
  const dias = useMemo(() => agruparPorDia(eventosQ.data ?? []), [eventosQ.data]);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const alternar = (k: string) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <div className="space-y-5">
      <SheetHeader>
        <SheetTitle className="flex items-center gap-2">
          {entidad.entidad} <MecBadge m={entidad.mecanismo} />
        </SheetTitle>
        <SheetDescription>
          Del {formatFechaNumerica(rango.desde)} al {formatFechaNumerica(rango.hasta)}
        </SheetDescription>
      </SheetHeader>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Usuarios</h3>
        <div className="rounded-md border overflow-x-auto">
          <TablaUsuarios
            filas={usuarios}
            loading={usuariosLoading}
            error={null}
            sinRango={false}
            compacta
          />
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Actividad por día</h3>
        <p className="text-xs text-muted-foreground">
          Aquí se ve cada guardado por separado. Un mismo &apos;Guardar&apos; puede escribir varias
          líneas (una por actividad).
        </p>
        <div className="rounded-md border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2 w-6"></th>
                <th className="p-2 text-left">Fecha</th>
                <th className="p-2 text-left">Usuario</th>
                <th className="p-2 text-left">Primera</th>
                <th className="p-2 text-left">Última</th>
                <th className="p-2 text-left">Bloques</th>
              </tr>
            </thead>
            <tbody>
              <FilasEstado
                cols={6}
                loading={eventosQ.isLoading}
                error={eventosQ.error}
                vacio={!eventosQ.isLoading && dias.length === 0}
                textoVacio="Sin movimientos en el periodo"
              />
              {dias.map((d) => {
                const abierto = abiertos.has(d.clave);
                return (
                  <FilaDia
                    key={d.clave}
                    abierto={abierto}
                    onToggle={() => alternar(d.clave)}
                    dia={d}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function FilaDia({
  dia,
  abierto,
  onToggle,
}: {
  dia: ReturnType<typeof agruparPorDia>[number];
  abierto: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr className="border-t cursor-pointer hover:bg-muted/30 align-top" onClick={onToggle}>
        <td className="p-2 text-muted-foreground">
          {abierto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </td>
        <td className="p-2 tabular-nums whitespace-nowrap">{formatFechaNumerica(dia.fecha)}</td>
        <td className="p-2">{dia.usuario}</td>
        <td className="p-2 tabular-nums">{horaLima(dia.primera)}</td>
        <td className="p-2 tabular-nums">{horaLima(dia.ultima)}</td>
        <td className="p-2">
          <BloquesDia bloques={dia.chips.map((c) => c.bloque)} />
        </td>
      </tr>
      {abierto && (
        <tr className="bg-muted/20">
          <td></td>
          <td colSpan={5} className="p-2">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1 pr-3 text-left font-medium">Hora</th>
                  <th className="py-1 pr-3 text-left font-medium">Bloque</th>
                  <th className="py-1 pr-3 text-left font-medium">Qué</th>
                  <th className="py-1 text-left font-medium">Acción</th>
                </tr>
              </thead>
              <tbody>
                {dia.eventos.map((e) => (
                  <tr key={e.evento_id} className="border-t border-border/50">
                    <td className="py-1 pr-3 tabular-nums">{horaLima(e.fecha_hora)}</td>
                    <td className="py-1 pr-3">{e.bloque ?? "Otros"}</td>
                    <td className="py-1 pr-3">{tablaLegible(e.tabla)}</td>
                    <td className="py-1">{accionLegible(e.accion, e.bloque)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </td>
        </tr>
      )}
    </>
  );
}

function TablaUsuarios({
  filas,
  loading,
  error,
  sinRango,
  compacta = false,
}: {
  filas: UsoUsuarioRow[];
  loading: boolean;
  error: unknown;
  sinRango: boolean;
  compacta?: boolean;
}) {
  const cols = compacta ? 5 : 6;
  return (
    <table className="w-full text-sm">
      <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
        <tr>
          <th className="p-2 text-left">{compacta ? "Usuario" : "Persona"}</th>
          {!compacta && <th className="p-2 text-left">Perfil</th>}
          <EncabezadosDias />
        </tr>
      </thead>
      <tbody>
        <FilasEstado
          cols={cols}
          loading={loading}
          error={error}
          vacio={!sinRango && !loading && filas.length === 0}
          textoVacio="Sin usuarios"
        />
        {filas.map((u) => (
          <tr key={u.usuario_id} className="border-t align-top">
            <td className="p-2">
              <div className="font-medium">{u.usuario || u.email || "—"}</div>
              {u.usuario && u.email && (
                <div className="text-xs text-muted-foreground">{u.email}</div>
              )}
            </td>
            {!compacta && (
              <td className="p-2 text-xs">
                {PERFIL_LABEL[u.perfil as PerfilUsuario] ?? u.perfil ?? "—"}
              </td>
            )}
            <td className="p-2 text-right">
              <DiasUso dias={u.dias_uso} guardando={u.dias_con_trabajo} />
            </td>
            <td className="p-2 tabular-nums">{formatFechaNumerica(u.ultimo_movimiento)}</td>
            <td className="p-2">
              <EnQueTrabajo txt={u.en_que_trabajo} />
            </td>
            <td className="p-2">
              <EstadoCelda
                estado={estadoPorDias(u.dias_sin_movimiento, u.ultimo_movimiento)}
                ultimo={u.ultimo_movimiento}
                dias={u.dias_sin_movimiento}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
