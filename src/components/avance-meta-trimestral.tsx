import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { colorAvance } from "@/lib/semaforo";
import { claveProducto, fisicoMostrable, type IndiceFisico } from "@/lib/avance-fisico-tarjetas";
import type { Row as FilaAcumulado } from "@/lib/avance-arbol";
import { montoUSD } from "@/lib/moneda";
import { topePctFinanciero } from "@/lib/excedente-financiero";
import {
  aporteAdicionalTrimestre,
  esGastoGestion,
  etiquetaTrimestre,
  SIN_TIPO_RECURSO,
  sumarMeta,
  type FuenteMeta,
  type MetaTrimestralRecursoRow,
  type MetaTrimestralRow,
  type SumaMeta,
} from "@/lib/meta-trimestral";

/**
 * Avance de ejecución · modo trimestre (Mec A y Mec B, misma pantalla).
 * Meta del trimestre vs lo registrado en ese trimestre, por resultado > producto
 * > actividad, con los gastos de gestión en un solo bloque. No lee ni muestra
 * nada del acumulado (vigente, saldo, comprometido): eso queda en el modo
 * "Acumulado", que no cambia. El % va con tope de 100 %; en CM / CNM el exceso
 * es "Aporte adicional". El regularizado va aparte y no suma al %.
 */

type Nivel = "resultado" | "producto" | "actividad" | "recurso";

// Misma forma y misma queryKey que el desglose por recurso del acumulado
// (avance-entidad): comparten caché.
type TipoGastoEtiqueta = { codigo: string; etiqueta: string; orden: number };

interface NodoMeta {
  key: string;
  level: Nivel;
  code: string;
  desc: string | null;
  suma: SumaMeta;
  children: NodoMeta[];
  /** Solo en nodos de producto: enlaza con el físico de v_avance_fisico_tarjetas. */
  productoId?: string;
  /** Producto que solo está en el acumulado (sin producto_id): enlaza el físico por código. */
  productoClave?: string;
}

const SEM_COLOR = {
  verde: "#16a34a",
  amarillo: "#d97706",
  rojo: "#dc2626",
  gris: "#9ca3af",
} as const;

// Filas 25 y 52: símbolo delante de la cifra ("USD 1,250.00").
const fmtUSD = (n: number) => montoUSD(n, 2);

const KEY_GESTION = "r:__GESTION__";

// Fila 38: ids de las actividades y productos que se suman desde el acumulado
// (no vienen en la vista del trimestre). No son ids de la base.
const PREFIJO_PLAN = "plan:";

/**
 * META-REC-01: líneas por tipo de recurso de una actividad (ya filtradas por
 * trimestre y partida). Etiqueta y orden del catálogo del mecanismo, como en el
 * acumulado. Se ocultan los tipos sin meta ni ejecutado; "Sin tipo de recurso"
 * va al final.
 */
function nodosRecurso(
  prefijo: string,
  rs: MetaTrimestralRecursoRow[],
  catalogo: Map<string, TipoGastoEtiqueta>,
): NodoMeta[] {
  const porTipo = new Map<string, MetaTrimestralRecursoRow[]>();
  for (const r of rs) {
    const k = r.tipo_gasto ?? SIN_TIPO_RECURSO;
    if (!porTipo.has(k)) porTipo.set(k, []);
    porTipo.get(k)!.push(r);
  }
  return Array.from(porTipo.entries())
    .map(([tipo, g]) => {
      const sinTipo = tipo === SIN_TIPO_RECURSO;
      const c = catalogo.get(tipo);
      return {
        tipo,
        sinTipo,
        orden: c?.orden ?? Number.MAX_SAFE_INTEGER,
        nodo: {
          key: `${prefijo}|t:${tipo}`,
          level: "recurso" as const,
          code: sinTipo ? "Sin tipo de recurso" : (c?.etiqueta ?? tipo),
          desc: null,
          suma: sumarMeta(g),
          children: [],
        },
      };
    })
    .filter((x) => x.nodo.suma.meta !== 0 || x.nodo.suma.ejecutado !== 0)
    .sort((a, b) => {
      if (a.sinTipo !== b.sinTipo) return a.sinTipo ? 1 : -1;
      if (a.orden !== b.orden) return a.orden - b.orden;
      return a.tipo.localeCompare(b.tipo);
    })
    .map((x) => x.nodo);
}

