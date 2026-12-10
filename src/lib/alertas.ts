import { supabase } from "@/integrations/supabase/client";
import type { PerfilUsuario } from "./perfiles";
import { diaDeTimestampUTC, formatFechaBD, hoyLima, parseFechaLocal } from "./fecha";

export type AlertaSeveridad = "critica" | "alta" | "media" | "baja";
export type AlertaEstado = "activa" | "en_seguimiento" | "resuelta";
export type AlertaTipo =
  | "contrato_vencer"
  | "desfase_tecnico_financiero"
  | "contrapartida_baja"
  | "reporte_no_enviado"
  | "reporte_enviado"
  | "saldo_negativo"
  | "observacion_reporte"
  | "desembolso_retenido"
  | "actividad_demorada"
  | "baja_ejecucion"
  | "recordatorio";

export interface AlertaRow {
  id: string;
  entidad_id: string | null;
  tipo: AlertaTipo;
  severidad: AlertaSeveridad;
  mecanismo: "A" | "B" | null;
  titulo: string;
  descripcion: string | null;
  estado: AlertaEstado;
  fecha_generada: string;
  fecha_resuelta: string | null;
  resuelta_por: string | null;
  datos_contexto: Record<string, unknown> | null;
  clave_unica: string | null;
  created_at: string;
  fecha_objetivo?: string | null;
  snooze_hasta?: string | null;
  origen?: "sistema" | "gestor" | "usuario" | null;
  destinatario_user_id?: string | null;
  creada_por?: string | null;
}

export const SEVERIDAD_RANK: Record<AlertaSeveridad, number> = {
  critica: 0,
  alta: 1,
  media: 2,
  baja: 3,
};

export const TIPO_LABEL: Record<AlertaTipo, string> = {
  contrato_vencer: "Contrato por vencer",
  desfase_tecnico_financiero: "Desfase técnico-financiero",
  contrapartida_baja: "Contrapartida baja",
  reporte_no_enviado: "Reporte no enviado",
  reporte_enviado: "Reporte recibido",
  saldo_negativo: "Saldo disponible negativo",
  observacion_reporte: "Observación en reporte",
  desembolso_retenido: "Desembolso retenido",
  actividad_demorada: "Actividades sin avance",
  baja_ejecucion: "Baja ejecución",
  recordatorio: "Recordatorio personal",
};

/** Tipos de alerta relevantes por perfil (filtro UI; RLS controla acceso real). */
export const TIPOS_POR_PERFIL: Record<PerfilUsuario, AlertaTipo[]> = {
  entidad_implementadora: [
    "contrato_vencer",
    "observacion_reporte",
    "desembolso_retenido",
    "desfase_tecnico_financiero",
  ],
  coordinador_regional: [
    "contrato_vencer",
    "reporte_no_enviado",
    "reporte_enviado",
    "desfase_tecnico_financiero",
    "actividad_demorada",
    "baja_ejecucion",
  ],
  coordinador_cadenas_valor: [
    "contrato_vencer",
    "reporte_no_enviado",
    "reporte_enviado",
    "desembolso_retenido",
    "contrapartida_baja",
    "desfase_tecnico_financiero",
    "saldo_negativo",
    "actividad_demorada",
    "baja_ejecucion",
  ],
  asesora_politicas_publicas: [
    "contrato_vencer",
    "reporte_no_enviado",
    "desfase_tecnico_financiero",
    "actividad_demorada",
    "baja_ejecucion",
  ],
  gestor_mecanismo_a: [
    "contrato_vencer",
    "reporte_no_enviado",
    "desfase_tecnico_financiero",
    "observacion_reporte",
    "actividad_demorada",
    "baja_ejecucion",
  ],
  responsable_mel: [
    "desfase_tecnico_financiero",
    "reporte_no_enviado",
    "actividad_demorada",
    "baja_ejecucion",
  ],
  responsable_administracion: [
    "saldo_negativo",
    "contrapartida_baja",
    "contrato_vencer",
    "desembolso_retenido",
  ],
  direccion_general: [
    "saldo_negativo",
    "desembolso_retenido",
    "contrato_vencer",
    "desfase_tecnico_financiero",
    "contrapartida_baja",
    "reporte_no_enviado",
    "observacion_reporte",
    "baja_ejecucion",
  ],
  // usuario_seco es solo lectura y no consume el centro de alertas.
  usuario_seco: [],
  admin: [
    "saldo_negativo",
    "desembolso_retenido",
    "contrato_vencer",
    "desfase_tecnico_financiero",
    "contrapartida_baja",
    "reporte_no_enviado",
    "observacion_reporte",
    "baja_ejecucion",
  ],
};

