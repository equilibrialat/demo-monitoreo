import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  useSidebar,
} from "@/components/ui/sidebar";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Home,
  ClipboardList,
  CalendarClock,
  CalendarCheck,
  Wallet,
  FileSignature,
  BarChart3,
  History,
  ArrowLeftRight,
  Banknote,
  AlertCircle,
  FileBarChart,
  Database,
  ShieldCheck,
  ScrollText,
  ShieldAlert,
  LayoutDashboard,
  Network,
  Activity,
  FileText,
  Bell,
  Send,
  AlertTriangle,
  Users,
  Building2,
  Settings,
  UserCog,
  HardDrive,
  Banknote as BanknoteIcon,
  Plus,
  Target,
  ChevronDown,
  GitMerge,
  Gauge,
  MapPin,
  Upload,
  FolderOpen,
  KanbanSquare,
  Download,
  Eye,
} from "lucide-react";
import type { PerfilUsuario } from "@/lib/perfiles";
import { PERFIL_DASHBOARD } from "@/lib/perfiles";
import type { UsuarioRow } from "@/lib/auth-context";
import { useAlertasCount } from "@/components/centro-alertas";
import { BANDEJA_URL, usePasosPendientesCount } from "@/lib/reasignaciones-bandeja";
import {
  FUNCION_POR_PERFIL,
  INFORMES_URL,
  tieneInformes,
  useInformesEsperaCount,
} from "@/lib/informes";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useState } from "react";
import {
  alcanceVerComo,
  baseLectura,
  entidadIdDeRutaLectura,
  PANTALLAS_LECTURA,
  SOLO_ESCRITURA,
  useEntidadLecturaQuery,
  VER_COMO_TITULO,
  VER_COMO_URL,
} from "@/lib/ver-como-entidad";

type NavItem = {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: NavChildNode[];
  /** Ver `alsoActive` en NavChildNode. */
  alsoActive?: string[];
};
type NavChildNode = {
  title: string;
  url: string;
  children?: NavChildNode[];
  /**
   * Rutas que TAMBIÉN encienden este ítem, además de la suya y sus hijas.
   *
   * Es para pantallas que pertenecen al ítem pero no cuelgan de su ruta, porque
   * el router las dejó como hermanas: "contratos-nuevo" es del grupo de
   * Contratos, pero vive al lado de "contratos", no dentro. Cada entrada se
   * compara igual que la url propia (ella misma y lo que cuelgue de ella).
   */
  alsoActive?: string[];
};

// ── Ruta activa ──────────────────────────────────────────────────────────────
// La coincidencia es POR SEGMENTO, nunca textual: se compara contra `url` o
// contra `url + "/"`. Sin esa barra, "…/contratos" se comería a
// "…/contratos-nuevo", que es otra pantalla y otro ítem del menú.

type NodoNav = { url: string; alsoActive?: string[]; children?: NavChildNode[] };

/** La ruta ES la del nodo o cuelga de ella. */
function rutaCoincide(pathname: string, url: string): boolean {
  return pathname === url || pathname.startsWith(url + "/");
}

/** El nodo se enciende: por su propia ruta o por una de sus `alsoActive`. */
function nodoActivo(pathname: string, nodo: NodoNav): boolean {
  return (
    rutaCoincide(pathname, nodo.url) ||
    (nodo.alsoActive ?? []).some((extra) => rutaCoincide(pathname, extra))
  );
}

/** El nodo o CUALQUIER descendiente suyo está activo, a la profundidad que sea.
 *  Los grupos lo usan para encenderse y abrirse cuando lo que está activo es un
 *  nieto — Contratos, Registrar contrato o Remesas, que cuelgan de
 *  Reportes › Trimestral y antes dejaban a Reportes apagado y cerrado. */
function subarbolActivo(pathname: string, nodo: NodoNav): boolean {
  return (
    nodoActivo(pathname, nodo) ||
    (nodo.children ?? []).some((hijo) => subarbolActivo(pathname, hijo))
  );
}

/** Reabre el grupo cuando la navegación mete la ruta activa dentro de él, sin
 *  pisar lo que el usuario abrió o cerró a mano mientras tanto. Es el ajuste de
 *  estado durante el render que documenta React, no un efecto. */
function useAbiertoSegunRuta(activo: boolean): [boolean, (v: boolean) => void] {
  const [open, setOpen] = useState(activo);
  const [activoPrevio, setActivoPrevio] = useState(activo);
  if (activo !== activoPrevio) {
    setActivoPrevio(activo);
    if (activo) setOpen(true);
  }
  return [open, setOpen];
}

