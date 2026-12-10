import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Trash2, Plus, Check, ChevronsUpDown } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import {
  fuenteConSocio, sobregiroLinea, textoSobregiro, useSociosEntidad, useTiposConLinea,
  type FuenteCaptura, type LineaSaldo,
} from "@/lib/use-socios-entidad";
import { useEtiquetaTipoGasto } from "@/lib/tipo-gasto-etiqueta";
import { montoUSD } from "@/lib/moneda";

export const Route = createFileRoute("/_authenticated/dashboard/entidad/reasignaciones/nueva")({
  component: Page,
  head: () => ({ meta: [{ title: "Nueva reasignación · Socio implementador · Monitoreo demo" }] }),
  // REAS-F3e: los enlaces "reasignar" de captura precargan fuente, socio,
  // actividad y tipo (código de tipo_gasto_catalogo) como destino.
  validateSearch: (s: Record<string, unknown>): {
    id?: string; fuente?: FuenteCaptura; socio?: string; actividad?: string; tipo?: string;
  } => ({
    id: typeof s.id === "string" ? s.id : undefined,
    fuente: s.fuente === "SECO" || s.fuente === "CM" || s.fuente === "CNM" ? s.fuente : undefined,
    socio: typeof s.socio === "string" && s.socio !== "" ? s.socio : undefined,
    actividad: typeof s.actividad === "string" && s.actividad !== "" ? s.actividad : undefined,
    tipo: typeof s.tipo === "string" && s.tipo !== "" ? s.tipo : undefined,
  }),
});

type Linea = {
  recurso_ppto_id: string;
  entidad_id: string;
  resultado_id: string; resultado_codigo: string | null; resultado_desc: string | null;
  producto_id: string;  producto_codigo: string | null;  producto_desc: string | null;
  actividad_id: string; actividad_codigo: string | null; actividad_desc: string | null;
  fuente: string;
  tipo_gasto: string | null; tipo_gasto_cat: string | null; nombre_socio: string | null; desc_recurso: string | null;
  saldo_disponible_usd: number | null;
  // Vigente actual de la línea (para proyectar el monto actualizado; MEC-A-05 + MEC-B-02).
  ppto_actualizado_usd: number | null;
};

type Mov = {
  key: string;
  resultado_id: string | "";
  producto_id: string | "";
  actividad_id: string | "";
  recurso_ppto_id: string | "";
  monto_usd: string; // raw input
};

type PreviewPaso = { orden: number; es_paso_final: boolean; perfil_requerido: string };
type PreviewLinea = { rol: "baja" | "alta"; monto_usd: number; saldo_linea_ok: boolean; recurso_ppto_id: string; disponible_movible: number };
type Preview = {
  ok: boolean;
  nivel: string | null;
  monto_movido_usd: number | null;
  pct: number | null;
  denominador_monto_usd: number | null;
  denominador_base: string | null;
  procedimiento: string | null;
  aprobable_en_plataforma: boolean | null;
  modo_remision: string | null;
  requiere_matriz: boolean | null;
  requiere_justificacion: boolean | null;
  tope_anual_solicitudes: number | null;
  tope_disponible: boolean | null;
  saldo_ok: boolean;
  balanceado: boolean;
  mecanismo: string | null;
  entidad_id: string | null;
  fuente: string | null;
  cadena_pasos: PreviewPaso[];
  lineas: PreviewLinea[];
  errores: string[];
  advertencias: string[];
};

// REAS-F3b-2: valor de las opciones "Abrir en 0" del selector de tipo de cada
// fila (nunca se guarda en la fila: la fila solo apunta a recurso_ppto_id reales).
const ABRIR_PREFIX = "abrir:";

const nuevoMov = (): Mov => ({
  key: crypto.randomUUID(),
  resultado_id: "", producto_id: "", actividad_id: "", recurso_ppto_id: "", monto_usd: "",
});

// Filas 25 y 52: símbolo delante de la cifra ("USD 1,250.00"), ya no "1,250.00 USD".
const fmtUSD = (n: number | null | undefined) => montoUSD(n, 2);

// Redondeo a centavos: los inputs pueden traer sub-céntimos (tipeados o pegados
// de Excel) y la suma FP cruda arrastraba residuos tipo −0.01. La suma del
// balance y el "Monto actualizado" se computan a 2 decimales.
const round2 = (n: number) => Math.round(n * 100) / 100;

