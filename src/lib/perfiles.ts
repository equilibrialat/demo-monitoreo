export const PERFIL_DASHBOARD = {
  entidad_implementadora: "/dashboard/entidad",
  coordinador_regional: "/dashboard/coordinador-regional",
  coordinador_cadenas_valor: "/dashboard/coordinador-cadenas",
  asesora_politicas_publicas: "/dashboard/asesora",
  gestor_mecanismo_a: "/dashboard/gestor",
  responsable_mel: "/dashboard/mel",
  responsable_administracion: "/dashboard/administracion",
  direccion_general: "/dashboard/direccion",
  usuario_seco: "/dashboard/donante",
  admin: "/dashboard/admin",
} as const;

export type PerfilUsuario = keyof typeof PERFIL_DASHBOARD;

// Ruta de la pantalla de alertas por perfil. No se deriva de PERFIL_DASHBOARD
// porque `admin` mapea a "/dashboard/admin" pero no tiene pantalla de alertas
// propia: su centro de alertas vive en la ruta de administración
// (dashboard.administracion.alertas). El resto coincide con su dashboard base.
export const PERFIL_ALERTAS_ROUTE = {
  entidad_implementadora: "/dashboard/entidad/alertas",
  coordinador_regional: "/dashboard/coordinador-regional/alertas",
  coordinador_cadenas_valor: "/dashboard/coordinador-cadenas/alertas",
  asesora_politicas_publicas: "/dashboard/asesora/alertas",
  gestor_mecanismo_a: "/dashboard/gestor/alertas",
  responsable_mel: "/dashboard/mel/alertas",
  responsable_administracion: "/dashboard/administracion/alertas",
  direccion_general: "/dashboard/direccion/alertas",
  // usuario_seco es solo lectura y no tiene centro de alertas propio; apunta a
  // su panel para satisfacer el Record exhaustivo sin abrir una pantalla ajena.
  usuario_seco: "/dashboard/donante",
  admin: "/dashboard/administracion/alertas",
} as const satisfies Record<PerfilUsuario, string>;

// DEMO: la demo muestra solo cuatro perfiles (Socio implementador, Monitoreo,
// Administración y Donante). Los perfiles retirados se rotulan "Monitoreo"
// porque su trabajo lo absorbió ese perfil (y así se lee el historial).
export const PERFIL_LABEL: Record<PerfilUsuario, string> = {
  entidad_implementadora: "Socio implementador",
  coordinador_regional: "Monitoreo",
  coordinador_cadenas_valor: "Monitoreo",
  asesora_politicas_publicas: "Monitoreo",
  gestor_mecanismo_a: "Monitoreo",
  responsable_mel: "Monitoreo",
  responsable_administracion: "Administración",
  direccion_general: "Monitoreo",
  usuario_seco: "Donante",
  admin: "Administrador de plataforma",
};

/** DEMO: perfiles retirados. Sus pantallas redirigen al inicio de quien entra. */
export const PERFILES_RETIRADOS: PerfilUsuario[] = [
  "coordinador_regional",
  "coordinador_cadenas_valor",
  "asesora_politicas_publicas",
  "gestor_mecanismo_a",
  "direccion_general",
];

/** DEMO: prefijos de ruta de los perfiles retirados. */
export const RUTAS_RETIRADAS = [
  "/dashboard/coordinador-regional",
  "/dashboard/coordinador-cadenas",
  "/dashboard/asesora",
  "/dashboard/gestor",
  "/dashboard/direccion",
];