function items(
  perfil: PerfilUsuario,
  mecanismo?: "A" | "B" | null,
  /** ML-01: base de rutas distinta (menú de la entidad en "Ver como entidad"). */
  baseOverride?: string,
): NavItem[] {
  const base = baseOverride ?? PERFIL_DASHBOARD[perfil];
  const sub = (p: string) => `${base}/${p}`;
  // B5-02: sección de indicadores UNIFICADA. Antes eran hasta 3 ítems top-level
  // sueltos (Indicadores de Programa · Tablero de Indicadores · resultado
  // adicionales); ahora cuelgan de un solo colapsable "Indicadores" (mismo
  // precedente de agrupación que REC-23).
  const ipgChildren: NavChildNode[] =
    perfil === "responsable_mel"
      ? [
          // ZOOM-77: en MEL, Indicadores de Programa quedó solo con vista Anual.
          { title: "Anual", url: sub("indicadores-programa/anual") },
          // IND-11: bandeja de revisión / no objeción de contribuciones enviadas.
          { title: "Revisión", url: sub("indicadores-programa/revision") },
          // IND-03: importador de tramas XLSX (solo MEL).
          { title: "Cargar trama", url: sub("indicadores-programa/tramas") },
          { title: "Externos MEL", url: sub("indicadores-programa/externos") },
          { title: "Conectores", url: sub("indicadores-programa/conectores") },
        ]
      : [
          { title: "Trimestral", url: sub("indicadores-programa/trimestral") },
          { title: "Semestral", url: sub("indicadores-programa/semestral") },
          { title: "Anual", url: sub("indicadores-programa/anual") },
        ];
  // B1-03: el hijo "De resultado (adicionales)" solo lo ven los 2 perfiles
  // supervisores, igual que gatea la ruta /dashboard/indicadores/resultado-adicionales.
  // La protección real es RLS (policies supervisor_alta / supervisor_edita).
  const esSupervisorIndicadores =
    perfil === "asesora_politicas_publicas" || perfil === "coordinador_cadenas_valor";
  const indicadoresGroup: NavItem = {
    title: "Indicadores",
    url: "/dashboard/indicadores",
    icon: Gauge,
    children: [
      // IND-01: landing compartida del tablero (ML, tablero de control, proyectos,
      // físico-financiero, capacitación…). REC-24: solo equipo interno.
      { title: "Tablero de Indicadores", url: "/dashboard/indicadores" },
      // Panel de contribución a indicadores de programa por rol.
      { title: "De Programa", url: sub("indicadores-programa"), children: ipgChildren },
      ...(esSupervisorIndicadores
        ? [
            {
              title: "De resultado (adicionales)",
              url: "/dashboard/indicadores/resultado-adicionales",
            },
          ]
        : []),
    ],
  };
  // Tablero de Indicadores como ítem PLANO para los perfiles que no tienen
  // "De Programa" propio (administración, dirección, admin): un único acceso a la
  // landing, sin colapsable. REC-24: no visible para la entidad implementadora.
  const tableroIndicadores: NavItem = {
    title: "Tablero de Indicadores",
    url: "/dashboard/indicadores",
    icon: Gauge,
  };
  // Repositorio de entregables — pantalla compartida read-only (ruta directa,
  // sin dashboard-puente). El gate por rol vive en la propia ruta; la
  // visibilidad de datos la gobierna la RLS de la vista.
  const repositorioEntregables: NavItem = {
    title: "Repositorio de entregables",
    url: "/dashboard/repositorio-entregables",
    icon: FolderOpen,
  };
  switch (perfil) {
    case "entidad_implementadora": {
      const trimestralChildren: NavChildNode[] = [
        { title: "Informe trimestral", url: sub("trimestral") },
        // IMP-01: importador de comprobantes desde Excel, Mec B.
        ...(mecanismo === "B"
          ? [{ title: "Importar comprobantes", url: sub("importar-comprobantes") }]
          : []),
        // IMP-02: importador Mec A, en su propia ruta.
        ...(mecanismo === "A"
          ? [{ title: "Importar comprobantes", url: sub("importar-comprobantes-mec-a") }]
          : []),
        // IMP-03: importador de valorizaciones CNM, una sola ruta para A y B.
        ...(mecanismo === "A" || mecanismo === "B"
          ? [{ title: "Importar contrapartida no monetaria", url: sub("importar-cnm") }]
          : []),
        // FE-A5: Remesas y Bancos viven en "Financiero" y los contratos en
        // "Gestión de contratos" (mismas rutas, cada una en un solo lugar).
      ];
      return [
        { title: "Inicio", url: base, icon: Home },
        {
          title: "Planificación",
          url: sub("planificacion"),
          icon: ClipboardList,
          children: [
            { title: "Planificación", url: sub("planificacion") },
            // Filas 18 y 37: primero crear; debajo el historial (antes
            // "Reasignaciones creadas").
            { title: "Crear reasignación", url: sub("reasignaciones/nueva") },
            { title: "Historial de reasignaciones", url: sub("reasignaciones/historial") },
          ],
        },
        { title: "Avance de ejecución", url: sub("avance"), icon: BarChart3 },
        {
          title: "Reportes",
          url: sub("reportes"),
          icon: FileBarChart,
          children: [
            { title: "Mensual", url: sub("mensual") },
            { title: "Trimestral", url: sub("trimestral"), children: trimestralChildren },
            { title: "Semestral", url: sub("semestral") },
            { title: "Anual", url: sub("anual") },
          ],
        },
        // Filas 159 y 160 (Mec B): "Financiero" se queda con Remesas y Bancos;
        // los contratos salen a su propio grupo, "Gestión de contratos".
        ...(mecanismo === "B"
          ? [
              {
                title: "Financiero",
                url: sub("remesas"),
                icon: Banknote,
                children: [
                  {
                    title: "Remesas",
                    url: sub("remesas"),
                    children: [
                      { title: "Remesas", url: sub("remesas") },
                      { title: "Estado de desembolsos", url: sub("saldo-remesas") },
                    ],
                  },
                  {
                    title: "Bancos",
                    url: sub("bancos/auxiliar"),
                    children: [
                      { title: "Auxiliar de Bancos", url: sub("bancos/auxiliar") },
                      { title: "Conciliación Bancaria", url: sub("bancos/conciliacion") },
                      // IMP-04: importador del auxiliar de bancos desde Excel.
                      { title: "Importar auxiliar de bancos", url: sub("bancos/importar") },
                    ],
                  },
                ],
              },
              {
                title: "Gestión de contratos",
                url: sub("tdr"),
                icon: FileSignature,
                // Orden del cliente (filas 159 y 160).
                children: [
                  { title: "TDR", url: sub("tdr") },
                  { title: "Registrar contratos", url: sub("contratos-nuevo") },
                  // "Contratos" se enciende también en el alta de contrato, que
                  // el router dejó como ruta hermana ("contratos-nuevo").
                  { title: "Contratos", url: sub("contratos"), alsoActive: [sub("contratos-nuevo")] },
                  { title: "Tablero de productos", url: sub("kanban") },
                ],
              },
            ]
          : [
              // Fila 157 (Mec A): el antiguo "Financiero" (que en Mec A solo
              // tenía contratos) pasa a "Gestión de contratos", con las entradas
              // directas. TDR se mantiene al final mientras la fila 158 sigue
              // en consulta, para no cortar el acceso a los TDR en curso.
              {
                title: "Gestión de contratos",
                url: sub("contratos"),
                icon: FileSignature,
                children: [
                  { title: "Contratos", url: sub("contratos"), alsoActive: [sub("contratos-nuevo")] },
                  { title: "Registrar contratos", url: sub("contratos-nuevo") },
                  ...(mecanismo === "A"
                    ? [
                        { title: "Tablero de productos", url: sub("kanban") },
                        { title: "TDR", url: sub("tdr") },
                      ]
                    : []),
                ],
              },
            ]),
        {
          title: "Indicadores de Programa",
          url: sub("indicadores-programa"),
          icon: Target,
          children: [{ title: "Anual", url: sub("indicadores-programa/anual") }],
        },
        // REC-24: el "Tablero de Indicadores" es una vista del equipo interno
        // (monitoreo/MEL y demás roles). La entidad implementadora NO lo ve.
        { title: "Alertas", url: sub("alertas"), icon: AlertTriangle },
      ];
    }
    case "coordinador_regional":
      // REC-23: las tres validaciones periódicas se agrupan en un submenú
      // "Validaciones" (mismas rutas), en vez de tres ítems planos.
      return [
        { title: "Inicio", url: base, icon: Home },
        // INFORMES-1B-06: entrada nueva "Informes" (pantalla 1B compartida). El
        // menú anterior de reportes se queda hasta que se avise a los usuarios.
        { title: "Informes", url: INFORMES_URL, icon: FileBarChart },
        {
          title: "Validaciones",
          url: sub("mensual"),
          icon: CalendarCheck,
          children: [
            { title: "Mensual", url: sub("mensual") },
            { title: "Trimestral", url: sub("trimestral") },
            { title: "Semestral", url: sub("semestral") },
            // Aprobación de TDR: es una validación más del CORE.
            { title: "Aprobación de TDR", url: sub("tdr") },
          ],
        },
        indicadoresGroup,
        repositorioEntregables,
        { title: "Tablero de productos", url: sub("kanban"), icon: KanbanSquare },
        {
          title: "Reasignaciones",
          url: "/dashboard/aprobacion/reasignaciones",
          icon: ArrowLeftRight,
        },
        { title: "Alertas", url: sub("alertas"), icon: AlertTriangle },
        { title: "Historial", url: sub("historial"), icon: History },
      ];
    case "coordinador_cadenas_valor":
      return [
        { title: "Inicio", url: base, icon: Home },
        { title: "Planificaciones", url: sub("planificaciones"), icon: ClipboardList },
        // ZOOM-50: avance de ejecución portado del CORE/entidad (componente compartido).
        { title: "Avance de ejecución", url: sub("avance"), icon: BarChart3 },
        // INFORMES-1B-06: entrada nueva "Informes" (pantalla 1B compartida). El
        // menú anterior de reportes se queda hasta que se avise a los usuarios.
        { title: "Informes", url: INFORMES_URL, icon: FileBarChart },
        {
          // REC-23: los cuatro reportes periódicos se agrupan en "Reportes".
          title: "Reportes",
          url: sub("mensual"),
          icon: FileBarChart,
          children: [
            { title: "Mensual", url: sub("mensual") },
            { title: "Trimestral", url: sub("trimestral") },
            { title: "Semestral", url: sub("semestral") },
            { title: "Anual", url: sub("anual") },
            // Aprobación de TDR: segundo peldaño de la cadena (tramos 2 y 3).
            { title: "Aprobación de TDR", url: sub("tdr") },
          ],
        },
        indicadoresGroup,
        // REC-10: la pantalla de "Autorización de desembolsos" queda fuera del
        // alcance de la reconexión (decisión Luva). Se retira del menú y la ruta
        // queda gateada. La gestión operativa de remesas (REC-08, Administración)
        // se mantiene intacta.
        { title: "Tablero de productos", url: sub("kanban"), icon: KanbanSquare },
        {
          title: "Reasignaciones",
          url: "/dashboard/aprobacion/reasignaciones",
          icon: ArrowLeftRight,
        },
        { title: "Coherencia", url: sub("coherencia"), icon: ShieldAlert },
        repositorioEntregables,
        { title: "Alertas", url: sub("alertas"), icon: AlertTriangle },
        { title: "Historial", url: sub("historial"), icon: History },
      ];
    case "asesora_politicas_publicas":
      return [
        { title: "Inicio", url: base, icon: Home },
        // ASESORA-16NOV fila 67: se retira "Semáforo iniciativas" del menú.
        // ZOOM-61 + fila 68: consulta read-only de las entidades Mec A, ahora "Iniciativas".
        // Se mantiene encendido dentro del detalle de cada iniciativa (/entidad/...).
        { title: "Iniciativas", url: sub("iniciativas"), icon: ClipboardList, alsoActive: [sub("entidad")] },
        // INFORMES-1B-06: entrada nueva "Informes" (pantalla 1B compartida). El
        // menú anterior de reportes se queda hasta que se avise a los usuarios.
        { title: "Informes", url: INFORMES_URL, icon: FileBarChart },
        {
          // REC-23: los cuatro reportes periódicos se agrupan en "Reportes".
          title: "Reportes",
          url: sub("mensual"),
          icon: FileBarChart,
          children: [
            { title: "Mensual", url: sub("mensual") },
            { title: "Trimestral", url: sub("trimestral") },
            { title: "Semestral", url: sub("semestral") },
            { title: "Anual", url: sub("anual") },
          ],
        },
        // Fila 85: "Aprobación de TDR" sale del submenú de Reportes y queda sola.
        { title: "Aprobación de TDR", url: sub("tdr"), icon: FileSignature },
        indicadoresGroup,
        repositorioEntregables,
        { title: "Tablero de productos", url: sub("kanban"), icon: KanbanSquare },
        {
          title: "Reasignaciones",
          url: "/dashboard/aprobacion/reasignaciones",
          icon: ArrowLeftRight,
        },
        { title: "Alertas", url: sub("alertas"), icon: AlertTriangle },
        { title: "Historial", url: sub("historial"), icon: History },
      ];
    case "gestor_mecanismo_a":
      // REC-02b / REC-03: el Gestor Mec A NO revisa el mensual ni el trimestral
      // (el técnico lo aprueba la Asesora y el financiero Administración), así que
      // se retiran "Mensual" y "Trimestral" del menú para no dejar bandejas vacías.
      return [
        { title: "Inicio", url: base, icon: Home },
        { title: "Planificación", url: sub("planificacion"), icon: ClipboardList },
        { title: "Semestral", url: sub("semestral"), icon: CalendarClock },
        { title: "Anual", url: sub("anual"), icon: CalendarCheck },
        // TABLERO-F-02: tablero de productos (opción F), solo Mec A, en lectura.
        { title: "Tablero de productos", url: sub("kanban"), icon: KanbanSquare },
        indicadoresGroup,
        // B1: la gestión de indicadores de resultado adicionales queda solo en
        // asesora_politicas_publicas (Mec A) y coordinador_cadenas_valor (Mec B);
        // el Gestor Mec A se retira (policies supervisor_alta / supervisor_edita).
        {
          title: "Reasignaciones",
          url: "/dashboard/aprobacion/reasignaciones",
          icon: ArrowLeftRight,
        },
        { title: "Alertas", url: sub("alertas"), icon: AlertTriangle },
        { title: "Historial", url: sub("historial"), icon: History },
      ];
    case "responsable_mel":
      return [
        { title: "Inicio", url: base, icon: Home },
        { title: "Planificaciones", url: sub("planificaciones"), icon: ClipboardList },
        // ZOOM-52: el menú del MEL se alinea al de la entidad — le faltaba "Avance de ejecución".
        { title: "Avance de ejecución", url: sub("avance"), icon: BarChart3 },
        // TABLERO-F-02: tablero de productos (opción F), todo el Programa, en lectura.
        { title: "Tablero de productos", url: sub("kanban"), icon: KanbanSquare },
        // INFORMES-1B: entrada única "Informes"; reemplaza entero el grupo
        // "Reportes" (Mensual, Trimestral, Semestral, Anual, Historial de reportes).
        { title: "Informes", url: sub("informes"), icon: FileBarChart },
        // FE-A6: el MEL ve todas las reasignaciones en lectura (feed
        // informativo de la bandeja; no es peldaño de ninguna cadena, así que
        // no ve acciones).
        { title: "Reasignaciones", url: "/dashboard/aprobacion/reasignaciones", icon: ArrowLeftRight },
        indicadoresGroup,
        // REC-23: los dos ítems SECO (monitoreo al donante) quedan juntos,
        // después del Tablero de Indicadores.
        // ZOOM-58: semaforo consolidado SECO (Anexo 9.1)
        { title: "Semáforo SECO", url: sub("semaforo-seco"), icon: AlertCircle },
        { title: "Reportes SECO", url: sub("reportes-donante"), icon: FileBarChart },
        // S4 · sub-carril 2: editor de la narrativa por entidad que la Vista
        // SECO (solo lectura) publica al donante. Va en el mismo bloque SECO.
        { title: "Edición Vista SECO", url: sub("vista-seco"), icon: ScrollText },
        repositorioEntregables,
        { title: "Alertas", url: sub("alertas"), icon: AlertTriangle },
      ];
    case "responsable_administracion":
      // REC-23: sidebar reordenado por flujo de trabajo y agrupado en submenús.
      // No se pierde ningún acceso: los ítems que antes iban planos ahora viven
      // dentro de grupos colapsables (mismas rutas).
      return [
        { title: "Inicio", url: base, icon: Home },
        // REC-06b-B: "Entidades" es el único acceso a bancos. Conciliación y
        // Auxiliar de bancos reusaban el mismo lector (AdministracionEntidadesLista)
        // y ya viven como PESTAÑAS dentro de la entidad (Conciliación / Bancos), así
        // que desde este ítem se llega a todo. Se retiran del sidebar los ítems
        // top-level duplicados "Conciliación bancaria" y "Auxiliar de bancos" (no se
        // pierde acceso; el código de sus rutas queda intacto — limpieza real REC-17).
        { title: "Entidades", url: sub("entidades"), icon: Building2 },
        // INFORMES-1B-06: entrada nueva "Informes" (pantalla 1B compartida). El
        // menú anterior de reportes se queda hasta que se avise a los usuarios.
        { title: "Informes", url: INFORMES_URL, icon: FileBarChart },
        {
          // REC-03 · Hito 2 — Carmen es el peldaño final de la ruta FINANCIERA
          // del trimestral (independiente de la técnica).
          // REC-06b-B: se retira "Revisión Q actual" (maqueta con datos inventados;
          // su ruta queda gateada) y queda el acceso directo a la bandeja real.
          title: "Validación trimestral",
          url: sub("trimestral"),
          icon: ShieldCheck,
        },
        {
          title: "Financiero",
          url: sub("desembolsos"),
          icon: Banknote,
          children: [
            { title: "Desembolsos Mec B", url: sub("desembolsos") },
            // REC-10: "Compromisos vs Gastos" y "Contrapartidas" eran maquetas no
            // funcionales (datos simulados). Se retiran del menú y sus rutas quedan
            // gateadas. Se ocultan en FE, no se borra el código (limpieza real = REC-17).
            { title: "Reasignaciones", url: "/dashboard/aprobacion/reasignaciones" },
          ],
        },
        // REC-09b — la vista vieja "Contrataciones" (sub("contrataciones")) se
        // oculta del menú; queda solo "Contratos vigentes". Ruta/datos intactos,
        // solo se retira el ítem de navegación (ocultar en FE, no borrar).
        // REC-09 — tablero read-only multi-entidad de contratos vigentes (Carmen).
        { title: "Contratos vigentes", url: sub("contratos-vigentes"), icon: FileSignature },
        // TABLERO-F-02: tablero de productos (opción F), todo el Programa, en lectura.
        { title: "Tablero de productos", url: sub("kanban"), icon: KanbanSquare },
        repositorioEntregables,
        tableroIndicadores,
        { title: "Alertas", url: sub("alertas"), icon: AlertTriangle },
        { title: "Historial financiero", url: sub("historial"), icon: ScrollText },
      ];
    case "direccion_general":
      // Nota: DG usa DireccionGeneralLayout (dg-layout.tsx); esta lista no se
      // renderiza, pero se mantiene alineada. El Tablero de Indicadores de DG
      // se agrega en dg-layout.tsx.
      return [
        { title: "Panel de dirección", url: base, icon: LayoutDashboard },
        { title: "Entidades", url: sub("entidades"), icon: Building2 },
        tableroIndicadores,
        { title: "Informes", url: INFORMES_URL, icon: FileBarChart },
        {
          title: "Reasignaciones",
          url: "/dashboard/aprobacion/reasignaciones",
          icon: ArrowLeftRight,
        },
        { title: "Alertas del programa", url: sub("alertas"), icon: Bell },
      ];
    case "admin":
      return [
        { title: "Inicio", url: base, icon: LayoutDashboard },
        { title: "Usuarios", url: sub("usuarios"), icon: Users },
        { title: "Uso de la plataforma", url: sub("uso"), icon: Activity },
        { title: "Encuestas", url: sub("encuestas"), icon: ClipboardList },
        { title: "Descargas de reportes", url: sub("descargas"), icon: Download },
        { title: "Entidades", url: sub("entidades"), icon: Building2 },
        { title: "Carga de planificación", url: sub("carga-planificacion"), icon: Upload },
        { title: "Asignación CORE", url: sub("core-entidades"), icon: MapPin },
        tableroIndicadores,
        repositorioEntregables,
        { title: "Ver como…", url: sub("impersonar"), icon: UserCog },
        { title: "Storage", url: sub("storage"), icon: HardDrive },
        { title: "Auditoría", url: sub("auditoria"), icon: ScrollText },
        { title: "Configuración", url: sub("config"), icon: Settings },
        { title: "Datos demo", url: sub("demo-data"), icon: Database },
      ];
    // usuario_seco usa su propio layout (SecoLayout), nunca AppSidebar; sin ítems.
    case "usuario_seco":
      return [];
  }
}

