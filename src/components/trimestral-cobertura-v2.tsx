// Fila 185: "Datos de cobertura" del informe trimestral técnico en formato nuevo
// (fn_trimestral_formato_nuevo = true), en tres bloques: Personas, Organizaciones
// y Superficie intervenida. Una línea por entidad + trimestre + región + categoría
// (UNIQUE en BD). En cada bloque: un formulario (alta o edición de una línea) y,
// debajo, la tabla de líneas guardadas y los totales. Las reglas que exige la BD
// se validan aquí antes de guardar. Los totales se calculan en el cliente con las
// líneas de la tabla más la que esté abierta en el formulario;
// v_cobertura_v2_totales queda para reportes. Compartido Mec A / Mec B (captura a nivel de entidad).
// Ninguno de estos objetos está aún en los tipos generados (casts).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Building2, Map as MapIcon, Pencil, Plus, Save, Trash2, Users, type LucideIcon } from "lucide-react";
import { BloqueCard, T } from "@/components/trimestral-bloque";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

type Bloque = "personas" | "organizaciones" | "superficie";
const BLOQUES: Array<{ value: Bloque; numero: number; titulo: string; icono: LucideIcon; nota?: string }> = [
  {
    value: "personas", numero: 1, titulo: "Personas", icono: Users,
    // Fila 193: texto exacto.
    nota: "Indica el N° total de personas beneficiadas en el trimestre y, de ese total, el número de personas que recibieron capacitación, diferenciadas por género.",
  },
  { value: "organizaciones", numero: 2, titulo: "Organizaciones", icono: Building2 },
  { value: "superficie", numero: 3, titulo: "Superficie intervenida", icono: MapIcon },
];
// Iguales a los CHECK de cobertura_trimestral_v2.
const TOPE_TEMAS = 500;
const TOPE_PRACTICA = 700;
// Fila 201: texto "Especificar" de las categorías con pide_especificar (Superficie "Otros").
const TOPE_ESPECIFICAR = 150;
// Fila 200: texto exacto.
const AYUDA_PRACTICA = "Describir la práctica promovida por el proyecto/iniciativa.";

const TODAS_LAS_REGIONES = "__todas__";
const MSG_DUPLICADA = "Esa región y categoría ya está registrada. Edita esa línea.";
const MSG_DUPLICADA_OTRO = "Esa región ya tiene una línea de Otros con esa especificación. Edita esa línea.";

type Region = { id: string; codigo: string; nombre: string; orden: number | null };
type Categoria = {
  id: string; bloque: Bloque; letra: string | null; nombre: string; unidad: string | null;
  orden: number | null; pide_parcelas: boolean; pide_especificar: boolean;
};
type LineaBD = {
  id: string; region_id: string; categoria_id: string; bloque: Bloque;
  hombres: number | null; mujeres: number | null;
  hombres_capacitados: number | null; mujeres_capacitadas: number | null;
  temas_capacitacion: string | null; cantidad: number | null;
  parcelas: number | null; hectareas: number | null; practica: string | null;
  pide_especificar: boolean; otro_especificar: string | null;
};
const CAMPOS = [
  "region_id", "categoria_id", "hombres", "mujeres", "hombres_capacitados", "mujeres_capacitadas",
  "temas_capacitacion", "cantidad", "parcelas", "hectareas", "practica", "otro_especificar",
] as const;
type Campo = (typeof CAMPOS)[number];
type Linea = { key: string; id: string | null; bloque: Bloque } & Record<Campo, string>;
type Valores = Record<Campo, string>;
const COLS_LINEA =
  "id, region_id, categoria_id, bloque, hombres, mujeres, hombres_capacitados, mujeres_capacitadas, temas_capacitacion, cantidad, parcelas, hectareas, practica, pide_especificar, otro_especificar";

export type CoberturaAnterior = { id: string; tipo: string; cantidad: number | null; unidad: string | null; detalle: string | null };

