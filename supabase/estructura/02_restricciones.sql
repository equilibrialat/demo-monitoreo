-- demo-monitoreo · estructura SIN DATOS · parte 02_restricciones
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

ALTER TABLE public.actividad_meta_adicional ADD CONSTRAINT actividad_meta_adicional_actividad_id_n_meta_key UNIQUE (actividad_id, n_meta);

ALTER TABLE public.actividad_meta_adicional ADD CONSTRAINT actividad_meta_adicional_meta_check CHECK ((meta > (0)::numeric));

ALTER TABLE public.actividad_meta_adicional ADD CONSTRAINT actividad_meta_adicional_n_meta_check CHECK (((n_meta >= 2) AND (n_meta <= 9)));

ALTER TABLE public.actividad_meta_adicional ADD CONSTRAINT actividad_meta_adicional_pkey PRIMARY KEY (id);

ALTER TABLE public.actividad_metas_anuales ADD CONSTRAINT actividad_metas_anuales_actividad_id_anio_key UNIQUE (actividad_id, anio);

ALTER TABLE public.actividad_metas_anuales ADD CONSTRAINT actividad_metas_anuales_pkey PRIMARY KEY (id);

ALTER TABLE public.actividades ADD CONSTRAINT actividades_pkey PRIMARY KEY (id);

ALTER TABLE public.alerta_preferencia_usuario ADD CONSTRAINT alerta_pref_unique UNIQUE (user_id, tipo);

ALTER TABLE public.alerta_preferencia_usuario ADD CONSTRAINT alerta_preferencia_usuario_canal_check CHECK ((canal = ANY (ARRAY['in_app'::text, 'email'::text, 'both'::text])));

ALTER TABLE public.alerta_preferencia_usuario ADD CONSTRAINT alerta_preferencia_usuario_pkey PRIMARY KEY (id);

ALTER TABLE public.alerta_regla ADD CONSTRAINT alerta_regla_codigo_unique UNIQUE (codigo);

ALTER TABLE public.alerta_regla ADD CONSTRAINT alerta_regla_pkey PRIMARY KEY (id);

ALTER TABLE public.alerta_regla ADD CONSTRAINT alerta_regla_scope_check CHECK ((scope = ANY (ARRAY['global'::text, 'mecanismo'::text, 'entidad'::text])));

ALTER TABLE public.alerta_regla ADD CONSTRAINT alerta_regla_scope_coherente CHECK ((((scope = 'global'::text) AND (entidad_id IS NULL) AND (mecanismo IS NULL)) OR ((scope = 'mecanismo'::text) AND (entidad_id IS NULL) AND (mecanismo IS NOT NULL)) OR ((scope = 'entidad'::text) AND (entidad_id IS NOT NULL))));

ALTER TABLE public.alertas ADD CONSTRAINT alertas_clave_unica_key UNIQUE (clave_unica);

ALTER TABLE public.alertas ADD CONSTRAINT alertas_origen_check CHECK ((origen = ANY (ARRAY['sistema'::text, 'gestor'::text, 'usuario'::text])));

ALTER TABLE public.alertas ADD CONSTRAINT alertas_pkey PRIMARY KEY (id);

ALTER TABLE public.app_error_logs ADD CONSTRAINT app_error_logs_codigo_error_key UNIQUE (codigo_error);

ALTER TABLE public.app_error_logs ADD CONSTRAINT app_error_logs_pkey PRIMARY KEY (id);

ALTER TABLE public.app_query_logs ADD CONSTRAINT app_query_logs_pkey PRIMARY KEY (id);

ALTER TABLE public.area_estrategica_catalogo ADD CONSTRAINT area_estrategica_catalogo_nombre_key UNIQUE (nombre);

ALTER TABLE public.area_estrategica_catalogo ADD CONSTRAINT area_estrategica_catalogo_pkey PRIMARY KEY (id);

ALTER TABLE public.audit_log ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);

ALTER TABLE public.auxiliar_bancos ADD CONSTRAINT auxiliar_bancos_pkey PRIMARY KEY (id);

ALTER TABLE public.auxiliar_bancos ADD CONSTRAINT chk_aux_monto_pos CHECK ((monto_soles >= (0)::numeric));

ALTER TABLE public.auxiliar_bancos_apertura ADD CONSTRAINT auxiliar_bancos_apertura_pkey PRIMARY KEY (id);

ALTER TABLE public.auxiliar_bancos_apertura ADD CONSTRAINT uq_apertura_entidad_fuente_periodo UNIQUE (entidad_id, fuente, periodo);

ALTER TABLE public.auxiliar_bancos_pendiente ADD CONSTRAINT auxiliar_bancos_pendiente_pkey PRIMARY KEY (id);

