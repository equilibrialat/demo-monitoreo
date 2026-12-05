/* eslint-disable prettier/prettier */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireAdmin } from "@/lib/auth-shared";

async function logAudit(
  actorId: string,
  actorEmail: string,
  action: string,
  table: string | null,
  rowId: string | null,
  before: unknown,
  after: unknown,
) {
  await supabaseAdmin.from("audit_log").insert({
    actor_id: actorId,
    actor_email: actorEmail,
    action,
    table_name: table,
    row_id: rowId,
    before: (before ?? null) as never,
    after: (after ?? null) as never,
  });
}

// ============= USUARIOS =============

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data: usuarios, error } = await supabaseAdmin
      .from("usuarios")
      .select("id, email, nombre, perfil, entidad_id, region, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const { data: authList } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const lastSignByEmail = new Map<string, string | null>();
    for (const u of authList?.users ?? []) {
      lastSignByEmail.set(u.email ?? "", u.last_sign_in_at ?? null);
    }
    return (usuarios ?? []).map((u) => ({
      ...u,
      last_sign_in_at: lastSignByEmail.get(u.email ?? "") ?? null,
    }));
  });

const PERFILES = [
  "entidad_implementadora",
  "coordinador_regional",
  "coordinador_cadenas_valor",
  "asesora_politicas_publicas",
  "gestor_mecanismo_a",
  "responsable_mel",
  "responsable_administracion",
  "direccion_general",
  "admin",
] as const;

export const createUser = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) =>
    z
      .object({
        email: z.string().email().max(255),
        password: z.string().min(8).max(72),
        nombre: z.string().min(1).max(255),
        perfil: z.enum(PERFILES),
        entidad_id: z.string().uuid().nullable().optional(),
        region: z.string().max(100).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { nombre: data.nombre },
    });
    if (error) throw new Error("Auth: " + error.message);
    const newId = created.user!.id;
    const { error: upErr } = await supabaseAdmin.from("usuarios").upsert(
      {
        id: newId,
        email: data.email,
        nombre: data.nombre,
        perfil: data.perfil,
        entidad_id: data.entidad_id ?? null,
        region: data.region ?? null,
      },
      { onConflict: "id" },
    );
    if (upErr) throw new Error("DB: " + upErr.message);
    await logAudit(adminId, adminEmail, "user.create", "usuarios", newId, null, data);
    return { id: newId };
  });

export const updateUser = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        nombre: z.string().min(1).max(255).optional(),
        perfil: z.enum(PERFILES).optional(),
        entidad_id: z.string().uuid().nullable().optional(),
        region: z.string().max(100).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { data: before } = await supabaseAdmin
      .from("usuarios")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const patch: Record<string, unknown> = {};
    if (data.nombre !== undefined) patch.nombre = data.nombre;
    if (data.perfil !== undefined) patch.perfil = data.perfil;
    if (data.entidad_id !== undefined) patch.entidad_id = data.entidad_id;
    if (data.region !== undefined) patch.region = data.region;
    const { error } = await supabaseAdmin
      .from("usuarios")
      .update(patch as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await logAudit(adminId, adminEmail, "user.update", "usuarios", data.id, before, patch);
    return { ok: true };
  });

export const resetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        newPassword: z.string().min(8).max(72),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, {
      password: data.newPassword,
    });
    if (error) throw new Error(error.message);
    await logAudit(adminId, adminEmail, "user.reset_password", "auth.users", data.id, null, null);
    return { ok: true };
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { data: before } = await supabaseAdmin
      .from("usuarios")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("usuarios").delete().eq("id", data.id);
    await logAudit(adminId, adminEmail, "user.delete", "usuarios", data.id, before, null);
    return { ok: true };
  });

// ============= ENTIDADES =============