/** Filtro por mecanismo según perfil (null = ambos). */
export function mecanismoFiltroPerfil(perfil: PerfilUsuario): "A" | "B" | null {
  if (perfil === "asesora_politicas_publicas" || perfil === "gestor_mecanismo_a") return "A";
  if (perfil === "coordinador_cadenas_valor") return "B";
  return null;
}

/** Perfiles que pueden ver el Centro de Alertas en el sidebar. */
export const PERFILES_CON_ALERTAS: PerfilUsuario[] = [
  "entidad_implementadora",
  "coordinador_regional",
  "coordinador_cadenas_valor",
  "asesora_politicas_publicas",
  "gestor_mecanismo_a",
  "responsable_mel",
  "responsable_administracion",
  "direccion_general",
];

function currentPeriodo() {
  const d = new Date();
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}

function fechaLimiteTrimestrePasada(): boolean {
  // Fecha límite asumida: día 15 del mes siguiente al cierre del trimestre.
  // Como evaluamos el período actual, devolvemos false (aún en curso).
  // En producción se usaría el calendario de reportes.
  return false;
}

/**
 * ZOOM-15 / BD-1: la fase aún no tiene fecha de inicio configurada en BD
 * (mini-sesión BD-1: calendario de reportes + configuración de fase).
 * Hasta entonces la regla 148 (actividad demorada) queda muda a propósito:
 * pre-arranque nada debe gritar "atrasado" (criterio E0-4).
 * Al cerrar BD-1: leer la fecha de inicio de fase y comparar con hoy.
 */
function faseIniciada(): boolean {
  return false;
}

interface NuevaAlerta {
  clave: string;
  entidad_id: string | null;
  tipo: AlertaTipo;
  severidad: AlertaSeveridad;
  mecanismo: "A" | "B" | null;
  titulo: string;
  descripcion: string;
  datos_contexto?: Record<string, unknown>;
  fecha_objetivo?: string | null;
}