ALTER TABLE public.auxiliar_bancos_pendiente ADD CONSTRAINT chk_abp_categoria CHECK ((((tipo = 'por_cobrar'::text) AND (categoria = ANY (ARRAY['igv_por_recuperar'::text, 'viaticos_por_rendir'::text, 'anticipo_por_depositar'::text, 'costo_cuestionado'::text, 'beneficios_sociales_por_devolver'::text, 'otro'::text]))) OR ((tipo = 'por_pagar'::text) AND (categoria = ANY (ARRAY['impuestos_retenidos_sunat'::text, 'remuneraciones_por_pagar'::text, 'otro'::text])))));

ALTER TABLE public.auxiliar_bancos_pendiente ADD CONSTRAINT chk_abp_importe CHECK ((importe_soles > (0)::numeric));

ALTER TABLE public.auxiliar_bancos_pendiente ADD CONSTRAINT chk_abp_subsanacion CHECK (((fecha_subsanacion IS NULL) OR (fecha_subsanacion >= fecha)));

ALTER TABLE public.auxiliar_bancos_pendiente ADD CONSTRAINT chk_abp_tipo CHECK ((tipo = ANY (ARRAY['por_cobrar'::text, 'por_pagar'::text])));

ALTER TABLE public.avance_cabecera ADD CONSTRAINT avance_cabecera_entidad_id_periodo_key UNIQUE (entidad_id, periodo);

ALTER TABLE public.avance_cabecera ADD CONSTRAINT avance_cabecera_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_cobertura ADD CONSTRAINT avance_cobertura_actividad_id_periodo_tipo_cobertura_id_key UNIQUE (actividad_id, periodo, tipo_cobertura_id);

ALTER TABLE public.avance_cobertura ADD CONSTRAINT avance_cobertura_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_evidencia ADD CONSTRAINT avance_evidencia_actividad_id_periodo_url_key UNIQUE (actividad_id, periodo, url);

ALTER TABLE public.avance_evidencia ADD CONSTRAINT avance_evidencia_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_evidencia ADD CONSTRAINT avance_evidencia_tipo_check CHECK ((tipo = ANY (ARRAY['operativa'::text, 'producto_conocimiento'::text])));

ALTER TABLE public.avance_indicador ADD CONSTRAINT avance_indicador_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_indicador ADD CONSTRAINT chk_periodo CHECK (((periodo ~ '^\d{4}-S[12]$'::text) OR (periodo ~ '^\d{4}$'::text)));

ALTER TABLE public.avance_indicador ADD CONSTRAINT uq_avance UNIQUE (indicador_id, periodo);

ALTER TABLE public.avance_meta_adicional ADD CONSTRAINT avance_meta_adicional_actividad_meta_id_periodo_key UNIQUE (actividad_meta_id, periodo);

ALTER TABLE public.avance_meta_adicional ADD CONSTRAINT avance_meta_adicional_periodo_check CHECK ((periodo ~ '^\d{4}-\d{2}$'::text));

ALTER TABLE public.avance_meta_adicional ADD CONSTRAINT avance_meta_adicional_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_operativo ADD CONSTRAINT avance_operativo_actividad_id_periodo_key UNIQUE (actividad_id, periodo);

ALTER TABLE public.avance_operativo ADD CONSTRAINT avance_operativo_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_trimestral_entidad ADD CONSTRAINT ate_periodo_chk CHECK ((periodo ~ '^\d{4}-Q[1-4]$'::text));

ALTER TABLE public.avance_trimestral_entidad ADD CONSTRAINT ate_uq UNIQUE (entidad_id, periodo);

ALTER TABLE public.avance_trimestral_entidad ADD CONSTRAINT avance_trimestral_entidad_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_trimestral_producto ADD CONSTRAINT atp_periodo_chk CHECK ((periodo ~ '^\d{4}-Q[1-4]$'::text));

ALTER TABLE public.avance_trimestral_producto ADD CONSTRAINT atp_uq UNIQUE (producto_id, periodo);

ALTER TABLE public.avance_trimestral_producto ADD CONSTRAINT avance_trimestral_producto_pkey PRIMARY KEY (id);

ALTER TABLE public.avance_trimestral_producto ADD CONSTRAINT chk_atp_ia_estado CHECK ((ia_estado = ANY (ARRAY['sin_iniciar'::text, 'con_preguntas'::text, 'respondido'::text, 'redactado'::text])));

ALTER TABLE public.avance_trimestral_producto ADD CONSTRAINT chk_atp_oportunidades_700 CHECK (((oportunidades IS NULL) OR (char_length(oportunidades) <= 700)));

ALTER TABLE public.clase_documento ADD CONSTRAINT clase_documento_pkey PRIMARY KEY (codigo);

ALTER TABLE public.cobertura_categoria ADD CONSTRAINT cobertura_categoria_bloque_check CHECK ((bloque = ANY (ARRAY['personas'::text, 'organizaciones'::text, 'superficie'::text])));

ALTER TABLE public.cobertura_categoria ADD CONSTRAINT cobertura_categoria_bloque_letra_key UNIQUE (bloque, letra);

ALTER TABLE public.cobertura_categoria ADD CONSTRAINT cobertura_categoria_fk_clave UNIQUE (id, bloque, pide_parcelas, pide_especificar);

