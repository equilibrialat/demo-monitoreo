// DEMO-38: simulación de la IA del informe trimestral técnico.
//
// En la plataforma, "Propuesta de redacción IA", la incorporación de las respuestas
// y el resumen ejecutivo los hace la función de backend `trimestral-ia`. En la demo
// esa capa está apagada (CLAUDE.md), así que esta simulación hace lo mismo en el
// navegador, sin llamadas externas: lee lo que la entidad registró en sus reportes
// mensuales del trimestre y escribe en la base las mismas columnas que escribiría
// la función (cajas, preguntas_ia, respuestas_ia, ia_redaccion, ia_estado y el
// resumen ejecutivo). Así la pantalla recorre los cuatro pasos tal como en la
// plataforma. Solo escribe en cajas vacías: nunca pisa texto de la entidad.

import { supabase } from "@/integrations/supabase/client";

type Frase = { texto: string; fuentes: string[] };
type Cajas = { resumen: Frase[]; logros: Frase[]; oportunidades: Frase[]; dificultades: Frase[]; medidas: Frase[] };
type Pregunta = { numero: number; pregunta: string; sustento: string };

const TOPE_CAJA = 700;
const TOPE_RESUMEN = 2500;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ORDINAL = ["1.er", "2.º", "3.er", "4.º"];
// Textos de relleno de los mensuales que no aportan nada a la redacción.
const RELLENO = /^(ningun[ao]?|ninguna relevante|no se requiri|no hubo|sin (novedad|dificultad))/i;

const db = supabase as unknown as {
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

function mesesDe(periodo: string): string[] {
  const [y, q] = periodo.split("-Q").map(Number);
  const ini = (q - 1) * 3 + 1;
  return [ini, ini + 1, ini + 2].map((m) => `${y}-${String(m).padStart(2, "0")}`);
}
const nombreMes = (p: string) => MESES[Number(p.slice(5, 7)) - 1] ?? p;
const etiquetaTrimestre = (periodo: string) => {
  const [y, q] = periodo.split("-Q").map(Number);
  return `${ORDINAL[q - 1] ?? `${q}.º`} trimestre de ${y}`;
};
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const limpio = (t: string | null | undefined) => (t ?? "").trim().replace(/\s+/g, " ");
const conPunto = (t: string) => (/[.!?…]$/.test(t) ? t : `${t}.`);
const mayuscula = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1)).replace(".", ",");

function unir(frases: Frase[], tope = TOPE_CAJA): string {
  let out = "";
  for (const f of frases) {
    const sig = out ? `${out} ${f.texto}` : f.texto;
    if (Array.from(sig).length > tope) break;
    out = sig;
  }
  return out;
}

/** Junta textos repetidos de varios meses en una frase con todas sus fuentes. */
function agrupar(items: { texto: string; fuente: string }[]): Frase[] {
  const m = new Map<string, Frase>();
  for (const it of items) {
    const t = limpio(it.texto);
    if (!t || RELLENO.test(t)) continue;
    const k = t.toLowerCase();
    const f = m.get(k) ?? { texto: conPunto(mayuscula(t)), fuentes: [] };
    if (!f.fuentes.includes(it.fuente)) f.fuentes.push(it.fuente);
    m.set(k, f);
  }
  return [...m.values()];
}

type Actividad = { id: string; codigo: string; descripcion: string | null; unidad_medida: string | null; meta_total: number | null };
type Mensual = {
  actividad_id: string; periodo: string; ejecutado: number | null; descripcion_avance: string | null;
  logros: string | null; dificultades: string | null; medidas_correctivas: string | null; oportunidades: string | null;
};

async function leerProducto(productoId: string, periodo: string) {
  const [{ data: prod }, { data: acts }] = await Promise.all([
    db.from("productos").select("codigo, descripcion").eq("id", productoId).maybeSingle(),
    db.from("actividades").select("id, codigo, descripcion, unidad_medida, meta_total").eq("producto_id", productoId).order("codigo"),
  ]);
  const actividades = (acts ?? []) as Actividad[];
  const meses = mesesDe(periodo);
  const { data: men } = actividades.length
    ? await db.from("avance_operativo")
        .select("actividad_id, periodo, ejecutado, descripcion_avance, logros, dificultades, medidas_correctivas, oportunidades")
        .in("actividad_id", actividades.map((a) => a.id)).in("periodo", meses)
    : { data: [] };
  return { producto: (prod ?? { codigo: "", descripcion: "" }) as { codigo: string; descripcion: string | null }, actividades, mensuales: (men ?? []) as Mensual[], meses };
}