/** Evalúa las 7 reglas contra la BD y hace upsert de alertas nuevas. */
export async function evaluarAlertasAutomaticas(): Promise<{ generadas: number; errores: string[] }> {
  const errores: string[] = [];
  const periodo = currentPeriodo();

  // Cada regla devuelve su propio array de NuevaAlerta y captura errores
  // localmente para poder lanzarlas en paralelo con Promise.all.

  const regla141ContratosVencer = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    try {
    // Días de calendario en Lima. `toISOString()` pasa por UTC: desde las 19:00
    // de Lima "hoy" ya era mañana y la ventana se corría un día.
    const hoy = hoyLima();
    const limite = parseFechaLocal(hoy)!;
    limite.setDate(limite.getDate() + 30);
    const { data: contratos } = await supabase
      .from("contratos")
      .select("id, nombre_consultor, fecha_fin, estado_producto, actividad_id, num_contrato")
      .lte("fecha_fin", formatFechaBD(limite)!)
      .gte("fecha_fin", hoy);

    // Filtrar contratos sin entregable aprobado en memoria
    const contratosRelevantes = (contratos ?? []).filter(
      (c) => !(c.estado_producto ?? "").toLowerCase().includes("aprobado"),
    );

    // Una sola query para resolver entidad+mecanismo de TODAS las actividades.
    const actividadIds = Array.from(
      new Set(contratosRelevantes.map((c) => c.actividad_id).filter(Boolean)),
    );
    const actMap = new Map<string, { eid: string | null; mec: "A" | "B" | null }>();
    if (actividadIds.length > 0) {
      const { data: acts } = await supabase
        .from("actividades")
        .select("id, productos!inner(resultados!inner(entidad_id, entidades!inner(id, mecanismo)))")
        .in("id", actividadIds);
      (acts ?? []).forEach((a: any) => {
        const eid = a.productos?.resultados?.entidad_id ?? null;
        const mec = (a.productos?.resultados?.entidades?.mecanismo ?? null) as "A" | "B" | null;
        actMap.set(a.id, { eid, mec });
      });
    }

    for (const c of contratosRelevantes) {
      const ref = actMap.get(c.actividad_id) ?? { eid: null, mec: null };
      out.push({
        clave: `contrato_vencer:${c.id}`,
        entidad_id: ref.eid,
        tipo: "contrato_vencer",
        severidad: "alta",
        mecanismo: ref.mec,
        // ZOOM-16/27: identificar el contrato concreto, no solo el consultor.
        titulo: c.num_contrato
          ? `Contrato ${c.num_contrato} por vencer · ${c.nombre_consultor}`
          : `Contrato por vencer: ${c.nombre_consultor}`,
        descripcion: `El contrato ${c.num_contrato ?? ""} vence el ${c.fecha_fin} sin entregable aprobado.`,
        datos_contexto: { contrato_id: c.id, fecha_fin: c.fecha_fin },
        fecha_objetivo: c.fecha_fin,
      });
    }
    } catch (e) {
      errores.push(`contratos: ${(e as Error).message}`);
    }
    return out;
  };

  const regla142Desfase = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    try {
    const { data: fin } = await supabase
      .from("v_avance_financiero")
      .select("actividad_id, entidad, pct_ejecucion");
    const { data: tec } = await supabase
      .from("avance_operativo")
      .select("actividad_id, plan, ejecutado, periodo")
      .eq("periodo", periodo);
    // Aggregate per actividad
    const finByAct = new Map<string, number>();
    (fin ?? []).forEach((r: any) => {
      finByAct.set(r.actividad_id, Number(r.pct_ejecucion ?? 0));
    });
    const tecByAct = new Map<string, number>();
    (tec ?? []).forEach((r: any) => {
      const plan = Number(r.plan ?? 0);
      const ejec = Number(r.ejecutado ?? 0);
      if (plan > 0) tecByAct.set(r.actividad_id, (ejec / plan) * 100);
    });
    const { data: ents } = await supabase.from("entidades").select("id, nombre, mecanismo");
    const entidadesActMap = new Map<string, { eid: string; mec: "A" | "B"; codigo: string | null }>();
    if (ents) {
      const { data: acts } = await supabase
        .from("actividades")
        .select("id, codigo, productos!inner(resultados!inner(entidad_id))");
      (acts ?? []).forEach((a: any) => {
        const eid = a.productos?.resultados?.entidad_id;
        const ent = ents.find((e: any) => e.id === eid);
        if (ent) entidadesActMap.set(a.id, { eid, mec: ent.mecanismo, codigo: a.codigo ?? null });
      });
    }
    for (const [actId, pctTec] of tecByAct) {
      const pctFin = finByAct.get(actId) ?? 0;
      const desfase = Math.abs(pctTec - pctFin);
      if (desfase > 20) {
        const meta = entidadesActMap.get(actId);
        out.push({
          clave: `desfase:${actId}:${periodo}`,
          entidad_id: meta?.eid ?? null,
          tipo: "desfase_tecnico_financiero",
          severidad: desfase > 30 ? "alta" : "media",
          mecanismo: meta?.mec ?? null,
          // ZOOM-16/27: identificar la actividad concreta en el título.
          titulo: `Desfase técnico-financiero${meta?.codigo ? ` en ${meta.codigo}` : ""} · ${desfase.toFixed(1)}pp`,
          descripcion: `Avance técnico ${pctTec.toFixed(1)} % frente a financiero ${pctFin.toFixed(1)} % en ${periodo}.`,
          datos_contexto: { actividad_id: actId, pct_tecnico: pctTec, pct_financiero: pctFin },
        });
      }
    }
    } catch (e) {
      errores.push(`desfase: ${(e as Error).message}`);
    }
    return out;
  };

  const regla145SaldoNegativo = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    try {
    const { data: contratos } = await supabase
      .from("contratos")
      .select("actividad_id, ppto_comprometido");
    const { data: ejec } = await supabase
      .from("v_avance_financiero")
      .select("actividad_id, ppto_actualizado_usd, ejec_acum_usd, saldo_usd, entidad");
    const compromisoByAct = new Map<string, number>();
    (contratos ?? []).forEach((c: any) => {
      if (!c.actividad_id) return;
      compromisoByAct.set(c.actividad_id, (compromisoByAct.get(c.actividad_id) ?? 0) + Number(c.ppto_comprometido ?? 0));
    });
    const { data: ents } = await supabase.from("entidades").select("id, nombre, mecanismo");
    const { data: acts } = await supabase
      .from("actividades")
      .select("id, codigo, productos!inner(resultados!inner(entidad_id))");
    const actMap = new Map<string, { eid: string; mec: "A" | "B"; codigo: string | null }>();
    (acts ?? []).forEach((a: any) => {
      const eid = a.productos?.resultados?.entidad_id;
      const ent = (ents ?? []).find((e: any) => e.id === eid);
      if (ent) actMap.set(a.id, { eid, mec: ent.mecanismo, codigo: a.codigo ?? null });
    });
    const saldoByAct = new Map<string, number>();
    (ejec ?? []).forEach((r: any) => {
      const s = Number(r.saldo_usd ?? 0);
      saldoByAct.set(r.actividad_id, (saldoByAct.get(r.actividad_id) ?? 0) + s);
    });
    for (const [actId, comprometido] of compromisoByAct) {
      const saldo = saldoByAct.get(actId) ?? 0;
      if (comprometido > saldo && comprometido > 0) {
        const meta = actMap.get(actId);
        out.push({
          clave: `saldo_negativo:${actId}`,
          entidad_id: meta?.eid ?? null,
          tipo: "saldo_negativo",
          severidad: "critica",
          mecanismo: meta?.mec ?? null,
          // ZOOM-16/27: identificar la actividad concreta en el título.
          titulo: `Saldo disponible negativo por compromisos${meta?.codigo ? ` · ${meta.codigo}` : ""}`,
          descripcion: `Compromisos contractuales (USD ${comprometido.toFixed(0)}) superan el saldo disponible (USD ${saldo.toFixed(0)}).`,
          datos_contexto: { actividad_id: actId, comprometido, saldo },
        });
      }
    }
    } catch (e) {
      errores.push(`saldo: ${(e as Error).message}`);
    }
    return out;
  };

  const regla143Contrapartida = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    try {
    const { data: ents } = await supabase
      .from("entidades")
      .select("id, nombre, mecanismo, contrapartida_comprometida");
    const { data: gastos } = await supabase.from("gastos_admin").select("entidad_id, cnm_usd, cm_usd");
    const ejecByEnt = new Map<string, number>();
    (gastos ?? []).forEach((g: any) => {
      const v = Number(g.cnm_usd ?? 0) + Number(g.cm_usd ?? 0);
      ejecByEnt.set(g.entidad_id, (ejecByEnt.get(g.entidad_id) ?? 0) + v);
    });
    for (const e of ents ?? []) {
      const comprometida = Number((e as any).contrapartida_comprometida ?? 0);
      if (comprometida <= 0) continue;
      const ejecutada = ejecByEnt.get(e.id) ?? 0;
      const ratio = ejecutada / comprometida;
      if (ratio < 0.8) {
        out.push({
          clave: `contrapartida:${e.id}`,
          entidad_id: e.id,
          tipo: "contrapartida_baja",
          severidad: "media",
          mecanismo: (e as any).mecanismo,
          titulo: `Contrapartida al ${(ratio * 100).toFixed(0)}% de lo comprometido`,
          descripcion: `${e.nombre} ha ejecutado USD ${ejecutada.toFixed(0)} de USD ${comprometida.toFixed(0)} comprometidos.`,
          datos_contexto: { ejecutada, comprometida },
        });
      }
    }
    } catch (e) {
      errores.push(`contrapartida: ${(e as Error).message}`);
    }
    return out;
  };

  const regla144ReporteNoEnviado = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    if (!fechaLimiteTrimestrePasada()) return out;
    try {
      const { data: ents } = await supabase.from("entidades").select("id, nombre, mecanismo");
      const { data: enviados } = await supabase
        .from("avance_operativo")
        .select("actividad_id, estado, periodo")
        .eq("periodo", periodo)
        .in("estado", ["enviado", "aprobado"]);
      const { data: acts } = await supabase
        .from("actividades")
        .select("id, productos!inner(resultados!inner(entidad_id))");
      const enviadosByEnt = new Set<string>();
      (enviados ?? []).forEach((r: any) => {
        const a = (acts ?? []).find((x: any) => x.id === r.actividad_id);
        const eid = a?.productos?.resultados?.entidad_id;
        if (eid) enviadosByEnt.add(eid);
      });
      for (const e of ents ?? []) {
        if (!enviadosByEnt.has(e.id)) {
          out.push({
            clave: `reporte_no_enviado:${e.id}:${periodo}`,
            entidad_id: e.id,
            tipo: "reporte_no_enviado",
            severidad: "alta",
            mecanismo: (e as any).mecanismo,
            titulo: `Reporte ${periodo} no enviado`,
            descripcion: `${e.nombre} no ha enviado su informe trimestral.`,
            datos_contexto: { periodo },
          });
        }
      }
    } catch (e) {
      errores.push(`reporte: ${(e as Error).message}`);
    }
    return out;
  };

  const regla146Observacion = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    try {
    const { data: obs } = await supabase
      .from("avance_operativo")
      .select("id, actividad_id, periodo, estado")
      .eq("estado", "observado");
    if (obs && obs.length) {
      const { data: acts } = await supabase
        .from("actividades")
        .select("id, codigo, productos!inner(resultados!inner(entidad_id, entidades!inner(mecanismo)))");
      for (const o of obs) {
        const a = (acts ?? []).find((x: any) => x.id === o.actividad_id) as any;
        const eid = a?.productos?.resultados?.entidad_id ?? null;
        const mec = a?.productos?.resultados?.entidades?.mecanismo ?? null;
        out.push({
          clave: `observacion:${o.id}`,
          entidad_id: eid,
          tipo: "observacion_reporte",
          severidad: "media",
          mecanismo: mec,
          titulo: `Reporte observado · ${a?.codigo ?? "actividad"}`,
          descripcion: `El reporte ${o.periodo} de la actividad ${a?.codigo ?? ""} fue observado y requiere corrección.`,
          datos_contexto: { avance_id: o.id, periodo: o.periodo },
        });
      }
    }
    } catch (e) {
      errores.push(`observaciones: ${(e as Error).message}`);
    }
    return out;
  };

  const regla147DesembolsoRetenido = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    try {
    const { data: des } = await supabase
      .from("desembolsos")
      .select("id, entidad_id, num_remesa, estado, condicional, observacion, monto_usd")
      .or("estado.eq.rechazada,condicional.eq.true");
    const { data: ents } = await supabase.from("entidades").select("id, nombre, mecanismo");
    for (const d of des ?? []) {
      const ent = (ents ?? []).find((e: any) => e.id === d.entidad_id) as any;
      if (ent?.mecanismo !== "B") continue;
      out.push({
        clave: `desembolso:${d.id}`,
        entidad_id: d.entidad_id,
        tipo: "desembolso_retenido",
        severidad: "alta",
        mecanismo: "B",
        titulo: `Desembolso retenido · ${d.num_remesa}`,
        descripcion: d.observacion ?? `Remesa ${d.num_remesa} en estado ${d.estado}${d.condicional ? " (condicional)" : ""}.`,
        datos_contexto: { desembolso_id: d.id, monto_usd: d.monto_usd },
      });
    }
    } catch (e) {
      errores.push(`desembolsos: ${(e as Error).message}`);
    }
    return out;
  };

  /**
   * ZOOM-15 — Regla 148: "actividad demorada", AGREGADA POR ENTIDAD
   * ("X: N actividades sin avance") para evitar fatiga de alertas.
   * Sin avance = ni técnico (F1B-04: ejec_trimestre > 0 en v_avance_trimestral_tecnico
   * para el trimestre)
   * ni financiero (ejec_acum_usd > 0 en v_avance_financiero).
   * Muda hasta BD-1 (ver faseIniciada()).
   */
  const regla148ActividadDemorada = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    if (!faseIniciada()) return out;
    try {
      // Ventana del trimestre actual (periodo = "YYYY-Qn") para el envelope de fechas.
      const [anioStr, qStr] = periodo.split("-Q");
      const anio = Number(anioStr);
      const q = Number(qStr);
      const iniQ = new Date(anio, (q - 1) * 3, 1).toISOString().slice(0, 10);
      const finQ = new Date(anio, q * 3, 0).toISOString().slice(0, 10);

      const { data: ents } = await supabase.from("entidades").select("id, nombre, mecanismo");
      // Envelope (regla del mensual): fecha_inicio <= fin_de_periodo AND fecha_fin >= inicio_de_periodo.
      const { data: acts } = await supabase
        .from("actividades")
        .select("id, codigo, fecha_inicio, fecha_fin, productos!inner(resultados!inner(entidad_id))")
        .lte("fecha_inicio", finQ)
        .gte("fecha_fin", iniQ);
      const { data: tec } = await supabase
        .from("v_avance_trimestral_tecnico")
        .select("actividad_id, ejec_trimestre")
        .eq("periodo_trimestre", periodo);
      const { data: fin } = await supabase
        .from("v_avance_financiero")
        .select("actividad_id, ejec_acum_usd");

      const conTecnico = new Set(
        (tec ?? []).filter((r: any) => Number(r.ejec_trimestre ?? 0) > 0).map((r: any) => r.actividad_id),
      );
      const conFinanciero = new Set(
        (fin ?? []).filter((r: any) => Number(r.ejec_acum_usd ?? 0) > 0).map((r: any) => r.actividad_id),
      );

      const porEntidad = new Map<string, { n: number; codigos: string[] }>();
      for (const a of (acts ?? []) as any[]) {
        if (conTecnico.has(a.id) || conFinanciero.has(a.id)) continue;
        const eid = a.productos?.resultados?.entidad_id;
        if (!eid) continue;
        const cur = porEntidad.get(eid) ?? { n: 0, codigos: [] };
        cur.n += 1;
        if (cur.codigos.length < 8) cur.codigos.push(a.codigo ?? "");
        porEntidad.set(eid, cur);
      }

      for (const [eid, info] of porEntidad) {
        const ent = (ents ?? []).find((e: any) => e.id === eid) as any;
        if (!ent) continue;
        out.push({
          clave: `actividad_demorada:${eid}:${periodo}`,
          entidad_id: eid,
          tipo: "actividad_demorada",
          severidad: "media",
          mecanismo: (ent.mecanismo ?? null) as "A" | "B" | null,
          titulo: `${ent.nombre}: ${info.n} actividad${info.n === 1 ? "" : "es"} sin avance en ${periodo}`,
          descripcion: `Sin avance técnico ni financiero: ${info.codigos.filter(Boolean).join(", ")}${info.n > info.codigos.length ? "…" : ""}.`,
          datos_contexto: { periodo, actividades: info.n },
        });
      }
    } catch (e) {
      errores.push(`actividad_demorada: ${(e as Error).message}`);
    }
    return out;
  };

  /**
   * ZOOM-75 — Regla 149: "baja ejecución".
   * Dispara cuando una actividad con presupuesto vigente > 0 tiene ejecución
   * parcial baja (ejec/ppto < UMBRAL) pero > 0. El caso ejecutado = 0 lo
   * cubre la regla 148 (actividad demorada); la 142 mide desfase técnico vs
   * financiero, no nivel absoluto. Umbral configurable en un solo lugar.
   */
  const UMBRAL_BAJA_EJECUCION = 0.15;
  const regla149BajaEjecucion = async (): Promise<NuevaAlerta[]> => {
    const out: NuevaAlerta[] = [];
    try {
      const { data: fin } = await supabase
        .from("v_avance_financiero")
        .select("actividad_id, ppto_actualizado_usd, ejec_acum_usd");
      if (!fin || fin.length === 0) return out;

      // Agregar por actividad (la vista puede devolver múltiples filas).
      const acumByAct = new Map<string, { ppto: number; ejec: number }>();
      for (const r of fin as any[]) {
        const cur = acumByAct.get(r.actividad_id) ?? { ppto: 0, ejec: 0 };
        cur.ppto += Number(r.ppto_actualizado_usd ?? 0);
        cur.ejec += Number(r.ejec_acum_usd ?? 0);
        acumByAct.set(r.actividad_id, cur);
      }

      const candidatas: string[] = [];
      for (const [actId, v] of acumByAct) {
        if (v.ppto <= 0) continue;
        if (v.ejec <= 0) continue; // caso 0 lo cubre la 148
        if (v.ejec / v.ppto < UMBRAL_BAJA_EJECUCION) candidatas.push(actId);
      }
      if (candidatas.length === 0) return out;

      const { data: ents } = await supabase.from("entidades").select("id, mecanismo");
      const { data: acts } = await supabase
        .from("actividades")
        .select("id, codigo, productos!inner(resultados!inner(entidad_id))")
        .in("id", candidatas);
      const actMap = new Map<string, { eid: string; mec: "A" | "B" | null; codigo: string | null }>();
      (acts ?? []).forEach((a: any) => {
        const eid = a.productos?.resultados?.entidad_id;
        const ent = (ents ?? []).find((e: any) => e.id === eid);
        if (eid) actMap.set(a.id, { eid, mec: (ent?.mecanismo ?? null) as "A" | "B" | null, codigo: a.codigo ?? null });
      });

      for (const actId of candidatas) {
        const v = acumByAct.get(actId)!;
        const meta = actMap.get(actId);
        if (!meta) continue;
        const pct = (v.ejec / v.ppto) * 100;
        out.push({
          clave: `baja_ejecucion:${actId}:${periodo}`,
          entidad_id: meta.eid,
          tipo: "baja_ejecucion",
          severidad: "media",
          mecanismo: meta.mec,
          titulo: `Baja ejecución — ${meta.codigo ?? "actividad"}`,
          descripcion: `Ejecutado USD ${v.ejec.toFixed(0)} de USD ${v.ppto.toFixed(0)} (${pct.toFixed(1)}%).`,
          datos_contexto: { actividad_id: actId, ejecutado_usd: v.ejec, ppto_vigente_usd: v.ppto, pct_ejecucion: pct, umbral: UMBRAL_BAJA_EJECUCION },
        });
      }
    } catch (e) {
      errores.push(`baja_ejecucion: ${(e as Error).message}`);
    }
    return out;
  };

  // 🚀 Las 9 reglas corren EN PARALELO (antes era secuencial).
  const resultados = await Promise.all([
    regla141ContratosVencer(),
    regla142Desfase(),
    regla143Contrapartida(),
    regla144ReporteNoEnviado(),
    regla145SaldoNegativo(),
    regla146Observacion(),
    regla147DesembolsoRetenido(),
    regla148ActividadDemorada(),
    regla149BajaEjecucion(),
  ]);
  const nuevas: NuevaAlerta[] = resultados.flat();

  // --- Upsert nuevas alertas (ignora duplicados via clave_unica) ---
  let generadas = 0;
  if (nuevas.length) {
    const payload = nuevas.map((n) => ({
      clave_unica: n.clave,
      entidad_id: n.entidad_id,
      tipo: n.tipo,
      severidad: n.severidad,
      mecanismo: n.mecanismo,
      titulo: n.titulo,
      descripcion: n.descripcion,
      datos_contexto: (n.datos_contexto ?? {}) as never,
      fecha_objetivo: n.fecha_objetivo ?? null,
      origen: "sistema" as const,
    }));
    const { error, data } = await supabase
      .from("alertas")
      .upsert(payload, { onConflict: "clave_unica", ignoreDuplicates: true })
      .select("id");
    if (error) errores.push(`upsert: ${error.message}`);
    generadas = data?.length ?? 0;
  }
  return { generadas, errores };
}

