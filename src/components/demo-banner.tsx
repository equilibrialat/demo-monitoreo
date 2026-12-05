import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { demoDataStatus } from "@/lib/demo.functions";
import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

export function DemoBanner() {
  const { usuario } = useAuth();
  const fn = useServerFn(demoDataStatus);
  const { data } = useQuery({
    queryKey: ["demo-status"],
    queryFn: () => fn(),
    staleTime: 5 * 60 * 1000,
  });
  if (!data?.exists) return null;
  const isAdmin = usuario?.perfil === "admin";
  return (
    <div className="border-b border-amber-300 bg-amber-50 px-3 py-1.5 text-amber-900">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Modo demostración:</strong> parte de la información mostrada es referencial y será eliminada al iniciar la carga real
            {data.totalRows ? ` (${data.totalRows} registros de ejemplo)` : ""}.
          </span>
        </div>
        {isAdmin && (
          <Link
            to="/dashboard/admin/demo-data"
            className="shrink-0 rounded-md border border-amber-400 bg-white/60 px-2 py-0.5 text-[11px] font-medium hover:bg-white"
          >
            Gestionar
          </Link>
        )}
      </div>
    </div>
  );
}