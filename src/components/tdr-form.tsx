import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { limpiarMonto, formatMontoDisplay } from "@/lib/monto-mask";
import { useParamsContratos } from "@/lib/system-config";
import { TdrHistorialTabla } from "@/components/tdr-historial";
import {
  actualizarTdr,
  calcularCadenaTdr,
  crearTdr,
  enviarTdr,
  fetchTdrDetalle,
  guardarProductosTdr,
  observadorDesdeEventos,
  mensajeErrorTdr,
  perfilTdrLabel,
  QK_TDR,
  QK_TDR_CADENA,
  QK_TDR_CAMPANA,
  QK_TDR_CONTRATOS,
  QK_TDR_DETALLE,
  QK_TDR_PENDIENTES,
  type BorradorTdr,
  type MecanismoTdr,
  type ProductoBorrador,
} from "@/lib/tdr";

// ─────────────────────────────────────────────────────────────────────────────
// Formulario de TDR — sirve para crear y para editar (`tdrId` null = nuevo).
//
// Los campos son una decisión de diseño cerrada: enlace al documento, actividad
// del marco lógico, marca de varias actividades, monto total en soles, marca de
// consultoría estratégica y productos con número y monto. SIN fechas: el plazo
// vive en el contrato, no en el TDR.
//
// El estado NUNCA se escribe desde acá: el insert manda solo los campos del
// formulario (número, estado y autor los pone un disparador) y el estado lo
// mueve fn_tdr_enviar. La entidad puede editar mientras el TDR esté en borrador
// u observado; eso lo gobierna la RLS, no este componente.
//
// Las validaciones de fondo (monto contra la suma de productos, documento
// obligatorio, etc.) las hace el servidor al enviar: acá solo se avisa. El
// mensaje del servidor va al toast tal cual.
//
// El asterisco de los campos marca lo que `fn_tdr_enviar` exige para ENVIAR a
// aprobación, no lo que bloquea el borrador: un borrador se guarda incompleto a
// propósito. Por eso el pie del formulario dice "para enviar a aprobación". La
// marca es visual: no se agrega ni se endurece ninguna validación de cliente,
// porque quien decide es el servidor y su mensaje va al toast.
// ─────────────────────────────────────────────────────────────────────────────

const DEBOUNCE_CADENA_MS = 400;

function fmtPEN(n: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n);
}

/** Actividades del marco lógico de la entidad: MISMO origen y mismo selector que
 *  el formulario de contrato nuevo (resultados → productos → actividades). */
function useActividadesEntidad(entidadId: string | null) {
  return useQuery({
    queryKey: ["entidad-actividades-tdr", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data: res, error: e1 } = await supabase
        .from("resultados")
        .select("id")
        .eq("entidad_id", entidadId!);
      if (e1) throw e1;
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return [];
      const { data: prods, error: e2 } = await supabase
        .from("productos")
        .select("id")
        .in("resultado_id", rIds);
      if (e2) throw e2;
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return [];
      const { data, error } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion")
        .in("producto_id", pIds)
        .order("codigo");
      if (error) throw error;
      return (data ?? []) as { id: string; codigo: string; descripcion: string }[];
    },
  });
}

/** Línea de producto en el formulario. `key` es identidad local de React;
 *  `id` existe solo si la fila ya está en la base. */
type LineaProducto = {
  key: string;
  id?: string;
  num_producto: string;
  monto_soles: string;
  actividad_id: string;
};

let contadorLineas = 0;
function nuevaLinea(num: number): LineaProducto {
  contadorLineas += 1;
  return {
    key: `linea-${contadorLineas}`,
    num_producto: String(num),
    monto_soles: "",
    actividad_id: "",
  };
}

function montoValido(v: string): boolean {
  if (v.trim() === "") return false;
  const n = parseFloat(v);
  return Number.isFinite(n) && n >= 0;
}

// ── Cuadro de tramos ─────────────────────────────────────────────────────────

/** Tabla de tramos de Mec B con los topes leídos de system_config. Sin topes no
 *  se inventa nada: se dice que no están disponibles. */