export async function marcarSeguimiento(id: string) {
  return supabase.from("alertas").update({ estado: "en_seguimiento" }).eq("id", id);
}

export async function resolverAlerta(id: string, userId: string) {
  return supabase
    .from("alertas")
    .update({ estado: "resuelta", fecha_resuelta: new Date().toISOString(), resuelta_por: userId })
    .eq("id", id);
}

export async function escalarADireccion(id: string) {
  return supabase.from("alertas").update({ severidad: "critica" }).eq("id", id);
}

/** Inserta una alerta deduplicada por `clave_unica`. */
export async function emitirAlerta(input: {
  clave: string;
  entidad_id: string | null;
  tipo: AlertaTipo;
  severidad: AlertaSeveridad;
  mecanismo: "A" | "B" | null;
  titulo: string;
  descripcion: string;
  datos_contexto?: Record<string, unknown>;
}) {
  return supabase
    .from("alertas")
    .upsert(
      [
        {
          clave_unica: input.clave,
          entidad_id: input.entidad_id,
          tipo: input.tipo,
          severidad: input.severidad,
          mecanismo: input.mecanismo,
          titulo: input.titulo,
          descripcion: input.descripcion,
          datos_contexto: (input.datos_contexto ?? {}) as never,
          estado: "activa",
        },
      ],
      { onConflict: "clave_unica", ignoreDuplicates: false },
    );
}