function proponer(p: Awaited<ReturnType<typeof leerProducto>>) {
  const { producto, actividades, mensuales, meses } = p;
  const cod = new Map(actividades.map((a) => [a.id, a]));
  const fuente = (m: Mensual) => `Reporte mensual de ${nombreMes(m.periodo)} · ${cod.get(m.actividad_id)?.codigo ?? "actividad"}`;
  const mesesConDatos = [...new Set(mensuales.map((m) => m.periodo))].sort();

  const logros: Frase[] = [];
  const sinAvance: { act: Actividad; mes: string }[] = [];
  for (const a of actividades) {
    const filas = mensuales.filter((m) => m.actividad_id === a.id);
    if (!filas.length) continue;
    const total = filas.reduce((s, m) => s + Number(m.ejecutado ?? 0), 0);
    for (const mes of meses) if (mesesConDatos.includes(mes) && !filas.some((f) => f.periodo === mes && Number(f.ejecutado ?? 0) > 0)) sinAvance.push({ act: a, mes });
    if (total > 0) {
      const um = limpio(a.unidad_medida).toLowerCase() || "unidades";
      const meta = Number(a.meta_total ?? 0);
      logros.push({
        texto: `${a.codigo} (${limpio(a.descripcion) || "actividad"}): se ejecutaron ${num(total)} ${um} en el trimestre${meta > 0 ? `, ${num(Math.min(100, (total / meta) * 100))} % de la meta total` : ""}.`,
        fuentes: filas.map(fuente),
      });
    }
  }
  logros.push(...agrupar(mensuales.flatMap((m) => [m.logros, m.descripcion_avance].map((t) => ({ texto: t ?? "", fuente: fuente(m) })))));
  const dificultades = agrupar(mensuales.map((m) => ({ texto: m.dificultades ?? "", fuente: fuente(m) })));
  const medidas = agrupar(mensuales.map((m) => ({ texto: m.medidas_correctivas ?? "", fuente: fuente(m) })));
  const oportunidades = agrupar(mensuales.map((m) => ({ texto: m.oportunidades ?? "", fuente: fuente(m) })));
  const resumen: Frase[] = [{
    texto: `En el trimestre, el producto ${producto.codigo}${producto.descripcion ? ` (${limpio(producto.descripcion)})` : ""} registró avance en ${logros.filter((f) => /^\S+ \(/.test(f.texto)).length} de ${actividades.length} actividades${dificultades.length ? `, con ${dificultades.length === 1 ? "una dificultad" : `${dificultades.length} dificultades`} reportadas` : " y sin dificultades relevantes"}.`,
    fuentes: mesesConDatos.map((m) => `Reporte mensual de ${nombreMes(m)}`),
  }];

  const preguntas: Pregunta[] = [];
  const s0 = sinAvance[0];
  if (s0) {
    preguntas.push({ numero: 1, pregunta: `¿Por qué la actividad ${s0.act.codigo} no registró avance en ${nombreMes(s0.mes)} y cómo se recupera en el próximo trimestre?`, sustento: `El reporte mensual de ${nombreMes(s0.mes)} no trae ejecución para ${s0.act.codigo}.` });
  } else {
    const a = actividades[0];
    preguntas.push({ numero: 1, pregunta: `¿Qué cambio concreto observaste en las personas o empresas que participaron en ${a?.codigo ?? "las actividades"} durante el trimestre?`, sustento: "Los reportes mensuales describen lo ejecutado, pero no el resultado que dejó." });
  }
  if (oportunidades[0]) {
    preguntas.push({ numero: 2, pregunta: `¿Cómo piensas aprovechar esta oportunidad: «${oportunidades[0].texto.replace(/\.$/, "")}»?`, sustento: `Aparece en ${oportunidades[0].fuentes[0]}.` });
  } else {
    preguntas.push({ numero: 2, pregunta: "¿Surgió en el trimestre alguna alianza, mercado u oportunidad que no quedó en los reportes mensuales?", sustento: "Los reportes mensuales no registran oportunidades para este producto." });
  }
  if (dificultades[0]) {
    preguntas.push({ numero: 3, pregunta: `¿La medida tomada frente a «${dificultades[0].texto.replace(/\.$/, "")}» resolvió el problema o sigue pendiente?`, sustento: `Dificultad reportada en ${dificultades[0].fuentes[0]}.` });
  }

  const advertencias: string[] = [];
  const faltan = meses.filter((m) => !mesesConDatos.includes(m));
  if (faltan.length) advertencias.push(`No hay registros del producto en ${faltan.map(nombreMes).join(" y ")}: la propuesta usa solo los meses con datos.`);
  advertencias.push("Revisa cifras y nombres antes de enviar: la propuesta resume lo registrado en los reportes mensuales.");

  return { cajas: { resumen, logros, oportunidades, dificultades, medidas } as Cajas, preguntas, advertencias };
}