function construirArbol(
  rows: MetaTrimestralRow[],
  productos: Map<string, { codigo: string; descripcion: string }>,
  resultadoDesc: Map<string, string | null>,
  recursoRows: MetaTrimestralRecursoRow[],
  catalogo: Map<string, TipoGastoEtiqueta>,
): { tree: NodoMeta[]; total: SumaMeta } {
  const recursoPorAct = new Map<string, MetaTrimestralRecursoRow[]>();
  for (const r of recursoRows) {
    if (!recursoPorAct.has(r.actividad_id)) recursoPorAct.set(r.actividad_id, []);
    recursoPorAct.get(r.actividad_id)!.push(r);
  }

  const operativas = rows.filter((r) => !esGastoGestion(r));
  const gestion = rows.filter((r) => esGastoGestion(r));

  const nodoActividad = (prefijo: string, rs: MetaTrimestralRow[]): NodoMeta[] => {
    const porAct = new Map<string, MetaTrimestralRow[]>();
    for (const r of rs) {
      const k = r.actividad_id;
      if (!porAct.has(k)) porAct.set(k, []);
      porAct.get(k)!.push(r);
    }
    return Array.from(porAct.values())
      .map((g) => {
        const key = `${prefijo}|a:${g[0]!.actividad_id}`;
        return {
          key,
          level: "actividad" as const,
          code: g[0]!.actividad ?? "—",
          desc: g[0]!.actividad_desc,
          suma: sumarMeta(g),
          children: nodosRecurso(key, recursoPorAct.get(g[0]!.actividad_id) ?? [], catalogo),
        };
      })
      .sort((a, b) => a.code.localeCompare(b.code, "es", { numeric: true }));
  };

  const porRes = new Map<string, MetaTrimestralRow[]>();
  for (const r of operativas) {
    const k = r.resultado ?? "—";
    if (!porRes.has(k)) porRes.set(k, []);
    porRes.get(k)!.push(r);
  }

  const tree: NodoMeta[] = [];
  for (const [resCode, rs] of Array.from(porRes.entries()).sort((a, b) =>
    a[0].localeCompare(b[0], "es", { numeric: true }),
  )) {
    const porProd = new Map<string, MetaTrimestralRow[]>();
    for (const r of rs) {
      const k = r.producto_id ?? "—";
      if (!porProd.has(k)) porProd.set(k, []);
      porProd.get(k)!.push(r);
    }
    const prodNodes: NodoMeta[] = Array.from(porProd.entries())
      .map(([pid, ps]) => {
        const p = productos.get(pid);
        const key = `r:${resCode}|p:${pid}`;
        const soloPlan = pid.startsWith(PREFIJO_PLAN);
        return {
          key,
          level: "producto" as const,
          productoId: soloPlan ? undefined : pid,
          productoClave: soloPlan ? claveProducto(resCode, p?.codigo) : undefined,
          code: p?.codigo ?? "Producto",
          desc: p?.descripcion ?? null,
          suma: sumarMeta(ps),
          children: nodoActividad(key, ps),
        };
      })
      .sort((a, b) => a.code.localeCompare(b.code, "es", { numeric: true }));
    tree.push({
      key: `r:${resCode}`,
      level: "resultado",
      code: resCode,
      desc: resultadoDesc.get(resCode) ?? null,
      suma: sumarMeta(rs),
      children: prodNodes,
    });
  }

  // Gastos de gestión: un solo bloque al final; al expandir, sus líneas GA.
  if (gestion.length) {
    tree.push({
      key: KEY_GESTION,
      level: "resultado",
      code: "Gastos de gestión",
      desc: null,
      suma: sumarMeta(gestion),
      children: nodoActividad(KEY_GESTION, gestion),
    });
  }

  return { tree, total: sumarMeta(rows) };
}

