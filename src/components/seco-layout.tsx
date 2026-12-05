import { Outlet, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { LogOut, Menu, LayoutGrid, Wallet, Lock, Landmark, Sprout } from "lucide-react";
import { useState } from "react";
import { useT } from "@/i18n/seco";

/**
 * Layout de la Vista SECO (perfil usuario_seco). Solo lectura: sin sidebar de
 * edición ni acceso a pantallas de otros roles. Reusa el lenguaje visual de la
 * vista de Dirección (sidebar navy + tarjetas/semáforo dg-*), embebido aquí para
 * ser autocontenido (Dirección y SECO nunca se montan a la vez).
 *
 * FE-1 construye ① Resumen + ② Mecanismo A + ③ Mecanismo B + ④ Consolidación
 * financiera en una sola pantalla (/dashboard/seco). La navegación son anclas
 * dentro de esa página; las demás secciones del reporte semestral llegan en lotes
 * siguientes. El avance físico NO es sección propia: vive como disco por entidad
 * dentro de ②③ (S1 absorbió la vieja sección ⑤ #avance-fisico).
 */

const NAVY = "#0f1f3d";
const NAVY_HOVER = "#172b52";
const ACCENT = "#1d9e75";

// Constante de módulo: guarda la CLAVE, nunca el texto. `t()` se llama recién en
// el punto de render (dentro de SecoLayout), jamás a nivel de módulo. El `as const`
// estrecha `clave` a literales, así un typo lo rechaza `t()` en compilación.
const NAV = [
  { href: "#resumen", clave: "layout.nav.resumen", icon: LayoutGrid },
  { href: "#mecanismo-a", clave: "layout.nav.mecA", icon: Landmark },
  { href: "#mecanismo-b", clave: "layout.nav.mecB", icon: Sprout },
  { href: "#consolidacion", clave: "layout.nav.consolidacion", icon: Wallet },
] as const;

export function SecoLayout() {
  const t = useT();
  const { usuario, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const initials = (usuario?.nombre ?? "SECO")
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/login" });
  };

  const sidebarInner = (
    <>
      <div className="seco-brand">
        <div className="lbl">{t("layout.marca.vista")}</div>
        <div className="nm">Monitoreo demo</div>
        <div className="fs">{t("layout.marca.fase")}</div>
      </div>
      <div className="seco-profile">
        <div className="seco-pill">
          <div className="seco-avatar">{initials}</div>
          <div>
            <div className="seco-nm">{usuario?.nombre ?? t("layout.perfil.nombreFallback")}</div>
            <div className="seco-rl">
              <Lock className="inline h-2.5 w-2.5 mr-1 -mt-0.5" />
              {t("layout.perfil.soloLectura")}
            </div>
          </div>
        </div>
      </div>

      <div className="seco-nav-section">
        <div className="seco-nav-label">{t("layout.nav.seccion")}</div>
        {NAV.map((l) => {
          const Icon = l.icon;
          return (
            <a
              key={l.href}
              href={l.href}
              className="seco-nav-item"
              onClick={() => setMobileOpen(false)}
            >
              <Icon className="h-[18px] w-[18px] opacity-80 shrink-0" />
              <span className="flex-1 truncate">{t(l.clave)}</span>
            </a>
          );
        })}
      </div>

      <div className="seco-footer">
        <div className="seco-cycle">
          <div className="lbl">{t("layout.pie.moneda")}</div>
          <div className="val">{t("layout.pie.monedaValor")}</div>
          <div className="st">{t("layout.pie.monedaNota")}</div>
        </div>
      </div>
    </>
  );

  return (
    <div className="seco-shell">
      <style>{`
        .seco-shell { display:flex; min-height:100vh; background:#f5f5f2; font-family:'DM Sans', system-ui, sans-serif; color:#1a1a18; font-size:14px; }
        .seco-shell .mono { font-family:'DM Mono', ui-monospace, monospace; }
        .seco-sidebar { width:228px; background:${NAVY}; display:flex; flex-direction:column; position:fixed; top:0; left:0; height:100vh; overflow-y:auto; z-index:100; }
        .seco-sidebar-mobile { width:240px; height:100%; background:${NAVY}; display:flex; flex-direction:column; overflow-y:auto; }
        .seco-brand { padding:22px 20px 16px; border-bottom:1px solid rgba(255,255,255,0.08); }
        .seco-brand .lbl { font-size:10px; font-weight:500; letter-spacing:0.08em; color:${ACCENT}; text-transform:uppercase; }
        .seco-brand .nm  { font-size:15px; font-weight:600; color:#fff; line-height:1.3; margin-top:3px; }
        .seco-brand .fs  { font-size:11px; color:rgba(255,255,255,0.4); margin-top:2px; }
        .seco-profile { padding:14px 20px 16px; border-bottom:1px solid rgba(255,255,255,0.08); }
        .seco-pill { display:inline-flex; align-items:center; gap:8px; background:rgba(29,158,117,0.18); border-radius:20px; padding:5px 12px 5px 6px; }
        .seco-avatar { width:28px; height:28px; border-radius:50%; background:${ACCENT}; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:600; color:#fff; }
        .seco-nm { font-size:12px; font-weight:500; color:rgba(255,255,255,0.9); }
        .seco-rl { font-size:10px; color:rgba(29,158,117,0.85); font-weight:500; }
        .seco-nav-section { padding:18px 12px 8px; }
        .seco-nav-label { font-size:10px; font-weight:500; letter-spacing:0.06em; color:rgba(255,255,255,0.3); text-transform:uppercase; padding:0 8px; margin-bottom:4px; }
        .seco-nav-item { display:flex; align-items:center; gap:10px; padding:9px 10px; border-radius:9px; color:rgba(255,255,255,0.6); font-size:13px; font-weight:400; text-decoration:none; transition:background .15s,color .15s; }
        .seco-nav-item:hover { background:${NAVY_HOVER}; color:#fff; }
        .seco-footer { margin-top:auto; padding:12px 16px; border-top:1px solid rgba(255,255,255,0.08); }
        .seco-cycle { background:rgba(255,255,255,0.06); border-radius:9px; padding:10px 12px; }
        .seco-cycle .lbl { font-size:10px; color:rgba(255,255,255,0.35); text-transform:uppercase; letter-spacing:0.06em; }
        .seco-cycle .val { font-size:12px; font-weight:500; color:rgba(255,255,255,0.8); margin-top:3px; }
        .seco-cycle .st  { font-size:10px; color:${ACCENT}; margin-top:2px; }
        .seco-main { margin-left:228px; flex:1; display:flex; flex-direction:column; min-height:100vh; }
        .seco-topbar { background:#fff; border-bottom:1px solid #e0dfd8; padding:0 16px; height:56px; display:flex; align-items:center; justify-content:space-between; position:sticky; top:0; z-index:50; gap:10px; }
        .seco-mobile-btn { display:none; width:40px; height:40px; align-items:center; justify-content:center; border:1px solid #e0dfd8; border-radius:8px; background:#fff; color:#1a1a18; cursor:pointer; }
        @media (max-width: 767px) {
          .seco-sidebar { display:none; }
          .seco-main { margin-left:0; }
          .seco-mobile-btn { display:inline-flex; }
          .seco-topbar { padding:0 12px; }
          .seco-content { padding:16px 14px 32px !important; }
        }
        .seco-bc { display:flex; align-items:center; gap:6px; font-size:13px; color:#5f5e5a; }
        .seco-bc .cur { color:#1a1a18; font-weight:500; }
        .seco-iconbtn { width:32px; height:32px; border-radius:6px; border:1px solid #e0dfd8; background:none; display:inline-flex; align-items:center; justify-content:center; color:#5f5e5a; cursor:pointer; }
        .seco-content { padding:26px 28px 40px; flex:1; }

        /* Lenguaje visual reusado de la vista de Dirección (tarjetas/semáforo). */
        .dg-page-title { font-size:20px; font-weight:600; line-height:1.2; }
        .dg-page-sub { font-size:13px; color:#5f5e5a; margin-top:4px; }
        .dg-panel { background:#fff; border:1px solid #e0dfd8; border-radius:13px; overflow:hidden; }
        .dg-panel-body { padding:14px 18px; }
        .dg-section { margin-bottom:26px; scroll-margin-top:72px; }
        .dg-section-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; gap:12px; flex-wrap:wrap; }
        .dg-section-title { font-size:13px; font-weight:600; }
        .dg-kpi-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin-bottom:22px; }
        .dg-kpi { background:#fff; border:1px solid #e0dfd8; border-radius:13px; padding:16px 18px; position:relative; overflow:hidden; transition:box-shadow .15s,transform .15s; }
        .dg-kpi:hover { box-shadow:0 3px 12px rgba(0,0,0,0.07); transform:translateY(-1px); }
        .dg-kpi-bar { position:absolute; top:0; left:0; right:0; height:3px; background:${ACCENT}; border-radius:13px 13px 0 0; }
        .dg-kpi-bar.blue  { background:#185fa5; }
        .dg-kpi-bar.amber { background:#ba7517; }
        .dg-kpi-bar.red   { background:#a32d2d; }
        .dg-kpi-bar.navy  { background:${NAVY}; }
        .dg-kpi-bar.gray  { background:#888780; }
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
        .dg-fill-gray  { background:#888780; }
        .pill { display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:20px; font-size:11px; font-weight:500; }
        .pill-green { background:#e1f5ee; color:#085041; }
        .pill-amber { background:#faeeda; color:#633806; }
        .pill-red   { background:#fcebeb; color:#501313; }
        .pill-blue  { background:#e6f1fb; color:#0c447c; }
        .pill-gray  { background:#eeedea; color:#5f5e5a; }
        .dg-grid-3 { display:grid; grid-template-columns:repeat(3,1fr); gap:14px; }
        @media (max-width: 900px) { .dg-kpi-grid, .dg-grid-3 { grid-template-columns:1fr; } }
      `}</style>

      <aside className="seco-sidebar">{sidebarInner}</aside>

      <main className="seco-main">
        <div className="seco-topbar">
          <div className="flex items-center gap-2 min-w-0">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button className="seco-mobile-btn" aria-label={t("layout.aria.abrirMenu")}>
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-[240px] border-0">
                <div className="seco-sidebar-mobile">{sidebarInner}</div>
              </SheetContent>
            </Sheet>
            <div className="seco-bc min-w-0 truncate">
              <span className="hidden sm:inline">Monitoreo demo</span>
              <span className="hidden sm:inline" style={{ color: "#a09f9a", fontSize: 11 }}>
                ›
              </span>
              <span className="cur truncate">{t("layout.bc.actual")}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button onClick={handleSignOut} className="seco-iconbtn" title={t("layout.btn.cerrarSesion")}>
              <LogOut className="h-[15px] w-[15px]" />
            </button>
          </div>
        </div>

        <div className="seco-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