ALTER TABLE public.cobertura_categoria ADD CONSTRAINT cobertura_categoria_id_bloque_pide_parcelas_key UNIQUE (id, bloque, pide_parcelas);

ALTER TABLE public.cobertura_categoria ADD CONSTRAINT cobertura_categoria_letra_check CHECK ((letra ~ '^[a-z]$'::text));

ALTER TABLE public.cobertura_categoria ADD CONSTRAINT cobertura_categoria_pkey PRIMARY KEY (id);

ALTER TABLE public.cobertura_tipo ADD CONSTRAINT cobertura_tipo_nombre_key UNIQUE (nombre);

ALTER TABLE public.cobertura_tipo ADD CONSTRAINT cobertura_tipo_pkey PRIMARY KEY (id);

ALTER TABLE public.cobertura_tipo ADD CONSTRAINT cobertura_tipo_tipo_dato_chk CHECK ((tipo_dato = ANY (ARRAY['numerico'::text, 'texto'::text, 'derivado'::text])));

ALTER TABLE public.cobertura_trimestral ADD CONSTRAINT cobertura_trimestral_entidad_id_periodo_trimestre_tipo_cobe_key UNIQUE (entidad_id, periodo_trimestre, tipo_cobertura_id);

ALTER TABLE public.cobertura_trimestral ADD CONSTRAINT cobertura_trimestral_periodo_trimestre_check CHECK ((periodo_trimestre ~ '^\d{4}-Q[1-4]$'::text));

ALTER TABLE public.cobertura_trimestral ADD CONSTRAINT cobertura_trimestral_pkey PRIMARY KEY (id);

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT chk_cov2_campos_por_bloque CHECK ((((bloque = 'personas'::text) AND (hombres IS NOT NULL) AND (mujeres IS NOT NULL) AND (hombres_capacitados IS NOT NULL) AND (mujeres_capacitadas IS NOT NULL) AND (((hombres_capacitados + mujeres_capacitadas) = 0) OR (NULLIF(btrim(temas_capacitacion), ''::text) IS NOT NULL)) AND (cantidad IS NULL) AND (parcelas IS NULL) AND (hectareas IS NULL) AND (practica IS NULL)) OR ((bloque = 'organizaciones'::text) AND (cantidad IS NOT NULL) AND (hombres IS NULL) AND (mujeres IS NULL) AND (hombres_capacitados IS NULL) AND (mujeres_capacitadas IS NULL) AND (temas_capacitacion IS NULL) AND (parcelas IS NULL) AND (hectareas IS NULL) AND (practica IS NULL)) OR ((bloque = 'superficie'::text) AND (hectareas IS NOT NULL) AND (NULLIF(btrim(practica), ''::text) IS NOT NULL) AND ((pide_parcelas AND (parcelas IS NOT NULL)) OR ((NOT pide_parcelas) AND (parcelas IS NULL))) AND (hombres IS NULL) AND (mujeres IS NULL) AND (hombres_capacitados IS NULL) AND (mujeres_capacitadas IS NULL) AND (temas_capacitacion IS NULL) AND (cantidad IS NULL))));

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT chk_cov2_capacitados_max_beneficiados CHECK ((((hombres_capacitados IS NULL) OR (hombres_capacitados <= hombres)) AND ((mujeres_capacitadas IS NULL) OR (mujeres_capacitadas <= mujeres))));

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT chk_cov2_no_negativos CHECK (((COALESCE(hombres, 0) >= 0) AND (COALESCE(mujeres, 0) >= 0) AND (COALESCE(hombres_capacitados, 0) >= 0) AND (COALESCE(mujeres_capacitadas, 0) >= 0) AND (COALESCE(cantidad, 0) >= 0) AND (COALESCE(parcelas, 0) >= 0) AND (COALESCE(hectareas, (0)::numeric) >= (0)::numeric)));

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT chk_cov2_otro_especificar CHECK (((pide_especificar AND (otro_especificar IS NOT NULL) AND (btrim(otro_especificar) <> ''::text) AND (char_length(otro_especificar) <= 150)) OR ((NOT pide_especificar) AND (otro_especificar IS NULL))));

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT chk_cov2_practica_700 CHECK (((practica IS NULL) OR (char_length(practica) <= 700)));

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT chk_cov2_temas_500 CHECK (((temas_capacitacion IS NULL) OR (char_length(temas_capacitacion) <= 500)));

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT cobertura_trimestral_v2_periodo_trimestre_check CHECK ((periodo_trimestre ~ '^\d{4}-Q[1-4]$'::text));

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT cobertura_trimestral_v2_pkey PRIMARY KEY (id);

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT cov2_una_linea UNIQUE (entidad_id, periodo_trimestre, region_id, categoria_id, clave_otro);

ALTER TABLE public.comprobante_imputacion ADD CONSTRAINT comprobante_imputacion_importe_soles_aplicado_check CHECK ((importe_soles_aplicado >= (0)::numeric));

ALTER TABLE public.comprobante_imputacion ADD CONSTRAINT comprobante_imputacion_pkey PRIMARY KEY (id);