function PreviewPanel({
  loading, error, preview,
}: { loading: boolean; error: Error | null; preview: Preview | null }) {
  if (error) {
    return (
      <div className="rounded-md border border-destructive bg-destructive/10 text-destructive p-3 text-sm">
        {error.message}
      </div>
    );
  }
  if (!preview) {
    return (
      <div className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        {loading ? "Calculando resumen…" : "Resumen pendiente"}
      </div>
    );
  }
  const p = preview;
  const proc = p.procedimiento ?? "—";
  const isMonitoreo = proc === "monitoreo";
  const isAprobFn = proc === "aprobacion_fn";
  const isNoSeco = proc === "no_objecion_seco";
  const gateOk = p.ok && p.balanceado && p.saldo_ok;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground flex items-center gap-2">
          Resumen {loading && <span className="text-xs normal-case text-muted-foreground">(actualizando…)</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {p.aprobable_en_plataforma === false && (
          <div className="rounded-md border border-amber-400 bg-amber-50 text-amber-900 p-3 text-sm">
            <div className="font-semibold">Opción A — remisión fuera de plataforma</div>
            <div className="text-xs mt-1">
              Este nivel exige {p.modo_remision ?? "remisión"} ante el financiador. La solicitud puede registrarse, pero la decisión formal se gestiona por fuera. No bloquea el envío.
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            className={
              isMonitoreo ? "bg-emerald-600 hover:bg-emerald-600 text-white"
              : isAprobFn ? "bg-blue-600 hover:bg-blue-600 text-white"
              : isNoSeco ? "bg-amber-600 hover:bg-amber-600 text-white"
              : "bg-muted text-foreground"
            }
          >
            {proc}
          </Badge>
          {isMonitoreo && <span className="text-xs text-muted-foreground">Se aplica directo</span>}
          {p.nivel && <Badge variant="outline">{p.nivel}</Badge>}
          {p.mecanismo && <Badge variant="outline">Mec {p.mecanismo}</Badge>}
          {p.fuente && <Badge variant="outline">{p.fuente}</Badge>}
        </div>

        {/* Fuera de monitoreo (aprobacion_fn / no_objecion_seco): aviso de umbral
            SIN números — el % de afectación no se muestra nunca. */}
        {!isMonitoreo && (
          <div className="rounded-md border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-sm">
            Supera el umbral permitido entre resultados. Necesita la no objeción antes de aplicarse.
          </div>
        )}

        {/* El % de afectación y el denominador son insumos internos de
            clasificación (deciden directo vs. ≥10% a aprobación). Nunca se
            muestran al usuario: se retiran del render en los tres procedimientos.
            El cálculo interno (RPC) no se toca; solo se deja de pintar. */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-xs text-muted-foreground uppercase">Monto reasignado</div>
            <div className="tabular-nums">{fmtUSD(p.monto_movido_usd)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground uppercase">Estado</div>
            <div className="flex gap-2 text-xs">
              <span className={p.saldo_ok ? "text-emerald-600" : "text-destructive"}>
                Saldo {p.saldo_ok ? "✓" : "✗"}
              </span>
              <span className={p.balanceado ? "text-emerald-600" : "text-destructive"}>
                Balance {p.balanceado ? "✓" : "✗"}
              </span>
            </div>
          </div>
        </div>

        <div>
          <div className="text-xs text-muted-foreground uppercase mb-1">Cadena de aprobadores</div>
          {p.cadena_pasos?.length ? (
            <div className="flex flex-wrap items-center gap-2">
              {[...p.cadena_pasos].sort((a, b) => a.orden - b.orden).map((paso, i, arr) => (
                <div key={paso.orden} className="flex items-center gap-2">
                  <Badge variant={paso.es_paso_final ? "default" : "secondary"}>
                    {paso.orden}. {paso.perfil_requerido}
                    {paso.es_paso_final && " · aplica"}
                  </Badge>
                  {i < arr.length - 1 && <span className="text-muted-foreground">→</span>}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">Se aplica directo, sin cadena de aprobación.</div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {p.requiere_matriz && <Badge variant="outline">Requiere matriz</Badge>}
          {p.requiere_justificacion && <Badge variant="outline">Requiere justificación</Badge>}
          {!isMonitoreo && p.modo_remision && <Badge variant="outline">Remisión: {p.modo_remision}</Badge>}
        </div>

        {(p.errores?.length ?? 0) > 0 && (
          <div className="rounded-md border border-destructive bg-destructive/10 text-destructive p-3 text-xs space-y-1">
            <div className="font-semibold">Errores</div>
            {p.errores.map((e, i) => <div key={i}>• {e}</div>)}
          </div>
        )}
        {(p.advertencias?.length ?? 0) > 0 && (
          <div className="rounded-md border border-amber-400 bg-amber-50 text-amber-900 p-3 text-xs space-y-1">
            <div className="font-semibold">Advertencias</div>
            {p.advertencias.map((w, i) => <div key={i}>• {w}</div>)}
          </div>
        )}

        {!gateOk && (
          <div className="text-xs text-muted-foreground">
            El botón "Enviar solicitud" se habilitará cuando el resumen esté conforme, los montos cuadren y haya saldo suficiente.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Page() {
  const { usuario } = useAuth();
  const entidadId = usuario?.entidad_id ?? null;
  const navigate = useNavigate();
  const search = Route.useSearch();
  const editId = search.id ?? null;
  const qc = useQueryClient();

  const [fuente, setFuente] = useState<string>("");
  // REAS-F3a: CM y CNM se reasignan dentro de un solo socio (la contrapartida
  // nunca se mueve entre socios). SECO no lleva socio.
  const [socio, setSocio] = useState<string>("");
  const [titulo, setTitulo] = useState("");
  const [justificacion, setJustificacion] = useState("");
  const [comentarios, setComentarios] = useState("");
  const [sustentoUrl, setSustentoUrl] = useState("");
  const [movs, setMovs] = useState<Mov[]>([nuevoMov(), nuevoMov()]);
  const [enviando, setEnviando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [initCab, setInitCab] = useState(false);
  const [initMovs, setInitMovs] = useState(false);
  const [justificacionTouched, setJustificacionTouched] = useState(false);
  const [descripcionTouched, setDescripcionTouched] = useState(false);

  // Carga de la solicitud en modo edición
  const editQuery = useQuery({
    queryKey: ["reas-edit", editId],
    enabled: !!editId,
    queryFn: async () => {
      const [cab, mov] = await Promise.all([
        supabase.from("reasignaciones").select("*").eq("id", editId!).single(),
        supabase
          .from("reasignacion_movimiento")
          .select("id, recurso_ppto_id, monto_usd")
          .eq("reasignacion_id", editId!),
      ]);
      if (cab.error) throw cab.error;
      if (mov.error) throw mov.error;
      return { cab: cab.data, movs: mov.data ?? [] };
    },
  });

  // Fila 19: número que toca = mayor num_solicitud de la entidad + 1 (sin
  // ninguna, 1). Es solo el rótulo: el número real lo asigna la base al enviar
  // (tg_reasig_numero). Los borradores no tienen número.
  const siguienteNumQ = useQuery({
    queryKey: ["reas-siguiente-num", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase
        .from("reasignaciones")
        .select("num_solicitud")
        .eq("entidad_id", entidadId!)
        .not("num_solicitud", "is", null)
        .order("num_solicitud", { ascending: false })
        .limit(1);
      if (error) throw error;
      return Number(data?.[0]?.num_solicitud ?? 0) + 1;
    },
  });
  // Una solicitud que ya no es borrador conserva su propio número.
  const numPropio = editQuery.data?.cab?.num_solicitud ?? null;
  const numReasignacion = numPropio ?? siguienteNumQ.data ?? null;

  const estadoActual = editQuery.data?.cab?.estado ?? null;
  const readonlyEstado = !!editId && estadoActual !== null && estadoActual !== "borrador";
  // REAS-F3a: borrador CM/CNM con líneas de más de un socio → no se elige uno;
  // queda bloqueado con aviso.
  const [mezclaSocios, setMezclaSocios] = useState(false);
  const readonly = readonlyEstado || mezclaSocios;
  const comentariosObs = editQuery.data?.cab?.comentarios_decision ?? null;

  // Fuentes disponibles para la entidad
  const { data: fuentes } = useQuery({
    queryKey: ["fuentes", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_linea_reasignacion")
        .select("fuente")
        .eq("entidad_id", entidadId!);
      if (error) throw error;
      const dedup = Array.from(new Set((data ?? []).map((d) => d.fuente as string)));
      return dedup.sort();
    },
  });

  useEffect(() => {
    if (editId || fuente || !fuentes?.length) return;
    // REAS-F3e: la fuente precargada manda si la entidad la tiene.
    if (search.fuente && fuentes.includes(search.fuente)) setFuente(search.fuente);
    else setFuente(fuentes.includes("SECO") ? "SECO" : fuentes[0]);
  }, [fuentes, fuente, editId, search.fuente]);

  // Init cabecera en modo edición
  useEffect(() => {
    if (!editQuery.data || initCab) return;
    // `comentarios` (comentario del solicitante) aún no está en los tipos
    // generados → cast local, mismo patrón de casa que las vistas sin tipar.
    // `comentarios` y `sustento_url` no están en los tipos generados → cast
    // local, mismo patrón de casa que las vistas sin tipar.
    const c = editQuery.data.cab as { fuente: string; titulo: string | null; justificacion: string; comentarios: string | null; sustento_url: string | null };
    setFuente(c.fuente);
    setTitulo(c.titulo ?? "");
    setJustificacion(c.justificacion ?? "");
    setComentarios(c.comentarios ?? "");
    setSustentoUrl(c.sustento_url ?? "");
    setInitCab(true);
  }, [editQuery.data, initCab]);

  // Líneas del cascade (todas las de la fuente; en CM/CNM se filtran por socio abajo)
  const { data: lineasFuente, refetch: refetchLineas } = useQuery({
    queryKey: ["lineas", entidadId, fuente],
    enabled: !!entidadId && !!fuente,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_linea_reasignacion")
        .select("recurso_ppto_id, entidad_id, resultado_id, resultado_codigo, resultado_desc, producto_id, producto_codigo, producto_desc, actividad_id, actividad_codigo, actividad_desc, fuente, tipo_gasto, tipo_gasto_cat, nombre_socio, desc_recurso, saldo_disponible_usd, ppto_actualizado_usd")
        .eq("entidad_id", entidadId!)
        .eq("fuente", fuente as never);
      if (error) throw error;
      return (data ?? []) as unknown as Linea[];
    },
  });

  // REAS-F3b-7: saldo de cada línea (v_linea_saldo, aún sin tipar) solo para
  // mostrar el sobregiro; no cambia ninguna validación.
  const { data: saldosLinea } = useQuery({
    queryKey: ["reas-linea-saldo", entidadId, fuente],
    enabled: !!entidadId && !!fuente,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_linea_saldo" as never)
        .select("recurso_ppto_id, ppto_vigente_usd, avance_acumulado_usd, saldo_usd")
        .eq("entidad_id" as never, entidadId as never)
        .eq("fuente" as never, fuente as never);
      if (error) throw error;
      return new Map(((data ?? []) as LineaSaldo[]).map((r) => [r.recurso_ppto_id, r]));
    },
  });
  const sobregiroDe = (recursoPptoId: string): number | null => {
    const r = saldosLinea?.get(recursoPptoId);
    return r ? sobregiroLinea(r) : null;
  };

  const llevaSocio = fuenteConSocio(fuente);
  // Socios de la fuente (v_socios_entidad). En edición el socio sale del borrador.
  const socios = useSociosEntidad(entidadId, fuente, !editId);
  const socioOpciones = socio && !socios.opciones.includes(socio) ? [socio, ...socios.opciones] : socios.opciones;

  // Origen y destino: solo líneas de la fuente y, en CM/CNM, del socio fijado.
  const lineas = useMemo(() => {
    if (!lineasFuente) return undefined;
    if (!llevaSocio) return lineasFuente;
    // Borrador que mezcla socios: se muestra tal cual (bloqueado) para verlo.
    if (!socio) return mezclaSocios ? lineasFuente : [];
    return lineasFuente.filter((l) => l.nombre_socio === socio);
  }, [lineasFuente, llevaSocio, socio, mezclaSocios]);

  // Init movimientos en modo edición (requiere lineas cargadas para hidratar el cascade)
  useEffect(() => {
    if (!editQuery.data || initMovs || !lineasFuente?.length) return;
    const byId = new Map(lineasFuente.map((l) => [l.recurso_ppto_id, l]));
    if (fuenteConSocio(editQuery.data.cab.fuente)) {
      const sociosBorrador = new Set(
        editQuery.data.movs.map((m) => byId.get(m.recurso_ppto_id)?.nombre_socio ?? ""),
      );
      if (sociosBorrador.size > 1) setMezclaSocios(true);
      else if (sociosBorrador.size === 1) setSocio([...sociosBorrador][0]);
    }
    const rows: Mov[] = editQuery.data.movs.map((m) => {
      const l = byId.get(m.recurso_ppto_id);
      return {
        key: crypto.randomUUID(),
        resultado_id: l?.resultado_id ?? "",
        producto_id: l?.producto_id ?? "",
        actividad_id: l?.actividad_id ?? "",
        recurso_ppto_id: m.recurso_ppto_id,
        monto_usd: String(m.monto_usd),
      };
    });
    if (rows.length) setMovs(rows);
    setInitMovs(true);
  }, [editQuery.data, lineasFuente, initMovs]);

  const onChangeFuente = (v: string) => {
    setFuente(v);
    setSocio("");
    setMovs([nuevoMov(), nuevoMov()]);
    setErrorEnvio(null);
  };

  // Cambiar de socio cambia el universo de líneas: los movimientos se reinician.
  const onChangeSocio = (v: string) => {
    setSocio(v);
    setMovs([nuevoMov(), nuevoMov()]);
    setErrorEnvio(null);
  };
  const faltaSocio = llevaSocio && !socio && !mezclaSocios;

  // ── REAS-F3b: "Agregar línea en cero" ───────────────────────────────
  // p_movimientos referencia recurso_ppto_id (y el borrador lo persiste con
  // FK), así que la línea debe existir antes del preview: se abre al
  // confirmar el diálogo con fn_abrir_linea.
  const mecQ = useQuery({
    queryKey: ["entidad-mecanismo", entidadId],
    enabled: !!entidadId,
    queryFn: async () => {
      const { data } = await supabase
        .from("entidades")
        .select("mecanismo")
        .eq("id", entidadId!)
        .maybeSingle();
      return { mecanismo: (data?.mecanismo as "A" | "B") ?? null };
    },
  });
  const mecanismo = mecQ.data?.mecanismo ?? null;
  const tipoRotulo = mecanismo === "A" ? "Tipo de recurso" : "Tipo de gasto";
  // REAS-F3b-13: rótulo del tipo desde el catálogo (no del texto libre de la línea).
  const etiquetaTipo = useEtiquetaTipoGasto(mecanismo);

  const [abrirOpen, setAbrirOpen] = useState(false);
  const [abrirActividad, setAbrirActividad] = useState("");
  const [abrirTipo, setAbrirTipo] = useState("");
  const [abriendo, setAbriendo] = useState(false);
  const [abrirError, setAbrirError] = useState<string | null>(null);

  // Todas las actividades de la entidad (RLS), no solo las que ya tienen línea.
  // REAS-F3b-1: también alimenta el combobox de cada fila (las que no tienen
  // línea van al final, marcadas "sin línea"), con R y P para derivarlos.
  const actividadesEntidadQ = useQuery({
    queryKey: ["reas-actividades-entidad", entidadId],
    enabled: !!entidadId,
    queryFn: async (): Promise<ActMeta[]> => {
      const { data: res, error: eRes } = await supabase
        .from("resultados")
        .select("id, codigo, descripcion")
        .eq("entidad_id", entidadId!);
      if (eRes) throw eRes;
      const rIds = (res ?? []).map((r) => r.id);
      if (!rIds.length) return [];
      const { data: prods, error: eProd } = await supabase
        .from("productos")
        .select("id, codigo, descripcion, resultado_id")
        .in("resultado_id", rIds);
      if (eProd) throw eProd;
      const pIds = (prods ?? []).map((p) => p.id);
      if (!pIds.length) return [];
      const { data, error } = await supabase
        .from("actividades")
        .select("id, codigo, descripcion, producto_id")
        .in("producto_id", pIds)
        .order("codigo");
      if (error) throw error;
      const resById = new Map((res ?? []).map((r) => [r.id, r]));
      const prodById = new Map((prods ?? []).map((p) => [p.id, p]));
      return (data ?? []).map((a) => {
        const p = prodById.get(a.producto_id);
        const r = p ? resById.get(p.resultado_id) : undefined;
        return {
          id: a.id, codigo: a.codigo, desc: a.descripcion,
          resultado_id: r?.id ?? "", resultado_codigo: r?.codigo ?? null, resultado_desc: r?.descripcion ?? null,
          producto_id: p?.id ?? "", producto_codigo: p?.codigo ?? null, producto_desc: p?.descripcion ?? null,
        };
      });
    },
  });

  // Catálogo de tipos POR MECANISMO (diálogo y, REAS-F3b-2, cada fila).
  const tiposCatQ = useQuery({
    queryKey: ["reas-tipos-catalogo", mecanismo],
    enabled: !!mecanismo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", mecanismo!)
        .eq("activo", true)
        .order("orden");
      if (error) throw error;
      return (data ?? []) as Array<{ codigo: string; etiqueta: string }>;
    },
  });

  // Tipos que ya tienen línea para actividad + fuente (+ socio): misma llave
  // que usan los formularios de captura. Se excluyen del selector.
  const conLinea = useTiposConLinea(abrirActividad || null, fuente, llevaSocio ? socio : null, abrirOpen);
  const tiposDisponibles = conLinea.codigos
    ? (tiposCatQ.data ?? []).filter((t) => !conLinea.codigos!.has(t.codigo))
    : [];

  // REAS-F3b-3: "Abrir en 0" elegido dentro de una fila, pendiente de confirmar.
  const [abrirFila, setAbrirFila] = useState<{ key: string; actividad: string; tipo: string } | null>(null);
  const [abrirFilaError, setAbrirFilaError] = useState<string | null>(null);

  const abrirDialogo = (actividadId = "", tipo = "") => {
    setAbrirActividad(actividadId);
    setAbrirTipo(tipo);
    setAbrirError(null);
    setAbrirOpen(true);
  };

  // Abre la línea con fn_abrir_linea y refresca las líneas. Devuelve el patch
  // que deja una fila apuntando a la línea nueva; el error de la base se
  // propaga tal cual. La usan el botón y (REAS-F3b-3) cada fila.
  const abrirLinea = async (actividadId: string, tipoCodigo: string): Promise<Partial<Mov>> => {
    const { data, error } = await supabase.rpc(
      "fn_abrir_linea" as never,
      {
        p_actividad_id: actividadId,
        p_fuente: fuente,
        p_tipo_codigo: tipoCodigo,
        p_socio: llevaSocio ? socio : null,
      } as never,
    );
    if (error) throw new Error(error.message);
    const nuevoId = data as unknown as string;
    qc.invalidateQueries({ queryKey: ["lineas-captura"] });
    const r = await refetchLineas();
    const l = (r.data ?? []).find((x) => x.recurso_ppto_id === nuevoId);
    const a = actEntById.get(actividadId);
    return {
      actividad_id: l?.actividad_id ?? actividadId,
      resultado_id: l?.resultado_id ?? a?.resultado_id ?? "",
      producto_id: l?.producto_id ?? a?.producto_id ?? "",
      recurso_ppto_id: nuevoId,
    };
  };

  const confirmarAbrirLinea = async () => {
    if (!abrirActividad || !abrirTipo || !fuente || faltaSocio) return;
    setAbriendo(true);
    setAbrirError(null);
    try {
      const patch = await abrirLinea(abrirActividad, abrirTipo);
      // La línea nueva entra como destino: primera fila vacía después de la
      // primera (origen); si no hay, se agrega una fila.
      setMovs((prev) => {
        let idx = prev.findIndex((m, i) => i > 0 && !m.recurso_ppto_id && !m.actividad_id);
        if (idx < 0) idx = prev.findIndex((m) => !m.recurso_ppto_id && !m.actividad_id);
        if (idx < 0) return [...prev, { ...nuevoMov(), ...patch }];
        return prev.map((m, i) => (i === idx ? { ...m, ...patch } : m));
      });
      setAbrirOpen(false);
      toast.success("Recurso habilitado, puede proceder con la reasignación.");
    } catch (e) {
      setAbrirError((e as Error).message);
    } finally {
      setAbriendo(false);
    }
  };

  const confirmarAbrirFila = async () => {
    if (!abrirFila) return;
    setAbriendo(true);
    setAbrirFilaError(null);
    try {
      const patch = await abrirLinea(abrirFila.actividad, abrirFila.tipo);
      updateMov(abrirFila.key, patch);
      setAbrirFila(null);
      toast.success("Recurso habilitado, puede proceder con la reasignación.");
    } catch (e) {
      setAbrirFilaError((e as Error).message);
    } finally {
      setAbriendo(false);
    }
  };
  // Cancelar: la fila vuelve a quedar sin tipo.
  const cancelarAbrirFila = () => {
    if (abrirFila) updateMov(abrirFila.key, { recurso_ppto_id: "" });
    setAbrirFila(null);
    setAbrirFilaError(null);
  };

  const lineasById = useMemo(() => {
    const m = new Map<string, Linea>();
    for (const l of lineas ?? []) m.set(l.recurso_ppto_id, l);
    return m;
  }, [lineas]);

  // Catálogo plano de actividades: mismas filas de v_linea_reasignacion que
  // alimentaban la cascada (mismo universo, entidad + fuente; R y P se derivan
  // de la actividad porque cada fila ya trae sus FKs y códigos).
  type ActMeta = {
    id: string; codigo: string | null; desc: string | null;
    resultado_id: string; resultado_codigo: string | null; resultado_desc: string | null;
    producto_id: string; producto_codigo: string | null; producto_desc: string | null;
  };
  const actividades = useMemo(() => {
    const m = new Map<string, ActMeta>();
    for (const l of lineas ?? []) {
      if (!m.has(l.actividad_id)) {
        m.set(l.actividad_id, {
          id: l.actividad_id, codigo: l.actividad_codigo, desc: l.actividad_desc,
          resultado_id: l.resultado_id, resultado_codigo: l.resultado_codigo, resultado_desc: l.resultado_desc,
          producto_id: l.producto_id, producto_codigo: l.producto_codigo, producto_desc: l.producto_desc,
        });
      }
    }
    return Array.from(m.values()).sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? ""));
  }, [lineas]);
  const actById = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);
  // REAS-F3b-1: actividades de la entidad que no tienen ninguna línea de esta
  // fuente y socio; se ofrecen al final del combobox, marcadas "sin línea".
  const actividadesSinLinea = useMemo(
    () => (actividadesEntidadQ.data ?? []).filter((a) => !actById.has(a.id)),
    [actividadesEntidadQ.data, actById],
  );
  const actEntById = useMemo(
    () => new Map((actividadesEntidadQ.data ?? []).map((a) => [a.id, a])),
    [actividadesEntidadQ.data],
  );
  const actLabel = (a: ActMeta) => `${a.codigo ?? "—"} — ${a.desc ?? ""}`;

  // ── REAS-F3e: precarga desde los enlaces de captura (solo solicitud nueva) ──
  // Socio: se toma si coincide la fuente y está entre los socios de la vista.
  const [socioPrecargado, setSocioPrecargado] = useState(false);
  useEffect(() => {
    if (editId || socioPrecargado || !search.socio || !llevaSocio || fuente !== search.fuente) return;
    if (socios.isLoading) return;
    if (socios.opciones.includes(search.socio)) setSocio(search.socio);
    setSocioPrecargado(true);
  }, [editId, socioPrecargado, search.socio, search.fuente, llevaSocio, fuente, socios.isLoading, socios.opciones]);

  // Destino: si la línea existe (actividad + tipo) se carga en la segunda fila
  // (la primera queda para el origen); sin tipo, solo la actividad; si la
  // línea no existe, se abre "Agregar línea en cero" precargado (pide
  // confirmación igual).
  const [destinoPrecargado, setDestinoPrecargado] = useState(false);
  useEffect(() => {
    if (editId || destinoPrecargado || !search.actividad) return;
    if (!fuente || (search.fuente && fuente !== search.fuente)) return;
    if (llevaSocio && !socio) return;
    if (!lineas) return;
    const act = actById.get(search.actividad);
    const linea = search.tipo
      ? lineas.find((l) => l.actividad_id === search.actividad && l.tipo_gasto_cat === search.tipo)
      : undefined;
    if (act && (linea || !search.tipo)) {
      const patch: Partial<Mov> = {
        actividad_id: act.id,
        resultado_id: act.resultado_id,
        producto_id: act.producto_id,
        recurso_ppto_id: linea?.recurso_ppto_id ?? "",
      };
      setMovs((prev) => prev.map((m, i) => (i === 1 ? { ...m, ...patch } : m)));
    } else {
      abrirDialogo(search.actividad, search.tipo ?? "");
    }
    setDestinoPrecargado(true);
  }, [editId, destinoPrecargado, search.actividad, search.tipo, search.fuente, fuente, llevaSocio, socio, lineas, actById]);

  const lineaLabel = (l: Linea) =>
    [etiquetaTipo(l.tipo_gasto_cat, l.tipo_gasto), l.nombre_socio || null, l.desc_recurso || null]
      .filter(Boolean)
      .join(" · ");

  // Índice de saldos por actividad, derivado de LAS MISMAS filas que alimentan
  // el selector de Línea (mismo saldo_disponible_usd, mismo nombre de línea):
  // el resumen y la nubecita nunca pueden discrepar del "disp. X USD" de abajo.
  const saldosByAct = useMemo(() => {
    const m = new Map<string, { total: number; conSaldo: number; lineas: Array<{ label: string; saldo: number }> }>();
    for (const l of lineas ?? []) {
      const e = m.get(l.actividad_id) ?? { total: 0, conSaldo: 0, lineas: [] };
      const saldo = Number(l.saldo_disponible_usd ?? 0);
      e.total += saldo;
      if (saldo > 0.005) e.conSaldo += 1;
      e.lineas.push({
        label: [etiquetaTipo(l.tipo_gasto_cat, l.tipo_gasto), l.nombre_socio || null, l.desc_recurso || null]
          .filter(Boolean).join(" · "),
        saldo,
      });
      m.set(l.actividad_id, e);
    }
    for (const e of m.values()) e.lineas.sort((a, b) => b.saldo - a.saldo);
    return m;
  }, [lineas, etiquetaTipo]);
  const lineasByAct = (aid: string) =>
    (lineas ?? []).filter((l) => l.actividad_id === aid)
      .sort((a, b) => lineaLabel(a).localeCompare(lineaLabel(b)));
  // REAS-F3b-2: tipos activos del catálogo del mecanismo que en la actividad no
  // tienen línea para esta fuente y socio → se ofrecen como "Abrir en 0".
  const tiposAbribles = (aid: string) => {
    const conLineaAct = new Set(lineasByAct(aid).map((l) => l.tipo_gasto_cat).filter(Boolean));
    return (tiposCatQ.data ?? []).filter((t) => !conLineaAct.has(t.codigo));
  };

  const updateMov = (key: string, patch: Partial<Mov>) => {
    setMovs((prev) => prev.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  };
  // Combobox de actividad abierto (key del movimiento) — uno a la vez.
  const [comboOpen, setComboOpen] = useState<string | null>(null);
  // Opción resaltada dentro del combobox (cmdk la mueve tanto con el mouse
  // como con las flechas del teclado): dispara la nubecita de saldos sin
  // robar el foco ni cerrar el desplegable.
  const [highlight, setHighlight] = useState("");

  // Validación en vivo (montos a 2 decimales; balance con epsilon < 0.005)
  const montos = movs.map((m) => round2(Number(m.monto_usd) || 0));
  const suma = round2(montos.reduce((a, b) => a + b, 0));
  const hayBaja = montos.some((x) => x < 0);
  const hayAlta = montos.some((x) => x > 0);
  const algunaCero = movs.some((m) => !m.monto_usd || Number(m.monto_usd) === 0);
  const algunaSinLinea = movs.some((m) => !m.recurso_ppto_id);
  const balanced = Math.abs(suma) < 0.005;

  // Saldo movible insuficiente (lado cliente, sólo aviso preventivo)
  const saldoExcedido = movs.some((m) => {
    if (!m.recurso_ppto_id) return false;
    // Mismo número que se muestra y se envía (round2): comparar el crudo
    // evaluaría un monto que ya no es el del payload.
    const monto = round2(Number(m.monto_usd) || 0);
    if (monto >= 0) return false;
    const l = lineasById.get(m.recurso_ppto_id);
    if (!l) return false;
    return -monto > Number(l.saldo_disponible_usd ?? 0) + 0.005;
  });

  // Movimientos válidos para preview (líneas con monto != 0)
  // Lo que se envía = lo que la pantalla muestra: montos a 2 decimales.
  const previewMovs = useMemo(
    () => movs
      .filter((m) => m.recurso_ppto_id && round2(Number(m.monto_usd) || 0) !== 0)
      .map((m) => ({ recurso_ppto_id: m.recurso_ppto_id, monto_usd: round2(Number(m.monto_usd) || 0) })),
    [movs],
  );
  const previewHayBaja = previewMovs.some((m) => m.monto_usd < 0);
  const previewHayAlta = previewMovs.some((m) => m.monto_usd > 0);

  // Debounce ~400ms
  const [debouncedMovs, setDebouncedMovs] = useState(previewMovs);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedMovs(previewMovs), 400);
    return () => clearTimeout(t);
  }, [previewMovs]);

  const previewEnabled = debouncedMovs.length >= 2
    && debouncedMovs.some((m) => m.monto_usd < 0)
    && debouncedMovs.some((m) => m.monto_usd > 0);

  const previewQuery = useQuery({
    queryKey: ["reas-preview", debouncedMovs],
    enabled: previewEnabled && !readonly,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "fn_previsualizar_reasignacion" as never,
        { p_movimientos: debouncedMovs } as never,
      );
      if (error) throw error;
      return data as unknown as Preview;
    },
  });
  const preview = previewQuery.data ?? null;

  const requiereJustificacion = preview?.requiere_justificacion ?? true;
  const justificacionPresente = justificacion.trim().length > 0;
  const faltaJustificacion = requiereJustificacion && !justificacionPresente;
  const mostrarErrorJustificacion = faltaJustificacion && justificacionTouched;
  // Enlace de sustento (Drive): opcional; si viene, debe ser http(s). Validación solo en cliente.
  const sustentoUrlTrim = sustentoUrl.trim();
  const sustentoUrlValida = sustentoUrlTrim === "" || /^https?:\/\//i.test(sustentoUrlTrim);
  // Fila 20: "Descripción" (columna titulo) es obligatoria para enviar. La
  // validación vive solo en el formulario; la base sigue aceptando vacío.
  const descripcionPresente = titulo.trim().length > 0;
  const mostrarErrorDescripcion = !descripcionPresente && descripcionTouched;
  // Fila 29: una sola línea mientras los montos bloquean el envío.
  const montosNoCuadran = !hayBaja || !hayAlta || algunaCero || !balanced;
  const puedeEnviar = !!entidadId && !!fuente && !faltaSocio && descripcionPresente && justificacionPresente && sustentoUrlValida
    && movs.length >= 2 && !algunaSinLinea && !algunaCero && hayBaja && hayAlta && balanced && !saldoExcedido
    && !!preview && preview.ok === true && preview.balanceado === true && preview.saldo_ok === true;

  // Persiste cabecera + movimientos. Devuelve el id de la solicitud.
  const persist = async (): Promise<string> => {
    if (sustentoUrlTrim && !/^https?:\/\//i.test(sustentoUrlTrim)) {
      throw new Error("El enlace de sustento debe empezar con http:// o https://");
    }
    let reasignacion_id: string;
    if (editId) {
      const { error: errUpd } = await supabase
        .from("reasignaciones")
        .update({
          titulo: titulo.trim() || null,
          justificacion: justificacion.trim(),
          comentarios: comentarios.trim() || null,
          sustento_url: sustentoUrlTrim || null,
        } as never)
        .eq("id", editId);
      if (errUpd) throw errUpd;
      reasignacion_id = editId;
      const { error: errDel } = await supabase
        .from("reasignacion_movimiento")
        .delete()
        .eq("reasignacion_id", reasignacion_id);
      if (errDel) throw errDel;
    } else {
      const insertCab = {
        entidad_id: entidadId,
        fuente: fuente as never,
        titulo: titulo.trim() || null,
        justificacion: justificacion.trim(),
        comentarios: comentarios.trim() || null,
        sustento_url: sustentoUrlTrim || null,
        solicitante_id: usuario?.id,
        solicitante_nombre: usuario?.nombre ?? usuario?.email ?? null,
      };
      const { data: cab, error: errCab } = await supabase
        .from("reasignaciones")
        .insert(insertCab as never)
        .select("id")
        .single();
      if (errCab) throw errCab;
      reasignacion_id = (cab as { id: string }).id;
    }
    const rows = movs
      // Descarta líneas sin recurso seleccionado ("" no es uuid válido); el borrador
      // conserva las líneas elegidas aunque el monto esté en cero.
      .filter((m) => m.recurso_ppto_id)
      .map((m) => ({
        reasignacion_id,
        recurso_ppto_id: m.recurso_ppto_id,
        // Se persiste el monto redondeado a centavos, igual que se muestra.
        monto_usd: round2(Number(m.monto_usd)),
      }));
    const { error: errMov } = await supabase
      .from("reasignacion_movimiento")
      .insert(rows as never);
    if (errMov) throw errMov;
    return reasignacion_id;
  };

  const guardar = async () => {
    if (!entidadId || !fuente || readonly) return;
    setGuardando(true);
    setErrorEnvio(null);
    try {
      await persist();
      qc.invalidateQueries({ queryKey: ["entidad-reas"] });
      toast.success("Borrador guardado");
      navigate({ to: "/dashboard/entidad/reasignaciones" });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const enviar = async () => {
    if (!entidadId || !fuente || readonly) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      const reasignacion_id = await persist();
      // fn_enviar_reasignacion valida por dentro (fn_validar_reasignacion) y,
      // si el procedimiento es 'monitoreo', aplica directo.
      const { data: enviada, error: errRpc } = await supabase.rpc(
        "fn_enviar_reasignacion" as never,
        { p_id: reasignacion_id } as never,
      );
      if (errRpc) {
        // REAS-F3d: el error de la base, tal cual, en recuadro persistente.
        setErrorEnvio(errRpc.message);
        toast.error(errRpc.message);
        return;
      }
      const row = (Array.isArray(enviada) ? enviada[0] : enviada) as { estado?: string } | null;
      qc.invalidateQueries({ queryKey: ["entidad-reas"] });
      toast.success(row?.estado === "aprobada" ? "Reasignación aplicada" : "Enviada a aprobación");
      navigate({ to: "/dashboard/entidad/reasignaciones" });
    } catch (e) {
      setErrorEnvio((e as Error).message);
      toast.error((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  if (!entidadId) {
    return <div className="p-6 text-sm text-muted-foreground">Tu usuario no tiene entidad asignada.</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">
          {editId ? "Editar solicitud de reasignación" : "Nueva solicitud de reasignación"}
        </h1>
        <p className="text-sm text-muted-foreground">Una sola fuente por solicitud. La suma de los movimientos debe dar 0.</p>
      </div>

      {comentariosObs && (
        <div className="rounded-md border border-amber-400 bg-amber-50 text-amber-900 p-3 text-sm">
          <div className="font-semibold mb-1">Observaciones a corregir</div>
          <div className="whitespace-pre-wrap">{comentariosObs}</div>
        </div>
      )}
      {mezclaSocios && (
        <div className="rounded-md border border-amber-400 bg-amber-50 text-amber-900 p-3 text-sm">
          Este borrador mezcla socios; anúlalo y crea uno por socio.
        </div>
      )}
      {readonlyEstado && (
        <div className="rounded-md border border-muted-foreground/30 bg-muted/40 text-foreground p-3 text-sm">
          Esta solicitud está en estado <strong>{estadoActual}</strong> y no es editable.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">
            {numReasignacion != null ? `Reasignación ${numReasignacion}` : "Reasignación"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Entidad</label>
              <Input value={usuario?.nombre ? `${usuario.nombre}` : entidadId} disabled />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Fuente</label>
              <Select value={fuente} onValueChange={onChangeFuente} disabled={!!editId || readonly}>
                <SelectTrigger><SelectValue placeholder="Selecciona fuente" /></SelectTrigger>
                <SelectContent>
                  {(fuentes ?? []).map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {llevaSocio && (
              <div className="md:col-start-2">
                <label className="text-xs font-medium text-muted-foreground">
                  Socio <span className="text-destructive">*</span>
                </label>
                <Select value={socio} onValueChange={onChangeSocio} disabled={!!editId || readonly}>
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        socios.isLoading ? "Cargando…" : socioOpciones.length === 0 ? "Sin socios disponibles" : "Selecciona socio"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {socioOpciones.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Origen y destino se limitan a los recursos de este socio, porque las cuentas de cada socio deben cuadrar en cero.
                </p>
              </div>
            )}
          </div>
          {/* REAS-F3c: aviso informativo; la aplicación usa el flujo existente. */}
          {fuente === "CNM" && (
            <div className="rounded-md border border-sky-300 bg-sky-50 text-sky-900 p-3 text-sm">
              La contrapartida no monetaria se reasigna sin no objeción y queda registrada para Monitoreo.
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              Descripción <span className="text-destructive">*</span>
            </label>
            <Input
              value={titulo}
              onChange={(e) => {
                setTitulo(e.target.value);
                setDescripcionTouched(true);
              }}
              onBlur={() => setDescripcionTouched(true)}
              placeholder="Reasignación para servicios de terceros"
              required
              disabled={readonly}
              aria-invalid={mostrarErrorDescripcion}
              className={mostrarErrorDescripcion ? "border-destructive focus-visible:ring-destructive" : ""}
            />
            {mostrarErrorDescripcion && (
              <p className="mt-1 text-xs text-destructive">
                La descripción es obligatoria para enviar la reasignación.
              </p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              Justificación general <span className="text-destructive">*</span>
            </label>
            <Textarea
              value={justificacion}
              onChange={(e) => {
                setJustificacion(e.target.value);
                setJustificacionTouched(true);
              }}
              onBlur={() => setJustificacionTouched(true)}
              rows={3}
              required
              disabled={readonly}
              aria-invalid={mostrarErrorJustificacion}
              className={mostrarErrorJustificacion ? "border-destructive focus-visible:ring-destructive" : ""}
            />
            {mostrarErrorJustificacion && (
              <p className="mt-1 text-xs text-destructive">
                La justificación es obligatoria para enviar la reasignación.
              </p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Comentarios (opcional)</label>
            <Textarea
              value={comentarios}
              onChange={(e) => setComentarios(e.target.value)}
              rows={3}
              placeholder="Comentario del solicitante"
              disabled={readonly}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Enlace de sustento (Drive) (opcional)</label>
            <Input
              type="url"
              inputMode="url"
              value={sustentoUrl}
              onChange={(e) => setSustentoUrl(e.target.value)}
              placeholder="https://drive.google.com/…"
              disabled={readonly}
              aria-invalid={!sustentoUrlValida}
              className={!sustentoUrlValida ? "border-destructive focus-visible:ring-destructive" : ""}
            />
            {!sustentoUrlValida && (
              <p className="mt-1 text-xs text-destructive">
                El enlace debe empezar con http:// o https://
              </p>
            )}
            {readonly && sustentoUrlTrim && sustentoUrlValida && (
              <a
                href={sustentoUrlTrim}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block text-xs text-primary underline underline-offset-2"
              >
                Abrir sustento en pestaña nueva
              </a>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm uppercase tracking-wide text-muted-foreground">Movimientos</CardTitle>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => abrirDialogo()} disabled={readonly || !fuente || faltaSocio}>
              <Plus className="h-4 w-4" /> Habilitar recurso en cero
            </Button>
            <Button size="sm" variant="outline" onClick={() => setMovs((p) => [...p, nuevoMov()])} disabled={readonly || faltaSocio}>
              <Plus className="h-4 w-4" /> Agregar fila
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {faltaSocio && (
            <div className="mb-3 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
              Elige el socio para ver sus recursos.
            </div>
          )}
          {/* MEC-A-10 + MEC-B-03 (iteración UX): cada movimiento es un bloque
              vertical sin scroll horizontal — combobox de Actividad buscable,
              R/P derivados (no editables), Línea, y los números al pie. Misma
              lógica de montos, preview, payload y validaciones. */}
          <TooltipProvider delayDuration={200}>
          <div className="space-y-3">
            {movs.map((m) => {
              const linea = m.recurso_ppto_id ? lineasById.get(m.recurso_ppto_id) : null;
              const actSel = m.actividad_id ? actById.get(m.actividad_id) ?? actEntById.get(m.actividad_id) ?? null : null;
              // Toda la pantalla opera sobre el monto redondeado a centavos
              // (el mismo que se muestra, se valida y se envía).
              const montoR = round2(Number(m.monto_usd) || 0);
              const excede = linea && montoR < 0 && -montoR > Number(linea.saldo_disponible_usd ?? 0) + 0.005;
              // Monto actualizado tras la reasignación (MEC-A-05 + MEC-B-02):
              // fórmula replicada de dashboard.aprobacion.reasignaciones.tsx
              // l.419-431 (despues = ppto_actualizado_usd + movimiento) — si
              // cambia allá, cambiar acá. Sin movimiento: vigente sin cambio,
              // igual que la aprobación. Movimiento redondeado a centavos.
              const cambia = Math.abs(montoR) > 0.005;
              const despues = linea ? round2(Number(linea.ppto_actualizado_usd ?? 0) + montoR) : null;
              const lineaLabelFull = linea ? lineaLabel(linea) : null;
              return (
                <div key={m.key} className="rounded-md border p-3 space-y-3">
                  {/* Fila 1: combobox de Actividad buscable (código o nombre).
                      R y P ya no se eligen a mano: se derivan de la actividad. */}
                  <div className="min-w-0">
                    <label className="text-[11px] uppercase tracking-wide text-muted-foreground">Actividad</label>
                    <Popover open={comboOpen === m.key} onOpenChange={(o) => setComboOpen(o ? m.key : null)}>
                      {/* Sin Tooltip en el trigger: al abrir el popover, el botón
                          quedaba con foco y el tooltip del nombre (iteración 1)
                          flotaba sobre la lista pisando la nubecita de saldos.
                          El nombre completo ahora vive en la nubecita. */}
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          role="combobox"
                          aria-expanded={comboOpen === m.key}
                          disabled={readonly || faltaSocio}
                          className="w-full justify-between font-normal"
                        >
                          <span className="truncate">
                            {actSel ? actLabel(actSel) : "Buscar actividad…"}
                          </span>
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                        <Command onValueChange={setHighlight}>
                          <CommandInput placeholder="Código o nombre de la actividad…" />
                          <CommandList>
                            <CommandEmpty>Sin actividades que coincidan.</CommandEmpty>
                            <CommandGroup>
                              {actividades.map((a) => {
                                const s = saldosByAct.get(a.id);
                                const totalDisp = s?.total ?? 0;
                                const sinSaldo = totalDisp <= 0.005;
                                const itemVal = `${a.codigo ?? ""} ${a.desc ?? ""}`;
                                const detalle = s?.lineas ?? [];
                                const extras = Math.max(0, detalle.length - 6);
                                return (
                                  // Nubecita controlada por el resaltado de cmdk: se abre al
                                  // pasar el mouse Y al navegar con flechas, sin robar foco
                                  // ni cerrar el desplegable. cmdk lowercasea Y trimea los
                                  // values (con desc null quedaba espacio final y el match
                                  // fallaba) → comparar normalizado con trim().
                                  <Tooltip
                                    key={a.id}
                                    open={comboOpen === m.key && highlight.trim().toLowerCase() === itemVal.trim().toLowerCase()}
                                  >
                                    <TooltipTrigger asChild>
                                      <CommandItem
                                        value={itemVal}
                                        className={sinSaldo ? "text-muted-foreground" : ""}
                                        onSelect={() => {
                                          // Cambiar de actividad deriva R/P y resetea la línea.
                                          updateMov(m.key, {
                                            actividad_id: a.id,
                                            resultado_id: a.resultado_id,
                                            producto_id: a.producto_id,
                                            recurso_ppto_id: "",
                                          });
                                          setComboOpen(null);
                                        }}
                                      >
                                        <Check className={"mr-2 h-4 w-4 shrink-0 " + (m.actividad_id === a.id ? "opacity-100" : "opacity-0")} />
                                        <span className="min-w-0 flex-1 truncate">{actLabel(a)}</span>
                                        <span className="ml-3 shrink-0 text-[11px] tabular-nums text-muted-foreground">
                                          disp. {fmtUSD(totalDisp)} · {s?.conSaldo ?? 0}/{detalle.length} recursos
                                        </span>
                                      </CommandItem>
                                    </TooltipTrigger>
                                    <TooltipContent side="right" align="start" className="max-w-xs">
                                      <div className="space-y-0.5 text-xs">
                                        {/* Nombre completo de la actividad (cumple la función
                                            del tooltip viejo del truncado) */}
                                        <div className="mb-1 font-medium">{actLabel(a)}</div>
                                        {detalle.length === 0 && <div>Sin recursos.</div>}
                                        {detalle.slice(0, 6).map((d, i) => (
                                          <div key={i} className={"flex justify-between gap-3 " + (d.saldo <= 0.005 ? "opacity-50" : "")}>
                                            <span className="min-w-0 max-w-[220px] truncate">{d.label}</span>
                                            <span className="shrink-0 tabular-nums">{fmtUSD(d.saldo)}</span>
                                          </div>
                                        ))}
                                        {extras > 0 && <div className="opacity-70">+{extras} más</div>}
                                      </div>
                                    </TooltipContent>
                                  </Tooltip>
                                );
                              })}
                            </CommandGroup>
                            {actividadesSinLinea.length > 0 && (
                              <CommandGroup heading="Actividades sin recurso">
                                {actividadesSinLinea.map((a) => (
                                  <CommandItem
                                    key={a.id}
                                    value={`${a.codigo ?? ""} ${a.desc ?? ""}`}
                                    className="text-muted-foreground"
                                    onSelect={() => {
                                      updateMov(m.key, {
                                        actividad_id: a.id,
                                        resultado_id: a.resultado_id,
                                        producto_id: a.producto_id,
                                        recurso_ppto_id: "",
                                      });
                                      setComboOpen(null);
                                    }}
                                  >
                                    <Check className={"mr-2 h-4 w-4 shrink-0 " + (m.actividad_id === a.id ? "opacity-100" : "opacity-0")} />
                                    <span className="min-w-0 flex-1 truncate">{actLabel(a)}</span>
                                    <span className="ml-3 shrink-0 text-[11px]">sin recurso</span>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            )}
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>

                  {/* Fila 2: Resultado y Producto derivados (no editables) */}
                  {actSel && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <p className="truncate text-xs text-muted-foreground">
                          Resultado: {actSel.resultado_codigo ?? "—"} — {actSel.resultado_desc ?? ""} · Producto: {actSel.producto_codigo ?? "—"} — {actSel.producto_desc ?? ""}
                        </p>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-md">
                        Resultado: {actSel.resultado_codigo ?? "—"} — {actSel.resultado_desc ?? ""} · Producto: {actSel.producto_codigo ?? "—"} — {actSel.producto_desc ?? ""}
                      </TooltipContent>
                    </Tooltip>
                  )}

                  {/* Fila 3: tipo (líneas de la actividad + tipos a abrir en 0) */}
                  <div className="min-w-0">
                    <label className="text-[11px] uppercase tracking-wide text-muted-foreground">{tipoRotulo}</label>
                    {/* MEC-B-03: líneas largas → truncar con ellipsis + tooltip con el texto completo */}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="min-w-0">
                          <Select
                            value={m.recurso_ppto_id}
                            disabled={readonly || !m.actividad_id}
                            onValueChange={(v) => {
                              if (v.startsWith(ABRIR_PREFIX)) {
                                // REAS-F3b-3: confirmar antes de abrir; mientras
                                // tanto la fila queda sin tipo.
                                updateMov(m.key, { recurso_ppto_id: "" });
                                setAbrirFilaError(null);
                                setAbrirFila({ key: m.key, actividad: m.actividad_id, tipo: v.slice(ABRIR_PREFIX.length) });
                                return;
                              }
                              updateMov(m.key, { recurso_ppto_id: v });
                            }}
                          >
                            <SelectTrigger className="[&>span]:truncate"><SelectValue placeholder="—" /></SelectTrigger>
                            <SelectContent>
                              {m.actividad_id && lineasByAct(m.actividad_id).map((l) => {
                                const sg = sobregiroDe(l.recurso_ppto_id);
                                const label = lineaLabel(l)
                                  + (sg != null
                                    ? ` — ${textoSobregiro(sg)}`
                                    : ` — disp. ${fmtUSD(l.saldo_disponible_usd)}`);
                                return (
                                  <SelectItem key={l.recurso_ppto_id} value={l.recurso_ppto_id} title={label}>
                                    <span className="block max-w-[420px] truncate">{label}</span>
                                  </SelectItem>
                                );
                              })}
                              {m.actividad_id && tiposAbribles(m.actividad_id).length > 0 && (
                                <>
                                  {lineasByAct(m.actividad_id).length > 0 && <SelectSeparator />}
                                  <SelectGroup>
                                    <SelectLabel className="text-[11px] font-normal text-muted-foreground">Sin recurso: habilitar en cero</SelectLabel>
                                    {tiposAbribles(m.actividad_id).map((t) => (
                                      <SelectItem key={t.codigo} value={ABRIR_PREFIX + t.codigo} title={etiquetaTipo(t.codigo, t.etiqueta)}>
                                        <span className="block max-w-[420px] truncate">
                                          {etiquetaTipo(t.codigo, t.etiqueta)} <span className="text-muted-foreground">— Habilitar en cero</span>
                                        </span>
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </>
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      </TooltipTrigger>
                      {lineaLabelFull && <TooltipContent className="max-w-md">{lineaLabelFull}</TooltipContent>}
                    </Tooltip>
                  </div>
                  {/* Nivel 2: saldo · monto · monto actualizado · quitar */}
                  <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Saldo disp. USD</div>
                      <div className="py-2 text-right tabular-nums text-xs">
                        {!linea ? "—" : sobregiroDe(linea.recurso_ppto_id) != null ? (
                          <span className="font-medium text-destructive">{textoSobregiro(sobregiroDe(linea.recurso_ppto_id)!)}</span>
                        ) : (
                          // REAS-F3b-12: mismo formato que "Monto actualizado".
                          fmtUSD(linea.saldo_disponible_usd)
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Monto USD (<span className="text-red-600">negativo = sale</span>,{" "}
                        <span className="text-emerald-600">positivo = entra</span>)
                      </label>
                      {/* MEC-A-10: ancho fijo suficiente — la cifra se ve completa siempre */}
                      <Input
                        type="number"
                        step="0.01"
                        value={m.monto_usd}
                        onChange={(e) => updateMov(m.key, { monto_usd: e.target.value })}
                        className={"w-44 min-w-[176px] text-right tabular-nums " + (excede ? "border-destructive" : "")}
                        disabled={readonly}
                      />
                      {excede && <div className="text-[10px] text-destructive mt-1">Excede el saldo movible</div>}
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Monto actualizado</div>
                      <div className="py-2 text-right tabular-nums text-xs">
                        {despues === null ? (
                          "—"
                        ) : (
                          <span className={cambia ? "font-medium" : "text-muted-foreground"}>{fmtUSD(despues)}</span>
                        )}
                      </div>
                    </div>
                    <Button size="icon" variant="ghost" className="ml-auto" onClick={() => setMovs((p) => p.filter((x) => x.key !== m.key))} disabled={readonly || movs.length <= 2}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-end gap-3 rounded-md border bg-muted/40 px-3 py-2 font-medium">
              <span className="text-xs uppercase tracking-wide">Suma (debe ser 0)</span>
              <span className={`tabular-nums ${balanced ? "text-foreground" : "text-destructive"}`}>{suma.toFixed(2)}</span>
            </div>
          </div>
          </TooltipProvider>

          <div className="mt-3 text-xs text-muted-foreground space-y-1">
            {/* Fila 29: una sola línea; el bloqueo del envío (puedeEnviar) no cambia. */}
            {montosNoCuadran && <div>Revisa que los montos que salen y entran cuadren.</div>}
            {saldoExcedido && <div className="text-destructive">• Hay un monto que sale y supera el saldo disponible.</div>}
          </div>
        </CardContent>
      </Card>


      {!readonly && previewHayBaja && previewHayAlta && (
        <PreviewPanel
          loading={previewQuery.isFetching}
          error={previewQuery.error as Error | null}
          preview={preview}
        />
      )}

      <Dialog open={!!abrirFila} onOpenChange={(o) => { if (!o && !abriendo) cancelarAbrirFila(); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Habilitar recurso en cero</DialogTitle>
            <DialogDescription>
              {abrirFila && (
                <>
                  {actEntById.get(abrirFila.actividad)?.codigo ?? "—"} ·{" "}
                  {etiquetaTipo(abrirFila.tipo)} · Fuente {fuente}
                  {llevaSocio && socio ? ` · Socio ${socio}` : ""}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-amber-400 bg-amber-50 text-amber-900 p-3 text-sm">
            El recurso queda habilitado en cero. Desde ahora se puede registrar gasto en él, aunque la reasignación no se envíe.
          </div>
          {abrirFilaError && (
            <div className="rounded-md border border-destructive bg-destructive/10 text-destructive p-3 text-sm whitespace-pre-wrap">
              {abrirFilaError}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={cancelarAbrirFila} disabled={abriendo}>Cancelar</Button>
            <Button onClick={confirmarAbrirFila} disabled={abriendo}>
              {abriendo ? "Habilitando…" : "Habilitar recurso en cero"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* REAS-F3b-4: diálogo ancho; los campos no pasan de su ancho (min-w-0) y
          cortan con "…"; las opciones muestran el texto completo en varias líneas. */}
      <Dialog open={abrirOpen} onOpenChange={(o) => { if (!abriendo) setAbrirOpen(o); }}>
        <DialogContent className="max-w-2xl [&>*]:min-w-0">
          <DialogHeader>
            <DialogTitle>Habilitar recurso en cero</DialogTitle>
            <DialogDescription>
              Fuente {fuente}{llevaSocio && socio ? ` · Socio ${socio}` : ""}. El recurso aparece como destino con saldo 0.
            </DialogDescription>
          </DialogHeader>
          <div className="min-w-0 space-y-4">
            <div className="min-w-0">
              <label className="text-xs font-medium text-muted-foreground">Actividad</label>
              {abrirActividad && actEntById.get(abrirActividad) && (
                <div
                  className="mb-1 truncate rounded-md border bg-muted/30 px-3 py-1.5 text-sm"
                  title={actLabel(actEntById.get(abrirActividad)!)}
                >
                  {actLabel(actEntById.get(abrirActividad)!)}
                </div>
              )}
              <Command className="rounded-md border">
                <CommandInput placeholder="Código o nombre de la actividad…" />
                <CommandList className="max-h-52">
                  <CommandEmpty>
                    {actividadesEntidadQ.isLoading ? "Cargando…" : "Sin actividades que coincidan."}
                  </CommandEmpty>
                  <CommandGroup>
                    {(actividadesEntidadQ.data ?? []).map((a) => (
                      <CommandItem
                        key={a.id}
                        value={`${a.codigo} ${a.desc} ${a.id}`}
                        onSelect={() => {
                          setAbrirActividad(a.id);
                          setAbrirTipo("");
                          setAbrirError(null);
                        }}
                      >
                        <Check className={"mr-2 h-4 w-4 shrink-0 " + (abrirActividad === a.id ? "opacity-100" : "opacity-0")} />
                        <span className="min-w-0 flex-1 whitespace-normal break-words">{a.codigo} — {a.desc}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </div>
            <div className="min-w-0">
              <label className="text-xs font-medium text-muted-foreground">{tipoRotulo}</label>
              <Select value={abrirTipo} onValueChange={(v) => { setAbrirTipo(v); setAbrirError(null); }} disabled={!abrirActividad}>
                <SelectTrigger
                  className="min-w-0 [&>span]:truncate"
                  title={abrirTipo ? etiquetaTipo(abrirTipo) : undefined}
                >
                  <SelectValue
                    placeholder={
                      !abrirActividad
                        ? "Elige primero la actividad"
                        : conLinea.isLoading || tiposCatQ.isLoading
                          ? "Cargando…"
                          : tiposDisponibles.length === 0
                            ? "Todos los tipos ya tienen recurso"
                            : "Selecciona…"
                    }
                  />
                </SelectTrigger>
                <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
                  {tiposDisponibles.map((t) => (
                    <SelectItem key={t.codigo} value={t.codigo} className="whitespace-normal break-words">
                      {etiquetaTipo(t.codigo, t.etiqueta)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-md border border-amber-400 bg-amber-50 text-amber-900 p-3 text-sm">
              El recurso queda habilitado en cero. Desde ahora se puede registrar gasto en él, aunque la reasignación no se envíe.
            </div>
            {abrirError && (
              <div className="rounded-md border border-destructive bg-destructive/10 text-destructive p-3 text-sm whitespace-pre-wrap">
                {abrirError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAbrirOpen(false)} disabled={abriendo}>Cancelar</Button>
            <Button
              onClick={confirmarAbrirLinea}
              disabled={abriendo || !abrirActividad || !abrirTipo || !tiposDisponibles.some((t) => t.codigo === abrirTipo)}
            >
              {abriendo ? "Habilitando…" : "Habilitar recurso en cero"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {errorEnvio && (
        <div className="rounded-md border border-destructive bg-destructive/10 text-destructive p-3 text-sm whitespace-pre-wrap">
          <div className="font-semibold mb-1">No se pudo enviar</div>
          {errorEnvio}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate({ to: "/dashboard/entidad/reasignaciones" })} disabled={enviando || guardando}>
          {readonly ? "Volver" : "Cancelar"}
        </Button>
        {!readonly && (
          <>
            <Button variant="secondary" onClick={guardar} disabled={guardando || enviando}>
              {guardando ? "Guardando…" : "Guardar borrador"}
            </Button>
            <Button onClick={enviar} disabled={!puedeEnviar || enviando || guardando}>
              {enviando ? "Enviando…" : "Enviar solicitud"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}