-- demo-monitoreo · estructura SIN DATOS · parte 01_tipos_y_tablas
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

CREATE TYPE public.accion_noobjecion AS ENUM ('enviado', 'visado', 'observado', 'aprobado');

CREATE TYPE public.categoria_conciliacion AS ENUM ('deposito_transito', 'pago_pendiente_mes', 'pago_anterior', 'por_regularizar');

CREATE TYPE public.clase_contrato AS ENUM ('contrato', 'acuerdo_servicios', 'orden_servicio');

CREATE TYPE public.clasificacion_comprobante AS ENUM ('contrato', 'acuerdo_servicios', 'reembolso', 'declaracion_jurada', 'gasto_interbancario', 'gasto_directo');

CREATE TYPE public.encuesta_estado AS ENUM ('borrador', 'publicada', 'cerrada');

CREATE TYPE public.encuesta_tipo_pregunta AS ENUM ('opcion_unica', 'texto');

CREATE TYPE public.estado_conciliacion AS ENUM ('pendiente', 'conciliado');

CREATE TYPE public.estado_convenio AS ENUM ('activo', 'cerrado', 'en_aprobacion');

CREATE TYPE public.estado_desembolso AS ENUM ('pendiente', 'enviada', 'aprobada', 'rechazada');

CREATE TYPE public.estado_paso_noobjecion AS ENUM ('pendiente', 'visado', 'observado');

CREATE TYPE public.estado_paso_reasignacion AS ENUM ('pendiente', 'visado', 'observado');

CREATE TYPE public.estado_paso_tdr AS ENUM ('pendiente', 'visado', 'observado');

CREATE TYPE public.estado_reasignacion AS ENUM ('borrador', 'enviada', 'aprobada', 'observada', 'rechazada', 'anulada');

CREATE TYPE public.estado_reporte AS ENUM ('no_iniciado', 'en_progreso', 'enviado', 'en_revision', 'observado', 'aprobado');

CREATE TYPE public.estado_reporte_avance AS ENUM ('no_iniciado', 'en_progreso', 'enviado', 'en_revision', 'observado', 'aprobado');

CREATE TYPE public.estado_tdr AS ENUM ('borrador', 'en_aprobacion', 'observado', 'aprobado');

CREATE TYPE public.fuente_tipo AS ENUM ('SECO', 'CM', 'CNM');

CREATE TYPE public.mecanismo_tipo AS ENUM ('A', 'B');

CREATE TYPE public.moneda_comprobante AS ENUM ('PEN', 'USD');

CREATE TYPE public.nivel_indicador AS ENUM ('impacto', 'final', 'intermedio', 'producto');

CREATE TYPE public.nivel_reasignacion AS ENUM ('entre_resultados', 'entre_productos', 'recomposicion_interna');

CREATE TYPE public.perfil_usuario AS ENUM ('entidad_implementadora', 'coordinador_regional', 'coordinador_cadenas_valor', 'asesora_politicas_publicas', 'gestor_mecanismo_a', 'responsable_mel', 'responsable_administracion', 'direccion_general', 'admin', 'usuario_seco');

CREATE TYPE public.procedimiento_reasignacion AS ENUM ('monitoreo', 'aprobacion_fn', 'no_objecion_seco');

CREATE TYPE public.seccion_reporte AS ENUM ('tecnica', 'financiera', 'conciliacion');

CREATE TYPE public.tipo_gasto_categoria AS ENUM ('remuneracion_equipo', 'servicios_consultoria', 'servicios_terceros', 'gastos_gestion', 'bienes_consumo', 'equipos', 'honorarios', 'viajes_viaticos', 'materiales');

CREATE TYPE public.tipo_mov_banco AS ENUM ('ingreso', 'egreso');

CREATE TYPE public.tipo_periodo_indicador AS ENUM ('trimestral', 'semestral', 'anual');

CREATE TYPE public.tipo_reporte_noobjecion AS ENUM ('mensual', 'trimestral', 'trimestral_financiero', 'semestral', 'anual');

CREATE SEQUENCE IF NOT EXISTS public.app_error_logs_codigo_error_seq;

CREATE SEQUENCE IF NOT EXISTS public.bk_p245_markahuamachuco_id_seq;

CREATE SEQUENCE IF NOT EXISTS public.bk_p246_markahuamachuco_id_seq;

CREATE SEQUENCE IF NOT EXISTS public.bk_p274_markahuamachuco_id_seq;

