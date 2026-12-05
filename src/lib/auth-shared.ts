import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const requireAdmin = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const { supabase, userId, claims } = context as {
      supabase: any;
      userId: string;
      claims: { email?: string; sub: string };
    };
    const { data, error } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (error) throw new Error(`Unauthorized: ${error.message}`);
    if (!data) throw new Error("Unauthorized: Admin role required");
    return next({
      context: {
        adminId: userId,
        adminEmail: claims.email ?? "",
      },
    });
  });