ALTER TABLE public.comprobantes ADD CONSTRAINT chk_clasificacion_vigente CHECK (((clasificacion IS NULL) OR (clasificacion <> ALL (ARRAY['reembolso'::clasificacion_comprobante, 'declaracion_jurada'::clasificacion_comprobante, 'gasto_interbancario'::clasificacion_comprobante]))));

ALTER TABLE public.comprobantes ADD CONSTRAINT comprobantes_pkey PRIMARY KEY (id);

ALTER TABLE public.conciliacion_bancaria ADD CONSTRAINT conciliacion_bancaria_pkey PRIMARY KEY (id);

ALTER TABLE public.conciliacion_bancaria ADD CONSTRAINT uq_concil_entidad_fuente_periodo UNIQUE (entidad_id, fuente, periodo);

ALTER TABLE public.conciliacion_partida ADD CONSTRAINT conciliacion_partida_pkey PRIMARY KEY (id);

ALTER TABLE public.conector_mel ADD CONSTRAINT conector_mel_pkey PRIMARY KEY (id);

ALTER TABLE public.conector_mel_vinculo ADD CONSTRAINT conector_mel_vinculo_conector_id_entidad_id_key UNIQUE (conector_id, entidad_id);

ALTER TABLE public.conector_mel_vinculo ADD CONSTRAINT conector_mel_vinculo_pkey PRIMARY KEY (id);

ALTER TABLE public.consolidado_mel ADD CONSTRAINT consolidado_mel_indicador_codigo_tipo_periodo_anio_numero_p_key UNIQUE (indicador_codigo, tipo_periodo, anio, numero_periodo);

ALTER TABLE public.consolidado_mel ADD CONSTRAINT consolidado_mel_pkey PRIMARY KEY (id);

ALTER TABLE public.contenido_seco ADD CONSTRAINT contenido_seco_periodo_seccion_key UNIQUE (periodo, seccion);

ALTER TABLE public.contenido_seco ADD CONSTRAINT contenido_seco_pkey PRIMARY KEY (id);

ALTER TABLE public.contrato ADD CONSTRAINT contrato_moneda_chk CHECK ((moneda = ANY (ARRAY['PEN'::text, 'USD'::text])));

ALTER TABLE public.contrato ADD CONSTRAINT contrato_moneda_mecanismo_chk CHECK (((mecanismo = 'A'::mecanismo_tipo) OR (moneda = 'PEN'::text)));

ALTER TABLE public.contrato ADD CONSTRAINT contrato_num_contrato_entidad_id_key UNIQUE (num_contrato, entidad_id);

ALTER TABLE public.contrato ADD CONSTRAINT contrato_pkey PRIMARY KEY (id);

ALTER TABLE public.contrato ADD CONSTRAINT contrato_proveedor_doc_tipo_check CHECK ((proveedor_doc_tipo = ANY (ARRAY['DNI'::text, 'RUC'::text, 'CE'::text, 'PAS'::text, 'OTRO'::text])));

ALTER TABLE public.contrato ADD CONSTRAINT contrato_tc_manual_nota_chk CHECK (((tc_origen IS DISTINCT FROM 'manual'::text) OR (NULLIF(btrim(tc_nota), ''::text) IS NOT NULL)));

ALTER TABLE public.contrato ADD CONSTRAINT contrato_tc_origen_chk CHECK (((tc_origen IS NULL) OR (tc_origen = ANY (ARRAY['remesa'::text, 'manual'::text, 'sunat'::text]))));

ALTER TABLE public.contrato ADD CONSTRAINT contrato_tc_referencia_pos_chk CHECK ((tc_referencia > (0)::numeric));

ALTER TABLE public.contrato ADD CONSTRAINT contrato_tc_referencia_uso_chk CHECK (((tc_referencia IS NULL) OR (moneda = 'PEN'::text)));

ALTER TABLE public.contrato_producto ADD CONSTRAINT contrato_producto_contrato_id_num_producto_key UNIQUE (contrato_id, num_producto);

ALTER TABLE public.contrato_producto ADD CONSTRAINT contrato_producto_estado_producto_chk CHECK ((estado_producto = ANY (ARRAY['planificado'::text, 'en_ejecucion'::text, 'en_revision_entidad'::text, 'espera_no_objecion'::text, 'conforme'::text, 'reportado'::text])));

ALTER TABLE public.contrato_producto ADD CONSTRAINT contrato_producto_monto_presente_chk CHECK (((monto_soles IS NOT NULL) OR (monto_usd IS NOT NULL)));

ALTER TABLE public.contrato_producto ADD CONSTRAINT contrato_producto_pkey PRIMARY KEY (id);

ALTER TABLE public.contrato_producto_historial ADD CONSTRAINT contrato_producto_historial_origen_movimiento_check CHECK ((origen_movimiento = ANY (ARRAY['usuario'::text, 'sistema'::text])));

ALTER TABLE public.contrato_producto_historial ADD CONSTRAINT contrato_producto_historial_pkey PRIMARY KEY (id);