let seq = 0;
const str = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const valoresDe = (l: Linea): Valores => Object.fromEntries(CAMPOS.map((c) => [c, l[c]])) as Valores;
const lineaVacia = (bloque: Bloque, region_id: string): Linea => ({
  key: `n${++seq}`, id: null, bloque,
  ...(Object.fromEntries(CAMPOS.map((c) => [c, ""])) as Valores),
  region_id,
});
const deBD = (r: LineaBD): Linea => ({
  key: r.id, id: r.id, bloque: r.bloque,
  region_id: r.region_id, categoria_id: r.categoria_id,
  hombres: str(r.hombres), mujeres: str(r.mujeres),
  hombres_capacitados: str(r.hombres_capacitados), mujeres_capacitadas: str(r.mujeres_capacitadas),
  temas_capacitacion: r.temas_capacitacion ?? "", cantidad: str(r.cantidad),
  parcelas: str(r.parcelas), hectareas: str(r.hectareas), practica: r.practica ?? "",
  otro_especificar: r.otro_especificar ?? "",
});
/**
 * Misma regla que clave_otro en la BD: minúsculas, sin espacios al inicio ni al
 * final y espacios repetidos reducidos a uno. Las tildes cuentan ("orgánico" ≠ "organico").
 */
const claveOtro = (s: string) => s.replace(/^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g, "").replace(/[ \t\n\r\f\v]+/g, " ").toLowerCase();
const largo = (s: string) => Array.from(s).length;
const catLabel = (c: Categoria) => `${c.letra ? `${c.letra}. ` : ""}${c.nombre}`;
/** Número para los totales: vacío o inválido cuenta 0. */
const num = (s: string) => {
  const n = Number(s);
  return s.trim() === "" || !Number.isFinite(n) || n < 0 ? 0 : n;
};
const fmt = (n: number) => n.toLocaleString("es-PE", { maximumFractionDigits: 2 });

/** Entero ≥ 0 obligatorio; devuelve el mensaje de error o null. */
function entero(s: string, etiqueta: string): string | null {
  if (s.trim() === "") return `Ingresa ${etiqueta}`;
  const n = Number(s);
  if (!Number.isFinite(n)) return `Ingresa ${etiqueta}`;
  if (n < 0) return `No se admiten valores negativos en ${etiqueta}`;
  if (!Number.isInteger(n)) return `Ingresa un número entero en ${etiqueta}`;
  return null;
}

/** Reglas de la BD para una línea; devuelve el primer mensaje de error o null. */
function validarLinea(l: Linea, cat: Categoria | undefined, regionesIds: Set<string>, otras: Linea[]): string | null {
  if (!l.region_id) return "Selecciona la región";
  if (!regionesIds.has(l.region_id)) return "La región tiene que ser una de las regiones de la entidad";
  if (!cat) return "Selecciona la categoría";
  if (cat.pide_especificar) {
    if (!l.otro_especificar.trim()) return "Ingresa la especificación";
    if (largo(l.otro_especificar.trim()) > TOPE_ESPECIFICAR) {
      return `Especificar admite hasta ${TOPE_ESPECIFICAR} caracteres`;
    }
    // Varias líneas por región, una por especificación distinta.
    const clave = claveOtro(l.otro_especificar);
    if (otras.some((o) => o.region_id === l.region_id && o.categoria_id === l.categoria_id
      && claveOtro(o.otro_especificar) === clave)) {
      return MSG_DUPLICADA_OTRO;
    }
  } else if (otras.some((o) => o.region_id === l.region_id && o.categoria_id === l.categoria_id)) {
    return MSG_DUPLICADA;
  }
  if (cat.bloque === "personas") {
    const e =
      entero(l.hombres, "el número de hombres") ?? entero(l.mujeres, "el número de mujeres")
      ?? entero(l.hombres_capacitados, "el número de hombres capacitados")
      ?? entero(l.mujeres_capacitadas, "el número de mujeres capacitadas");
    if (e) return e;
    if (Number(l.hombres_capacitados) > Number(l.hombres)) {
      return "Los hombres capacitados no pueden ser más que los hombres beneficiados";
    }
    if (Number(l.mujeres_capacitadas) > Number(l.mujeres)) {
      return "Las mujeres capacitadas no pueden ser más que las mujeres beneficiadas";
    }
    const hayCapacitados = Number(l.hombres_capacitados) + Number(l.mujeres_capacitadas) > 0;
    if (hayCapacitados && !l.temas_capacitacion.trim()) return "Ingresa los temas de capacitación";
    if (largo(l.temas_capacitacion.trim()) > TOPE_TEMAS) {
      return `Los temas de capacitación admiten hasta ${TOPE_TEMAS} caracteres`;
    }
    return null;
  }
  if (cat.bloque === "organizaciones") return entero(l.cantidad, "la cantidad");
  // Superficie
  if (cat.pide_parcelas) {
    const e = entero(l.parcelas, "el N° de parcelas");
    if (e) return e;
  }
  if (l.hectareas.trim() === "" || !Number.isFinite(Number(l.hectareas))) return "Ingresa el área (ha)";
  if (Number(l.hectareas) < 0) return "No se admiten valores negativos en el área (ha)";
  if (!l.practica.trim()) return "Describe la práctica promovida";
  if (largo(l.practica.trim()) > TOPE_PRACTICA) return `La práctica promovida admite hasta ${TOPE_PRACTICA} caracteres`;
  return null;
}