/** Marca como resuelta la alerta identificada por su `clave_unica`. */
export async function resolverAlertaPorClave(clave: string, userId: string) {
  return supabase
    .from("alertas")
    .update({ estado: "resuelta", fecha_resuelta: new Date().toISOString(), resuelta_por: userId })
    .eq("clave_unica", clave);
}

// =========================================================================
// Etapa 3 — Alertas dirigidas (Nivel B) y recordatorios personales
// =========================================================================

/** Crea un recordatorio personal (origen=usuario, destinatario=self). */
export async function crearRecordatorioPersonal(input: {
  user_id: string;
  entidad_id: string | null;
  titulo: string;
  descripcion: string;
  severidad: AlertaSeveridad;
  fecha_objetivo?: string | null;
}) {
  return supabase.from("alertas").insert({
    origen: "usuario",
    // B0-5: antes insertaba "sistema", valor fuera del union AlertaTipo
    // (rompía TIPO_LABEL). La columna en BD es text, sin enum.
    tipo: "recordatorio",
    estado: "activa",
    severidad: input.severidad,
    titulo: input.titulo,
    descripcion: input.descripcion,
    entidad_id: input.entidad_id,
    destinatario_user_id: input.user_id,
    creada_por: input.user_id,
    fecha_objetivo: input.fecha_objetivo ?? null,
    clave_unica: `personal:${input.user_id}:${Date.now()}`,
    datos_contexto: {} as never,
    mecanismo: null,
  });
}