// ── ML-01 · menú de la entidad en modo lectura ───────────────────────────────
// Es el menú real de la entidad (items("entidad_implementadora", mec)) con la
// base de lectura, dejando solo las pantallas ya disponibles en lectura y nunca
// las que solo sirven para escribir (crear reasignación, registrar contratos,
// importadores). Un grupo queda si le queda algún hijo.
function rutaRelativa(url: string, base: string): string | null {
  if (url === base) return "";
  return url.startsWith(base + "/") ? url.slice(base.length + 1) : null;
}

function podarLectura<T extends { url: string; children?: NavChildNode[]; alsoActive?: string[] }>(
  nodo: T,
  base: string,
): T | null {
  const hijos = (nodo.children ?? [])
    .map((h) => podarLectura(h, base))
    .filter((h): h is NavChildNode => h !== null);
  if (hijos.length > 0) return { ...nodo, children: hijos, alsoActive: undefined };
  const rel = rutaRelativa(nodo.url, base);
  const disponible = rel !== null && PANTALLAS_LECTURA.has(rel) && !SOLO_ESCRITURA.has(rel);
  return disponible ? { ...nodo, children: undefined, alsoActive: undefined } : null;
}

function itemsLectura(mecanismo: "A" | "B", base: string): NavItem[] {
  return items("entidad_implementadora", mecanismo, base)
    .map((i) => podarLectura(i, base))
    .filter((i): i is NavItem => i !== null);
}