/** Campos de la línea para INSERT/UPDATE: los de otros bloques van en null. */
function payloadLinea(l: Linea, cat: Categoria) {
  const p = cat.bloque === "personas", o = cat.bloque === "organizaciones", s = cat.bloque === "superficie";
  return {
    region_id: l.region_id,
    categoria_id: cat.id,
    // Copiados de la categoría (los exige la BD).
    bloque: cat.bloque,
    pide_parcelas: cat.pide_parcelas,
    pide_especificar: cat.pide_especificar,
    // clave_otro la calcula la BD: no se manda.
    otro_especificar: cat.pide_especificar ? l.otro_especificar.trim() : null,
    hombres: p ? Number(l.hombres) : null,
    mujeres: p ? Number(l.mujeres) : null,
    hombres_capacitados: p ? Number(l.hombres_capacitados) : null,
    mujeres_capacitadas: p ? Number(l.mujeres_capacitadas) : null,
    temas_capacitacion: p ? (l.temas_capacitacion.trim() || null) : null,
    cantidad: o ? Number(l.cantidad) : null,
    parcelas: s && cat.pide_parcelas ? Number(l.parcelas) : null,
    hectareas: s ? Number(l.hectareas) : null,
    practica: s ? l.practica.trim() : null,
  };
}

function CampoUI({ etiqueta, className, children }: { etiqueta: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label className="text-xs font-medium">{etiqueta}</label>
      {children}
    </div>
  );
}