function PctCelda({ fuente, suma }: { fuente: FuenteMeta; suma: SumaMeta }) {
  // Fila 38: sin meta en el trimestre → en gris, sin % ni barra (haya gasto o no).
  if (suma.pct === null) {
    return <div className="text-right text-xs text-muted-foreground">Sin meta en el trimestre</div>;
  }
  const tope = topePctFinanciero(suma.pct) ?? 0;
  const color = SEM_COLOR[colorAvance(suma.pct) ?? "gris"];
  const aporte = aporteAdicionalTrimestre(fuente, suma);
  return (
    <div>
      <div className="flex items-center justify-end gap-2">
        <span className="text-xs tabular-nums">{tope.toFixed(1)}%</span>
        <div className="relative h-1.5 w-12 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full"
            style={{ width: `${tope}%`, backgroundColor: color }}
          />
        </div>
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: color }}
        />
      </div>
      {/* ASESORA-16NOV fila 75: los números de los que sale el semáforo financiero. */}
      <div className="text-right text-[10px] leading-tight text-muted-foreground tabular-nums">
        {fmtUSD(suma.ejecutado)} ÷ {fmtUSD(suma.meta)}
      </div>
      {aporte > 0 && (
        <div
          className="text-right text-[10px] leading-tight text-muted-foreground"
          title="Aporte de los socios por encima de la meta del trimestre. No cuenta como sobregiro."
        >
          Aporte adicional: {fmtUSD(aporte)}
        </div>
      )}
    </div>
  );
}

function FilaMeta({
  node,
  depth,
  fuente,
  expanded,
  toggle,
  fisico,
}: {
  node: NodoMeta;
  depth: number;
  fuente: FuenteMeta;
  expanded: Set<string>;
  toggle: (k: string) => void;
  fisico?: IndiceFisico;
}) {
  // Segunda vuelta 1.3: % físico del trimestre en resultado y producto, desde
  // v_avance_fisico_tarjetas (corte del trimestre). La actividad queda vacía:
  // la vista no trae ese nivel. "Gastos de gestión" no tiene meta física.
  const filaFisico =
    node.level === "resultado" && node.key !== KEY_GESTION
      ? fisico?.porResultadoCodigo.get(node.code.trim())
      : node.level === "producto" && node.productoId
        ? fisico?.porProductoId.get(node.productoId)
        : node.level === "producto" && node.productoClave
          ? fisico?.porProductoCodigo.get(node.productoClave)
          : undefined;
  const fis = filaFisico ? fisicoMostrable(filaFisico) : null;
  const abierto = expanded.has(node.key);
  const conHijos = node.children.length > 0;
  const s = node.suma;
  const esRecurso = node.level === "recurso";
  const subtotal = node.level !== "actividad" && !esRecurso;
  const label = `${node.code}${node.desc ? " — " + node.desc : ""}`;
  return (
    <>
      <tr
        className={`border-b border-border ${node.level === "resultado" ? "bg-muted/50 font-medium" : subtotal ? "bg-muted/30 font-medium" : esRecurso ? "text-muted-foreground" : ""} hover:bg-muted/60`}
      >
        <td className="px-2 py-1.5">
          <div className="flex items-start gap-1" style={{ paddingLeft: `${depth * 16}px` }}>
            {conHijos ? (
              <button
                type="button"
                onClick={() => toggle(node.key)}
                className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-muted"
                aria-label={abierto ? "Agrupar" : "Expandir"}
              >
                <ChevronRight
                  className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-90" : ""}`}
                />
              </button>
            ) : (
              <span className="inline-block w-5 shrink-0" />
            )}
            <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug">
              {label}
            </span>
          </div>
        </td>
        <td className="border-l-2 border-border px-2 py-1.5 text-right tabular-nums">
          {fis ? (fis.pct === null ? "—" : `${fis.pct.toFixed(1)}%`) : null}
          {/* ASESORA-16NOV fila 75: los números de los que sale el semáforo físico. */}
          {fis && filaFisico ? (
            <div className="text-[10px] leading-tight text-muted-foreground">
              {Number(filaFisico.n_act_con_avance ?? 0)} de {Number(filaFisico.n_act_con_meta ?? 0)} act. con avance
            </div>
          ) : null}
        </td>
        <td className="px-2 py-1.5 text-center">
          {fis ? (
            <span
              className="inline-block h-5 w-5 rounded-full align-middle"
              style={{ backgroundColor: SEM_COLOR[fis.color ?? "gris"] }}
              role="img"
              aria-label="Semáforo del avance físico"
            />
          ) : null}
        </td>
        <td className="border-l-2 border-border px-2 py-1.5 text-right tabular-nums">
          {s.meta > 0 ? fmtUSD(s.meta) : <span className="text-muted-foreground">—</span>}
        </td>
        <td className="px-2 py-1.5 text-right tabular-nums">{fmtUSD(s.ejecutado)}</td>
        <td className="px-2 py-1.5">
          <PctCelda fuente={fuente} suma={s} />
        </td>
        <td className="border-l-2 border-border px-2 py-1.5 text-right tabular-nums text-muted-foreground">
          {esRecurso ? null : s.regularizado > 0 ? (
            <>
              {fmtUSD(s.regularizado)}
              <div className="text-[10px]">
                {s.nRegularizaciones} registro{s.nRegularizaciones === 1 ? "" : "s"}
              </div>
            </>
          ) : (
            "—"
          )}
        </td>
      </tr>
      {abierto &&
        node.children.map((c) => (
          <FilaMeta
            key={c.key}
            node={c}
            depth={depth + 1}
            fuente={fuente}
            expanded={expanded}
            toggle={toggle}
            fisico={fisico}
          />
        ))}
    </>
  );
}

