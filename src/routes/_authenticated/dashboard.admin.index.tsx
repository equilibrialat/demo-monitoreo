import { createFileRoute, Link } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Users, Building2, UserCog, HardDrive, ScrollText, Settings, ShieldAlert, Database, MapPin, Upload, Activity, ClipboardList, Download } from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard/admin/")({
  component: Page,
  head: () => ({ meta: [{ title: "Panel Admin · SeCompetitivo" }] }),
});

const TILES = [
  { to: "/dashboard/admin/usuarios", icon: Users, title: "Usuarios", desc: "Crear, editar y resetear contraseñas" },
  { to: "/dashboard/admin/uso", icon: Activity, title: "Uso de la plataforma", desc: "Quién entra y en qué trabaja cada entidad" },
  { to: "/dashboard/admin/encuestas", icon: ClipboardList, title: "Encuestas", desc: "Encuestas obligatorias o informativas a las entidades" },
  { to: "/dashboard/admin/descargas", icon: Download, title: "Descargas de reportes", desc: "ZIP por reporte, mecanismo y período: financiero y técnico, un archivo por entidad" },
  { to: "/dashboard/admin/entidades", icon: Building2, title: "Entidades", desc: "Convenios, mecanismos y cadenas" },
  { to: "/dashboard/admin/carga-planificacion", icon: Upload, title: "Carga de planificación", desc: "Subir JSON de planificación por entidad" },
  { to: "/dashboard/admin/core-entidades", icon: MapPin, title: "Asignación CORE", desc: "Qué entidades ve cada Coordinador Regional" },
  { to: "/dashboard/admin/impersonar", icon: UserCog, title: "Ver como…", desc: "Entrar como otro usuario" },
  { to: "/dashboard/admin/storage", icon: HardDrive, title: "Storage", desc: "Consumo por entidad" },
  { to: "/dashboard/admin/auditoria", icon: ScrollText, title: "Auditoría", desc: "Historial de cambios" },
  { to: "/dashboard/admin/config", icon: Settings, title: "Configuración", desc: "Variables del sistema" },
  { to: "/dashboard/admin/demo-data", icon: Database, title: "Datos demo", desc: "Cargar / purgar datos de ejemplo" },
];

function Page() {
  return (
    <div className="space-y-6">
      <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4" />
        <span className="text-sm font-medium">Modo Administrador · acceso total a la plataforma</span>
      </div>
      <div>
        <h1 className="text-2xl font-bold text-foreground">Panel de Administración</h1>
        <p className="text-sm text-muted-foreground">Gestión integral de la plataforma SeCompetitivo</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {TILES.map((t) => (
          <Link key={t.to} to={t.to}>
            <Card className="hover:bg-muted/30 transition-colors h-full">
              <CardContent className="p-4 flex gap-3 items-start">
                <t.icon className="h-5 w-5 text-primary mt-0.5" />
                <div>
                  <div className="font-semibold text-sm text-foreground">{t.title}</div>
                  <div className="text-xs text-muted-foreground">{t.desc}</div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}