/** Crea una alerta dirigida (origen=gestor) hacia otro usuario. */
export async function crearAlertaDirigida(input: {
  creada_por: string;
  destinatario_user_id: string;
  entidad_id: string | null;
  tipo: AlertaTipo;
  severidad: AlertaSeveridad;
  mecanismo: "A" | "B" | null;
  titulo: string;
  descripcion: string;
  fecha_objetivo?: string | null;
}) {
  return supabase.from("alertas").insert({
    origen: "gestor",
    tipo: input.tipo,
    estado: "activa",
    severidad: input.severidad,
    mecanismo: input.mecanismo,
    titulo: input.titulo,
    descripcion: input.descripcion,
    entidad_id: input.entidad_id,
    destinatario_user_id: input.destinatario_user_id,
    creada_por: input.creada_por,
    fecha_objetivo: input.fecha_objetivo ?? null,
    clave_unica: `dirigida:${input.destinatario_user_id}:${Date.now()}`,
    datos_contexto: {} as never,
  });
}

export interface UsuarioAsignable {
  id: string;
  nombre: string;
  perfil: PerfilUsuario;
  entidad_id: string | null;
}

/** Lista usuarios que un gestor puede elegir como destinatario. */
export async function listarUsuariosAsignables(): Promise<UsuarioAsignable[]> {
  const { data, error } = await supabase.rpc("fn_listar_usuarios_asignables");
  if (error) throw error;
  return (data ?? []) as UsuarioAsignable[];
}