const PERFILES_INTERNOS: PerfilUsuario[] = [
  "asesora_politicas_publicas",
  "gestor_mecanismo_a",
  "responsable_mel",
  "responsable_administracion",
  "direccion_general",
  "coordinador_regional",
  "coordinador_cadenas_valor",
  "admin",
];

export function AppSidebar({
  usuario,
  entidadNombre,
  entidadMecanismo,
}: {
  usuario: UsuarioRow;
  entidadNombre?: string | null;
  entidadMecanismo?: "A" | "B" | null;
}) {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  // Raíz del panel de este perfil: la url del ítem "Inicio", que se compara exacto.
  // ML-01: dentro de "Ver como entidad" el menú pasa a ser el de la entidad.
  const alcanceLectura = alcanceVerComo(usuario.perfil);
  const lecturaId = alcanceLectura ? entidadIdDeRutaLectura(pathname) : null;
  const { data: entidadLectura } = useEntidadLecturaQuery(lecturaId);
  const enLectura = !!lecturaId && !!entidadLectura;
  const base = enLectura ? baseLectura(entidadLectura.id) : PERFIL_DASHBOARD[usuario.perfil];
  const itemsRol = enLectura
    ? itemsLectura(entidadLectura.mecanismo, base)
    : lecturaId
      ? []
      : items(usuario.perfil, entidadMecanismo);
  // ML-03: "Ver como entidad" va como segundo ítem, justo después de Inicio.
  const navItems: NavItem[] =
    alcanceLectura && !lecturaId
      ? [
          ...itemsRol.slice(0, 1),
          { title: VER_COMO_TITULO, url: VER_COMO_URL, icon: Eye },
          ...itemsRol.slice(1),
        ]
      : itemsRol;
  const { data: alertasCount = 0 } = useAlertasCount(usuario.perfil);
  // Contador de la bandeja: peldaños de v_paso_pendiente para MI perfil.
  const { data: pasosPendientes = 0 } = usePasosPendientesCount(usuario.perfil);
  // INFORMES-1B: informes que esperan la decisión del usuario (su validación,
  // aprobación o aprobación final).
  const { data: informesEspera = 0 } = useInformesEsperaCount(tieneInformes(usuario.perfil));
  const orgLabel = PERFILES_INTERNOS.includes(usuario.perfil)
    ? "Equipo SeCompetitivo"
    : (entidadNombre ?? "Entidad implementadora");

  return (
    <Sidebar collapsible="icon" className="border-r-0">
      <SidebarHeader className="border-b border-sidebar-border px-3 py-4">
        {!collapsed ? (
          <div className="flex flex-col leading-tight">
            <span className="text-base font-semibold text-sidebar-foreground">SeCompetitivo</span>
            <span className="text-[10px] uppercase tracking-wider text-sidebar-foreground/60">
              {enLectura
                ? `${entidadLectura.nombre} · Mec ${entidadLectura.mecanismo}`
                : "Fase III · HELVETAS / SECO"}
            </span>
          </div>
        ) : (
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground text-sm font-bold">
            SC
          </div>
        )}
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) =>
                item.children && item.children.length > 0 ? (
                  <CollapsibleNavGroup
                    key={item.url}
                    item={item}
                    pathname={pathname}
                    collapsed={collapsed}
                  />
                ) : (
                  (() => {
                    // El ítem RAÍZ (Inicio / Panel de dirección) se compara exacto.
                    // Por prefijo se encendía en todas las pantallas del panel, porque
                    // toda ruta del dashboard cuelga de su url: era él, y no el ítem de
                    // la pantalla abierta, el que quedaba marcado al entrar a Registrar
                    // contrato desde un TDR.
                    const active =
                      item.url === base ? pathname === item.url : nodoActivo(pathname, item);
                    // ML-01: en modo lectura no se muestran contadores de quien mira.
                    const isAlertas = !enLectura && item.url.endsWith("/alertas");
                    const isBandeja = !enLectura && item.url === BANDEJA_URL;
                    const isInformes =
                      !enLectura && (item.url === `${base}/informes` || item.url === INFORMES_URL);
                    return (
                      <SidebarMenuItem key={item.url}>
                        <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                          {/* ZOOM-03: con alertas activas, el globito abre el centro filtrado a las rojas. */}
                          <Link
                            to={item.url}
                            search={isAlertas && alertasCount > 0 ? { sev: "rojas" } : undefined}
                            className="flex items-center gap-2"
                          >
                            <item.icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.title}</span>
                            {isAlertas && alertasCount > 0 && (
                              <Badge
                                variant="destructive"
                                className="ml-auto h-5 px-1.5 text-[10px]"
                                title="Ver las alertas rojas"
                              >
                                {alertasCount}
                              </Badge>
                            )}
                            {isInformes && informesEspera > 0 && (
                              <Badge
                                variant="destructive"
                                className="ml-auto h-5 px-1.5 text-[10px]"
                                title={`Informes que esperan tu ${FUNCION_POR_PERFIL[usuario.perfil] ?? "validación"}`}
                              >
                                {informesEspera}
                              </Badge>
                            )}
                            {isBandeja && pasosPendientes > 0 && (
                              <Badge
                                className="ml-auto h-5 px-1.5 text-[10px]"
                                title="Solicitudes pendientes de tu visto"
                              >
                                {pasosPendientes}
                              </Badge>
                            )}
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })()
                ),
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {!collapsed && (
        <SidebarFooter className="border-t border-sidebar-border px-3 py-3">
          <div className="flex flex-col leading-tight">
            <span className="truncate text-sm font-medium text-sidebar-foreground">
              {usuario.nombre ?? usuario.email}
            </span>
            <span className="truncate text-xs text-sidebar-foreground/60">{orgLabel}</span>
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}

function CollapsibleNavGroup({
  item,
  pathname,
  collapsed,
}: {
  item: NavItem;
  pathname: string;
  collapsed: boolean;
}) {
  const children = item.children ?? [];
  const childActive = children.some((c) => subarbolActivo(pathname, c));
  const [open, setOpen] = useAbiertoSegunRuta(childActive);

  if (collapsed) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton asChild isActive={childActive} tooltip={item.title}>
          <Link to={children[0]?.url ?? item.url} className="flex items-center gap-2">
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.title}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton isActive={childActive} tooltip={item.title}>
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.title}</span>
            <ChevronDown
              className={
                "ml-auto h-4 w-4 shrink-0 transition-transform " + (open ? "rotate-180" : "")
              }
            />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {children.map((c) => {
              return <NavSubNode key={c.url} node={c} pathname={pathname} />;
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function NavSubNode({ node, pathname }: { node: NavChildNode; pathname: string }) {
  const hasChildren = !!node.children && node.children.length > 0;
  const selfActive = nodoActivo(pathname, node);
  // Antes miraba hijos y nietos a mano, así que se quedaba corto a partir del
  // cuarto nivel; `subarbolActivo` recorre lo que haya.
  const descendantActive = hasChildren
    ? node.children!.some((c) => subarbolActivo(pathname, c))
    : false;
  const [open, setOpen] = useAbiertoSegunRuta(selfActive || descendantActive);

  if (!hasChildren) {
    return (
      <SidebarMenuSubItem>
        {/* Nota 9 (prueba 8-nov): los rótulos largos pasan a dos líneas en vez de cortarse. */}
        <SidebarMenuSubButton
          asChild
          isActive={selfActive}
          className="h-auto min-h-7 py-1 [&>span:last-child]:whitespace-normal [&>span:last-child]:overflow-visible"
        >
          <Link to={node.url} title={node.title}>
            <span className="leading-tight">{node.title}</span>
          </Link>
        </SidebarMenuSubButton>
      </SidebarMenuSubItem>
    );
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <SidebarMenuSubItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuSubButton asChild isActive={descendantActive}>
            <button type="button" className="w-full">
              <span className="truncate">{node.title}</span>
              <ChevronDown
                className={
                  "ml-auto h-3.5 w-3.5 shrink-0 transition-transform " + (open ? "rotate-180" : "")
                }
              />
            </button>
          </SidebarMenuSubButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {node.children!.map((c) => (
              <NavSubNode key={c.url} node={c} pathname={pathname} />
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuSubItem>
    </Collapsible>
  );
}