CREATE TABLE public.actividad_meta_adicional (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  n_meta smallint NOT NULL,
  unidad_medida text NOT NULL,
  meta numeric NOT NULL,
  medio_verificacion text,
  fuente text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.actividad_metas_anuales (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  anio smallint NOT NULL,
  meta numeric(14,4) NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.actividades (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  producto_id uuid NOT NULL,
  codigo text NOT NULL,
  descripcion text NOT NULL,
  medio_verificacion text,
  unidad_medida text,
  meta_total numeric(14,4),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  fecha_inicio date,
  fecha_fin date,
  requiere_reporte_tecnico boolean DEFAULT true NOT NULL
);

CREATE TABLE public.alerta_preferencia_usuario (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  tipo text NOT NULL,
  silenciada_hasta timestamp with time zone,
  silencio_motivo text,
  canal text DEFAULT 'in_app'::text NOT NULL,
  anticipacion_dias integer,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.alerta_regla (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  codigo text NOT NULL,
  tipo text NOT NULL,
  scope text NOT NULL,
  entidad_id uuid,
  mecanismo mecanismo_tipo,
  umbral jsonb DEFAULT '{}'::jsonb NOT NULL,
  severidad_escalado jsonb DEFAULT '[]'::jsonb NOT NULL,
  escalado_dias integer,
  activa boolean DEFAULT true NOT NULL,
  descripcion text,
  creada_por uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.alertas (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid,
  tipo text NOT NULL,
  severidad text DEFAULT 'media'::text NOT NULL,
  mecanismo mecanismo_tipo,
  titulo text NOT NULL,
  descripcion text,
  estado text DEFAULT 'activa'::text NOT NULL,
  fecha_generada timestamp with time zone DEFAULT now() NOT NULL,
  fecha_resuelta timestamp with time zone,
  resuelta_por uuid,
  datos_contexto jsonb,
  clave_unica text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  origen text DEFAULT 'sistema'::text NOT NULL,
  destinatario_user_id uuid,
  creada_por uuid,
  fecha_objetivo timestamp with time zone,
  snooze_hasta timestamp with time zone,
  regla_id uuid
);

CREATE TABLE public.app_error_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  codigo_error bigint DEFAULT nextval('app_error_logs_codigo_error_seq'::regclass) NOT NULL,
  usuario_id uuid,
  mensaje text NOT NULL,
  stack_trace text,
  contexto jsonb,
  creado_en timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.app_query_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  usuario_id uuid,
  accion text NOT NULL,
  recurso text NOT NULL,
  detalles jsonb,
  creado_en timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.area_estrategica_catalogo (
  id smallint NOT NULL,
  nombre text NOT NULL
);

CREATE TABLE public.audit_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actor_id uuid NOT NULL,
  actor_email text,
  action text NOT NULL,
  table_name text,
  row_id text,
  before jsonb,
  after jsonb,
  context jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.auxiliar_bancos (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  fuente fuente_tipo DEFAULT 'SECO'::fuente_tipo NOT NULL,
  periodo text NOT NULL,
  fecha date NOT NULL,
  num_operacion text,
  razon_social text,
  concepto text NOT NULL,
  tipo_mov tipo_mov_banco NOT NULL,
  monto_soles numeric(14,2) NOT NULL,
  comprobante_id uuid,
  desembolso_id uuid,
  procesado_bancariamente boolean DEFAULT false NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  orden integer
);

CREATE TABLE public.auxiliar_bancos_apertura (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  fuente fuente_tipo DEFAULT 'SECO'::fuente_tipo NOT NULL,
  periodo text NOT NULL,
  saldo_apertura numeric(14,2) DEFAULT 0 NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.auxiliar_bancos_pendiente (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  fuente fuente_tipo DEFAULT 'SECO'::fuente_tipo NOT NULL,
  tipo text NOT NULL,
  categoria text NOT NULL,
  fecha date NOT NULL,
  num_documento text,
  razon_social text,
  concepto text NOT NULL,
  importe_soles numeric NOT NULL,
  fecha_subsanacion date,
  url_sustento text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.avance_cabecera (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  periodo text NOT NULL,
  resumen_ejecutivo text,
  incidencias text,
  prioridades text,
  autor_id uuid,
  autor_nombre text,
  autor_cargo text,
  estado estado_reporte_avance DEFAULT 'no_iniciado'::estado_reporte_avance NOT NULL,
  nivel_aprobacion smallint DEFAULT 0 NOT NULL,
  enviado_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.avance_cobertura (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actividad_id uuid NOT NULL,
  periodo text NOT NULL,
  tipo_cobertura_id uuid NOT NULL,
  cantidad numeric,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  detalle text
);

CREATE TABLE public.avance_evidencia (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actividad_id uuid NOT NULL,
  periodo text NOT NULL,
  tipo text NOT NULL,
  url text,
  titulo text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  observaciones text
);

CREATE TABLE public.avance_indicador (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  indicador_id uuid NOT NULL,
  periodo text NOT NULL,
  avance text,
  acciones text,
  avance_valor numeric,
  estado estado_reporte_avance DEFAULT 'no_iniciado'::estado_reporte_avance NOT NULL,
  nivel_aprobacion smallint DEFAULT 0 NOT NULL,
  autor_id uuid,
  autor_nombre text,
  autor_cargo text,
  enviado_at timestamp with time zone,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  tipo_periodo tipo_periodo_indicador DEFAULT 'semestral'::tipo_periodo_indicador,
  anio smallint,
  numero_periodo smallint
);

CREATE TABLE public.avance_meta_adicional (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_meta_id uuid NOT NULL,
  periodo text NOT NULL,
  ejecutado numeric,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.avance_operativo (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  periodo text NOT NULL,
  plan numeric(14,4),
  ejecutado numeric(14,4),
  plan_um text,
  plan_meta numeric(14,4),
  ejec_um text,
  ejec_meta numeric(14,4),
  logros text,
  comentarios text,
  actividades_siguientes text,
  semaforo_coherencia text GENERATED ALWAYS AS (
CASE
    WHEN ((ejecutado IS NULL) AND (ejec_meta IS NULL)) THEN 'sin_dato'::text
    WHEN ((COALESCE(ejecutado, ejec_meta) / NULLIF(COALESCE(plan, plan_meta), (0)::numeric)) >= 0.9) THEN 'verde'::text
    WHEN ((COALESCE(ejecutado, ejec_meta) / NULLIF(COALESCE(plan, plan_meta), (0)::numeric)) >= 0.6) THEN 'amarillo'::text
    ELSE 'rojo'::text
END) STORED,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  estado estado_reporte_avance DEFAULT 'no_iniciado'::estado_reporte_avance NOT NULL,
  descripcion_avance text,
  dificultades text,
  evidencia_url text,
  medidas_correctivas text,
  nivel_aprobacion smallint DEFAULT 0 NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  oportunidades text
);

CREATE TABLE public.avance_trimestral_entidad (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  periodo text NOT NULL,
  resumen_ejecutivo text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.avance_trimestral_producto (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  producto_id uuid NOT NULL,
  periodo text NOT NULL,
  logros text,
  dificultades text,
  medidas_correctivas text,
  prox_trimestre text,
  narrativa_ia text,
  estado estado_reporte_avance DEFAULT 'no_iniciado'::estado_reporte_avance NOT NULL,
  nivel_aprobacion smallint DEFAULT 0 NOT NULL,
  autor_id uuid,
  autor_nombre text,
  autor_cargo text,
  enviado_at timestamp with time zone,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  preguntas_ia text,
  generado_una_vez boolean DEFAULT false NOT NULL,
  respuestas_ia jsonb,
  ia_redaccion jsonb,
  ia_estado text DEFAULT 'sin_iniciar'::text NOT NULL,
  oportunidades text
);

CREATE TABLE public.clase_documento (
  codigo text NOT NULL,
  etiqueta text NOT NULL,
  exige_ruc boolean NOT NULL,
  exige_serie boolean NOT NULL,
  admite_igv boolean NOT NULL,
  admite_total boolean DEFAULT false NOT NULL,
  es_sistema boolean DEFAULT false NOT NULL,
  activo boolean DEFAULT true NOT NULL,
  orden integer NOT NULL,
  ayuda text,
  mostrar_serie boolean DEFAULT true NOT NULL,
  etiqueta_serie text DEFAULT 'Serie y número'::text NOT NULL,
  mostrar_ruc boolean DEFAULT true NOT NULL,
  etiqueta_ruc text DEFAULT 'RUC'::text NOT NULL
);

CREATE TABLE public.cobertura_categoria (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  bloque text NOT NULL,
  letra text NOT NULL,
  nombre text NOT NULL,
  unidad text NOT NULL,
  orden smallint NOT NULL,
  pide_parcelas boolean DEFAULT false NOT NULL,
  activo boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  pide_especificar boolean DEFAULT false NOT NULL
);

CREATE TABLE public.cobertura_tipo (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  nombre text NOT NULL,
  unidad text,
  activo boolean DEFAULT true NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  tipo_dato text DEFAULT 'numerico'::text NOT NULL,
  tiene_detalle boolean DEFAULT false NOT NULL,
  etiqueta_detalle text,
  orden smallint,
  captura_unica boolean DEFAULT false NOT NULL
);

CREATE TABLE public.cobertura_trimestral (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  periodo_trimestre text NOT NULL,
  tipo_cobertura_id uuid NOT NULL,
  cantidad numeric,
  detalle text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.cobertura_trimestral_v2 (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  periodo_trimestre text NOT NULL,
  region_id uuid NOT NULL,
  categoria_id uuid NOT NULL,
  bloque text NOT NULL,
  pide_parcelas boolean DEFAULT false NOT NULL,
  hombres integer,
  mujeres integer,
  hombres_capacitados integer,
  mujeres_capacitadas integer,
  temas_capacitacion text,
  cantidad integer,
  parcelas integer,
  hectareas numeric,
  practica text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  pide_especificar boolean DEFAULT false NOT NULL,
  otro_especificar text,
  clave_otro text GENERATED ALWAYS AS (COALESCE(regexp_replace(lower(translate(btrim(otro_especificar), 'ÁÉÍÓÚÜÑ'::text, 'áéíóúüñ'::text)), '\s+'::text, ' '::text, 'g'::text), ''::text)) STORED
);

CREATE TABLE public.comprobante_imputacion (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  comprobante_id uuid NOT NULL,
  desembolso_id uuid NOT NULL,
  importe_soles_aplicado numeric NOT NULL,
  tc_remesa numeric,
  tc_pago numeric,
  importe_usd numeric GENERATED ALWAYS AS ((importe_soles_aplicado / NULLIF(tc_remesa, (0)::numeric))) STORED,
  diferencial_cambiario_usd numeric,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.comprobantes (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid,
  fuente fuente_tipo NOT NULL,
  periodo text NOT NULL,
  socio text,
  fecha date,
  clase_doc text,
  num_doc text,
  ruc text,
  proveedor text,
  concepto text,
  importe_soles numeric(14,2),
  tipo_cambio numeric(8,4),
  importe_usd numeric(14,4),
  total_registro_usd numeric(14,4),
  retencion_soles numeric(14,2),
  tipo_retencion text,
  fecha_inicio_servicio date,
  fecha_fin_servicio date,
  costo_unitario_soles numeric(14,4),
  cantidad_um numeric(14,4),
  unidad_medida text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  url_documento text,
  plataforma_doc text,
  is_demo boolean DEFAULT false NOT NULL,
  tipo_gasto tipo_gasto_categoria,
  igv_soles numeric DEFAULT 0,
  exonerado_igv boolean DEFAULT false NOT NULL,
  motivo_exoneracion text,
  moneda moneda_comprobante DEFAULT 'PEN'::moneda_comprobante NOT NULL,
  valor_venta_soles numeric GENERATED ALWAYS AS ((COALESCE(importe_soles, (0)::numeric) - COALESCE(igv_soles, (0)::numeric))) STORED,
  contrato_producto_id uuid,
  clasificacion clasificacion_comprobante,
  cuentas text,
  tipo_gasto_cat_id uuid,
  nota_regularizacion text,
  cierra_producto boolean DEFAULT false NOT NULL
);

CREATE TABLE public.conciliacion_bancaria (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  fuente fuente_tipo DEFAULT 'SECO'::fuente_tipo NOT NULL,
  periodo text NOT NULL,
  fecha_corte date NOT NULL,
  saldo_segun_banco numeric(14,2) DEFAULT 0 NOT NULL,
  estado estado_conciliacion DEFAULT 'pendiente'::estado_conciliacion NOT NULL,
  conciliado_por uuid,
  fecha_conciliacion timestamp with time zone,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.conciliacion_partida (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conciliacion_id uuid NOT NULL,
  fecha date,
  num_comprobante text,
  razon_social text,
  concepto text,
  categoria categoria_conciliacion NOT NULL,
  importe numeric(14,2) DEFAULT 0 NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.conector_mel (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  nombre text NOT NULL,
  descripcion text,
  indicador_codigo text,
  filtro_entidades uuid[] DEFAULT '{}'::uuid[],
  filtro_anio smallint,
  filtro_tipo_periodo tipo_periodo_indicador,
  filtro_numero_periodo smallint,
  creado_por uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.conector_mel_vinculo (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  conector_id uuid NOT NULL,
  entidad_id uuid NOT NULL,
  indicador_resultado_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.consolidado_mel (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  indicador_codigo text NOT NULL,
  tipo_periodo tipo_periodo_indicador NOT NULL,
  anio smallint NOT NULL,
  numero_periodo smallint,
  valor_consolidado numeric,
  analisis_cualitativo text,
  es_indicador_seco boolean DEFAULT false NOT NULL,
  validado_mel boolean DEFAULT false NOT NULL,
  fecha_validacion timestamp with time zone,
  visible_seco boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.contenido_seco (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  periodo text NOT NULL,
  seccion text NOT NULL,
  borrador text,
  publicado text,
  publicado_at timestamp with time zone,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  clave text
);

CREATE TABLE public.contrato (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  num_contrato text NOT NULL,
  mecanismo mecanismo_tipo NOT NULL,
  entidad_id uuid NOT NULL,
  proveedor_nombre text NOT NULL,
  proveedor_doc text,
  proveedor_doc_tipo text,
  objetivo text,
  fecha_inicio date,
  fecha_fin date,
  vigencia_fin date,
  monto_total_soles numeric(14,2),
  monto_total_usd numeric(14,2),
  estado text DEFAULT 'vigente'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  clase clase_contrato DEFAULT 'contrato'::clase_contrato NOT NULL,
  tdr_id uuid,
  moneda text DEFAULT 'PEN'::text NOT NULL,
  tc_referencia numeric,
  tc_remesa_id uuid,
  tc_origen text,
  tc_nota text
);

CREATE TABLE public.contrato_producto (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  contrato_id uuid NOT NULL,
  num_producto smallint NOT NULL,
  nombre text,
  actividad_id uuid NOT NULL,
  tipo_gasto_cat_id uuid NOT NULL,
  fuente fuente_tipo NOT NULL,
  monto_soles numeric(14,2),
  monto_usd numeric(14,2),
  plazo_limite_entrega date,
  fecha_presentacion date,
  estado_producto text DEFAULT 'planificado'::text NOT NULL,
  medidas_correctivas text,
  fecha_no_objecion date,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  url_entregable text,
  ejecutado_pre_corte boolean DEFAULT false NOT NULL,
  nombre_socio text,
  fecha_recepcion date
);

CREATE TABLE public.contrato_producto_historial (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  contrato_producto_id uuid,
  contrato_id uuid,
  entidad_id uuid NOT NULL,
  num_contrato text,
  num_producto smallint,
  etapa_origen text,
  etapa_destino text NOT NULL,
  origen_movimiento text DEFAULT 'usuario'::text NOT NULL,
  actor_id uuid,
  actor_nombre text,
  actor_perfil perfil_usuario,
  comentario text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.contratos (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  nombre_consultor text NOT NULL,
  dni_ruc text,
  objetivo text,
  codigo_presupuestal text,
  num_contrato text,
  fecha_inicio date,
  fecha_fin date,
  ppto_soles numeric(14,2),
  ppto_usd numeric(14,2),
  entregable text,
  plazo_limite_entrega date,
  fecha_presentacion date,
  estado_producto text,
  medidas_correctivas text,
  fecha_no_objecion date,
  fecha_pago date,
  importe_comprobante numeric(14,2),
  tipo_cambio_pago numeric(8,4),
  pago_equivalente_usd numeric(14,4),
  ppto_comprometido numeric(14,2),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.contribucion_indicador_detalle (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  contribucion_id uuid NOT NULL,
  tipo_registro text NOT NULL,
  campos_json jsonb DEFAULT '{}'::jsonb NOT NULL,
  genero text,
  region text,
  fecha_registro date,
  cod_resultado text,
  observaciones text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.contribucion_indicador_programa (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  indicador_codigo text NOT NULL,
  entidad_id uuid NOT NULL,
  tipo_periodo tipo_periodo_indicador NOT NULL,
  anio smallint NOT NULL,
  numero_periodo smallint,
  valor_numerico numeric,
  descripcion_avance text,
  estado text DEFAULT 'borrador'::text NOT NULL,
  creado_por uuid,
  validado_por uuid,
  fecha_envio timestamp with time zone,
  fecha_validacion timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  observacion_mel text
);

CREATE TABLE public.core_entidad (
  usuario_id uuid NOT NULL,
  entidad_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid
);

CREATE TABLE public.cronograma (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  periodo text NOT NULL,
  meta_programada numeric(14,4) DEFAULT 1 NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.demo_seed_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  batch_tag text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  created_by uuid,
  created_by_email text,
  notes text,
  counts jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE TABLE public.desembolsos (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  entidad_id uuid NOT NULL,
  proyecto text,
  num_remesa text NOT NULL,
  requisito text,
  fecha date,
  monto_soles numeric(14,2),
  tipo_cambio numeric(8,4),
  monto_usd numeric(14,2),
  estado estado_desembolso DEFAULT 'pendiente'::estado_desembolso NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  autorizado_por uuid,
  autorizado_at timestamp with time zone,
  observacion text,
  condicional boolean DEFAULT false NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  periodo text
);

CREATE TABLE public.ejec_anual (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  ejecucion_id uuid NOT NULL,
  anio smallint NOT NULL,
  ppto_anual numeric(14,2),
  ejec_acum numeric(14,2) DEFAULT 0,
  saldo_anual numeric(14,2),
  saldo_comprometido numeric(14,2),
  saldo_pendiente numeric(14,2),
  comentarios text,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.ejec_trimestral (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  ejecucion_id uuid NOT NULL,
  fuente fuente_tipo NOT NULL,
  periodo text NOT NULL,
  ppto_periodo numeric(14,2),
  ejec_periodo numeric(14,2) DEFAULT 0,
  saldo_periodo numeric(14,2),
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.ejecucion (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  recurso_ppto_id uuid NOT NULL,
  fuente fuente_tipo NOT NULL,
  ppto_original_usd numeric(14,2),
  reasignacion_1 numeric(14,2) DEFAULT 0,
  reasignacion_2 numeric(14,2) DEFAULT 0,
  ppto_actualizado_usd numeric(14,2),
  avance_acumulado_usd numeric(14,2) DEFAULT 0,
  saldo_usd numeric(14,2),
  saldo_comprometido numeric(14,2),
  saldo_pendiente numeric(14,2),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.encuesta (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  titulo text NOT NULL,
  mensaje text,
  estado encuesta_estado DEFAULT 'borrador'::encuesta_estado NOT NULL,
  obligatoria boolean DEFAULT true NOT NULL,
  mecanismo mecanismo_tipo,
  fecha_inicio timestamp with time zone,
  fecha_cierre timestamp with time zone,
  origen_id uuid,
  publicada_at timestamp with time zone,
  cerrada_at timestamp with time zone,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.encuesta_entidad (
  encuesta_id uuid NOT NULL,
  entidad_id uuid NOT NULL
);

CREATE TABLE public.encuesta_pregunta (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  encuesta_id uuid NOT NULL,
  orden smallint NOT NULL,
  texto text NOT NULL,
  tipo encuesta_tipo_pregunta DEFAULT 'opcion_unica'::encuesta_tipo_pregunta NOT NULL,
  opciones jsonb DEFAULT '[]'::jsonb NOT NULL,
  opciones_con_comentario jsonb DEFAULT '[]'::jsonb NOT NULL,
  obligatoria boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.encuesta_respuesta (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  encuesta_id uuid NOT NULL,
  entidad_id uuid NOT NULL,
  usuario_id uuid,
  usuario_email text,
  respondida_at timestamp with time zone DEFAULT now() NOT NULL,
  snapshot_sistema jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE TABLE public.encuesta_respuesta_item (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  respuesta_id uuid NOT NULL,
  pregunta_id uuid NOT NULL,
  valor text,
  comentario text
);

CREATE TABLE public.entidad_region (
  entidad_id uuid NOT NULL,
  region_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.entidades (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  nombre text NOT NULL,
  mecanismo mecanismo_tipo NOT NULL,
  cadena_valor text,
  region text,
  coordinador_regional text,
  fecha_inicio_convenio date,
  fecha_fin_convenio date,
  ppto_total_seco numeric(14,2),
  contrapartida_comprometida numeric(14,2),
  estado estado_convenio DEFAULT 'activo'::estado_convenio NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  disena_indicadores_producto boolean DEFAULT false NOT NULL,
  logo_url text,
  area_estrategica_id smallint,
  nombre_informe text,
  beneficiarios_directos numeric,
  beneficiarios_directos_fuente text
);

CREATE TABLE public.gastos_admin (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  entidad_id uuid NOT NULL,
  periodo text,
  categoria text NOT NULL,
  concepto text NOT NULL,
  seco_usd numeric(14,2) DEFAULT 0,
  cm_usd numeric(14,2) DEFAULT 0,
  cnm_usd numeric(14,2) DEFAULT 0,
  total_usd numeric(14,2) GENERATED ALWAYS AS (((COALESCE(seco_usd, (0)::numeric) + COALESCE(cm_usd, (0)::numeric)) + COALESCE(cnm_usd, (0)::numeric))) STORED,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.impersonation_log (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  admin_id uuid NOT NULL,
  admin_email text,
  target_user_id uuid NOT NULL,
  target_email text,
  started_at timestamp with time zone DEFAULT now() NOT NULL,
  ended_at timestamp with time zone,
  reason text
);

CREATE TABLE public.indicador_entidad_asignacion (
  indicador_codigo text NOT NULL,
  entidad_id uuid NOT NULL,
  aplica boolean DEFAULT true NOT NULL,
  fecha_desde date,
  observaciones text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.indicador_externo_mel (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  indicador_codigo text NOT NULL,
  anio smallint NOT NULL,
  valor numeric,
  fuente_externa text,
  descripcion_cualitativa text,
  region text,
  registrado_por uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.indicador_resultado (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  entidad_id uuid NOT NULL,
  nivel nivel_indicador NOT NULL,
  resultado_id uuid,
  producto_id uuid,
  resultado_desc text,
  codigo_indicador text NOT NULL,
  descripcion text NOT NULL,
  unidad_medida text,
  linea_base text,
  meta text,
  medio_verificacion text,
  supuesto text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.indicadores_programa_catalogo (
  codigo text NOT NULL,
  nivel text NOT NULL,
  denominacion text NOT NULL,
  ml_nodo_id text,
  unidad_medida text,
  frecuencia_tipo text NOT NULL,
  vinculo_seco text,
  meta_programa text,
  sentido text,
  ficha_activa boolean DEFAULT true NOT NULL,
  esquema_detalle jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  rol_responsable perfil_usuario,
  nota_responsable text,
  meta_numerica numeric
);

CREATE TABLE public.informe_anual (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  anio smallint NOT NULL,
  institucion_nombre text,
  proyecto_titulo text,
  fase_actual text,
  gerente_nombre text,
  gerente_cargo text,
  periodo_informe text,
  fecha_inicio_conv date,
  fecha_fin_conv date,
  ppto_seco_periodo numeric,
  ppto_seco_global numeric,
  contrapartida_global numeric,
  ppto_global numeric,
  secciones jsonb DEFAULT '{}'::jsonb NOT NULL,
  proximos_pasos jsonb DEFAULT '[]'::jsonb NOT NULL,
  estado estado_reporte_avance DEFAULT 'no_iniciado'::estado_reporte_avance NOT NULL,
  nivel_aprobacion smallint DEFAULT 0 NOT NULL,
  autor_id uuid,
  autor_nombre text,
  autor_cargo text,
  enviado_at timestamp with time zone,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.innovacion_tipo (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  nombre text NOT NULL,
  unidad text,
  activo boolean DEFAULT true NOT NULL,
  grupo text,
  letra text,
  orden smallint,
  pide_especificar boolean DEFAULT false NOT NULL
);

CREATE TABLE public.innovacion_trimestral (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  periodo_trimestre text NOT NULL,
  tipo_innovacion_id uuid NOT NULL,
  cantidad numeric,
  estado text,
  detalle text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  otro_especificar text
);

CREATE TABLE public.meta_trimestral (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  fuente fuente_tipo NOT NULL,
  periodo text NOT NULL,
  meta_usd numeric(14,2) NOT NULL,
  origen text DEFAULT 'anexo_b'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_by uuid
);

CREATE TABLE public.meta_trimestral_recurso (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  fuente fuente_tipo NOT NULL,
  tipo_gasto_cat tipo_gasto_categoria NOT NULL,
  periodo text NOT NULL,
  meta_usd numeric(14,2) NOT NULL,
  recurso_anexo text,
  origen text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.observaciones (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  reporte_tipo text NOT NULL,
  reporte_id uuid NOT NULL,
  entidad_id uuid NOT NULL,
  actividad_id uuid,
  autor_id uuid NOT NULL,
  texto text NOT NULL,
  respuesta text,
  respondido_en timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.observaciones_avance (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actividad_id uuid NOT NULL,
  periodo text NOT NULL,
  autor_id uuid NOT NULL,
  autor_nombre text,
  texto text NOT NULL,
  respuesta_entidad text,
  respondida_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.parametros_seco (
  clave text NOT NULL,
  valor jsonb,
  descripcion text,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.perfiles_cnm (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  entidad_id uuid NOT NULL,
  entidad_nombre text NOT NULL,
  tipo_puesto text,
  puesto text NOT NULL,
  perfil_academico text,
  perfil_profesional text,
  funciones text,
  pct_dedicacion numeric(6,4),
  tipo_contrato text,
  unidad_medida text DEFAULT 'hora'::text,
  cantidad numeric(14,4),
  costo_unitario_usd numeric(14,4),
  costo_total_usd numeric(14,2),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.ppto_trimestral (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  recurso_ppto_id uuid NOT NULL,
  periodo text NOT NULL,
  cantidad numeric(14,4),
  ppto_usd numeric(14,2),
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.producto_conocimiento (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  actividad_id uuid NOT NULL,
  nombre text NOT NULL,
  clasificacion text NOT NULL,
  estado text NOT NULL,
  contribucion_principal text NOT NULL,
  fecha_culminacion date,
  url text,
  publicable boolean,
  canal_publicacion text,
  observaciones text,
  periodo_registro text NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  resumen_breve text,
  autoria text,
  publico_destinatario text
);

CREATE TABLE public.productos (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  resultado_id uuid NOT NULL,
  codigo text NOT NULL,
  descripcion text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL
);

CREATE TABLE public.reasignacion_movimiento (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  reasignacion_id uuid NOT NULL,
  recurso_ppto_id uuid NOT NULL,
  monto_usd numeric(14,2) NOT NULL,
  justificacion text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.reasignacion_paso (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  reasignacion_id uuid NOT NULL,
  orden smallint NOT NULL,
  perfil_requerido perfil_usuario NOT NULL,
  es_paso_final boolean DEFAULT false NOT NULL,
  estado estado_paso_reasignacion DEFAULT 'pendiente'::estado_paso_reasignacion NOT NULL,
  actor_id uuid,
  actor_nombre text,
  comentarios text,
  fecha_decision timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.reasignacion_snapshot (
  snapshot_id uuid DEFAULT gen_random_uuid() NOT NULL,
  reasignacion_id uuid NOT NULL,
  entidad_id uuid NOT NULL,
  capturado_en timestamp with time zone DEFAULT now() NOT NULL,
  id uuid NOT NULL,
  recurso_ppto_id uuid NOT NULL,
  fuente fuente_tipo NOT NULL,
  ppto_original_usd numeric(14,2),
  reasignacion_1 numeric(14,2),
  reasignacion_2 numeric(14,2),
  ppto_actualizado_usd numeric(14,2),
  avance_acumulado_usd numeric(14,2),
  saldo_usd numeric(14,2),
  saldo_comprometido numeric(14,2),
  saldo_pendiente numeric(14,2),
  created_at timestamp with time zone NOT NULL,
  updated_at timestamp with time zone NOT NULL,
  is_demo boolean NOT NULL
);

CREATE TABLE public.reasignaciones (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  mecanismo mecanismo_tipo NOT NULL,
  fuente fuente_tipo DEFAULT 'SECO'::fuente_tipo NOT NULL,
  anio smallint DEFAULT (EXTRACT(year FROM now()))::smallint NOT NULL,
  num_solicitud smallint,
  titulo text,
  justificacion text NOT NULL,
  estado estado_reasignacion DEFAULT 'borrador'::estado_reasignacion NOT NULL,
  nivel_final nivel_reasignacion,
  pct_final numeric(7,3),
  procedimiento_final procedimiento_reasignacion,
  denominador_base text,
  denominador_monto_usd numeric(14,2),
  monto_movido_usd numeric(14,2),
  solicitante_id uuid,
  solicitante_nombre text,
  aprobador_id uuid,
  aprobador_nombre text,
  fecha_envio timestamp with time zone,
  fecha_decision timestamp with time zone,
  comentarios_decision text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  no_objecion_seco_recibida boolean DEFAULT false NOT NULL,
  comentarios text,
  sustento_url text
);

CREATE TABLE public.recursos_ppto (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  actividad_id uuid NOT NULL,
  fuente fuente_tipo NOT NULL,
  nombre_socio text,
  tipo_gasto text,
  recurso text,
  desc_recurso text,
  unidad_medida text,
  costo_unitario_usd numeric(14,4),
  cantidad numeric(14,4),
  total_ppto_usd numeric(14,2),
  cantidad_total numeric(14,4),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  tipo_gasto_cat tipo_gasto_categoria,
  tipo_gasto_cat_id uuid,
  clasificacion_manual boolean DEFAULT false NOT NULL
);

CREATE TABLE public.region (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  codigo text NOT NULL,
  nombre text NOT NULL,
  orden smallint NOT NULL,
  activo boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.reglas_reasignacion (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  mecanismo mecanismo_tipo NOT NULL,
  nivel nivel_reasignacion NOT NULL,
  procedimiento procedimiento_reasignacion NOT NULL,
  umbral_min_pct numeric(6,3) NOT NULL,
  umbral_max_pct numeric(6,3),
  aprobable_en_plataforma boolean NOT NULL,
  modo_remision text NOT NULL,
  requiere_justificacion boolean DEFAULT true NOT NULL,
  requiere_matriz boolean DEFAULT true NOT NULL,
  tope_anual_solicitudes smallint,
  bloquea boolean DEFAULT false NOT NULL,
  descripcion text,
  fuente_norma text DEFAULT 'Guía de Procedimientos Administrativos (Abr 2024), Cuadro 1/2'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.reporte_cabecera (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  tipo_reporte tipo_reporte_noobjecion NOT NULL,
  periodo text NOT NULL,
  estado estado_reporte_avance DEFAULT 'no_iniciado'::estado_reporte_avance NOT NULL,
  enviado_at timestamp with time zone,
  autor_id uuid,
  autor_nombre text,
  autor_cargo text,
  aprobador_id uuid,
  aprobador_nombre text,
  comentarios_decision text,
  fecha_decision timestamp with time zone,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  pdf_firmado_url text,
  pdf_firmado_at timestamp with time zone,
  pdf_firmado_por uuid
);

CREATE TABLE public.reporte_evento (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  cabecera_id uuid NOT NULL,
  orden_paso smallint,
  perfil perfil_usuario,
  accion accion_noobjecion NOT NULL,
  seccion seccion_reporte,
  actor_id uuid,
  actor_nombre text,
  comentarios text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.reporte_paso (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  cabecera_id uuid NOT NULL,
  orden smallint NOT NULL,
  perfil_requerido perfil_usuario NOT NULL,
  es_paso_final boolean DEFAULT false NOT NULL,
  estado estado_paso_noobjecion DEFAULT 'pendiente'::estado_paso_noobjecion NOT NULL,
  actor_id uuid,
  actor_nombre text,
  comentarios text,
  seccion seccion_reporte,
  fecha_decision timestamp with time zone,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.reporte_paso_config (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tipo_reporte tipo_reporte_noobjecion NOT NULL,
  mecanismo mecanismo_tipo NOT NULL,
  orden smallint NOT NULL,
  perfil_requerido perfil_usuario NOT NULL,
  es_paso_final boolean DEFAULT false NOT NULL,
  activo boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.resultados (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  entidad_id uuid NOT NULL,
  codigo text NOT NULL,
  descripcion text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  is_demo boolean DEFAULT false NOT NULL,
  es_marco_logico boolean DEFAULT true NOT NULL
);

CREATE TABLE public.resumen_avance_ejecucion (
  fuente text,
  entidad_id uuid,
  entidad text,
  resultado text,
  resultado_desc text,
  producto text,
  producto_desc text,
  actividad text,
  actividad_desc text,
  nivel text,
  ppto_vigente_usd numeric,
  ejecutado_usd numeric,
  comprometido_usd numeric,
  avance_acumulado_usd numeric,
  saldo_usd numeric,
  pct_ejecucion numeric,
  pct_avance numeric,
  semaforo_financiero text,
  meta_fisica numeric(14,4),
  ejecutado_fisico numeric,
  pct_fisico numeric,
  semaforo_fisico text,
  unidad_fisica text,
  ppto_planificado_usd numeric
);

CREATE TABLE public.socios (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  entidad_id uuid NOT NULL,
  nombre text NOT NULL,
  es_entidad boolean DEFAULT false NOT NULL,
  orden integer,
  activo boolean DEFAULT true NOT NULL
);

CREATE TABLE public.system_config (
  key text NOT NULL,
  value jsonb NOT NULL,
  description text,
  updated_by uuid,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.tdr (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  entidad_id uuid NOT NULL,
  numero integer NOT NULL,
  url_documento text,
  actividad_id uuid,
  varias_actividades boolean DEFAULT false NOT NULL,
  monto_total_soles numeric,
  es_estrategica boolean DEFAULT false NOT NULL,
  estado estado_tdr DEFAULT 'borrador'::estado_tdr NOT NULL,
  autor_id uuid,
  autor_nombre text,
  enviado_at timestamp with time zone,
  aprobado_at timestamp with time zone,
  aprobador_id uuid,
  aprobador_nombre text,
  comentarios_decision text,
  tramo_aprobado smallint,
  monto_aprobado_soles numeric,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.tdr_evento (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tdr_id uuid NOT NULL,
  orden_paso smallint,
  perfil perfil_usuario,
  accion text NOT NULL,
  actor_id uuid,
  actor_nombre text,
  comentarios text,
  is_demo boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.tdr_paso (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tdr_id uuid NOT NULL,
  orden smallint NOT NULL,
  perfil_requerido perfil_usuario NOT NULL,
  es_paso_final boolean DEFAULT false NOT NULL,
  estado estado_paso_tdr DEFAULT 'pendiente'::estado_paso_tdr NOT NULL,
  actor_id uuid,
  actor_nombre text,
  comentarios text,
  fecha_decision timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.tdr_producto (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  tdr_id uuid NOT NULL,
  num_producto smallint NOT NULL,
  monto_soles numeric NOT NULL,
  actividad_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.tipo_gasto_catalogo (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  mecanismo mecanismo_tipo NOT NULL,
  codigo text NOT NULL,
  etiqueta text NOT NULL,
  orden smallint NOT NULL,
  activo boolean DEFAULT true NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.tipos_gasto (
  codigo text NOT NULL,
  etiqueta text NOT NULL,
  orden integer NOT NULL,
  aplica_seco boolean DEFAULT true NOT NULL,
  aplica_cm boolean DEFAULT true NOT NULL,
  aplica_cnm boolean DEFAULT true NOT NULL,
  activo boolean DEFAULT true NOT NULL
);

CREATE TABLE public.tipos_gasto_alias (
  alias_text text NOT NULL,
  codigo text NOT NULL
);

CREATE TABLE public.trazabilidad_actividad (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  usuario_id uuid,
  usuario_email text,
  accion text NOT NULL,
  tabla text NOT NULL,
  detalles jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.uso_enlace_publico (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  token text DEFAULT (replace((gen_random_uuid())::text, '-'::text, ''::text) || replace((gen_random_uuid())::text, '-'::text, ''::text)) NOT NULL,
  nombre text NOT NULL,
  creado_por uuid DEFAULT auth.uid(),
  creado_en timestamp with time zone DEFAULT now() NOT NULL,
  expira_en timestamp with time zone NOT NULL,
  revocado_en timestamp with time zone,
  accesos integer DEFAULT 0 NOT NULL,
  ultimo_acceso timestamp with time zone
);

CREATE TABLE public.usuarios (
  id uuid NOT NULL,
  entidad_id uuid,
  perfil perfil_usuario NOT NULL,
  region text,
  nombre text,
  email text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.valorizaciones_cnm (
  id uuid DEFAULT uuid_generate_v4() NOT NULL,
  entidad_id uuid NOT NULL,
  actividad_id uuid NOT NULL,
  periodo text NOT NULL,
  fecha_inicio date,
  fecha_fin date,
  tipo_gasto text NOT NULL,
  cargo text,
  descripcion text,
  socio text NOT NULL,
  unidad_medida text,
  costo_unitario_soles numeric(14,4),
  cantidad numeric(14,4),
  importe_soles numeric(14,2) GENERATED ALWAYS AS ((costo_unitario_soles * cantidad)) STORED,
  desembolso_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  costo_unitario_usd numeric,
  importe_usd numeric,
  nombre_persona text,
  nota_regularizacion text,
  url_documento text,
  plataforma_doc text,
  tipo_cambio numeric
);

CREATE TABLE public.visibilidad_widgets_seco (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  periodo text NOT NULL,
  widget text NOT NULL,
  visible boolean DEFAULT true NOT NULL
);
