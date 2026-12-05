/* eslint-disable prettier/prettier */
// eslint-disable-next-line prettier/prettier
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable prettier/prettier */
import { createServerFn } from "@tanstack/react-start";
import { createMiddleware } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin } from "@/lib/auth-shared";
import { hoyLima } from "@/lib/fecha";

async function getAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

// Tablas operativas que llevan marca is_demo
const DEMO_TABLES = [
  "comprobantes",
  "observaciones_avance",
  "alertas",
  "reasignaciones",
  "ppto_trimestral",
  "actividad_metas_anuales",
  "gastos_admin",
  "perfiles_cnm",
  "desembolsos",
] as const;

// ---------- estado (lectura pública para usuarios autenticados) ----------
export const demoDataStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const supabaseAdmin = await getAdmin();
    const { data, error } = await supabaseAdmin
      .from("demo_seed_log")
      .select("id, batch_tag, created_at, created_by_email, counts, notes")
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);
    const total = (data ?? []).reduce(
      (a, r) =>
        a +
        Object.values((r.counts ?? {}) as Record<string, number>).reduce(
          (x, y) => x + Number(y || 0),
          0,
        ),
      0,
    );
    return { exists: (data ?? []).length > 0, batches: data ?? [], totalRows: total };
  });

// ---------- purga (solo admin) ----------
export const purgeDemoData = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) => z.object({ confirm: z.literal("ELIMINAR DEMO") }).parse(i))
  .handler(async ({ context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const supabaseAdmin = await getAdmin();
    const counts: Record<string, number> = {};
    for (const t of DEMO_TABLES) {
      const { count, error } = await supabaseAdmin
        .from(t as never)
        .delete({ count: "exact" })
        .eq("is_demo" as never, true);
      if (error) throw new Error(`${t}: ${error.message}`);
      counts[t] = count ?? 0;
    }
    await supabaseAdmin
      .from("demo_seed_log")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    await supabaseAdmin.from("audit_log").insert({
      actor_id: adminId,
      actor_email: adminEmail,
      action: "demo.purge",
      table_name: null,
      row_id: null,
      before: counts as never,
      after: null as never,
    });
    return { ok: true, counts };
  });

// ---------- siembra (solo admin) ----------
export const seedDemoData = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .handler(async ({ context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const supabaseAdmin = await getAdmin();
    const counts: Record<string, number> = {};

    // 0) Limpiar lotes previos (idempotente)
    for (const t of DEMO_TABLES) {
      await supabaseAdmin
        .from(t as never)
        .delete()
        .eq("is_demo" as never, true);
    }
    await supabaseAdmin
      .from("demo_seed_log")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");

    // 1) Contexto
    const { data: entidades } = await supabaseAdmin
      .from("entidades")
      .select("id, nombre, mecanismo, region, cadena_valor");
    const { data: actividades } = await supabaseAdmin
      .from("actividades")
      .select("id, codigo, producto_id");
    const { data: recursos } = await supabaseAdmin
      .from("recursos_ppto")
      .select("id, actividad_id, fuente, total_ppto_usd, cantidad_total");
    const ents = entidades ?? [];
    const acts = actividades ?? [];
    const recs = recursos ?? [];

    const now = new Date();
    const yy = now.getFullYear();
    const Q = Math.floor(now.getMonth() / 3) + 1;
    const periodoActual = `${yy}-Q${Q}`;
    const periodoPrev = Q === 1 ? `${yy - 1}-Q4` : `${yy}-Q${Q - 1}`;

    // 4) ppto_trimestral: distribuir total_ppto_usd de cada recurso en 4 Q del año actual
    const periodosQ = [1, 2, 3, 4].map((q) => `${yy}-Q${q}`);
    const pptoRows: any[] = [];
    for (const r of recs) {
      const total = Number(r.total_ppto_usd ?? 0);
      if (total <= 0) continue;
      const cantTotal = Number(r.cantidad_total ?? 0);
      const cuarta = total / 4;
      const cuartaC = cantTotal / 4;
      for (const per of periodosQ) {
        pptoRows.push({
          recurso_ppto_id: r.id,
          periodo: per,
          ppto_usd: Math.round(cuarta * 100) / 100,
          cantidad: Math.round(cuartaC * 100) / 100,
          is_demo: true,
        });
      }
    }
    if (pptoRows.length) {
      const r = await supabaseAdmin
        .from("ppto_trimestral")
        .insert(pptoRows as never)
        .select("id");
      counts.ppto_trimestral = (r.data ?? []).length;
    }

    // 5) actividad_metas_anuales: una por actividad
    const metasRows = acts.map((a) => ({
      actividad_id: a.id,
      anio: yy,
      meta: Math.round(Math.random() * 8 + 4),
      is_demo: true,
    }));
    if (metasRows.length) {
      const r = await supabaseAdmin
        .from("actividad_metas_anuales")
        .insert(metasRows as never)
        .select("id");
      counts.actividad_metas_anuales = (r.data ?? []).length;
    }

    // 6) Reasignaciones: 2 por entidad (pendiente + aprobada)
    const reasigRows: any[] = [];
    for (const e of ents) {
      const actsE = acts.slice(0, 2);
      reasigRows.push({
        entidad_id: e.id,
        actividad_id: actsE[0]?.id ?? null,
        monto_usd: 1500,
        motivo: "Optimización de gastos operativos del trimestre",
        origen_recurso: "Consultorías",
        destino_recurso: "Materiales y equipos",
        estado: "pendiente",
        solicitante_nombre: e.nombre,
        is_demo: true,
      });
      reasigRows.push({
        entidad_id: e.id,
        actividad_id: actsE[1]?.id ?? null,
        monto_usd: 800,
        motivo: "Ajuste por subejecución en línea de viajes",
        origen_recurso: "Viajes y viáticos",
        destino_recurso: "Talleres con productores",
        estado: "aprobada",
        solicitante_nombre: e.nombre,
        aprobador_nombre: "Coord. Cadenas de Valor",
        fecha_decision: new Date(Date.now() - 7 * 86400000).toISOString(),
        is_demo: true,
      });
    }
    if (reasigRows.length) {
      const r = await supabaseAdmin
        .from("reasignaciones")
        .insert(reasigRows as never)
        .select("id");
      counts.reasignaciones = (r.data ?? []).length;
    }

    // 7) Observaciones de avance (un par por entidad sobre actividades existentes)
    const obsRows: any[] = [];
    for (const e of ents) {
      const actsE = acts.slice(0, 2);
      for (const a of actsE) {
        obsRows.push({
          actividad_id: a.id,
          periodo: periodoActual,
          autor_id: adminId,
          autor_nombre: "Validación (ejemplo)",
          texto: `Observación de demostración sobre ${a.codigo}: ampliar narrativa de logros con datos cuantitativos.`,
          is_demo: true,
        });
      }
    }
    if (obsRows.length) {
      const r = await supabaseAdmin
        .from("observaciones_avance")
        .insert(obsRows as never)
        .select("id");
      counts.observaciones_avance = (r.data ?? []).length;
    }

    // 8) Comprobantes extra del trimestre actual (3 por actividad de primera entidad para tener volumen visible)
    const compRows: any[] = [];
    const sampleActs = acts.slice(0, 6);
    const fuentes: Array<"SECO" | "CM" | "CNM"> = ["SECO", "CM", "CNM"];
    for (let i = 0; i < sampleActs.length; i++) {
      const a = sampleActs[i];
      compRows.push({
        actividad_id: a.id,
        periodo: periodoActual,
        fuente: fuentes[i % 3],
        fecha: hoyLima(),
        clase_doc: "Factura",
        num_doc: `F00${100 + i}`,
        ruc: "20100000000",
        proveedor: "Proveedor Demo S.A.C.",
        concepto: `Servicios de demostración para ${a.codigo}`,
        importe_soles: 1200 + i * 100,
        tipo_cambio: 3.75,
        importe_usd: Math.round(((1200 + i * 100) / 3.75) * 100) / 100,
        total_registro_usd: Math.round(((1200 + i * 100) / 3.75) * 100) / 100,
        socio: "Socio Demo",
        url_documento: "https://drive.google.com/demo",
        plataforma_doc: "Google Drive",
        is_demo: true,
      });
    }
    if (compRows.length) {
      const r = await supabaseAdmin
        .from("comprobantes")
        .insert(compRows as never)
        .select("id");
      counts.comprobantes = (r.data ?? []).length;
    }

    // 9) Alertas demo de varios tipos
    const alertRows: any[] = [];
    for (const e of ents) {
      alertRows.push({
        entidad_id: e.id,
        mecanismo: e.mecanismo,
        tipo: "subejecucion",
        severidad: "alta",
        titulo: "Subejecución detectada (ejemplo)",
        descripcion: `Ejecución financiera por debajo del 50% en ${periodoActual}`,
        estado: "activa",
        is_demo: true,
      });
      alertRows.push({
        entidad_id: e.id,
        mecanismo: e.mecanismo,
        tipo: "reporte_pendiente",
        severidad: "media",
        titulo: "Reporte mensual pendiente (ejemplo)",
        descripcion: "Falta cargar avance del último mes",
        estado: "activa",
        is_demo: true,
      });
    }
    alertRows.push({
      entidad_id: null,
      tipo: "sistema",
      severidad: "baja",
      titulo: "Datos de demostración cargados (ejemplo)",
      descripcion: "Esta alerta es referencial; será eliminada al iniciar carga real.",
      estado: "activa",
      is_demo: true,
    });
    if (alertRows.length) {
      const r = await supabaseAdmin
        .from("alertas")
        .insert(alertRows as never)
        .select("id");
      counts.alertas = (r.data ?? []).length;
    }

    // 10) Gastos admin demo (un par por entidad)
    const gastosRows: any[] = [];
    for (const e of ents) {
      gastosRows.push({
        entidad_id: e.id,
        periodo: periodoActual,
        categoria: "Servicios básicos",
        concepto: "Internet y comunicaciones (ejemplo)",
        seco_usd: 200,
        cm_usd: 100,
        cnm_usd: 0,
        total_usd: 300,
        is_demo: true,
      });
    }
    if (gastosRows.length) {
      const r = await supabaseAdmin
        .from("gastos_admin")
        .insert(gastosRows as never)
        .select("id");
      counts.gastos_admin = (r.data ?? []).length;
    }

    // 11) Desembolsos demo (1 pendiente por entidad)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const desRows: any[] = [];
    for (const e of ents) {
      desRows.push({
        entidad_id: e.id,
        num_remesa: `R-DEMO-${Math.floor(Math.random() * 1000)}`,
        fecha: hoyLima(),
        monto_soles: 50000,
        tipo_cambio: 3.75,
        monto_usd: 13333.33,
        estado: "pendiente",
        observacion: "Solicitud de demostración",
        is_demo: true,
      });
    }
    if (desRows.length) {
      const r = await supabaseAdmin
        .from("desembolsos")
        .insert(desRows as never)
        .select("id");
      counts.desembolsos = (r.data ?? []).length;
    }

    // 12) Registrar lote
    await supabaseAdmin.from("demo_seed_log").insert({
      batch_tag: `seed-${periodoActual}-${Date.now()}`,
      created_by: adminId,
      created_by_email: adminEmail,
      notes: `Lote de demostración generado para ${periodoActual} (anterior: ${periodoPrev}).`,
      counts: counts as never,
    });

    await supabaseAdmin.from("audit_log").insert({
      actor_id: adminId,
      actor_email: adminEmail,
      action: "demo.seed",
      table_name: null,
      row_id: null,
      before: null as never,
      after: counts as never,
    });

    return { ok: true, counts };
  });