export const listEntidades = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data, error } = await supabaseAdmin.from("entidades").select("*").order("nombre");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const entidadSchema = z.object({
  nombre: z.string().min(1).max(255),
  mecanismo: z.enum(["A", "B"]),
  cadena_valor: z.string().max(100).nullable().optional(),
  region: z.string().max(100).nullable().optional(),
  coordinador_regional: z.string().max(255).nullable().optional(),
  fecha_inicio_convenio: z.string().nullable().optional(),
  fecha_fin_convenio: z.string().nullable().optional(),
  ppto_total_seco: z.number().nullable().optional(),
  contrapartida_comprometida: z.number().nullable().optional(),
  estado: z.enum(["activo", "suspendido", "cerrado"]).optional(),
});

export const createEntidad = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) => entidadSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { data: row, error } = await supabaseAdmin
      .from("entidades")
      .insert(data as never)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logAudit(adminId, adminEmail, "entidad.create", "entidades", row.id, null, data);
    return row;
  });

export const updateEntidad = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) =>
    z.object({ id: z.string().uuid() }).merge(entidadSchema.partial()).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { id, ...patch } = data;
    const { data: before } = await supabaseAdmin
      .from("entidades")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    const { error } = await supabaseAdmin
      .from("entidades")
      .update(patch as never)
      .eq("id", id);
    if (error) throw new Error(error.message);
    await logAudit(adminId, adminEmail, "entidad.update", "entidades", id, before, patch);
    return { ok: true };
  });

// ============= ASIGNACIÓN CORE ↔ ENTIDADES =============
// El Coordinador Regional (CORE) ve SOLO las entidades asignadas en la tabla
// puente core_entidad (muchos-a-muchos). El filtro vive en la RLS
// (puede_ver_entidad, rama coordinador_regional). Estas fns gestionan la puente
// con service role; el gate es requireAdmin (perfil='admin'). core_entidad no
// está en los tipos generados (tabla creada en Lovable): se accede con `as never`.

export const listCores = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data, error } = await supabaseAdmin
      .from("usuarios")
      .select("id, email, nombre, region")
      .eq("perfil", "coordinador_regional")
      .order("nombre", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as { id: string; email: string | null; nombre: string | null; region: string | null }[];
  });

// POST (no GET) a propósito: esta lectura MUTA con cada asignación y las server
// functions GET son cacheables en TanStack Start — con GET el refetch tras un
// write devolvía la respuesta cacheada (vacía) y el conteo quedaba en 0.
export const listAsignacionesCore = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data, error } = await supabaseAdmin
      .from("core_entidad" as never)
      .select("usuario_id, entidad_id");
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as { usuario_id: string; entidad_id: string }[];
  });

export const setAsignacionCore = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) =>
    z
      .object({
        usuario_id: z.string().uuid(),
        entidad_id: z.string().uuid(),
        asignar: z.boolean(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    // Guard: solo se asigna a un Coordinador Regional (la puente no gobierna a otros perfiles).
    const { data: target } = await supabaseAdmin
      .from("usuarios")
      .select("perfil")
      .eq("id", data.usuario_id)
      .maybeSingle();
    if (target?.perfil !== "coordinador_regional")
      throw new Error("Solo se pueden asignar entidades a un Coordinador Regional");

    if (data.asignar) {
      const { error } = await supabaseAdmin
        .from("core_entidad" as never)
        .upsert(
          { usuario_id: data.usuario_id, entidad_id: data.entidad_id, created_by: adminId } as never,
          { onConflict: "usuario_id,entidad_id" },
        );
      if (error) throw new Error(error.message);
      await logAudit(adminId, adminEmail, "core_entidad.assign", "core_entidad", data.entidad_id, null, data);
    } else {
      const { error } = await supabaseAdmin
        .from("core_entidad" as never)
        .delete()
        .eq("usuario_id", data.usuario_id)
        .eq("entidad_id", data.entidad_id);
      if (error) throw new Error(error.message);
      await logAudit(adminId, adminEmail, "core_entidad.unassign", "core_entidad", data.entidad_id, data, null);
    }
    return { ok: true };
  });

// ============= IMPERSONATION ("Ver como") =============

export const startImpersonation = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) =>
    z
      .object({
        targetUserId: z.string().uuid(),
        reason: z.string().max(500).optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { data: target } = await supabaseAdmin
      .from("usuarios")
      .select("email, nombre, perfil")
      .eq("id", data.targetUserId)
      .maybeSingle();
    if (!target?.email) throw new Error("Usuario destino no encontrado");
    if (target.perfil === "admin") throw new Error("No se puede impersonar a otro admin");

    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: target.email,
    });
    if (error) throw new Error(error.message);

    const { data: logRow } = await supabaseAdmin
      .from("impersonation_log")
      .insert({
        admin_id: adminId,
        admin_email: adminEmail,
        target_user_id: data.targetUserId,
        target_email: target.email,
        reason: data.reason ?? null,
      })
      .select("id")
      .single();

    await logAudit(
      adminId,
      adminEmail,
      "user.impersonate.start",
      "usuarios",
      data.targetUserId,
      null,
      { reason: data.reason ?? null },
    );

    return {
      actionLink: link.properties?.action_link ?? null,
      sessionLogId: logRow?.id ?? null,
      target: {
        id: data.targetUserId,
        email: target.email,
        nombre: target.nombre,
        perfil: target.perfil,
      },
    };
  });