/** Perfiles que pueden crear alertas dirigidas a otros usuarios. */
export const PERFILES_GESTORES_ALERTA: PerfilUsuario[] = [
  "admin",
  "direccion_general",
  "responsable_mel",
  "responsable_administracion",
  "coordinador_regional",
  "coordinador_cadenas_valor",
  "gestor_mecanismo_a",
  "asesora_politicas_publicas",
];

export function puedeCrearAlertaDirigida(perfil: PerfilUsuario): boolean {
  return PERFILES_GESTORES_ALERTA.includes(perfil);
}

export const ORIGEN_LABEL: Record<NonNullable<AlertaRow["origen"]>, string> = {
  sistema: "Sistema",
  gestor: "Asignada",
  usuario: "Personal",
};

/** Posponer alerta hasta una fecha (se oculta de la bandeja hasta entonces). */
export async function posponerAlerta(id: string, hasta: Date) {
  return supabase.from("alertas").update({ snooze_hasta: hasta.toISOString() }).eq("id", id);
}

/** Reactiva una alerta pospuesta. */
export async function reactivarAlerta(id: string) {
  return supabase.from("alertas").update({ snooze_hasta: null }).eq("id", id);
}

// =========================================================================
// Bandeja por fecha — agrupación por urgencia para priorizar trabajo
// =========================================================================