ALTER TABLE public.contratos ADD CONSTRAINT contratos_pkey PRIMARY KEY (id);

ALTER TABLE public.contribucion_indicador_detalle ADD CONSTRAINT contribucion_indicador_detalle_genero_check CHECK ((genero = ANY (ARRAY['M'::text, 'F'::text, 'otro'::text])));

ALTER TABLE public.contribucion_indicador_detalle ADD CONSTRAINT contribucion_indicador_detalle_pkey PRIMARY KEY (id);

ALTER TABLE public.contribucion_indicador_detalle ADD CONSTRAINT contribucion_indicador_detalle_tipo_registro_check CHECK ((length(TRIM(BOTH FROM tipo_registro)) > 0));

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT chk_numero_periodo CHECK ((((tipo_periodo = 'trimestral'::tipo_periodo_indicador) AND ((numero_periodo >= 1) AND (numero_periodo <= 4))) OR ((tipo_periodo = 'semestral'::tipo_periodo_indicador) AND ((numero_periodo >= 1) AND (numero_periodo <= 2))) OR ((tipo_periodo = 'anual'::tipo_periodo_indicador) AND (numero_periodo IS NULL))));

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_progra_indicador_codigo_entidad_id_t_key UNIQUE (indicador_codigo, entidad_id, tipo_periodo, anio, numero_periodo);

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_programa_anio_check CHECK (((anio >= 2024) AND (anio <= 2030)));

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_programa_estado_check CHECK ((estado = ANY (ARRAY['borrador'::text, 'enviado'::text, 'en_revision'::text, 'observado'::text, 'aprobado'::text])));

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_programa_pkey PRIMARY KEY (id);

ALTER TABLE public.core_entidad ADD CONSTRAINT core_entidad_pkey PRIMARY KEY (usuario_id, entidad_id);

ALTER TABLE public.cronograma ADD CONSTRAINT cronograma_actividad_id_periodo_key UNIQUE (actividad_id, periodo);

ALTER TABLE public.cronograma ADD CONSTRAINT cronograma_pkey PRIMARY KEY (id);

ALTER TABLE public.demo_seed_log ADD CONSTRAINT demo_seed_log_pkey PRIMARY KEY (id);

ALTER TABLE public.desembolsos ADD CONSTRAINT desembolsos_pkey PRIMARY KEY (id);

ALTER TABLE public.ejec_anual ADD CONSTRAINT ejec_anual_ejecucion_id_anio_key UNIQUE (ejecucion_id, anio);

ALTER TABLE public.ejec_anual ADD CONSTRAINT ejec_anual_pkey PRIMARY KEY (id);

ALTER TABLE public.ejec_trimestral ADD CONSTRAINT ejec_trimestral_ejecucion_id_fuente_periodo_key UNIQUE (ejecucion_id, fuente, periodo);

ALTER TABLE public.ejec_trimestral ADD CONSTRAINT ejec_trimestral_pkey PRIMARY KEY (id);

ALTER TABLE public.ejecucion ADD CONSTRAINT ejecucion_pkey PRIMARY KEY (id);

ALTER TABLE public.encuesta ADD CONSTRAINT chk_encuesta_fechas CHECK (((fecha_cierre IS NULL) OR (fecha_inicio IS NULL) OR (fecha_cierre > fecha_inicio)));

ALTER TABLE public.encuesta ADD CONSTRAINT encuesta_pkey PRIMARY KEY (id);

ALTER TABLE public.encuesta_entidad ADD CONSTRAINT encuesta_entidad_pkey PRIMARY KEY (encuesta_id, entidad_id);

ALTER TABLE public.encuesta_pregunta ADD CONSTRAINT chk_opcion_unica_tiene_opciones CHECK (((tipo <> 'opcion_unica'::encuesta_tipo_pregunta) OR (jsonb_array_length(opciones) >= 2)));

ALTER TABLE public.encuesta_pregunta ADD CONSTRAINT chk_opciones_array CHECK (((jsonb_typeof(opciones) = 'array'::text) AND (jsonb_typeof(opciones_con_comentario) = 'array'::text)));

ALTER TABLE public.encuesta_pregunta ADD CONSTRAINT encuesta_pregunta_pkey PRIMARY KEY (id);

ALTER TABLE public.encuesta_pregunta ADD CONSTRAINT uq_encuesta_pregunta_orden UNIQUE (encuesta_id, orden);

ALTER TABLE public.encuesta_respuesta ADD CONSTRAINT encuesta_respuesta_pkey PRIMARY KEY (id);

ALTER TABLE public.encuesta_respuesta ADD CONSTRAINT uq_encuesta_respuesta_entidad UNIQUE (encuesta_id, entidad_id);

ALTER TABLE public.encuesta_respuesta_item ADD CONSTRAINT encuesta_respuesta_item_pkey PRIMARY KEY (id);

ALTER TABLE public.encuesta_respuesta_item ADD CONSTRAINT uq_respuesta_item UNIQUE (respuesta_id, pregunta_id);

