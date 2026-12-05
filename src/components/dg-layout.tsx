import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { LayoutGrid, Building2, CalendarRange, FileText, CalendarCheck, AlertTriangle, Send, ChevronDown, Calendar, LogOut, Menu, Users, Gauge, FolderOpen, KanbanSquare, FileSignature, ArrowLeftRight, FileBarChart, Eye } from "lucide-react";
import { VER_COMO_TITULO, VER_COMO_URL } from "@/lib/ver-como-entidad";
import { useAlertasCount } from "@/components/centro-alertas";
import { BANDEJA_URL, usePasosPendientesCount } from "@/lib/reasignaciones-bandeja";
import { INFORMES_URL, useInformesEsperaCount } from "@/lib/informes";
import { CampanaHub } from "@/components/campana-hub";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { BackButton } from "@/components/back-button";
import { Fragment, useState } from "react";

const NAVY = "#0f1f3d";
const NAVY_HOVER = "#172b52";
const NAVY_ACTIVE = "#1e3870";
const ACCENT = "#1d9e75";

type NavLink = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: { text: string; color: "red" | "amber" } };

const PROGRAMA: NavLink[] = [
  { to: "/dashboard/direccion",            label: "Panel de dirección",  icon: LayoutGrid },
  { to: "/dashboard/direccion/entidades",  label: "Entidades",           icon: Users },
  { to: "/dashboard/direccion/monitoreo",  label: "Monitoreo trimestral", icon: CalendarRange },
  // IND-01: sección compartida de indicadores del programa (visible para todos los roles).
  { to: "/dashboard/indicadores",          label: "Tablero de Indicadores", icon: Gauge },
  // Tablero de productos (opción F) — solo lectura para Dirección General.
  { to: "/dashboard/direccion/kanban", label: "Tablero de productos", icon: KanbanSquare },
  // Repositorio de entregables — pantalla compartida read-only (ruta directa).
  { to: "/dashboard/repositorio-entregables", label: "Repositorio de entregables", icon: FolderOpen },
];

const DECISIONES: NavLink[] = [
  // Bandeja de reasignaciones compartida por toda la cadena de visado
  // (peldaño accionable + actividad del lote). El contador se agrega en render.
  // Reemplaza a la antigua "No objeción" (retirada: era un subconjunto de esta);
  // el paso final de DG se rotula "Dar no objeción" dentro de la bandeja.
  { to: BANDEJA_URL, label: "Reasignaciones", icon: ArrowLeftRight },
  // Peldaño final de la cadena de TDR del tramo 3.
  { to: "/dashboard/direccion/tdr", label: "Aprobación de TDR", icon: FileSignature },
  // INFORMES-1B-06: pantalla "Informes" 1B (entrada nueva; el contador se
  // agrega en render). "Semestral y anual" se queda por ahora.
  { to: INFORMES_URL, label: "Informes", icon: FileBarChart },
  // FE-D2: peldaño final de las cadenas semestral y anual.
  { to: "/dashboard/direccion/semestral", label: "Semestral y anual", icon: FileSignature },
  { to: "/dashboard/direccion/alertas", label: "Alertas del programa", icon: AlertTriangle },
];

const TITLES: Record<string, string> = {
  "/dashboard/direccion":            "Panel de dirección",
  "/dashboard/direccion/entidades":  "Entidades",
  "/dashboard/direccion/monitoreo":  "Monitoreo trimestral",
  "/dashboard/direccion/kanban": "Tablero de productos",
  [BANDEJA_URL]: "Reasignaciones",
  [INFORMES_URL]: "Informes",
  "/dashboard/direccion/tdr": "Aprobación de TDR",
  "/dashboard/direccion/semestral": "No objeción final · Semestral y anual",
  "/dashboard/direccion/alertas":    "Alertas del programa",
  "/dashboard/indicadores":          "Tablero de Indicadores",
  "/dashboard/repositorio-entregables": "Repositorio de entregables",
  "/dashboard/indicadores/marco-logico": "ML e Indicadores del Programa",
  "/dashboard/indicadores/proyectos": "Resultados de Iniciativas y Proyectos",
  "/dashboard/indicadores/tablero":   "Tablero de Control",
  "/dashboard/indicadores/leyenda":   "Leyenda de reporte",
  "/dashboard/indicadores/reportar":  "Reportar indicadores",
  [VER_COMO_URL]: VER_COMO_TITULO,
};