export type GrupoBandeja = "vencidas" | "hoy" | "semana" | "mes" | "despues" | "sin_fecha";

export const GRUPO_LABEL: Record<GrupoBandeja, string> = {
  vencidas: "Vencidas",
  hoy: "Para hoy",
  semana: "Esta semana",
  mes: "Este mes",
  despues: "Más adelante",
  sin_fecha: "Sin fecha objetivo",
};

export const GRUPO_ORDER: GrupoBandeja[] = ["vencidas", "hoy", "semana", "mes", "despues", "sin_fecha"];

function startOfDay(d: Date) { const x = new Date(d); x.setHours(0,0,0,0); return x; }

/** Clasifica una alerta en un grupo de bandeja según fecha_objetivo. */
export function clasificarBandeja(a: AlertaRow, hoy: Date = new Date()): GrupoBandeja {
  // `fecha_objetivo` es timestamptz pero guarda un DÍA (se escribe con
  // 'YYYY-MM-DD' y queda en medianoche UTC): se clasifica por sus primeros 10
  // caracteres como día local. Leída como instante caía el día anterior en Lima.
  const f = parseFechaLocal(diaDeTimestampUTC(a.fecha_objetivo));
  if (!f) return "sin_fecha";
  const h = startOfDay(hoy);
  const diffDias = Math.round((f.getTime() - h.getTime()) / 86400000);
  if (diffDias < 0) return "vencidas";
  if (diffDias === 0) return "hoy";
  if (diffDias <= 7) return "semana";
  if (diffDias <= 30) return "mes";
  return "despues";
}

// =========================================================================
// Etapa 4 — Preferencias de silencio y canal por usuario
// =========================================================================

// El único canal soportado es la bandeja in-app. El envío por correo
// electrónico no forma parte del alcance del contrato y fue retirado.
export type PreferenciaCanal = "in_app";

export interface PreferenciaAlerta {
  id: string;
  user_id: string;
  tipo: AlertaTipo;
  silenciada_hasta: string | null;
  silencio_motivo: string | null;
  canal: PreferenciaCanal;
  anticipacion_dias: number | null;
  created_at: string;
  updated_at: string;
}

export async function listarPreferenciasUsuario(userId: string): Promise<PreferenciaAlerta[]> {
  const { data, error } = await supabase
    .from("alerta_preferencia_usuario")
    .select("*")
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? []) as unknown as PreferenciaAlerta[];
}

export async function upsertPreferencia(input: {
  user_id: string;
  tipo: AlertaTipo;
  silenciada_hasta?: string | null;
  silencio_motivo?: string | null;
  canal?: PreferenciaCanal;
  anticipacion_dias?: number | null;
}) {
  return supabase
    .from("alerta_preferencia_usuario")
    .upsert(
      {
        user_id: input.user_id,
        tipo: input.tipo,
        silenciada_hasta: input.silenciada_hasta ?? null,
        silencio_motivo: input.silencio_motivo ?? null,
        canal: input.canal ?? "in_app",
        anticipacion_dias: input.anticipacion_dias ?? null,
      },
      { onConflict: "user_id,tipo" },
    );
}

export async function eliminarPreferencia(userId: string, tipo: AlertaTipo) {
  return supabase
    .from("alerta_preferencia_usuario")
    .delete()
    .eq("user_id", userId)
    .eq("tipo", tipo);
}

/** Devuelve el set de tipos silenciados vigentes (silenciada_hasta > now() o null permanente). */
export function tiposSilenciadosActivos(prefs: PreferenciaAlerta[], hoy: Date = new Date()): Set<AlertaTipo> {
  const ahora = hoy.getTime();
  const out = new Set<AlertaTipo>();
  for (const p of prefs) {
    if (!p.silenciada_hasta) continue;
    if (new Date(p.silenciada_hasta).getTime() > ahora) out.add(p.tipo);
  }
  return out;
}