ALTER TABLE public.entidad_region ADD CONSTRAINT entidad_region_pkey PRIMARY KEY (entidad_id, region_id);

ALTER TABLE public.entidades ADD CONSTRAINT chk_entidades_beneficiarios_directos_no_negativo CHECK (((beneficiarios_directos IS NULL) OR (beneficiarios_directos >= (0)::numeric)));

ALTER TABLE public.entidades ADD CONSTRAINT entidades_pkey PRIMARY KEY (id);

ALTER TABLE public.gastos_admin ADD CONSTRAINT gastos_admin_pkey PRIMARY KEY (id);

ALTER TABLE public.impersonation_log ADD CONSTRAINT impersonation_log_pkey PRIMARY KEY (id);

ALTER TABLE public.indicador_entidad_asignacion ADD CONSTRAINT indicador_entidad_asignacion_pkey PRIMARY KEY (indicador_codigo, entidad_id);

ALTER TABLE public.indicador_externo_mel ADD CONSTRAINT indicador_externo_mel_indicador_codigo_anio_region_key UNIQUE (indicador_codigo, anio, region);

ALTER TABLE public.indicador_externo_mel ADD CONSTRAINT indicador_externo_mel_pkey PRIMARY KEY (id);

ALTER TABLE public.indicador_resultado ADD CONSTRAINT chk_nivel_parent CHECK ((((nivel = 'intermedio'::nivel_indicador) AND (resultado_id IS NOT NULL) AND (producto_id IS NULL)) OR ((nivel = 'producto'::nivel_indicador) AND (producto_id IS NOT NULL) AND (resultado_id IS NULL)) OR ((nivel = ANY (ARRAY['impacto'::nivel_indicador, 'final'::nivel_indicador])) AND (resultado_id IS NULL) AND (producto_id IS NULL) AND (resultado_desc IS NOT NULL))));

ALTER TABLE public.indicador_resultado ADD CONSTRAINT indicador_resultado_pkey PRIMARY KEY (id);

ALTER TABLE public.indicador_resultado ADD CONSTRAINT uq_indicador UNIQUE (entidad_id, codigo_indicador);

ALTER TABLE public.indicadores_programa_catalogo ADD CONSTRAINT indicadores_programa_catalogo_frecuencia_tipo_check CHECK ((frecuencia_tipo = ANY (ARRAY['trimestral'::text, 'semestral'::text, 'anual'::text])));

ALTER TABLE public.indicadores_programa_catalogo ADD CONSTRAINT indicadores_programa_catalogo_nivel_check CHECK ((nivel = ANY (ARRAY['impacto'::text, 'resultado'::text, 'producto'::text])));

ALTER TABLE public.indicadores_programa_catalogo ADD CONSTRAINT indicadores_programa_catalogo_pkey PRIMARY KEY (codigo);

ALTER TABLE public.indicadores_programa_catalogo ADD CONSTRAINT indicadores_programa_catalogo_sentido_check CHECK ((sentido = ANY (ARRAY['ascendente'::text, 'descendente'::text])));

ALTER TABLE public.informe_anual ADD CONSTRAINT informe_anual_pkey PRIMARY KEY (id);

ALTER TABLE public.informe_anual ADD CONSTRAINT uq_informe_anual_entidad_anio UNIQUE (entidad_id, anio);

ALTER TABLE public.innovacion_tipo ADD CONSTRAINT chk_innovacion_tipo_activo_con_grupo CHECK (((activo = false) OR ((grupo IS NOT NULL) AND (letra IS NOT NULL) AND (orden IS NOT NULL))));

ALTER TABLE public.innovacion_tipo ADD CONSTRAINT chk_innovacion_tipo_grupo CHECK (((grupo IS NULL) OR (grupo = ANY (ARRAY['espacio'::text, 'innovacion'::text]))));

ALTER TABLE public.innovacion_tipo ADD CONSTRAINT innovacion_tipo_pkey PRIMARY KEY (id);

ALTER TABLE public.innovacion_trimestral ADD CONSTRAINT chk_innovacion_detalle_700 CHECK (((detalle IS NULL) OR (char_length(detalle) <= 700)));

ALTER TABLE public.innovacion_trimestral ADD CONSTRAINT innovacion_trimestral_entidad_id_periodo_trimestre_tipo_inn_key UNIQUE (entidad_id, periodo_trimestre, tipo_innovacion_id);

ALTER TABLE public.innovacion_trimestral ADD CONSTRAINT innovacion_trimestral_estado_check CHECK (((estado IS NULL) OR (estado = ANY (ARRAY['Disenado'::text, 'Implementado'::text, 'Operativo'::text, 'Escalado'::text]))));

ALTER TABLE public.innovacion_trimestral ADD CONSTRAINT innovacion_trimestral_periodo_trimestre_check CHECK ((periodo_trimestre ~ '^\d{4}-Q[1-4]$'::text));

ALTER TABLE public.innovacion_trimestral ADD CONSTRAINT innovacion_trimestral_pkey PRIMARY KEY (id);