function TablaTramos({ esEstrategica }: { esEstrategica: boolean }) {
  const { paramsTdr, estadoTdr } = useParamsContratos();

  if (estadoTdr === "cargando") {
    return <p className="text-xs text-muted-foreground">Cargando topes de aprobación…</p>;
  }
  if (estadoTdr !== "ok" || !paramsTdr) {
    return (
      <p className="text-xs text-muted-foreground">
        Topes de aprobación: parámetros no disponibles.
      </p>
    );
  }

  const core = perfilTdrLabel("coordinador_regional");
  const cadenas = perfilTdrLabel("coordinador_cadenas_valor");
  const dg = perfilTdrLabel("direccion_general");

  const filas = [
    { tramo: 1, monto: `Hasta ${fmtPEN(paramsTdr.topeCoreSoles)}`, quien: core },
    {
      tramo: 2,
      monto: `Hasta ${fmtPEN(paramsTdr.topeCoordinacionSoles)}, o si es estratégica`,
      quien: `${core}, luego ${cadenas}`,
    },
    {
      tramo: 3,
      monto: `Sobre ${fmtPEN(paramsTdr.topeCoordinacionSoles)}`,
      quien: `${core}, luego ${cadenas}, luego ${dg}`,
    },
  ];

  return (
    <div className="overflow-hidden rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted/50">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Monto del TDR</th>
            <th className="px-2 py-1.5 text-left font-medium">Quién aprueba</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr
              key={f.tramo}
              className={`border-t ${f.tramo === 2 && esEstrategica ? "bg-amber-50" : ""}`}
            >
              <td className="px-2 py-1.5">{f.monto}</td>
              <td className="px-2 py-1.5">{f.quien}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Cuadro de la ruta de Mec A: la asesora de políticas públicas aprueba todos
 *  los TDR y, desde el tope leído de system_config, se suma Dirección general.
 *  No pasa por el CORE aunque la entidad tenga uno asignado, y la marca de
 *  estratégica no cambia la ruta. Sin el tope no se inventa nada. */
function TablaTramosMecA() {
  const { paramsTdrMecA, estadoTdrMecA } = useParamsContratos();

  if (estadoTdrMecA === "cargando") {
    return <p className="text-xs text-muted-foreground">Cargando topes de aprobación…</p>;
  }
  if (estadoTdrMecA !== "ok" || !paramsTdrMecA) {
    return (
      <p className="text-xs text-muted-foreground">
        Topes de aprobación: parámetros no disponibles.
      </p>
    );
  }

  const asesora = perfilTdrLabel("asesora_politicas_publicas");
  const dg = perfilTdrLabel("direccion_general");
  const tope = fmtPEN(paramsTdrMecA.topeDireccionSoles);

  const filas = [
    { monto: `Menos de ${tope}`, quien: asesora },
    { monto: `Desde ${tope}`, quien: `${asesora}, luego ${dg}` },
  ];

  return (
    <div className="overflow-hidden rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted/50">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Monto del TDR</th>
            <th className="px-2 py-1.5 text-left font-medium">Quién aprueba</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.monto} className="border-t">
              <td className="px-2 py-1.5">{f.monto}</td>
              <td className="px-2 py-1.5">{f.quien}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Línea viva de la cadena ──────────────────────────────────────────────────

/** "Este TDR lo aprobarán: A, luego B, luego C" — sale de
 *  fn_tdr_calcular_cadena_mec con el mecanismo de la entidad, el monto y la
 *  marca de estratégica actuales. Con monto vacío no se llama: la RPC no tiene
 *  nada que calcular y la línea no diría nada útil. Fila 164: el número de
 *  tramo ya no se muestra (la palabra no se usa en pantalla). */
function LineaCadena({
  mecanismo,
  monto,
  esEstrategica,
}: {
  mecanismo: MecanismoTdr;
  monto: string;
  esEstrategica: boolean;
}) {
  const [montoDebounced, setMontoDebounced] = useState(monto);

  useEffect(() => {
    const t = setTimeout(() => setMontoDebounced(monto), DEBOUNCE_CADENA_MS);
    return () => clearTimeout(t);
  }, [monto]);

  const montoNum = parseFloat(montoDebounced);
  const montoUsable = montoDebounced.trim() !== "" && Number.isFinite(montoNum);

  const q = useQuery({
    queryKey: [QK_TDR_CADENA, mecanismo, montoDebounced, esEstrategica],
    enabled: montoUsable,
    queryFn: () => calcularCadenaTdr(mecanismo, montoNum, esEstrategica),
    staleTime: 5 * 60_000,
  });

  if (!montoUsable) {
    return (
      <p className="text-xs text-muted-foreground">
        Indica el monto total para ver quién aprobará este TDR.
      </p>
    );
  }
  if (q.isLoading) {
    return <p className="text-xs text-muted-foreground">Calculando la ruta de aprobación…</p>;
  }
  if (q.isError) {
    return (
      <p className="text-xs text-destructive">
        No se pudo calcular la ruta de aprobación. {(q.error as Error)?.message ?? ""}
      </p>
    );
  }

  const cadena = [...(q.data ?? [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  if (cadena.length === 0) {
    return <p className="text-xs text-muted-foreground">Sin ruta de aprobación para ese monto.</p>;
  }

  return (
    <p className="text-xs leading-relaxed text-foreground">
      <span className="font-medium">Este TDR lo aprobarán:</span>{" "}
      {cadena.map((p) => perfilTdrLabel(p.perfil_requerido)).join(", luego ")}.
    </p>
  );
}

// ── Formulario ───────────────────────────────────────────────────────────────

export function TdrForm({
  entidadId,
  mecanismo,
  tdrId,
  onCerrar,
}: {
  entidadId: string;
  /** Mecanismo de la entidad: decide la ruta de aprobación que se muestra. */
  mecanismo: MecanismoTdr;
  /** null = TDR nuevo. */
  tdrId: string | null;
  onCerrar: () => void;
}) {
  const qc = useQueryClient();
  const actsQ = useActividadesEntidad(entidadId);

  const detalleQ = useQuery({
    queryKey: [QK_TDR_DETALLE, tdrId],
    enabled: !!tdrId,
    queryFn: () => fetchTdrDetalle(tdrId!),
  });

  const [urlDocumento, setUrlDocumento] = useState("");
  const [actividadId, setActividadId] = useState("");
  const [variasActividades, setVariasActividades] = useState(false);
  const [montoTotal, setMontoTotal] = useState("");
  const [esEstrategica, setEsEstrategica] = useState(false);
  const [lineas, setLineas] = useState<LineaProducto[]>([nuevaLinea(1)]);
  const [idsPrevios, setIdsPrevios] = useState<string[]>([]);
  // Id del TDR que este formulario ya creó en la base. Solo aplica al TDR nuevo
  // (`tdrId` null): si la cabecera se creó y después fallan los productos o el
  // envío, el reintento actualiza ese TDR en vez de crear un segundo.
  const [tdrIdCreado, setTdrIdCreado] = useState<string | null>(null);
  const [confirmarEnvio, setConfirmarEnvio] = useState(false);

  // Sembrado del formulario al editar. Una sola vez por TDR cargado: después el
  // state manda, para no pisar lo que el usuario ya tocó.
  const [sembradoDe, setSembradoDe] = useState<string | null>(null);
  useEffect(() => {
    const d = detalleQ.data;
    if (!d || sembradoDe === d.tdr.id) return;
    setSembradoDe(d.tdr.id);
    setUrlDocumento(d.tdr.url_documento ?? "");
    setActividadId(d.tdr.actividad_id ?? "");
    setVariasActividades(!!d.tdr.varias_actividades);
    setMontoTotal(d.tdr.monto_total_soles == null ? "" : String(d.tdr.monto_total_soles));
    setEsEstrategica(!!d.tdr.es_estrategica);
    setIdsPrevios(d.productos.map((p) => p.id));
    setLineas(
      d.productos.length === 0
        ? [nuevaLinea(1)]
        : d.productos.map((p, i) => ({
            key: `existente-${p.id}-${i}`,
            id: p.id,
            num_producto: String(p.num_producto),
            monto_soles: String(p.monto_soles ?? ""),
            actividad_id: p.actividad_id ?? "",
          })),
    );
  }, [detalleQ.data, sembradoDe]);

  const tdr = detalleQ.data?.tdr ?? null;
  const observado = tdr?.estado === "observado";

  const sumaProductos = useMemo(
    () => lineas.reduce((acc, l) => acc + (parseFloat(l.monto_soles) || 0), 0),
    [lineas],
  );

  const montoTotalNum = parseFloat(montoTotal);
  const totalDifiere =
    montoTotal.trim() !== "" &&
    Number.isFinite(montoTotalNum) &&
    Math.abs(montoTotalNum - sumaProductos) > 0.01;

  const nums = lineas.map((l) => parseInt(l.num_producto || "0", 10));
  const numsValidos = nums.every((n) => Number.isFinite(n) && n > 0);
  const numsUnicos = new Set(nums).size === nums.length;
  const montosOk = lineas.every((l) => montoValido(l.monto_soles));

  // Lo único que bloquea el guardado es lo que dejaría datos incoherentes en la
  // base. El desvío entre el total y la suma NO bloquea: es un aviso, y si la
  // base lo exige al enviar su mensaje va al toast.
  const puedeGuardar = numsValidos && numsUnicos && montosOk;

  const actualizarLinea = (i: number, patch: Partial<LineaProducto>) =>
    setLineas((arr) => arr.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const agregarLinea = () =>
    setLineas((arr) => {
      const ultimo = arr.length ? parseInt(arr[arr.length - 1].num_producto || "0", 10) : 0;
      return [...arr, nuevaLinea((Number.isFinite(ultimo) ? ultimo : arr.length) + 1)];
    });

  const quitarLinea = (i: number) =>
    setLineas((arr) => (arr.length <= 1 ? arr : arr.filter((_, idx) => idx !== i)));

  // Invalidación compartida: pantalla de la entidad, detalle, bandejas y campana.
  // Se dispara en onSuccess Y en onError a propósito: si el servidor rechazó por
  // un choque de estado (el TDR ya no está en borrador, por ejemplo), la vista
  // tiene que releer en vez de quedar mostrando lo que ya no es.
  const invalidar = () => {
    qc.invalidateQueries({ queryKey: [QK_TDR] });
    qc.invalidateQueries({ queryKey: [QK_TDR_DETALLE] });
    qc.invalidateQueries({ queryKey: [QK_TDR_PENDIENTES] });
    qc.invalidateQueries({ queryKey: [QK_TDR_CAMPANA] });
    qc.invalidateQueries({ queryKey: [QK_TDR_CONTRATOS] });
  };

  const borradorDeForm = (): BorradorTdr => ({
    url_documento: urlDocumento.trim() || null,
    actividad_id: actividadId || null,
    varias_actividades: variasActividades,
    monto_total_soles: montoTotal.trim() === "" ? null : parseFloat(montoTotal),
    es_estrategica: esEstrategica,
  });

  /** Guarda cabecera y productos y devuelve el id del TDR. La actividad por
   *  producto solo viaja si el TDR atiende varias actividades; si no, la
   *  actividad es la de cabecera y la línea va sin actividad propia.
   *
   *  Lo que ya quedó en la base se anota en el state apenas se guarda (el id de
   *  la cabecera nueva y el id de cada producto), ANTES de cualquier paso
   *  posterior. Así, si el envío falla y el formulario sigue abierto, el
   *  reintento actualiza esas filas en vez de insertarlas otra vez. */
  const guardar = async (): Promise<string> => {
    const b = borradorDeForm();
    const idExistente = tdrId ?? tdrIdCreado;
    let id: string;
    if (idExistente) {
      id = (await actualizarTdr(idExistente, b)).id;
    } else {
      id = (await crearTdr(entidadId, b)).id;
      setTdrIdCreado(id);
    }
    const filas: ProductoBorrador[] = lineas.map((l) => ({
      id: l.id,
      num_producto: parseInt(l.num_producto, 10),
      monto_soles: parseFloat(l.monto_soles),
      actividad_id: variasActividades ? l.actividad_id || null : null,
    }));
    const guardados = await guardarProductosTdr(id, filas, idsPrevios);
    // Empareja por número de producto: es único dentro del TDR.
    const idPorNum = new Map(guardados.map((g) => [Number(g.num_producto), g.id]));
    setLineas((arr) =>
      arr.map((l) => {
        const idGuardado = idPorNum.get(parseInt(l.num_producto, 10));
        return idGuardado ? { ...l, id: idGuardado } : l;
      }),
    );
    setIdsPrevios(guardados.map((g) => g.id));
    return id;
  };

  const mutGuardar = useMutation({
    mutationFn: guardar,
    onSuccess: () => {
      toast.success("Borrador guardado");
      invalidar();
      onCerrar();
    },
    onError: (e: unknown) => {
      toast.error(mensajeErrorTdr(e, "No se pudo guardar el borrador"));
      invalidar();
    },
  });

  // Enviar = guardar primero (lo que el revisor vea es lo que está en pantalla)
  // y después llamar a fn_tdr_enviar, que valida, arma la cadena y la congela.
  const mutEnviar = useMutation({
    mutationFn: async () => {
      const id = await guardar();
      await enviarTdr(id);
    },
    onSuccess: () => {
      toast.success(observado ? "TDR reenviado a aprobación" : "TDR enviado a aprobación");
      invalidar();
      onCerrar();
    },
    onError: (e: unknown) => {
      toast.error(mensajeErrorTdr(e, "No se pudo enviar el TDR"));
      invalidar();
    },
  });

  const guardando = mutGuardar.isPending || mutEnviar.isPending;

  if (tdrId && detalleQ.isLoading) {
    return <p className="p-4 text-sm text-muted-foreground">Cargando TDR…</p>;
  }
  if (tdrId && detalleQ.isError) {
    return (
      <p className="p-4 text-sm text-destructive">
        No se pudo cargar el TDR. {(detalleQ.error as Error)?.message ?? ""}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {observado && (
        <div className="whitespace-pre-wrap rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <span className="font-medium">
            Observado por{" "}
            {tdr?.aprobador_nombre ??
              observadorDesdeEventos(detalleQ.data?.eventos ?? []) ??
              "el revisor"}
            :
          </span>{" "}
          {tdr?.comentarios_decision ?? "sin comentarios registrados"}
        </div>
      )}

      {observado && (
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Historial
          </div>
          <TdrHistorialTabla eventos={detalleQ.data?.eventos ?? []} />
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {tdrId ? `TDR ${tdr?.numero ?? ""}` : "Nuevo TDR"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Etiqueta required>Enlace al documento TDR</Etiqueta>
            <Input
              value={urlDocumento}
              onChange={(e) => setUrlDocumento(e.target.value)}
              placeholder="https://…"
            />
            {urlDocumento.trim() !== "" && (
              <a
                href={urlDocumento.trim()}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
              >
                <ExternalLink className="h-3 w-3" /> Abrir el documento
              </a>
            )}
          </div>

          <div>
            {/* Con "varias actividades" marcado, la actividad obligatoria es la
                de cada producto, no la de cabecera: el asterisco se muda ahí. */}
            <Etiqueta required={!variasActividades}>Actividad del marco lógico</Etiqueta>
            <Select value={actividadId} onValueChange={setActividadId}>
              <SelectTrigger>
                <SelectValue placeholder="Selecciona una actividad" />
              </SelectTrigger>
              <SelectContent>
                {(actsQ.data ?? []).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.codigo} — {a.descripcion.slice(0, 60)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <label className="flex cursor-pointer items-start gap-2">
            <Checkbox
              className="mt-0.5"
              checked={variasActividades}
              onCheckedChange={(v) => setVariasActividades(v === true)}
            />
            <span className="text-xs">
              <span className="font-medium text-foreground">
                Este TDR atiende varias actividades
              </span>
              <span className="mt-0.5 block text-muted-foreground">
                Si lo marcas, cada producto lleva su propia actividad.
              </span>
            </span>
          </label>

          <div>
            <Etiqueta required>Monto total en soles</Etiqueta>
            <Input
              type="text"
              inputMode="decimal"
              value={formatMontoDisplay(montoTotal)}
              onChange={(e) => setMontoTotal(limpiarMonto(e.target.value))}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Suma de productos: {fmtPEN(sumaProductos)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Si el contrato será en dólares, registra aquí su equivalente en soles: la ruta de
              aprobación se calcula en soles. El monto en dólares se registra al convertir a
              contrato.
            </p>
            {totalDifiere && (
              <p className="mt-1 text-xs text-amber-600 dark:text-amber-500">
                La suma de los productos ({fmtPEN(sumaProductos)}) no coincide con el monto total.
                Puedes guardar el borrador, pero para enviar a aprobación deben ser iguales.
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-2">
            <Checkbox
              className="mt-0.5"
              checked={esEstrategica}
              onCheckedChange={(v) => setEsEstrategica(v === true)}
            />
            <span className="text-xs">
              <span className="font-medium text-foreground">Consultoría estratégica</span>
              <span className="mt-0.5 block text-muted-foreground">
                {mecanismo === "A"
                  ? "En el Mecanismo A esta marca no cambia la ruta de aprobación."
                  : "Una consultoría estratégica suma un peldaño a la ruta de aprobación."}
              </span>
            </span>
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="text-base">Productos</CardTitle>
          <Button size="sm" variant="outline" onClick={agregarLinea}>
            <Plus className="h-4 w-4" /> Agregar producto
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {lineas.map((l, i) => (
            <div key={l.key} className="space-y-2 rounded-md border p-3">
              <div className="flex items-end gap-3">
                <div className="w-24">
                  <Etiqueta required>N° producto</Etiqueta>
                  <Input
                    type="number"
                    min={1}
                    value={l.num_producto}
                    onChange={(e) => actualizarLinea(i, { num_producto: e.target.value })}
                  />
                </div>
                <div className="flex-1">
                  <Etiqueta required>Monto S/</Etiqueta>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={formatMontoDisplay(l.monto_soles)}
                    onChange={(e) =>
                      actualizarLinea(i, { monto_soles: limpiarMonto(e.target.value) })
                    }
                  />
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={lineas.length <= 1}
                  onClick={() => quitarLinea(i)}
                >
                  <Trash2 className="h-4 w-4" /> Quitar
                </Button>
              </div>

              {/* La actividad por producto solo tiene sentido si el TDR atiende
                  varias actividades; si no, la de cabecera alcanza. */}
              {variasActividades && (
                <div>
                  <Etiqueta required>Actividad de este producto</Etiqueta>
                  <Select
                    value={l.actividad_id}
                    onValueChange={(v) => actualizarLinea(i, { actividad_id: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona una actividad" />
                    </SelectTrigger>
                    <SelectContent>
                      {(actsQ.data ?? []).map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.codigo} — {a.descripcion.slice(0, 60)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          ))}

          {!numsValidos && (
            <p className="text-xs text-destructive">
              El N° de producto tiene que ser un entero mayor que cero.
            </p>
          )}
          {!numsUnicos && (
            <p className="text-xs text-destructive">
              Los N° de producto deben ser únicos dentro del TDR.
            </p>
          )}
          {!montosOk && (
            <p className="text-xs text-destructive">
              Cada producto necesita su monto en soles (0 es válido).
            </p>
          )}

          <div className="flex items-center justify-between border-t pt-3 text-sm">
            <span className="text-muted-foreground">Productos: {lineas.length}</span>
            <span className="font-medium">Suma S/: {fmtPEN(sumaProductos)}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Ruta de aprobación</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {mecanismo === "A" ? <TablaTramosMecA /> : <TablaTramos esEstrategica={esEstrategica} />}
          <LineaCadena mecanismo={mecanismo} monto={montoTotal} esEstrategica={esEstrategica} />
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Los campos marcados con * son obligatorios para enviar a aprobación
      </p>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </Button>
        <Button
          variant="secondary"
          disabled={!puedeGuardar || guardando}
          onClick={() => mutGuardar.mutate()}
        >
          {mutGuardar.isPending ? "Guardando…" : "Guardar borrador"}
        </Button>
        <Button disabled={!puedeGuardar || guardando} onClick={() => setConfirmarEnvio(true)}>
          {mutEnviar.isPending
            ? "Enviando…"
            : observado
              ? "Reenviar a aprobación"
              : "Enviar a aprobación"}
        </Button>
      </div>

      <AlertDialog open={confirmarEnvio} onOpenChange={setConfirmarEnvio}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {observado ? "Reenviar a aprobación" : "Enviar a aprobación"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Una vez enviado no podrás editarlo hasta que lo aprueben u observen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmarEnvio(false);
                mutEnviar.mutate();
              }}
            >
              {observado ? "Reenviar" : "Enviar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// El asterisco se pasa por `required` en vez de escribirlo dentro del texto:
// así queda siempre en rojo y con el mismo tratamiento en todo el formulario.
// Mismo componente y mismo estilo que el formulario de contrato nuevo.
function Etiqueta({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1 block text-xs font-medium text-muted-foreground">
      {children}
      {required && <Asterisco />}
    </label>
  );
}

function Asterisco() {
  return <span className="text-destructive"> *</span>;
}
