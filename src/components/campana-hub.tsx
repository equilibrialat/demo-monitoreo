import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Bell,
  FileText,
  AlertTriangle,
  ChevronRight,
  CheckCircle2,
  MessageSquareWarning,
  ShieldCheck,
  KanbanSquare,
  FileSignature,
  Handshake,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/lib/auth-context";
import { useAlertas } from "@/components/centro-alertas";
import { PERFIL_ALERTAS_ROUTE } from "@/lib/perfiles";
import { SEVERIDAD_RANK, TIPO_LABEL, type AlertaRow } from "@/lib/alertas";
import { useCampanaReportes, VENTANA_APROBADO_DIAS } from "@/lib/campana-reportes";
import { useCampanaProductos } from "@/lib/campana-productos";
import { useCampanaTdr } from "@/lib/campana-tdr";
import { useCampanaAvisosContrato } from "@/lib/campana-avisos-contrato";

// ─────────────────────────────────────────────────────────────────────────────
// REC-05 · Campana-hub del topbar: UNA campana, cinco secciones.
//  (1) Reportes  — avisos del flujo de no-objeción derivados del motor REC-01.
//  (2) Productos — plazos de productos de contrato (v_alertas_producto_inicio).
//  (3) TDR       — peldaños por aprobar, TDR observados y aprobados sin convertir.
//  (4) Contratos — contratos sin TDR y cruces de tramo (v_avisos_contrato).
//  (5) Alertas   — la central existente (reusada tal cual, solo acceso rápido).
// El hub NO gestiona ni crea nada: la gestión vive en la página de la central y en
// las bandejas de revisor / pantallas de la entidad. Clic en un ítem navega allí.
// Contador del bell = accionables de Reportes + Productos + TDR + alertas
// activas. Lo INFORMATIVO se lista pero no suma: los reportes aprobados y toda
// la sección de Contratos. Son noticia, no tarea — nadie tiene que hacer algo
// desde la campana para que desaparezcan.
//
// Este componente es el ÚNICO lugar donde vive la campana: lo montan el topbar
// de la app (src/routes/_authenticated/route.tsx, variant "app") y el de
// dirección general (src/components/dg-layout.tsx, variant "dg"). Lo que se
// agrega acá aparece en los dos.
// ─────────────────────────────────────────────────────────────────────────────