async function filaTrimestral(productoId: string, periodo: string) {
  const { data, error } = await db.from("avance_trimestral_producto").select("*").eq("producto_id", productoId).eq("periodo", periodo).maybeSingle();
  if (error) throw error;
  return data as Record<string, unknown> | null;
}

async function guardarFila(productoId: string, periodo: string, cambios: Record<string, unknown>, existe: boolean) {
  const q = existe
    ? db.from("avance_trimestral_producto").update(cambios).eq("producto_id", productoId).eq("periodo", periodo)
    : db.from("avance_trimestral_producto").insert({ producto_id: productoId, periodo, estado: "en_progreso", ...cambios });
  const { error } = await q;
  if (error) throw error;
}

const vacio = (v: unknown) => limpio(typeof v === "string" ? v : "") === "";

async function accionPropuesta(productoId: string, periodo: string) {
  const fila = await filaTrimestral(productoId, periodo);
  const { cajas, preguntas, advertencias } = proponer(await leerProducto(productoId, periodo));
  const cambios: Record<string, unknown> = {
    preguntas_ia: JSON.stringify(preguntas),
    respuestas_ia: null,
    ia_redaccion: { propuesta: { cajas, advertencias } },
    ia_estado: "con_preguntas",
  };
  // Solo cajas vacías: la IA nunca escribe sobre texto de la entidad.
  const columnas: [string, Frase[], number][] = [
    ["narrativa_ia", cajas.resumen, TOPE_CAJA], ["logros", cajas.logros, TOPE_CAJA], ["oportunidades", cajas.oportunidades, TOPE_CAJA],
    ["dificultades", cajas.dificultades, TOPE_CAJA], ["medidas_correctivas", cajas.medidas, TOPE_CAJA],
  ];
  for (const [col, frases, tope] of columnas) if (!fila || vacio(fila[col])) cambios[col] = unir(frases, tope) || null;
  await guardarFila(productoId, periodo, cambios, !!fila);
  return { ok: true, preguntas };
}

async function accionIncorporar(productoId: string, periodo: string, respuestas: Record<string, string>) {
  const fila = await filaTrimestral(productoId, periodo);
  if (!fila) throw new Error("Primero genera la propuesta de redacción.");
  const red = (fila.ia_redaccion ?? {}) as { propuesta?: { cajas: Cajas; advertencias: string[] } };
  const base: Cajas = JSON.parse(JSON.stringify(red.propuesta?.cajas ?? { resumen: [], logros: [], oportunidades: [], dificultades: [], medidas: [] }));
  // Pregunta 1 → logros, 2 → oportunidades, 3 → medidas correctivas.
  const destino: Record<string, [keyof Cajas, string]> = { "1": ["logros", "logros"], "2": ["oportunidades", "oportunidades"], "3": ["medidas", "medidas_correctivas"] };
  const cambios: Record<string, unknown> = { respuestas_ia: respuestas, ia_estado: "redactado" };
  for (const [k, r] of Object.entries(respuestas)) {
    const t = limpio(r);
    const d = destino[k];
    if (!t || !d) continue;
    const frase = { texto: conPunto(mayuscula(t)), fuentes: [`Tu respuesta a la pregunta ${k}`] };
    base[d[0]].push(frase);
    const actual = limpio(typeof fila[d[1]] === "string" ? (fila[d[1]] as string) : "");
    cambios[d[1]] = unir([{ texto: actual, fuentes: [] }, frase].filter((f) => f.texto));
  }
  cambios.ia_redaccion = { ...red, incorporacion: { cajas: base, advertencias: [] } };
  await guardarFila(productoId, periodo, cambios, true);
  return { ok: true };
}