function NavItem({ link, active }: { link: NavLink; active: boolean }) {
  const Icon = link.icon;
  return (
    <Link
      to={link.to}
      className="dg-nav-item"
      data-active={active ? "true" : "false"}
    >
      <Icon className="h-[18px] w-[18px] opacity-80 shrink-0" />
      <span className="flex-1 truncate">{link.label}</span>
      {link.badge && (
        <span
          className="ml-auto text-[10px] font-semibold rounded-[10px] px-1.5 text-white"
          style={{ background: link.badge.color === "red" ? "#a32d2d" : "#ba7517", minWidth: 18, textAlign: "center" }}
        >
          {link.badge.text}
        </span>
      )}
    </Link>
  );
}

export function DireccionGeneralLayout() {
  const { usuario, signOut } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const enInformes = pathname === INFORMES_URL || pathname.startsWith(`${INFORMES_URL}/`);
  const title = TITLES[pathname] ?? (enInformes ? "Informes" : "Panel de dirección");
  const initials = (usuario?.nombre ?? "DG").split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  // F6: ciclo mostrado = trimestre calendario real; el estado del ciclo de
  // reportes (fechas, "en curso") llega con el calendario del programa (BD-1).
  const now = new Date();
  const cicloLabel = `Q${Math.floor(now.getMonth() / 3) + 1} ${now.getFullYear()}`;
  const { data: alertasCount = 0 } = useAlertasCount("direccion_general");
  const { data: pasosPendientes = 0 } = usePasosPendientesCount("direccion_general");
  const { data: informesEspera = 0 } = useInformesEsperaCount(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  const sidebarInner = (
    <>
      <div className="dg-brand">
        <div className="lbl">Plataforma</div>
        <div className="nm">SeCompetitivo</div>
        <div className="fs">Fase III · HELVETAS / SECO</div>
      </div>
      <div className="dg-profile">
        <div className="dg-pill">
          <div className="dg-avatar">{initials}</div>
          <div>
            <div className="dg-nm">{usuario?.nombre ?? "Dirección General"}</div>
            <div className="dg-rl">Dirección General</div>
          </div>
        </div>
      </div>

      <div className="dg-nav-section">
        <div className="dg-nav-label">Programa</div>
        {PROGRAMA.map((l, i) => (
          <Fragment key={l.to}>
            <div onClick={() => setMobileOpen(false)}>
              <NavItem link={l} active={pathname === l.to} />
            </div>
            {/* ML-03: "Ver como entidad" como segundo ítem, tras el Panel de dirección. */}
            {i === 0 && (
              <div onClick={() => setMobileOpen(false)}>
                <NavItem
                  link={{ to: VER_COMO_URL, label: VER_COMO_TITULO, icon: Eye }}
                  active={pathname === VER_COMO_URL}
                />
              </div>
            )}
          </Fragment>
        ))}
      </div>

      <div className="dg-nav-section">
        <div className="dg-nav-label">Decisiones</div>
        {DECISIONES.map((l) => {
          const link = l.to.endsWith("/alertas") && alertasCount > 0
            ? { ...l, badge: { text: String(alertasCount), color: "red" as const } }
            : l.to === BANDEJA_URL && pasosPendientes > 0
              ? { ...l, badge: { text: String(pasosPendientes), color: "amber" as const } }
              : l.to === INFORMES_URL && informesEspera > 0
                ? { ...l, badge: { text: String(informesEspera), color: "red" as const } }
                : l;
          return (
            <div key={l.to} onClick={() => setMobileOpen(false)}>
              <NavItem link={link} active={l.to === INFORMES_URL ? enInformes : pathname === l.to} />
            </div>
          );
        })}
      </div>

      <div className="dg-footer">
        <div className="dg-cycle">
          <div className="lbl">Trimestre en curso</div>
          <div className="val">{cicloLabel}</div>
          <div className="st" style={{ color: "rgba(255,255,255,0.45)" }}>Calendario de reportes por configurar</div>
        </div>
      </div>
    </>
  );

  return (
    <div className="dg-shell">
      <style>{`
        .dg-shell { display:flex; min-height:100vh; background:#f5f5f2; font-family:'DM Sans', system-ui, sans-serif; color:#1a1a18; font-size:14px; }
        .dg-shell .mono { font-family:'DM Mono', ui-monospace, monospace; }
        .dg-sidebar { width:228px; background:${NAVY}; display:flex; flex-direction:column; position:fixed; top:0; left:0; height:100vh; overflow-y:auto; z-index:100; }
        .dg-sidebar-mobile { width:240px; height:100%; background:${NAVY}; display:flex; flex-direction:column; overflow-y:auto; }
        .dg-brand { padding:22px 20px 16px; border-bottom:1px solid rgba(255,255,255,0.08); }
        .dg-brand .lbl { font-size:10px; font-weight:500; letter-spacing:0.08em; color:rgba(255,255,255,0.4); text-transform:uppercase; }
        .dg-brand .nm  { font-size:15px; font-weight:600; color:#fff; line-height:1.3; margin-top:3px; }
        .dg-brand .fs  { font-size:11px; color:rgba(255,255,255,0.4); margin-top:2px; }
        .dg-profile { padding:14px 20px 16px; border-bottom:1px solid rgba(255,255,255,0.08); }
        .dg-pill { display:inline-flex; align-items:center; gap:8px; background:rgba(29,158,117,0.18); border-radius:20px; padding:5px 10px 5px 6px; }
        .dg-avatar { width:28px; height:28px; border-radius:50%; background:${ACCENT}; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:600; color:#fff; }
        .dg-nm { font-size:12px; font-weight:500; color:rgba(255,255,255,0.9); }
        .dg-rl { font-size:10px; color:rgba(29,158,117,0.85); font-weight:500; }
        .dg-nav-section { padding:18px 12px 8px; }
        .dg-nav-label { font-size:10px; font-weight:500; letter-spacing:0.06em; color:rgba(255,255,255,0.3); text-transform:uppercase; padding:0 8px; margin-bottom:4px; }
        .dg-nav-item { display:flex; align-items:center; gap:10px; padding:9px 10px; border-radius:9px; color:rgba(255,255,255,0.55); font-size:13px; font-weight:400; text-decoration:none; position:relative; transition:background .15s,color .15s; }
        .dg-nav-item:hover { background:${NAVY_HOVER}; color:rgba(255,255,255,0.85); }
        .dg-nav-item[data-active="true"] { background:${NAVY_ACTIVE}; color:#fff; font-weight:500; }
        .dg-nav-item[data-active="true"]::before { content:''; position:absolute; left:0; top:6px; bottom:6px; width:3px; background:${ACCENT}; border-radius:0 2px 2px 0; }
        .dg-footer { margin-top:auto; padding:12px 16px; border-top:1px solid rgba(255,255,255,0.08); }
        .dg-cycle { background:rgba(255,255,255,0.06); border-radius:9px; padding:10px 12px; }
        .dg-cycle .lbl { font-size:10px; color:rgba(255,255,255,0.35); text-transform:uppercase; letter-spacing:0.06em; }
        .dg-cycle .val { font-size:12px; font-weight:500; color:rgba(255,255,255,0.8); margin-top:3px; }
        .dg-cycle .st  { font-size:10px; color:${ACCENT}; margin-top:2px; display:flex; align-items:center; gap:6px; }
        .dg-dot-pulse { width:6px; height:6px; border-radius:50%; background:${ACCENT}; animation:dgpulse 2s infinite; }
        @keyframes dgpulse { 0%,100%{opacity:1} 50%{opacity:.4} }
        .dg-main { margin-left:228px; flex:1; display:flex; flex-direction:column; min-height:100vh; }
        .dg-topbar { background:#fff; border-bottom:1px solid #e0dfd8; padding:0 16px; height:56px; display:flex; align-items:center; justify-content:space-between; position:sticky; top:0; z-index:50; gap:10px; }
        .dg-mobile-btn { display:none; width:40px; height:40px; align-items:center; justify-content:center; border:1px solid #e0dfd8; border-radius:8px; background:#fff; color:#1a1a18; cursor:pointer; }
        @media (max-width: 767px) {
          .dg-sidebar { display:none; }
          .dg-main { margin-left:0; }
          .dg-mobile-btn { display:inline-flex; }
          .dg-topbar { padding:0 12px; }
          .dg-content { padding:16px 14px 32px !important; }
          .dg-kpi-grid { grid-template-columns:1fr !important; }
          .dg-grid-2 { grid-template-columns:1fr !important; }
        }
        .dg-bc { display:flex; align-items:center; gap:6px; font-size:13px; color:#5f5e5a; }
        .dg-bc .cur { color:#1a1a18; font-weight:500; }
        .dg-period { display:flex; align-items:center; gap:6px; background:#f5f5f2; border:1px solid #e0dfd8; border-radius:9px; padding:5px 10px; font-size:12px; font-weight:500; cursor:pointer; }
        .dg-iconbtn { width:32px; height:32px; border-radius:6px; border:1px solid #e0dfd8; background:none; display:inline-flex; align-items:center; justify-content:center; color:#5f5e5a; position:relative; cursor:pointer; }
        .dg-notif-dot { position:absolute; top:5px; right:5px; width:7px; height:7px; background:#a32d2d; border-radius:50%; border:1.5px solid #fff; }
        .dg-content { padding:26px 28px 40px; flex:1; }
        .dg-page-title { font-size:20px; font-weight:600; line-height:1.2; }
        .dg-page-sub { font-size:13px; color:#5f5e5a; margin-top:4px; }
        .dg-panel { background:#fff; border:1px solid #e0dfd8; border-radius:13px; overflow:hidden; }
        .dg-panel-head { padding:14px 18px; border-bottom:1px solid #e0dfd8; display:flex; align-items:center; justify-content:space-between; }
        .dg-panel-body { padding:14px 18px; }
        .dg-section { margin-bottom:26px; }
        .dg-section-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; }
        .dg-section-title { font-size:13px; font-weight:600; }
        .dg-section-link { font-size:11px; color:#185fa5; font-weight:500; cursor:pointer; }
        .dg-kpi-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin-bottom:22px; }
        .dg-kpi-grid-3 { grid-template-columns:repeat(3,1fr); }
        .dg-kpi { background:#fff; border:1px solid #e0dfd8; border-radius:13px; padding:16px 18px; position:relative; overflow:hidden; transition:box-shadow .15s,transform .15s; }
        .dg-kpi:hover { box-shadow:0 3px 12px rgba(0,0,0,0.07); transform:translateY(-1px); }
        .dg-kpi-bar { position:absolute; top:0; left:0; right:0; height:3px; background:${ACCENT}; border-radius:13px 13px 0 0; }
        .dg-kpi-bar.blue  { background:#185fa5; }
        .dg-kpi-bar.amber { background:#ba7517; }
        .dg-kpi-bar.red   { background:#a32d2d; }
        .dg-kpi-bar.navy  { background:${NAVY}; }
        .dg-kpi-label { font-size:11px; font-weight:500; color:#a09f9a; text-transform:uppercase; letter-spacing:0.05em; margin-bottom:8px; }
        .dg-kpi-value { font-size:26px; font-weight:600; line-height:1.1; }
        .dg-kpi-value.mono { font-family:'DM Mono', ui-monospace, monospace; font-size:22px; }
        .dg-kpi-meta { font-size:11px; color:#5f5e5a; margin-top:6px; display:flex; align-items:center; gap:6px; }
        .dg-progress { height:6px; background:#e0dfd8; border-radius:3px; overflow:hidden; }
        .dg-progress > div { height:100%; border-radius:3px; transition:width .3s; }
        .dg-fill-green { background:${ACCENT}; }
        .dg-fill-amber { background:#ba7517; }
        .dg-fill-red   { background:#a32d2d; }
        .dg-fill-blue  { background:#185fa5; }
        .pill { display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:20px; font-size:11px; font-weight:500; }
        .pill-green { background:#e1f5ee; color:#085041; }
        .pill-amber { background:#faeeda; color:#633806; }
        .pill-red   { background:#fcebeb; color:#501313; }
        .pill-blue  { background:#e6f1fb; color:#0c447c; }
        .pill-gray  { background:#eeedea; color:#5f5e5a; }
        .pill-navy  { background:#e8ecf4; color:${NAVY}; }
        .dot { width:9px; height:9px; border-radius:50%; flex-shrink:0; display:inline-block; }
        .dot-green { background:${ACCENT}; }
        .dot-amber { background:#ba7517; }
        .dot-red   { background:#a32d2d; }
        .dot-blue  { background:#185fa5; }
        .dot-gray  { background:#888780; }
        .dg-grid-2 { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        .dg-tbl { width:100%; border-collapse:collapse; }
        .dg-tbl th { text-align:left; font-size:10px; font-weight:600; color:#a09f9a; text-transform:uppercase; letter-spacing:0.06em; padding:9px 14px; background:#f5f5f2; border-bottom:1px solid #e0dfd8; }
        .dg-tbl td { padding:11px 14px; font-size:12px; border-bottom:1px solid #f0efe8; vertical-align:middle; }
        .dg-tbl tr:last-child td { border-bottom:none; }
        .dg-tbl tr:hover td { background:#faf9f6; }
        .dg-btn { display:inline-flex; align-items:center; gap:6px; padding:7px 14px; border-radius:9px; font-size:12px; font-weight:500; cursor:pointer; border:none; font-family:inherit; transition:filter .15s; }
        .dg-btn:hover { filter:brightness(0.93); }
        .dg-btn-primary { background:${NAVY}; color:#fff; }
        .dg-btn-outline { background:#fff; color:#1a1a18; border:1px solid #e0dfd8; }
        .dg-btn-accent  { background:${ACCENT}; color:#fff; }
        .dg-btn-sm { padding:5px 10px; font-size:11px; }
        .dg-seg { display:inline-flex; background:#f5f5f2; border:1px solid #e0dfd8; border-radius:9px; padding:3px; gap:2px; }
        .dg-seg button { padding:5px 12px; border-radius:6px; font-size:12px; color:#5f5e5a; cursor:pointer; border:none; background:none; font-family:inherit; transition:all .15s; }
        .dg-seg button.active { background:#fff; color:#1a1a18; font-weight:500; box-shadow:0 1px 3px rgba(0,0,0,0.08); }
        .dg-timeline { position:relative; padding-left:22px; }
        .dg-timeline::before { content:''; position:absolute; left:7px; top:8px; bottom:8px; width:1px; background:#e0dfd8; }
        .dg-tl-item { position:relative; margin-bottom:16px; }
        .dg-tl-dot { position:absolute; left:-22px; top:3px; width:9px; height:9px; border-radius:50%; border:2px solid #fff; }
        .dg-tl-label { font-size:11px; font-weight:600; }
        .dg-tl-date { font-size:10px; color:#a09f9a; }
        .dg-tl-desc { font-size:11px; color:#5f5e5a; margin-top:3px; line-height:1.5; }
        .dg-alert-item { display:flex; align-items:flex-start; gap:12px; padding:12px 16px; border-bottom:1px solid #f0efe8; }
        .dg-alert-item:last-child { border-bottom:none; }
        .dg-alert-icon { width:30px; height:30px; border-radius:8px; display:flex; align-items:center; justify-content:center; flex-shrink:0; margin-top:1px; }
        .dg-report-module { background:#fff; border:1px solid #e0dfd8; border-radius:13px; padding:18px; margin-bottom:14px; display:flex; align-items:flex-start; justify-content:space-between; gap:14px; }
      `}</style>

      <aside className="dg-sidebar">{sidebarInner}</aside>

      <main className="dg-main">
        <div className="dg-topbar">
          <div className="flex items-center gap-2 min-w-0">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button className="dg-mobile-btn" aria-label="Abrir menú">
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-[240px] border-0">
                <div className="dg-sidebar-mobile">{sidebarInner}</div>
              </SheetContent>
            </Sheet>
            <BackButton />
            <div className="dg-bc min-w-0 truncate">
              <span className="hidden sm:inline">SeCompetitivo</span>
              <span className="hidden sm:inline" style={{ color: "#a09f9a", fontSize: 11 }}>›</span>
              <span className="cur truncate">{title}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {/* F6: fuera el chip de período muerto ("Q1 2026 — T1" fijo con chevron
                que no abría nada). El selector de período REAL vive en las vistas
                que pueden filtrar (p. ej. monitoreo); un selector global honesto
                llega con BD-1/BD-2. */}
            <CampanaHub variant="dg" />
            <button onClick={handleSignOut} className="dg-iconbtn" title="Cerrar sesión">
              <LogOut className="h-[15px] w-[15px]" />
            </button>
          </div>
        </div>

        <div className="dg-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}