export const endImpersonation = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) => z.object({ sessionLogId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    await supabaseAdmin
      .from("impersonation_log")
      .update({ ended_at: new Date().toISOString() })
      .eq("id", data.sessionLogId);
    await logAudit(
      adminId,
      adminEmail,
      "user.impersonate.end",
      null,
      data.sessionLogId,
      null,
      null,
    );
    return { ok: true };
  });

// ============= STORAGE STATS =============

export const storageStats = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data: ents } = await supabaseAdmin.from("entidades").select("id, nombre, mecanismo");
    const result: Array<{
      entidad_id: string;
      nombre: string;
      mecanismo: string;
      db_bytes: number;
      storage_bytes: number;
      files: number;
    }> = [];

    for (const e of ents ?? []) {
      // DB size estimation via sum of pg_column_size for top tables
      // DB size: omitido en V1 (requiere RPC dedicada); se calcula 0 por ahora.
      const dbBytes = 0;

      // Storage: list files in evidencias-avance/<entidad_id>/
      let storageBytes = 0;
      let fileCount = 0;
      try {
        const { data: files } = await supabaseAdmin.storage
          .from("evidencias-avance")
          .list(e.id, { limit: 1000 });
        for (const f of files ?? []) {
          storageBytes += (f.metadata as { size?: number } | null)?.size ?? 0;
          fileCount++;
        }
      } catch {
        // bucket may not exist yet
      }

      result.push({
        entidad_id: e.id,
        nombre: e.nombre,
        mecanismo: e.mecanismo as string,
        db_bytes: dbBytes,
        storage_bytes: storageBytes,
        files: fileCount,
      });
    }
    return result;
  });

// ============= AUDIT LOG =============

export const listAuditLog = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data, error } = await supabaseAdmin
      .from("audit_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listImpersonationLog = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data, error } = await supabaseAdmin
      .from("impersonation_log")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

// ============= SYSTEM CONFIG =============

export const listSystemConfig = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    const { data, error } = await supabaseAdmin
      .from("system_config")
      .select("*")
      .order("key", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const upsertSystemConfig = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) =>
    z
      .object({
        key: z
          .string()
          .min(1)
          .max(100)
          .regex(/^[a-zA-Z0-9_.-]+$/),
        value: z.unknown(),
        description: z.string().max(500).nullable().optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { error } = await supabaseAdmin.from("system_config").upsert({
      key: data.key,
      value: data.value as never,
      description: data.description ?? null,
      updated_by: adminId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    await logAudit(adminId, adminEmail, "config.upsert", "system_config", data.key, null, {
      value: data.value,
    });
    return { ok: true };
  });

export const deleteSystemConfig = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((i) => z.object({ key: z.string().min(1).max(100) }).parse(i))
  .handler(async ({ data, context }) => {
    const { adminId, adminEmail } = context as { adminId: string; adminEmail: string };
    const { error } = await supabaseAdmin.from("system_config").delete().eq("key", data.key);
    if (error) throw new Error(error.message);
    await logAudit(adminId, adminEmail, "config.delete", "system_config", data.key, null, null);
    return { ok: true };
  });