async function accionResumen(entidadId: string, periodo: string) {
  const { data: prods } = await db.from("v_trimestral_insumo_producto")
    .select("producto_id, producto, origen").eq("entidad_id", entidadId).eq("periodo_trimestre", periodo).order("producto");
  const lista = ((prods ?? []) as { producto_id: string; producto: string; origen: string }[]).filter((p) => p.origen === "mensual");
  if (!lista.length) return { omitido: "No hay productos con reportes mensuales en el trimestre." };
  const { data: filas } = await db.from("avance_trimestral_producto")
    .select("producto_id, ia_estado, narrativa_ia, logros, dificultades, medidas_correctivas")
    .in("producto_id", lista.map((p) => p.producto_id)).eq("periodo", periodo);
  const porId = new Map(((filas ?? []) as Record<string, string | null>[]).map((f) => [f.producto_id as string, f]));
  if (lista.some((p) => porId.get(p.producto_id)?.ia_estado !== "redactado")) {
    return { omitido: "El resumen se genera cuando todos los productos terminan la incorporación." };
  }
  const primera = (t: string | null | undefined) => limpio(t).split(/(?<=\.)\s/)[0] ?? "";
  const partes = [`En el ${etiquetaTrimestre(periodo)}, la entidad trabajó ${lista.length} productos del marco lógico con reportes mensuales.`];
  for (const p of lista) {
    const f = porId.get(p.producto_id);
    const l = primera(f?.logros);
    if (l) partes.push(`${p.producto}: ${l.replace(/^\S+ \(([^)]*)\): /, "$1: ")}`);
  }
  const dif = lista.map((p) => primera(porId.get(p.producto_id)?.dificultades)).filter(Boolean);
  const med = lista.map((p) => primera(porId.get(p.producto_id)?.medidas_correctivas)).filter(Boolean);
  if (dif.length) partes.push(`Entre las dificultades del trimestre destaca: ${dif[0].replace(/\.$/, "").toLowerCase()}.`);
  if (med.length) partes.push(`Para atenderla, ${med[0].replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}.`);
  const resumen = unir(partes.map((t) => ({ texto: conPunto(t), fuentes: [] })), TOPE_RESUMEN);
  const { data: ya } = await db.from("avance_trimestral_entidad").select("id, resumen_ejecutivo").eq("entidad_id", entidadId).eq("periodo", periodo).maybeSingle();
  if (ya && !vacio(ya.resumen_ejecutivo)) return { omitido: "El resumen ejecutivo ya tiene texto." };
  const { error } = ya
    ? await db.from("avance_trimestral_entidad").update({ resumen_ejecutivo: resumen }).eq("id", ya.id)
    : await db.from("avance_trimestral_entidad").insert({ entidad_id: entidadId, periodo, resumen_ejecutivo: resumen });
  if (error) throw error;
  return { resumen };
}

/** Misma entrada y salida que la función `trimestral-ia`, simulada en el navegador. */
export async function simularTrimestralIA(body: Record<string, unknown>): Promise<unknown> {
  const accion = String(body.accion ?? "");
  const periodo = String(body.periodo ?? "");
  // Una pausa breve para que se vea el "Generando…" como en la plataforma.
  await esperar(1500 + Math.round(Math.random() * 1500));
  switch (accion) {
    case "propuesta":
      return accionPropuesta(String(body.producto_id), periodo);
    case "incorporar":
      return accionIncorporar(String(body.producto_id), periodo, (body.respuestas ?? {}) as Record<string, string>);
    case "resumen_ejecutivo":
      return accionResumen(String(body.entidad_id), periodo);
    default:
      throw new Error("Esta acción de IA no está disponible en la demo.");
  }
}