ALTER TABLE public.meta_trimestral ADD CONSTRAINT meta_trimestral_llave UNIQUE (actividad_id, fuente, periodo);

ALTER TABLE public.meta_trimestral ADD CONSTRAINT meta_trimestral_meta_usd_check CHECK ((meta_usd >= (0)::numeric));

ALTER TABLE public.meta_trimestral ADD CONSTRAINT meta_trimestral_periodo_check CHECK ((periodo ~ '^[0-9]{4}-Q[1-4]$'::text));

ALTER TABLE public.meta_trimestral ADD CONSTRAINT meta_trimestral_pkey PRIMARY KEY (id);

ALTER TABLE public.meta_trimestral_recurso ADD CONSTRAINT meta_trimestral_recurso_llave UNIQUE (actividad_id, fuente, tipo_gasto_cat, periodo);

ALTER TABLE public.meta_trimestral_recurso ADD CONSTRAINT meta_trimestral_recurso_meta_usd_check CHECK ((meta_usd >= (0)::numeric));

ALTER TABLE public.meta_trimestral_recurso ADD CONSTRAINT meta_trimestral_recurso_periodo_check CHECK ((periodo ~ '^[0-9]{4}-Q[1-4]$'::text));

ALTER TABLE public.meta_trimestral_recurso ADD CONSTRAINT meta_trimestral_recurso_pkey PRIMARY KEY (id);

ALTER TABLE public.observaciones ADD CONSTRAINT observaciones_pkey PRIMARY KEY (id);

ALTER TABLE public.observaciones_avance ADD CONSTRAINT observaciones_avance_pkey PRIMARY KEY (id);

ALTER TABLE public.parametros_seco ADD CONSTRAINT parametros_seco_pkey PRIMARY KEY (clave);

ALTER TABLE public.perfiles_cnm ADD CONSTRAINT perfiles_cnm_pkey PRIMARY KEY (id);

ALTER TABLE public.ppto_trimestral ADD CONSTRAINT ppto_trimestral_pkey PRIMARY KEY (id);

ALTER TABLE public.ppto_trimestral ADD CONSTRAINT ppto_trimestral_recurso_ppto_id_periodo_key UNIQUE (recurso_ppto_id, periodo);

ALTER TABLE public.producto_conocimiento ADD CONSTRAINT chk_pc_enlace_si_finalizado_o_publicado CHECK (((lower(btrim(estado)) <> ALL (ARRAY['finalizado'::text, 'publicado'::text])) OR (NULLIF(btrim(url), ''::text) IS NOT NULL)));

ALTER TABLE public.producto_conocimiento ADD CONSTRAINT chk_pc_resumen_breve_300 CHECK (((resumen_breve IS NULL) OR (char_length(resumen_breve) <= 300)));

ALTER TABLE public.producto_conocimiento ADD CONSTRAINT producto_conocimiento_actividad_id_nombre_key UNIQUE (actividad_id, nombre);

ALTER TABLE public.producto_conocimiento ADD CONSTRAINT producto_conocimiento_pkey PRIMARY KEY (id);

ALTER TABLE public.productos ADD CONSTRAINT productos_pkey PRIMARY KEY (id);

ALTER TABLE public.reasignacion_movimiento ADD CONSTRAINT chk_mov_monto_no_cero CHECK ((monto_usd <> (0)::numeric));

ALTER TABLE public.reasignacion_movimiento ADD CONSTRAINT reasignacion_movimiento_pkey PRIMARY KEY (id);

ALTER TABLE public.reasignacion_paso ADD CONSTRAINT reasignacion_paso_pkey PRIMARY KEY (id);

ALTER TABLE public.reasignacion_paso ADD CONSTRAINT reasignacion_paso_reasignacion_id_orden_key UNIQUE (reasignacion_id, orden);

ALTER TABLE public.reasignacion_snapshot ADD CONSTRAINT reasignacion_snapshot_pkey PRIMARY KEY (snapshot_id);

ALTER TABLE public.reasignaciones ADD CONSTRAINT reasignaciones_pkey1 PRIMARY KEY (id);

ALTER TABLE public.reasignaciones ADD CONSTRAINT uq_reasig_num UNIQUE (entidad_id, anio, num_solicitud);

ALTER TABLE public.recursos_ppto ADD CONSTRAINT recursos_ppto_pkey PRIMARY KEY (id);

ALTER TABLE public.region ADD CONSTRAINT region_codigo_key UNIQUE (codigo);

ALTER TABLE public.region ADD CONSTRAINT region_nombre_key UNIQUE (nombre);

ALTER TABLE public.region ADD CONSTRAINT region_pkey PRIMARY KEY (id);

ALTER TABLE public.reglas_reasignacion ADD CONSTRAINT reglas_reasignacion_mecanismo_nivel_umbral_min_pct_key UNIQUE (mecanismo, nivel, umbral_min_pct);