/** Fila genérica clickable del popover. */
function ItemRow({
  to,
  onNavigate,
  icon,
  title,
  subtitle,
  tone = "default",
}: {
  to: string;
  onNavigate: () => void;
  icon: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  tone?: "default" | "danger" | "success" | "warning";
}) {
  const toneClass =
    tone === "danger"
      ? "text-red-600"
      : tone === "warning"
        ? "text-amber-600"
        : tone === "success"
          ? "text-emerald-600"
          : "text-muted-foreground";
  return (
    <Link
      to={to}
      onClick={onNavigate}
      className="flex items-start gap-2.5 px-4 py-2.5 hover:bg-muted/60"
    >
      <span className={`mt-0.5 shrink-0 ${toneClass}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium text-foreground">{title}</span>
        {subtitle && (
          <span className="block text-[11px] text-muted-foreground">{subtitle}</span>
        )}
      </span>
    </Link>
  );
}

function SectionHeader({
  icon,
  title,
  count,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  count?: number;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between px-4 pt-3 pb-1">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {icon}
        <span>
          {title}
          {typeof count === "number" ? ` · ${count}` : ""}
        </span>
      </div>
      {action}
    </div>
  );
}

export function CampanaHub({ variant = "app" }: { variant?: "app" | "dg" }) {
  const { usuario } = useAuth();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const perfil = usuario?.perfil ?? "entidad_implementadora";
  const reportes = useCampanaReportes();
  const productos = useCampanaProductos();
  const tdr = useCampanaTdr();
  const contratos = useCampanaAvisosContrato();
  const { data: alertas = [] } = useAlertas(perfil, { estado: "activa" });

  const topAlertas = useMemo(
    () =>
      [...alertas]
        .sort((a, b) => SEVERIDAD_RANK[a.severidad] - SEVERIDAD_RANK[b.severidad])
        .slice(0, 4),
    [alertas],
  );

  // `contratos.count` NO entra acá a propósito: la sección es informativa,
  // mismo criterio que `reportes.aprobados` (que tampoco suma).
  const total = reportes.countAccionable + productos.count + tdr.count + alertas.length;
  const totalLabel = total > 9 ? "9+" : String(total);
  const alertasRoute = PERFIL_ALERTAS_ROUTE[perfil];

  const hayReportes =
    reportes.revision.length + reportes.observados.length + reportes.aprobados.length > 0;

  const trigger =
    variant === "dg" ? (
      <button
        type="button"
        className="dg-iconbtn"
        title={total > 0 ? `Notificaciones: ${total} pendiente${total === 1 ? "" : "s"}` : "Notificaciones"}
      >
        <Bell className="h-[15px] w-[15px]" />
        {total > 0 && <CountBadge label={totalLabel} />}
      </button>
    ) : (
      <button
        type="button"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-input bg-background text-foreground transition-colors hover:bg-accent"
        title={total > 0 ? `Notificaciones: ${total} pendiente${total === 1 ? "" : "s"}` : "Notificaciones"}
        aria-label="Notificaciones"
      >
        <Bell className="h-4 w-4" />
        {total > 0 && <CountBadge label={totalLabel} />}
      </button>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="text-sm font-semibold">Notificaciones</span>
          {total > 0 && (
            <span className="text-[11px] text-muted-foreground">
              {total} pendiente{total === 1 ? "" : "s"}
            </span>
          )}
        </div>

        <div className="max-h-[70vh] overflow-y-auto">
          {/* Nota 30 (prueba 8-nov): la Central de alertas va primero, porque es
              la que más suele sumar al contador; abajo quedaba fuera de la vista
              y la campana parecía marcar pendientes sin mostrar nada. */}
          {/* ── Sección Alertas (central existente, solo acceso rápido) ──────── */}
          <SectionHeader
            icon={<AlertTriangle className="h-3.5 w-3.5" />}
            title="Central de alertas"
            count={alertas.length}
            action={
              <Link
                to={alertasRoute}
                onClick={close}
                className="inline-flex items-center gap-0.5 text-[11px] text-primary hover:underline"
              >
                Ver todas <ChevronRight className="h-3 w-3" />
              </Link>
            }
          />
          {alertas.length === 0 ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Sin alertas activas.</p>
          ) : (
            <div className="divide-y divide-border/60">
              {topAlertas.map((a: AlertaRow) => (
                <ItemRow
                  key={`ale-${a.id}`}
                  to={alertasRoute}
                  onNavigate={close}
                  tone={a.severidad === "critica" || a.severidad === "alta" ? "danger" : "default"}
                  icon={<AlertTriangle className="h-4 w-4" />}
                  title={a.titulo}
                  subtitle={TIPO_LABEL[a.tipo] ?? a.tipo}
                />
              ))}
            </div>
          )}

          <div className="border-t" />

          {/* ── Sección Reportes (motor REC-01) ─────────────────────────────── */}
          <SectionHeader
            icon={<FileText className="h-3.5 w-3.5" />}
            title="Reportes"
            count={reportes.countAccionable}
          />
          {reportes.isLoading ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Cargando…</p>
          ) : !hayReportes ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">
              Sin novedades de reportes.
            </p>
          ) : (
            <div className="divide-y divide-border/60">
              {reportes.revision.length > 0 && (
                <p className="px-4 pt-2 pb-1 text-[11px] font-medium text-foreground">
                  Tienes {reportes.revision.length} reporte
                  {reportes.revision.length === 1 ? "" : "s"} por revisar
                </p>
              )}
              {reportes.revision.map((n) => (
                <ItemRow
                  key={`rev-${n.key}`}
                  to={n.to}
                  onNavigate={close}
                  icon={<ShieldCheck className="h-4 w-4" />}
                  title={n.entidad}
                  subtitle={`${n.tipoLabel} · ${n.periodoLabel}`}
                />
              ))}
              {reportes.observados.map((n) => (
                <ItemRow
                  key={`obs-${n.key}`}
                  to={n.to}
                  onNavigate={close}
                  tone="danger"
                  icon={<MessageSquareWarning className="h-4 w-4" />}
                  title={`${n.tipoLabel} · ${n.periodoLabel}`}
                  subtitle={`Observado por ${n.rolObservador}${n.seccion ? ` (${n.seccion})` : ""} . Corrige y reenvía.`}
                />
              ))}
              {reportes.aprobados.map((n) => (
                <ItemRow
                  key={`apr-${n.key}`}
                  to={n.to}
                  onNavigate={close}
                  tone="success"
                  icon={<CheckCircle2 className="h-4 w-4" />}
                  title={`${n.tipoLabel} · ${n.periodoLabel}`}
                  subtitle="Aprobado"
                />
              ))}
            </div>
          )}

          <div className="border-t" />

          {/* ── Sección Productos (plazos del tablero de productos) ──────────── */}
          <SectionHeader
            icon={<KanbanSquare className="h-3.5 w-3.5" />}
            title="Productos"
            count={productos.count}
          />
          {productos.isLoading ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Cargando…</p>
          ) : productos.items.length === 0 ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Sin avisos de productos.</p>
          ) : (
            <div className="divide-y divide-border/60">
              {productos.items.map((n) => (
                <ItemRow
                  key={`prod-${n.key}`}
                  to={n.to}
                  onNavigate={close}
                  tone={n.vencido ? "danger" : n.advertencia ? "warning" : "default"}
                  icon={<KanbanSquare className="h-4 w-4" />}
                  title={n.titulo}
                  subtitle={n.subtitulo}
                />
              ))}
            </div>
          )}

          <div className="border-t" />

          {/* ── Sección TDR (flujo de TDR del Mecanismo B) ───────────────────── */}
          <SectionHeader
            icon={<FileSignature className="h-3.5 w-3.5" />}
            title="TDR"
            count={tdr.count}
          />
          {tdr.isLoading ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Cargando…</p>
          ) : tdr.items.length === 0 ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Sin avisos de TDR.</p>
          ) : (
            <div className="divide-y divide-border/60">
              {tdr.items.map((n) => (
                <ItemRow
                  key={`tdr-${n.key}`}
                  to={n.to}
                  onNavigate={close}
                  tone={n.tono}
                  icon={<FileSignature className="h-4 w-4" />}
                  title={n.titulo}
                  subtitle={n.subtitulo ?? undefined}
                />
              ))}
            </div>
          )}

          <div className="border-t" />

          {/* ── Sección Contratos (v_avisos_contrato) ────────────────────────── */}
          {/* Informativa: se lista, no suma al contador del bell. */}
          <SectionHeader
            icon={<Handshake className="h-3.5 w-3.5" />}
            title="Contratos"
            count={contratos.count}
          />
          {contratos.isLoading ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Cargando…</p>
          ) : contratos.items.length === 0 ? (
            <p className="px-4 py-2.5 text-xs text-muted-foreground">Sin avisos de contratos.</p>
          ) : (
            <div className="divide-y divide-border/60">
              {contratos.items.map((n) => (
                <ItemRow
                  key={`con-${n.key}`}
                  to={n.to}
                  onNavigate={close}
                  icon={<Handshake className="h-4 w-4" />}
                  title={n.titulo}
                />
              ))}
            </div>
          )}

        </div>

        <div className="border-t px-4 py-1.5 text-[10px] text-muted-foreground">
          Los avisos de aprobación se muestran por {VENTANA_APROBADO_DIAS} días.
        </div>
      </PopoverContent>
    </Popover>
  );
}

function CountBadge({ label }: { label: string }) {
  return (
    <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-background">
      {label}
    </span>
  );
}