function Tarjeta({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub?: string;
  color?: string;
}) {
  return (
    <div className="@container rounded-lg border border-border bg-card p-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        {color && (
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: color }}
          />
        )}
      </div>
      <div className="mt-1 whitespace-nowrap text-[clamp(0.75rem,9.5cqw,1.25rem)] font-semibold leading-7 tabular-nums text-foreground">
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function AvanceMetaTrimestral({
  rows,
  actividadesPlan,
  recursoRows,
  recursoError,
  periodo,
  fuente,
  resultadoDesc,
  anexo,
  fisico,
}: {
  /** Falló la consulta del detalle por tipo de recurso: se avisa, la tabla sigue sin desglose. */
  recursoError?: boolean;
  /** Filas del acumulado (v_avance_ejecucion): de aquí sale la lista completa de actividades. */
  actividadesPlan?: FilaAcumulado[];
  /** Detalle por tipo de recurso (v_meta_trimestral_recurso_cumplimiento). Vacío: sin desplegable. */
  recursoRows?: MetaTrimestralRecursoRow[];
  /** Físico de resultados y productos del trimestre (v_avance_fisico_tarjetas). */
  fisico?: IndiceFisico;
  /** Todas las filas de la vista de la entidad; acá se filtra trimestre y partida. */
  rows: MetaTrimestralRow[];
  /** Nombre del plan de donde sale la meta. */
  anexo: string;
  periodo: string;
  fuente: FuenteMeta;
  resultadoDesc: Map<string, string | null>;
}) {
  const filas = useMemo(
    () => rows.filter((r) => r.periodo === periodo && r.fuente === fuente),
    [rows, periodo, fuente],
  );

  // La vista trae producto_id, no su código: se toma de la tabla productos.
  const prodIds = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.producto_id).filter((x): x is string => !!x))).sort(),
    [rows],
  );
  const prodQ = useQuery({
    queryKey: ["meta-trim-productos", prodIds.join(",")],
    enabled: prodIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("productos")
        .select("id, codigo, descripcion")
        .in("id", prodIds);
      if (error) throw error;
      return new Map(
        (data ?? []).map((p) => [p.id, { codigo: p.codigo, descripcion: p.descripcion }]),
      );
    },
  });

  // Fila 38: se listan todas las actividades, las mismas del modo acumulado. Las
  // que la vista del trimestre no trae (sin meta ni gasto en el trimestre) entran
  // con meta 0 y ejecutado 0. Cruce por códigos de resultado, producto y
  // actividad. Sin filas por tipo de recurso: no se inventa desglose.
  const { filasArbol, productosArbol } = useMemo(() => {
    const prods = prodQ.data;
    if (!prods || !actividadesPlan?.length) {
      return { filasArbol: filas, productosArbol: prods ?? new Map<string, { codigo: string; descripcion: string }>() };
    }
    const clave = (r: string | null, p: string | null | undefined, a: string | null) =>
      `${(r ?? "").trim()}|${(p ?? "").trim()}|${(a ?? "").trim()}`;
    const presentes = new Set(
      filas.map((r) => clave(r.resultado, prods.get(r.producto_id ?? "")?.codigo, r.actividad)),
    );
    const pidPorCodigo = new Map<string, string>();
    for (const r of rows) {
      const p = r.producto_id ? prods.get(r.producto_id) : undefined;
      if (p) pidPorCodigo.set(claveProducto(r.resultado, p.codigo), r.producto_id!);
    }
    const productosArbol = new Map(prods);
    const extra: MetaTrimestralRow[] = [];
    for (const a of actividadesPlan) {
      if (a.nivel !== "actividad" || !a.resultado || !a.producto || !a.actividad) continue;
      const k = clave(a.resultado, a.producto, a.actividad);
      if (presentes.has(k)) continue;
      presentes.add(k);
      const cp = claveProducto(a.resultado, a.producto);
      let pid = pidPorCodigo.get(cp);
      if (!pid) {
        pid = `${PREFIJO_PLAN}${cp}`;
        if (!productosArbol.has(pid)) {
          productosArbol.set(pid, { codigo: a.producto, descripcion: a.producto_desc ?? "" });
        }
      }
      extra.push({
        entidad_id: a.entidad_id,
        resultado: a.resultado,
        producto_id: pid,
        actividad_id: `${PREFIJO_PLAN}${k}`,
        actividad: a.actividad,
        actividad_desc: a.actividad_desc,
        fuente,
        periodo,
        meta_usd: 0,
        ejecutado_usd: 0,
        regularizado_usd: 0,
        n_registros: 0,
        n_regularizaciones: 0,
        pct_cumplimiento: null,
        sin_meta: false,
        mecanismo: rows[0]?.mecanismo ?? null,
      });
    }
    return { filasArbol: extra.length ? [...filas, ...extra] : filas, productosArbol };
  }, [filas, rows, prodQ.data, actividadesPlan, fuente, periodo]);

  // META-REC-01: detalle por tipo de recurso del trimestre y la partida, con las
  // etiquetas del catálogo del mecanismo (las mismas del modo acumulado).
  const filasRecurso = useMemo(
    () => (recursoRows ?? []).filter((r) => r.periodo === periodo && r.fuente === fuente),
    [recursoRows, periodo, fuente],
  );
  // META-REC-01c: la vista del detalle no trae `mecanismo`; sale de la meta de
  // actividad (Mec A → catálogo de Recursos, Mec B → tipos de gasto de Mec B).
  const mecanismo = rows[0]?.mecanismo ?? null;
  const catQ = useQuery({
    queryKey: ["tipo-gasto-catalogo-etiquetas", mecanismo],
    enabled: !!mecanismo,
    queryFn: async (): Promise<TipoGastoEtiqueta[]> => {
      const { data, error } = await supabase
        .from("tipo_gasto_catalogo")
        .select("codigo, etiqueta, orden")
        .eq("mecanismo", mecanismo!);
      if (error) throw error;
      return (data ?? []) as TipoGastoEtiqueta[];
    },
  });
  const catalogo = useMemo(
    () => new Map((catQ.data ?? []).map((c) => [c.codigo, c])),
    [catQ.data],
  );

  const { tree, total } = useMemo(
    () => construirArbol(filasArbol, productosArbol, resultadoDesc, filasRecurso, catalogo),
    [filasArbol, productosArbol, resultadoDesc, filasRecurso, catalogo],
  );

  // Por defecto: resultados abiertos (se ven sus productos), igual que el acumulado.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [semilla, setSemilla] = useState("");
  const firma = `${periodo}|${fuente}|${tree.length}`;
  if (semilla !== firma) {
    setSemilla(firma);
    setExpanded(new Set(tree.filter((n) => n.key !== KEY_GESTION).map((n) => n.key)));
  }
  const toggle = (k: string) =>
    setExpanded((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const expandirTodo = () => {
    const s = new Set<string>();
    const walk = (n: NodoMeta) => {
      s.add(n.key);
      n.children.forEach(walk);
    };
    tree.forEach(walk);
    setExpanded(s);
  };

  const colorTotal = total.pct === null ? undefined : SEM_COLOR[colorAvance(total.pct) ?? "gris"];
  const aporteTotal = aporteAdicionalTrimestre(fuente, total);

  return (
    <div className="space-y-4">
      {/* Fila 51: mismo encabezado que en el acumulado. */}
      <section aria-label="Avance financiero" className="space-y-2">
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Avance financiero</div>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
          <Tarjeta
            label="Meta del trimestre"
            value={total.meta > 0 ? fmtUSD(total.meta) : "—"}
            sub={`Programado en el ${anexo}`}
          />
          <Tarjeta
            label="Ejecutado del trimestre"
            value={fmtUSD(total.ejecutado)}
            sub={`${total.nRegistros} registro${total.nRegistros === 1 ? "" : "s"} del trimestre`}
          />
          <Tarjeta
            label="% cumplimiento"
            value={total.pct === null ? "—" : `${(topePctFinanciero(total.pct) ?? 0).toFixed(1)}%`}
            color={colorTotal}
            sub={
              aporteTotal > 0 ? `Aporte adicional: ${fmtUSD(aporteTotal)}` : undefined
            }
          />
          {/* ASESORA-16NOV fila 74: se retira la tarjeta de Regularizaciones. */}
        </div>
      </section>

      <div className="flex items-center justify-between">
        <div className="text-xs text-muted-foreground">
          {fuente} · {etiquetaTrimestre(periodo)} · solo lo registrado en el trimestre contra la
          meta del trimestre. No incluye el acumulado.
        </div>
        <div className="flex gap-2 text-xs">
          <button
            type="button"
            onClick={expandirTodo}
            className="rounded border border-border px-2 py-1 hover:bg-muted"
          >
            Expandir todo
          </button>
          <button
            type="button"
            onClick={() => setExpanded(new Set())}
            className="rounded border border-border px-2 py-1 hover:bg-muted"
          >
            Agrupar todo
          </button>
        </div>
      </div>

      {recursoError && (
        <div className="text-xs text-red-700">No se pudo cargar el desglose por recurso.</div>
      )}

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {filasArbol.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            No hay meta ni gasto registrado en {fuente} para {etiquetaTrimestre(periodo)}.
          </div>
        ) : (
          <div className="max-h-[calc(100vh-18rem)] overflow-auto">
            <table className="w-full min-w-[860px] text-xs">
              <thead className="sticky top-0 z-10 bg-tabla-cabecera">
                <tr className="border-b border-border text-[11px] uppercase tracking-wider text-tabla-suave">
                  <th className="px-2 py-2 text-left font-medium">Resultado / Producto / Actividad</th>
                  <th className="border-l-2 border-border px-2 py-2 text-right font-medium">
                    % físico del trimestre
                  </th>
                  <th className="px-2 py-2 text-center font-medium">
                    <span role="img" aria-label="Semáforo del avance físico" title="Semáforo del avance físico" className="text-[40px] leading-none">
                      🚥
                    </span>
                  </th>
                  <th className="border-l-2 border-border px-2 py-2 text-right font-medium">
                    Meta del trimestre
                  </th>
                  <th className="px-2 py-2 text-right font-medium">Ejecutado del trimestre</th>
                  <th className="px-2 py-2 text-right font-medium">% cumplimiento</th>
                  <th className="border-l-2 border-border px-2 py-2 text-right font-medium">
                    Regularizado
                  </th>
                </tr>
              </thead>
              <tbody>
                {tree.map((n) => (
                  <FilaMeta
                    key={n.key}
                    node={n}
                    depth={0}
                    fuente={fuente}
                    expanded={expanded}
                    toggle={toggle}
                    fisico={fisico}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