ALTER TABLE public.reglas_reasignacion ADD CONSTRAINT reglas_reasignacion_modo_remision_check CHECK ((modo_remision = ANY (ARRAY['comunicacion'::text, 'solicitud'::text])));

ALTER TABLE public.reglas_reasignacion ADD CONSTRAINT reglas_reasignacion_pkey PRIMARY KEY (id);

ALTER TABLE public.reporte_cabecera ADD CONSTRAINT reporte_cabecera_entidad_id_tipo_reporte_periodo_key UNIQUE (entidad_id, tipo_reporte, periodo);

ALTER TABLE public.reporte_cabecera ADD CONSTRAINT reporte_cabecera_pkey PRIMARY KEY (id);

ALTER TABLE public.reporte_evento ADD CONSTRAINT reporte_evento_pkey PRIMARY KEY (id);

ALTER TABLE public.reporte_paso ADD CONSTRAINT reporte_paso_cabecera_id_orden_key UNIQUE (cabecera_id, orden);

ALTER TABLE public.reporte_paso ADD CONSTRAINT reporte_paso_pkey PRIMARY KEY (id);

ALTER TABLE public.reporte_paso_config ADD CONSTRAINT reporte_paso_config_pkey PRIMARY KEY (id);

ALTER TABLE public.reporte_paso_config ADD CONSTRAINT reporte_paso_config_tipo_reporte_mecanismo_orden_key UNIQUE (tipo_reporte, mecanismo, orden);

ALTER TABLE public.resultados ADD CONSTRAINT resultados_pkey PRIMARY KEY (id);

ALTER TABLE public.socios ADD CONSTRAINT socios_entidad_id_nombre_key UNIQUE (entidad_id, nombre);

ALTER TABLE public.socios ADD CONSTRAINT socios_pkey PRIMARY KEY (id);

ALTER TABLE public.system_config ADD CONSTRAINT system_config_pkey PRIMARY KEY (key);

ALTER TABLE public.tdr ADD CONSTRAINT tdr_entidad_id_numero_key UNIQUE (entidad_id, numero);

ALTER TABLE public.tdr ADD CONSTRAINT tdr_monto_total_soles_check CHECK (((monto_total_soles IS NULL) OR (monto_total_soles > (0)::numeric)));

ALTER TABLE public.tdr ADD CONSTRAINT tdr_pkey PRIMARY KEY (id);

ALTER TABLE public.tdr_evento ADD CONSTRAINT tdr_evento_pkey PRIMARY KEY (id);

ALTER TABLE public.tdr_paso ADD CONSTRAINT tdr_paso_pkey PRIMARY KEY (id);

ALTER TABLE public.tdr_paso ADD CONSTRAINT tdr_paso_tdr_id_orden_key UNIQUE (tdr_id, orden);

ALTER TABLE public.tdr_producto ADD CONSTRAINT tdr_producto_monto_soles_check CHECK ((monto_soles >= (0)::numeric));

ALTER TABLE public.tdr_producto ADD CONSTRAINT tdr_producto_pkey PRIMARY KEY (id);

ALTER TABLE public.tdr_producto ADD CONSTRAINT tdr_producto_tdr_id_num_producto_key UNIQUE (tdr_id, num_producto);

ALTER TABLE public.tipo_gasto_catalogo ADD CONSTRAINT tipo_gasto_catalogo_mecanismo_codigo_key UNIQUE (mecanismo, codigo);

ALTER TABLE public.tipo_gasto_catalogo ADD CONSTRAINT tipo_gasto_catalogo_pkey PRIMARY KEY (id);

ALTER TABLE public.tipos_gasto ADD CONSTRAINT tipos_gasto_etiqueta_key UNIQUE (etiqueta);

ALTER TABLE public.tipos_gasto ADD CONSTRAINT tipos_gasto_pkey PRIMARY KEY (codigo);

ALTER TABLE public.tipos_gasto_alias ADD CONSTRAINT tipos_gasto_alias_pkey PRIMARY KEY (alias_text);

ALTER TABLE public.trazabilidad_actividad ADD CONSTRAINT trazabilidad_actividad_pkey PRIMARY KEY (id);

ALTER TABLE public.uso_enlace_publico ADD CONSTRAINT chk_uso_enlace_expira CHECK ((expira_en > creado_en));

ALTER TABLE public.uso_enlace_publico ADD CONSTRAINT uso_enlace_publico_pkey PRIMARY KEY (id);

ALTER TABLE public.uso_enlace_publico ADD CONSTRAINT uso_enlace_publico_token_key UNIQUE (token);

ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_email_key UNIQUE (email);

ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);

ALTER TABLE public.valorizaciones_cnm ADD CONSTRAINT valorizaciones_cnm_pkey PRIMARY KEY (id);

ALTER TABLE public.visibilidad_widgets_seco ADD CONSTRAINT visibilidad_widgets_seco_periodo_widget_key UNIQUE (periodo, widget);

ALTER TABLE public.visibilidad_widgets_seco ADD CONSTRAINT visibilidad_widgets_seco_pkey PRIMARY KEY (id);