export function TrimestralCoberturaV2({
  entidadId, periodo, canEdit, bloqueado, anteriores,
}: {
  entidadId: string;
  periodo: string;
  canEdit: boolean;
  bloqueado: boolean;
  /** Filas de la cobertura_trimestral vieja en este trimestre (solo lectura). */
  anteriores: CoberturaAnterior[];
}) {
  const soloLectura = !canEdit || bloqueado;

  const { data: cabecera = null, isSuccess: cabeceraLista } = useQuery({
    queryKey: ["tri-cob2-cabecera", entidadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_cobertura_v2_cabecera" as never)
        .select("beneficiarios_directos, beneficiarios_indirectos, estado_beneficiarios")
        .eq("entidad_id", entidadId).maybeSingle();
      if (error) throw error;
      return data as unknown as {
        beneficiarios_directos: number | null; beneficiarios_indirectos: number | null; estado_beneficiarios: string | null;
      } | null;
    },
  });
  const beneficiariosRegistrados =
    cabecera?.estado_beneficiarios === "registrado" && cabecera.beneficiarios_directos != null;

  // Regiones de la propia entidad (entidad_region → region).
  const { data: regiones = [] } = useQuery({
    queryKey: ["tri-cob2-regiones", entidadId],
    queryFn: async () => {
      const { data: er, error } = await supabase
        .from("entidad_region" as never).select("region_id").eq("entidad_id", entidadId);
      if (error) throw error;
      const ids = ((er ?? []) as unknown as Array<{ region_id: string }>).map((r) => r.region_id);
      if (!ids.length) return [] as Region[];
      const { data, error: e2 } = await supabase
        .from("region" as never).select("id, codigo, nombre, orden").in("id", ids).order("orden");
      if (e2) throw e2;
      return (data ?? []) as unknown as Region[];
    },
  });
  const regionesIds = useMemo(() => new Set(regiones.map((r) => r.id)), [regiones]);
  const regionById = useMemo(() => new Map(regiones.map((r) => [r.id, r] as [string, Region])), [regiones]);

  const { data: categorias = [] } = useQuery({
    queryKey: ["tri-cob2-categorias"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cobertura_categoria" as never)
        .select("id, bloque, letra, nombre, unidad, orden, pide_parcelas, pide_especificar")
        .eq("activo", true).order("orden");
      if (error) throw error;
      return (data ?? []) as unknown as Categoria[];
    },
  });
  const catById = useMemo(() => new Map(categorias.map((c) => [c.id, c] as [string, Categoria])), [categorias]);

  // Líneas guardadas: se leen al abrir el trimestre; después de cada guardado o
  // borrado se actualiza la tabla en pantalla con la fila que devuelve la BD.
  const lineasQ = useQuery({
    queryKey: ["tri-cob2-lineas", entidadId, periodo],
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cobertura_trimestral_v2" as never)
        .select(COLS_LINEA)
        .eq("entidad_id", entidadId).eq("periodo_trimestre", periodo);
      if (error) throw error;
      return (data ?? []) as unknown as LineaBD[];
    },
  });

  const [lineas, setLineas] = useState<Linea[]>([]);
  // Formulario abierto por bloque (uno a la vez): alta (id null) o edición.
  const [forms, setForms] = useState<Partial<Record<Bloque, Linea>>>({});
  useEffect(() => {
    setLineas((lineasQ.data ?? []).map(deBD));
    setForms({});
  }, [entidadId, periodo, lineasQ.data]);

  const cerrarForm = (b: Bloque) => setForms((f) => { const n = { ...f }; delete n[b]; return n; });
  const patch = (b: Bloque, p: Partial<Valores>) =>
    setForms((f) => (f[b] ? { ...f, [b]: { ...f[b]!, ...p } } : f));

  const guardarMut = useMutation({
    mutationFn: async (l: Linea) => {
      const cat = catById.get(l.categoria_id);
      const err = validarLinea(l, cat, regionesIds, lineas.filter((o) => o.id !== l.id));
      if (err || !cat) throw new Error(err ?? "Selecciona la categoría");
      const base = payloadLinea(l, cat);
      const q = l.id
        ? supabase.from("cobertura_trimestral_v2" as never).update(base as never).eq("id", l.id)
        : supabase.from("cobertura_trimestral_v2" as never)
            .insert({ ...base, entidad_id: entidadId, periodo_trimestre: periodo } as never);
      const { data, error } = await q.select(COLS_LINEA).single();
      if (error) throw error;
      return { editada: l.id, fila: deBD(data as unknown as LineaBD) };
    },
    onSuccess: ({ editada, fila }) => {
      setLineas((prev) => (editada ? prev.map((l) => (l.id === editada ? fila : l)) : [...prev, fila]));
      cerrarForm(fila.bloque);
      toast.success("Línea de cobertura guardada");
    },
    onError: (e, l) => {
      const code = (e as { code?: string } | null)?.code;
      toast.error(
        code === "23505" ? (catById.get(l.categoria_id)?.pide_especificar ? MSG_DUPLICADA_OTRO : MSG_DUPLICADA)
          : e instanceof Error ? e.message
          : (e as { message?: string } | null)?.message ?? "Error al guardar la línea de cobertura",
      );
    },
  });

  const [aBorrar, setABorrar] = useState<Linea | null>(null);
  const borrarMut = useMutation({
    mutationFn: async (l: Linea) => {
      // .select() para confirmar que la fila se borró de verdad (con RLS, un
      // DELETE sin permiso no da error: solo no borra nada).
      const { data, error } = await supabase
        .from("cobertura_trimestral_v2" as never).delete().eq("id", l.id!).select("id");
      if (error) throw error;
      if (!data || (data as unknown[]).length === 0) throw new Error("No se pudo borrar la línea de cobertura");
      return l;
    },
    onSettled: () => setABorrar(null),
    onSuccess: (l) => {
      setLineas((prev) => prev.filter((x) => x.id !== l.id));
      setForms((f) => (f[l.bloque]?.id === l.id ? (() => { const n = { ...f }; delete n[l.bloque]; return n; })() : f));
      toast.success("Línea de cobertura borrada");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : (e as { message?: string } | null)?.message ?? "Error al borrar la línea de cobertura"),
  });

  // ── Totales en vivo: líneas de la tabla más la que esté abierta en el formulario ──
  type Suma = { h: number; m: number; hc: number; mc: number; org: number; parcelas: number; ha: number };
  const totales = useMemo(() => {
    const cero = (): Suma => ({ h: 0, m: 0, hc: 0, mc: 0, org: 0, parcelas: 0, ha: 0 });
    const out = {} as Record<Bloque, {
      total: Suma; porTipo: Map<string, Suma>; porRegion: Map<string, Suma>;
      /** Cruce tipo × región, con clave `${categoria_id}|${region_id}`. */
      celdas: Map<string, Suma>;
    }>;
    BLOQUES.forEach((b) => { out[b.value] = { total: cero(), porTipo: new Map(), porRegion: new Map(), celdas: new Map() }; });
    const abiertas = Object.values(forms).filter(Boolean) as Linea[];
    const enEdicion = new Set(abiertas.map((f) => f.id).filter(Boolean));
    [...lineas.filter((l) => !enEdicion.has(l.id)), ...abiertas].forEach((l) => {
      const cat = catById.get(l.categoria_id);
      if (!cat) return;
      const v: Suma = {
        h: num(l.hombres), m: num(l.mujeres), hc: num(l.hombres_capacitados), mc: num(l.mujeres_capacitadas),
        org: num(l.cantidad), parcelas: cat.pide_parcelas ? num(l.parcelas) : 0, ha: num(l.hectareas),
      };
      const b = out[cat.bloque];
      const sumar = (s: Suma) => { (Object.keys(v) as Array<keyof Suma>).forEach((k) => { s[k] += v[k]; }); };
      sumar(b.total);
      const t = b.porTipo.get(cat.id) ?? cero(); sumar(t); b.porTipo.set(cat.id, t);
      if (l.region_id) {
        const r = b.porRegion.get(l.region_id) ?? cero(); sumar(r); b.porRegion.set(l.region_id, r);
        const k = `${cat.id}|${l.region_id}`;
        const c = b.celdas.get(k) ?? cero(); sumar(c); b.celdas.set(k, c);
      }
    });
    return out;
  }, [lineas, forms, catById]);

  // Personas: el cuadro de totales muestra beneficiadas o capacitadas.
  const [modoPersonas, setModoPersonas] = useState<"beneficiadas" | "capacitadas">("beneficiadas");
  // Filas 195, 197-199: filtro por región del cuadro de totales, uno por bloque.
  const [regionTotales, setRegionTotales] = useState<Partial<Record<Bloque, string>>>({});
  useEffect(() => { setRegionTotales({}); }, [entidadId]);

  /** Contenido de una celda del cuadro de totales (sin dato: "—"). */
  const celdaTotal = (b: Bloque, s: Suma | undefined, conParcelas: boolean) => {
    if (!s) return "—";
    if (b === "personas") {
      const [h, m] = modoPersonas === "beneficiadas" ? [s.h, s.m] : [s.hc, s.mc];
      return (
        <>
          <div className="text-sm">{fmt(h + m)}</div>
          <div className={T.detalle}>M {fmt(m)} · H {fmt(h)}</div>
        </>
      );
    }
    if (b === "organizaciones") return fmt(s.org);
    return (
      <>
        <div>{fmt(s.ha)}</div>
        {conParcelas && <div className={T.detalle}>{fmt(s.parcelas)} parcelas</div>}
      </>
    );
  };
  /** Cifras resumen de la franja de título. */
  const chipsDe = (b: Bloque, s: Suma, hayParcelas: boolean): string[] =>
    b === "personas"
      ? [
          `Beneficiadas ${fmt(s.h + s.m)} · M ${fmt(s.m)} · H ${fmt(s.h)}`,
          `Capacitadas ${fmt(s.hc + s.mc)} · M ${fmt(s.mc)} · H ${fmt(s.hc)}`,
        ]
      : b === "organizaciones"
        ? [`Organizaciones ${fmt(s.org)}`]
        : [`Área ${fmt(s.ha)} ha`, ...(hayParcelas ? [`Parcelas ${fmt(s.parcelas)}`] : [])];

  const entradaNum = (l: Linea, campo: Campo, decimales = false, error = false) => (
    <Input type="number" min={0} step={decimales ? "any" : 1} value={l[campo]} aria-invalid={error || undefined}
      className={cn("bg-background", error && "border-destructive text-destructive font-semibold")}
      onChange={(e) => patch(l.bloque, { [campo]: e.target.value })} />
  );
  /** Fila 192: capacitados de un sexo por encima de sus beneficiados (no deja guardar: validarLinea). */
  const capacitadosDeMas = (benef: string, capac: string) =>
    benef.trim() !== "" && capac.trim() !== "" && Number(capac) > Number(benef);
  const celdaNum = (s: string) => (s.trim() === "" ? "—" : fmt(Number(s)));
  // Texto recortado; completo al pasar el mouse.
  const celdaTexto = (s: string) =>
    s.trim() ? <div className="max-w-[280px] truncate" title={s}>{s}</div> : "—";

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className={cn(anteriores.length > 0 ? "pb-3" : "")}>
          <div className="font-semibold text-sm">Datos de cobertura</div>
          {cabeceraLista && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>Beneficiarios directos:{" "}
                <span className="font-semibold">
                  {beneficiariosRegistrados ? fmt(Number(cabecera!.beneficiarios_directos)) : "Pendiente de registro por el Programa"}
                </span>
              </span>
              <span>Beneficiarios indirectos:{" "}
                <span className="font-semibold">
                  {beneficiariosRegistrados && cabecera!.beneficiarios_indirectos != null
                    ? fmt(Number(cabecera!.beneficiarios_indirectos)) : "Pendiente de registro por el Programa"}
                </span>
              </span>
            </div>
          )}
        </CardHeader>
        {anteriores.length > 0 && (
          <CardContent>
            <div className="rounded-md border bg-muted/30 p-3">
              <div className="text-xs font-semibold mb-1">Registrado antes del cambio de formato</div>
              <ul className="text-xs space-y-0.5">
                {anteriores.map((r) => (
                  <li key={r.id}>
                    • {r.tipo}: {Number(r.cantidad ?? 0).toLocaleString("es-PE")} {r.unidad ?? ""}
                    {r.detalle ? ` — ${r.detalle}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        )}
      </Card>

      {BLOQUES.map((b) => {
        const cats = categorias.filter((c) => c.bloque === b.value);
        const orden = (l: Linea) =>
          [regionById.get(l.region_id)?.orden ?? 0, catById.get(l.categoria_id)?.orden ?? 0] as const;
        const delBloque = lineas
          .filter((l) => l.bloque === b.value)
          .sort((x, y) => orden(x)[0] - orden(y)[0] || orden(x)[1] - orden(y)[1]
            || claveOtro(x.otro_especificar).localeCompare(claveOtro(y.otro_especificar), "es"));
        const f = soloLectura ? undefined : forms[b.value];
        const catForm = f ? catById.get(f.categoria_id) : undefined;
        const t = totales[b.value];
        const filasTipo = cats.filter((c) => t.porTipo.has(c.id));
        // Con una sola región en la entidad, el cuadro muestra solo la columna "Total".
        const colsRegion = regiones.length > 1 ? regiones.filter((r) => t.porRegion.has(r.id)) : [];
        // Con una región elegida en el filtro, el cuadro muestra solo esa columna.
        const regionFiltro = regionById.get(regionTotales[b.value] ?? "");
        const hayParcelas = filasTipo.some((c) => c.pide_parcelas);
        return (
          <BloqueCard
            key={b.value}
            numero={b.numero}
            icono={b.icono}
            titulo={b.titulo}
            nota={b.nota}
            chips={chipsDe(b.value, t.total, hayParcelas)}
            accion={!soloLectura && (
              <Button type="button" size="sm" variant="outline" disabled={!!f}
                onClick={() => setForms((p) => ({ ...p, [b.value]: lineaVacia(b.value, regiones.length === 1 ? regiones[0]!.id : "") }))}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Agregar línea
              </Button>
            )}
          >
            {/* Formulario (alta o edición de una línea) */}
            {f && (
              <div className="rounded-md border border-foreground/20 bg-muted/40 p-3 space-y-2">
                {/* Región y categoría identifican la línea: al editar no se cambian
                    (otra región o categoría es otra línea). */}
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                  <CampoUI etiqueta="Región" className="lg:col-span-2">
                    <Select value={f.region_id} disabled={!!f.id} onValueChange={(v) => patch(b.value, { region_id: v })}>
                      <SelectTrigger className="bg-background"><SelectValue placeholder="Selecciona la región" /></SelectTrigger>
                      <SelectContent>
                        {regiones.map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </CampoUI>
                  <CampoUI etiqueta="Categoría" className="lg:col-span-4">
                    <Select value={f.categoria_id} disabled={!!f.id} onValueChange={(v) => patch(b.value, { categoria_id: v })}>
                      <SelectTrigger className="bg-background"><SelectValue placeholder="Selecciona la categoría" /></SelectTrigger>
                      <SelectContent>
                        {cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </CampoUI>
                </div>

                {catForm && b.value === "personas" && (
                  <>
                    {/* Fila 191: beneficiados y capacitados del mismo sexo, lado a lado. */}
                    <div className="grid gap-2 grid-cols-2 lg:max-w-xl">
                      <CampoUI etiqueta="Hombres beneficiados">{entradaNum(f, "hombres")}</CampoUI>
                      <CampoUI etiqueta="Hombres capacitados">{entradaNum(f, "hombres_capacitados", false, capacitadosDeMas(f.hombres, f.hombres_capacitados))}</CampoUI>
                      <CampoUI etiqueta="Mujeres beneficiadas">{entradaNum(f, "mujeres")}</CampoUI>
                      <CampoUI etiqueta="Mujeres capacitadas">{entradaNum(f, "mujeres_capacitadas", false, capacitadosDeMas(f.mujeres, f.mujeres_capacitadas))}</CampoUI>
                    </div>
                    <CampoUI etiqueta="Temas de capacitación">
                      <Textarea rows={2} className="bg-background" maxLength={TOPE_TEMAS} value={f.temas_capacitacion}
                        onChange={(e) => patch(b.value, { temas_capacitacion: e.target.value })} />
                      <p className="mt-1 text-[11px] text-foreground/70">{largo(f.temas_capacitacion)} de {TOPE_TEMAS} caracteres</p>
                    </CampoUI>
                  </>
                )}

                {catForm && b.value === "organizaciones" && (
                  <div className="grid gap-2 grid-cols-2 lg:grid-cols-4">
                    <CampoUI etiqueta={`Cantidad${catForm.unidad ? ` (${catForm.unidad})` : ""}`}>{entradaNum(f, "cantidad")}</CampoUI>
                  </div>
                )}

                {catForm && b.value === "superficie" && (
                  <>
                    {catForm.pide_especificar && (
                      <CampoUI etiqueta="Especificar">
                        <Input className="bg-background" maxLength={TOPE_ESPECIFICAR} value={f.otro_especificar}
                          onChange={(e) => patch(b.value, { otro_especificar: e.target.value })} />
                        <p className="mt-1 text-[11px] text-foreground/70">{largo(f.otro_especificar)} de {TOPE_ESPECIFICAR} caracteres</p>
                      </CampoUI>
                    )}
                    <div className="grid gap-2 grid-cols-2 lg:grid-cols-4">
                      {catForm.pide_parcelas && <CampoUI etiqueta="N° de parcelas">{entradaNum(f, "parcelas")}</CampoUI>}
                      <CampoUI etiqueta="Área (ha)">{entradaNum(f, "hectareas", true)}</CampoUI>
                    </div>
                    <div>
                      <Textarea rows={3} className="bg-background" maxLength={TOPE_PRACTICA} placeholder={AYUDA_PRACTICA} value={f.practica}
                        onChange={(e) => patch(b.value, { practica: e.target.value })} />
                      <p className="mt-1 text-[11px] text-foreground/70">{largo(f.practica)} de {TOPE_PRACTICA} caracteres</p>
                    </div>
                  </>
                )}

                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={guardarMut.isPending} onClick={() => cerrarForm(b.value)}>
                    Cancelar
                  </Button>
                  <Button type="button" size="sm" disabled={guardarMut.isPending} onClick={() => guardarMut.mutate(f)}>
                    <Save className="h-3.5 w-3.5 mr-1" /> Guardar
                  </Button>
                </div>
              </div>
            )}

            {/* Tabla de líneas guardadas */}
            {delBloque.length > 0 && (
              <div className={T.marco}>
                <table className={T.tabla}>
                  <thead>
                    <tr>
                      <th className={T.th}>Región</th>
                      <th className={T.th}>Categoría</th>
                      {b.value === "personas" && (
                        <>
                          <th className={T.thNum}>Hombres beneficiados</th>
                          <th className={T.thNum}>Mujeres beneficiadas</th>
                          <th className={T.thNum}>Hombres capacitados</th>
                          <th className={T.thNum}>Mujeres capacitadas</th>
                          <th className={T.th}>Temas de capacitación</th>
                        </>
                      )}
                      {b.value === "organizaciones" && <th className={T.thNum}>Cantidad</th>}
                      {b.value === "superficie" && (
                        <>
                          <th className={T.thNum}>N° de parcelas</th>
                          <th className={T.thNum}>Área (ha)</th>
                          <th className={T.th}>Práctica promovida</th>
                        </>
                      )}
                      {!soloLectura && <th className={cn(T.th, "w-40")}></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {delBloque.map((l) => {
                      const cat = catById.get(l.categoria_id);
                      return (
                        <tr key={l.key} className={cn(f?.id === l.id && "bg-accent")}>
                          <td className={T.td}>{regionById.get(l.region_id)?.nombre ?? "—"}</td>
                          <td className={T.td}>
                            {cat ? catLabel(cat) : "—"}
                            {cat?.pide_especificar && l.otro_especificar.trim() && (
                              <div className={T.detalle}>{l.otro_especificar}</div>
                            )}
                          </td>
                          {b.value === "personas" && (
                            <>
                              <td className={T.tdNum}>{celdaNum(l.hombres)}</td>
                              <td className={T.tdNum}>{celdaNum(l.mujeres)}</td>
                              <td className={T.tdNum}>{celdaNum(l.hombres_capacitados)}</td>
                              <td className={T.tdNum}>{celdaNum(l.mujeres_capacitadas)}</td>
                              <td className={T.td}>{celdaTexto(l.temas_capacitacion)}</td>
                            </>
                          )}
                          {b.value === "organizaciones" && <td className={T.tdNum}>{celdaNum(l.cantidad)}</td>}
                          {b.value === "superficie" && (
                            <>
                              <td className={T.tdNum}>{cat?.pide_parcelas ? celdaNum(l.parcelas) : "—"}</td>
                              <td className={T.tdNum}>{celdaNum(l.hectareas)}</td>
                              <td className={T.td}>{celdaTexto(l.practica)}</td>
                            </>
                          )}
                          {!soloLectura && (
                            <td className={T.tdAcciones}>
                              <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" disabled={!!f}
                                onClick={() => setForms((p) => ({ ...p, [b.value]: { ...l } }))}>
                                <Pencil className="h-3 w-3" /> Editar
                              </Button>
                              <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" disabled={!!f}
                                onClick={() => setABorrar(l)}>
                                <Trash2 className="h-3 w-3 text-destructive" /> Borrar
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Totales: un solo cuadro de doble entrada (tipo × región) */}
            {filasTipo.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-xs font-semibold text-foreground">Totales por tipo y región</div>
                    <Select value={regionFiltro?.id ?? TODAS_LAS_REGIONES}
                      onValueChange={(v) => setRegionTotales((p) => ({ ...p, [b.value]: v === TODAS_LAS_REGIONES ? "" : v }))}>
                      <SelectTrigger className="h-7 w-auto min-w-44 bg-background text-xs" aria-label="Filtrar por región">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={TODAS_LAS_REGIONES}>Todas las regiones</SelectItem>
                        {regiones.map((r) => <SelectItem key={r.id} value={r.id}>{r.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  {b.value === "personas" && (
                    <div className="inline-flex overflow-hidden rounded-md border border-ring">
                      {([["beneficiadas", "Personas beneficiadas"], ["capacitadas", "Personas capacitadas"]] as const).map(([v, etiqueta]) => (
                        <button key={v} type="button" aria-pressed={modoPersonas === v}
                          onClick={() => setModoPersonas(v)}
                          className={cn(
                            "px-3 py-1 text-xs font-medium",
                            modoPersonas === v ? "bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted",
                          )}>
                          {etiqueta}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className={T.marco}>
                  <table className={T.tabla}>
                    <thead>
                      <tr>
                        <th className={T.th}>Tipo</th>
                        {regionFiltro ? <th className={T.thNum}>{regionFiltro.nombre}</th> : (
                          <>
                            {colsRegion.map((r) => <th key={r.id} className={T.thNum}>{r.nombre}</th>)}
                            <th className={T.thNum}>Total</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filasTipo.map((c) => (
                        <tr key={c.id}>
                          <td className={T.td}>{catLabel(c)}</td>
                          {regionFiltro ? (
                            <td className={cn(T.tdNum, "font-semibold")}>{celdaTotal(b.value, t.celdas.get(`${c.id}|${regionFiltro.id}`), c.pide_parcelas)}</td>
                          ) : (
                            <>
                              {colsRegion.map((r) => (
                                <td key={r.id} className={T.tdNum}>{celdaTotal(b.value, t.celdas.get(`${c.id}|${r.id}`), c.pide_parcelas)}</td>
                              ))}
                              <td className={cn(T.tdNum, "font-semibold")}>{celdaTotal(b.value, t.porTipo.get(c.id), c.pide_parcelas)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                      <tr className={T.filaTotal}>
                        <td className={T.td}>Total</td>
                        {regionFiltro ? (
                          <td className={T.tdNum}>{celdaTotal(b.value, t.porRegion.get(regionFiltro.id), false)}</td>
                        ) : (
                          <>
                            {colsRegion.map((r) => (
                              <td key={r.id} className={T.tdNum}>{celdaTotal(b.value, t.porRegion.get(r.id), false)}</td>
                            ))}
                            <td className={T.tdNum}>{celdaTotal(b.value, t.total, false)}</td>
                          </>
                        )}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </BloqueCard>
        );
      })}

      <AlertDialog open={!!aBorrar} onOpenChange={(o) => { if (!o && !borrarMut.isPending) setABorrar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar esta línea de cobertura?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={borrarMut.isPending}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={borrarMut.isPending}
              onClick={() => { if (aBorrar) borrarMut.mutate(aBorrar); }}>
              Borrar
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
