export const PERFIL_DASHBOARD = {
  entidad_implementadora: "/dashboard/entidad",
  coordinador_regional: "/dashboard/coordinador-regional",
  coordinador_cadenas_valor: "/dashboard/coordinador-cadenas",
  asesora_politicas_publicas: "/dashboard/asesora",
  gestor_mecanismo_a: "/dashboard/gestor",
  responsable_mel: "/dashboard/mel",
  responsable_administracion: "/dashboard/administracion",
  direccion_general: "/dashboard/direccion",
  usuario_seco: "/dashboard/seco",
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
  usuario_seco: "/dashboard/seco",
  admin: "/dashboard/administracion/alertas",
} as const satisfies Record<PerfilUsuario, string>;

export const PERFIL_LABEL: Record<PerfilUsuario, string> = {
  entidad_implementadora: "Entidad Implementadora",
  coordinador_regional: "Coordinador Regional",
  coordinador_cadenas_valor: "Coordinador de Cadenas de Valor",
  asesora_politicas_publicas: "Asesora de Políticas Públicas",
  gestor_mecanismo_a: "Coordinador de Mecanismo A",
  responsable_mel: "Responsable MEL",
  responsable_administracion: "Responsable de Administración",
  direccion_general: "Dirección General",
  usuario_seco: "Usuario SECO",
  admin: "Administrador de Plataforma",
};