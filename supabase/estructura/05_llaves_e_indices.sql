-- demo-monitoreo · estructura SIN DATOS · parte 05_llaves_e_indices
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

ALTER TABLE public.actividad_meta_adicional ADD CONSTRAINT actividad_meta_adicional_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.actividad_metas_anuales ADD CONSTRAINT actividad_metas_anuales_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.actividades ADD CONSTRAINT actividades_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES productos(id) ON DELETE CASCADE;

ALTER TABLE public.alerta_preferencia_usuario ADD CONSTRAINT alerta_preferencia_usuario_user_id_fkey FOREIGN KEY (user_id) REFERENCES usuarios(id) ON DELETE CASCADE;

ALTER TABLE public.alerta_regla ADD CONSTRAINT alerta_regla_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES usuarios(id) ON DELETE SET NULL;

ALTER TABLE public.alerta_regla ADD CONSTRAINT alerta_regla_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.alertas ADD CONSTRAINT alertas_creada_por_fkey FOREIGN KEY (creada_por) REFERENCES usuarios(id) ON DELETE SET NULL;

ALTER TABLE public.alertas ADD CONSTRAINT alertas_destinatario_user_id_fkey FOREIGN KEY (destinatario_user_id) REFERENCES usuarios(id) ON DELETE SET NULL;

ALTER TABLE public.alertas ADD CONSTRAINT alertas_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.alertas ADD CONSTRAINT alertas_regla_id_fkey FOREIGN KEY (regla_id) REFERENCES alerta_regla(id) ON DELETE SET NULL;

ALTER TABLE public.alertas ADD CONSTRAINT alertas_resuelta_por_fkey FOREIGN KEY (resuelta_por) REFERENCES usuarios(id);

ALTER TABLE public.app_error_logs ADD CONSTRAINT app_error_logs_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.app_query_logs ADD CONSTRAINT app_query_logs_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.auxiliar_bancos ADD CONSTRAINT auxiliar_bancos_comprobante_id_fkey FOREIGN KEY (comprobante_id) REFERENCES comprobantes(id);

ALTER TABLE public.auxiliar_bancos ADD CONSTRAINT auxiliar_bancos_desembolso_id_fkey FOREIGN KEY (desembolso_id) REFERENCES desembolsos(id);

ALTER TABLE public.auxiliar_bancos ADD CONSTRAINT auxiliar_bancos_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.auxiliar_bancos_apertura ADD CONSTRAINT auxiliar_bancos_apertura_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.auxiliar_bancos_pendiente ADD CONSTRAINT auxiliar_bancos_pendiente_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.avance_cabecera ADD CONSTRAINT avance_cabecera_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.avance_cobertura ADD CONSTRAINT avance_cobertura_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.avance_cobertura ADD CONSTRAINT avance_cobertura_tipo_cobertura_id_fkey FOREIGN KEY (tipo_cobertura_id) REFERENCES cobertura_tipo(id);

ALTER TABLE public.avance_evidencia ADD CONSTRAINT avance_evidencia_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.avance_indicador ADD CONSTRAINT avance_indicador_indicador_id_fkey FOREIGN KEY (indicador_id) REFERENCES indicador_resultado(id) ON DELETE CASCADE;

ALTER TABLE public.avance_meta_adicional ADD CONSTRAINT avance_meta_adicional_actividad_meta_id_fkey FOREIGN KEY (actividad_meta_id) REFERENCES actividad_meta_adicional(id) ON DELETE CASCADE;

ALTER TABLE public.avance_operativo ADD CONSTRAINT avance_operativo_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.avance_trimestral_entidad ADD CONSTRAINT avance_trimestral_entidad_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.avance_trimestral_producto ADD CONSTRAINT avance_trimestral_producto_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES productos(id);

ALTER TABLE public.cobertura_trimestral ADD CONSTRAINT cobertura_trimestral_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.cobertura_trimestral ADD CONSTRAINT cobertura_trimestral_tipo_cobertura_id_fkey FOREIGN KEY (tipo_cobertura_id) REFERENCES cobertura_tipo(id);

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT cobertura_trimestral_v2_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT cobertura_trimestral_v2_region_id_fkey FOREIGN KEY (region_id) REFERENCES region(id);

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT cov2_categoria_fk FOREIGN KEY (categoria_id, bloque, pide_parcelas, pide_especificar) REFERENCES cobertura_categoria(id, bloque, pide_parcelas, pide_especificar);

ALTER TABLE public.cobertura_trimestral_v2 ADD CONSTRAINT cov2_region_de_la_entidad_fk FOREIGN KEY (entidad_id, region_id) REFERENCES entidad_region(entidad_id, region_id);

ALTER TABLE public.comprobante_imputacion ADD CONSTRAINT comprobante_imputacion_comprobante_id_fkey FOREIGN KEY (comprobante_id) REFERENCES comprobantes(id) ON DELETE CASCADE;

ALTER TABLE public.comprobante_imputacion ADD CONSTRAINT comprobante_imputacion_desembolso_id_fkey FOREIGN KEY (desembolso_id) REFERENCES desembolsos(id) ON DELETE RESTRICT;

ALTER TABLE public.comprobantes ADD CONSTRAINT comprobantes_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.comprobantes ADD CONSTRAINT comprobantes_contrato_producto_id_fkey FOREIGN KEY (contrato_producto_id) REFERENCES contrato_producto(id);

ALTER TABLE public.comprobantes ADD CONSTRAINT comprobantes_tipo_gasto_cat_id_fkey FOREIGN KEY (tipo_gasto_cat_id) REFERENCES tipo_gasto_catalogo(id);

ALTER TABLE public.conciliacion_bancaria ADD CONSTRAINT conciliacion_bancaria_conciliado_por_fkey FOREIGN KEY (conciliado_por) REFERENCES usuarios(id) ON DELETE SET NULL;

ALTER TABLE public.conciliacion_bancaria ADD CONSTRAINT conciliacion_bancaria_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.conciliacion_partida ADD CONSTRAINT conciliacion_partida_conciliacion_id_fkey FOREIGN KEY (conciliacion_id) REFERENCES conciliacion_bancaria(id) ON DELETE CASCADE;

ALTER TABLE public.conector_mel ADD CONSTRAINT conector_mel_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES usuarios(id);

ALTER TABLE public.conector_mel ADD CONSTRAINT conector_mel_indicador_codigo_fkey FOREIGN KEY (indicador_codigo) REFERENCES indicadores_programa_catalogo(codigo);

ALTER TABLE public.conector_mel_vinculo ADD CONSTRAINT conector_mel_vinculo_conector_id_fkey FOREIGN KEY (conector_id) REFERENCES conector_mel(id) ON DELETE CASCADE;

ALTER TABLE public.conector_mel_vinculo ADD CONSTRAINT conector_mel_vinculo_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.conector_mel_vinculo ADD CONSTRAINT conector_mel_vinculo_indicador_resultado_id_fkey FOREIGN KEY (indicador_resultado_id) REFERENCES indicador_resultado(id) ON DELETE SET NULL;

ALTER TABLE public.consolidado_mel ADD CONSTRAINT consolidado_mel_indicador_codigo_fkey FOREIGN KEY (indicador_codigo) REFERENCES indicadores_programa_catalogo(codigo);

ALTER TABLE public.contrato ADD CONSTRAINT contrato_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.contrato ADD CONSTRAINT contrato_tc_remesa_id_fkey FOREIGN KEY (tc_remesa_id) REFERENCES desembolsos(id) ON DELETE SET NULL;

ALTER TABLE public.contrato ADD CONSTRAINT contrato_tdr_id_fkey FOREIGN KEY (tdr_id) REFERENCES tdr(id);

ALTER TABLE public.contrato_producto ADD CONSTRAINT contrato_producto_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.contrato_producto ADD CONSTRAINT contrato_producto_contrato_id_fkey FOREIGN KEY (contrato_id) REFERENCES contrato(id) ON DELETE CASCADE;

ALTER TABLE public.contrato_producto ADD CONSTRAINT contrato_producto_tipo_gasto_cat_id_fkey FOREIGN KEY (tipo_gasto_cat_id) REFERENCES tipo_gasto_catalogo(id);

ALTER TABLE public.contrato_producto_historial ADD CONSTRAINT contrato_producto_historial_contrato_producto_id_fkey FOREIGN KEY (contrato_producto_id) REFERENCES contrato_producto(id) ON DELETE SET NULL;

ALTER TABLE public.contrato_producto_historial ADD CONSTRAINT contrato_producto_historial_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.contratos ADD CONSTRAINT contratos_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.contribucion_indicador_detalle ADD CONSTRAINT contribucion_indicador_detalle_contribucion_id_fkey FOREIGN KEY (contribucion_id) REFERENCES contribucion_indicador_programa(id) ON DELETE CASCADE;

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_programa_creado_por_fkey FOREIGN KEY (creado_por) REFERENCES usuarios(id);

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_programa_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE RESTRICT;

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_programa_indicador_codigo_fkey FOREIGN KEY (indicador_codigo) REFERENCES indicadores_programa_catalogo(codigo) ON DELETE RESTRICT;

ALTER TABLE public.contribucion_indicador_programa ADD CONSTRAINT contribucion_indicador_programa_validado_por_fkey FOREIGN KEY (validado_por) REFERENCES usuarios(id);

ALTER TABLE public.core_entidad ADD CONSTRAINT core_entidad_created_by_fkey FOREIGN KEY (created_by) REFERENCES usuarios(id);

ALTER TABLE public.core_entidad ADD CONSTRAINT core_entidad_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.core_entidad ADD CONSTRAINT core_entidad_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE;

ALTER TABLE public.cronograma ADD CONSTRAINT cronograma_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.desembolsos ADD CONSTRAINT desembolsos_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.ejec_anual ADD CONSTRAINT ejec_anual_ejecucion_id_fkey FOREIGN KEY (ejecucion_id) REFERENCES ejecucion(id) ON DELETE CASCADE;

ALTER TABLE public.ejec_trimestral ADD CONSTRAINT ejec_trimestral_ejecucion_id_fkey FOREIGN KEY (ejecucion_id) REFERENCES ejecucion(id) ON DELETE CASCADE;

ALTER TABLE public.ejecucion ADD CONSTRAINT ejecucion_recurso_ppto_id_fkey FOREIGN KEY (recurso_ppto_id) REFERENCES recursos_ppto(id) ON DELETE CASCADE;

ALTER TABLE public.encuesta ADD CONSTRAINT encuesta_origen_id_fkey FOREIGN KEY (origen_id) REFERENCES encuesta(id) ON DELETE SET NULL;

ALTER TABLE public.encuesta_entidad ADD CONSTRAINT encuesta_entidad_encuesta_id_fkey FOREIGN KEY (encuesta_id) REFERENCES encuesta(id) ON DELETE CASCADE;

ALTER TABLE public.encuesta_entidad ADD CONSTRAINT encuesta_entidad_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.encuesta_pregunta ADD CONSTRAINT encuesta_pregunta_encuesta_id_fkey FOREIGN KEY (encuesta_id) REFERENCES encuesta(id) ON DELETE CASCADE;

ALTER TABLE public.encuesta_respuesta ADD CONSTRAINT encuesta_respuesta_encuesta_id_fkey FOREIGN KEY (encuesta_id) REFERENCES encuesta(id) ON DELETE CASCADE;

ALTER TABLE public.encuesta_respuesta ADD CONSTRAINT encuesta_respuesta_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.encuesta_respuesta_item ADD CONSTRAINT encuesta_respuesta_item_pregunta_id_fkey FOREIGN KEY (pregunta_id) REFERENCES encuesta_pregunta(id) ON DELETE CASCADE;

ALTER TABLE public.encuesta_respuesta_item ADD CONSTRAINT encuesta_respuesta_item_respuesta_id_fkey FOREIGN KEY (respuesta_id) REFERENCES encuesta_respuesta(id) ON DELETE CASCADE;

ALTER TABLE public.entidad_region ADD CONSTRAINT entidad_region_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.entidad_region ADD CONSTRAINT entidad_region_region_id_fkey FOREIGN KEY (region_id) REFERENCES region(id);

ALTER TABLE public.entidades ADD CONSTRAINT entidades_area_estrategica_id_fkey FOREIGN KEY (area_estrategica_id) REFERENCES area_estrategica_catalogo(id);

ALTER TABLE public.gastos_admin ADD CONSTRAINT gastos_admin_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.indicador_entidad_asignacion ADD CONSTRAINT indicador_entidad_asignacion_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.indicador_entidad_asignacion ADD CONSTRAINT indicador_entidad_asignacion_indicador_codigo_fkey FOREIGN KEY (indicador_codigo) REFERENCES indicadores_programa_catalogo(codigo) ON DELETE CASCADE;

ALTER TABLE public.indicador_externo_mel ADD CONSTRAINT indicador_externo_mel_indicador_codigo_fkey FOREIGN KEY (indicador_codigo) REFERENCES indicadores_programa_catalogo(codigo);

ALTER TABLE public.indicador_externo_mel ADD CONSTRAINT indicador_externo_mel_registrado_por_fkey FOREIGN KEY (registrado_por) REFERENCES usuarios(id);

ALTER TABLE public.indicador_resultado ADD CONSTRAINT indicador_resultado_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.indicador_resultado ADD CONSTRAINT indicador_resultado_producto_id_fkey FOREIGN KEY (producto_id) REFERENCES productos(id);

ALTER TABLE public.indicador_resultado ADD CONSTRAINT indicador_resultado_resultado_id_fkey FOREIGN KEY (resultado_id) REFERENCES resultados(id);

ALTER TABLE public.informe_anual ADD CONSTRAINT informe_anual_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.innovacion_trimestral ADD CONSTRAINT innovacion_trimestral_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.innovacion_trimestral ADD CONSTRAINT innovacion_trimestral_tipo_innovacion_id_fkey FOREIGN KEY (tipo_innovacion_id) REFERENCES innovacion_tipo(id);

ALTER TABLE public.meta_trimestral ADD CONSTRAINT meta_trimestral_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.meta_trimestral_recurso ADD CONSTRAINT meta_trimestral_recurso_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.observaciones ADD CONSTRAINT observaciones_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.observaciones ADD CONSTRAINT observaciones_autor_id_fkey FOREIGN KEY (autor_id) REFERENCES usuarios(id);

ALTER TABLE public.observaciones ADD CONSTRAINT observaciones_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.perfiles_cnm ADD CONSTRAINT perfiles_cnm_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.ppto_trimestral ADD CONSTRAINT ppto_trimestral_recurso_ppto_id_fkey FOREIGN KEY (recurso_ppto_id) REFERENCES recursos_ppto(id) ON DELETE CASCADE;

ALTER TABLE public.producto_conocimiento ADD CONSTRAINT producto_conocimiento_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.productos ADD CONSTRAINT productos_resultado_id_fkey FOREIGN KEY (resultado_id) REFERENCES resultados(id) ON DELETE CASCADE;

ALTER TABLE public.reasignacion_movimiento ADD CONSTRAINT reasignacion_movimiento_reasignacion_id_fkey FOREIGN KEY (reasignacion_id) REFERENCES reasignaciones(id) ON DELETE CASCADE;

ALTER TABLE public.reasignacion_movimiento ADD CONSTRAINT reasignacion_movimiento_recurso_ppto_id_fkey FOREIGN KEY (recurso_ppto_id) REFERENCES recursos_ppto(id);

ALTER TABLE public.reasignacion_paso ADD CONSTRAINT reasignacion_paso_reasignacion_id_fkey FOREIGN KEY (reasignacion_id) REFERENCES reasignaciones(id) ON DELETE CASCADE;

ALTER TABLE public.reasignacion_snapshot ADD CONSTRAINT reasignacion_snapshot_reasignacion_id_fkey FOREIGN KEY (reasignacion_id) REFERENCES reasignaciones(id) ON DELETE CASCADE;

ALTER TABLE public.reasignaciones ADD CONSTRAINT reasignaciones_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.recursos_ppto ADD CONSTRAINT recursos_ppto_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id) ON DELETE CASCADE;

ALTER TABLE public.recursos_ppto ADD CONSTRAINT recursos_ppto_tipo_gasto_cat_id_fkey FOREIGN KEY (tipo_gasto_cat_id) REFERENCES tipo_gasto_catalogo(id);

ALTER TABLE public.reporte_cabecera ADD CONSTRAINT reporte_cabecera_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.reporte_evento ADD CONSTRAINT reporte_evento_cabecera_id_fkey FOREIGN KEY (cabecera_id) REFERENCES reporte_cabecera(id) ON DELETE CASCADE;

ALTER TABLE public.reporte_paso ADD CONSTRAINT reporte_paso_cabecera_id_fkey FOREIGN KEY (cabecera_id) REFERENCES reporte_cabecera(id) ON DELETE CASCADE;

ALTER TABLE public.resultados ADD CONSTRAINT resultados_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.socios ADD CONSTRAINT socios_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

ALTER TABLE public.tdr ADD CONSTRAINT tdr_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.tdr ADD CONSTRAINT tdr_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.tdr_evento ADD CONSTRAINT tdr_evento_tdr_id_fkey FOREIGN KEY (tdr_id) REFERENCES tdr(id) ON DELETE CASCADE;

ALTER TABLE public.tdr_paso ADD CONSTRAINT tdr_paso_tdr_id_fkey FOREIGN KEY (tdr_id) REFERENCES tdr(id) ON DELETE CASCADE;

ALTER TABLE public.tdr_producto ADD CONSTRAINT tdr_producto_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.tdr_producto ADD CONSTRAINT tdr_producto_tdr_id_fkey FOREIGN KEY (tdr_id) REFERENCES tdr(id) ON DELETE CASCADE;

ALTER TABLE public.tipos_gasto_alias ADD CONSTRAINT tipos_gasto_alias_codigo_fkey FOREIGN KEY (codigo) REFERENCES tipos_gasto(codigo);

ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id);

ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.valorizaciones_cnm ADD CONSTRAINT valorizaciones_cnm_actividad_id_fkey FOREIGN KEY (actividad_id) REFERENCES actividades(id);

ALTER TABLE public.valorizaciones_cnm ADD CONSTRAINT valorizaciones_cnm_desembolso_id_fkey FOREIGN KEY (desembolso_id) REFERENCES desembolsos(id);

ALTER TABLE public.valorizaciones_cnm ADD CONSTRAINT valorizaciones_cnm_entidad_id_fkey FOREIGN KEY (entidad_id) REFERENCES entidades(id) ON DELETE CASCADE;

CREATE INDEX alerta_regla_entidad_idx ON public.alerta_regla USING btree (entidad_id) WHERE (entidad_id IS NOT NULL);

CREATE INDEX alerta_regla_tipo_idx ON public.alerta_regla USING btree (tipo) WHERE activa;

CREATE INDEX alertas_destinatario_idx ON public.alertas USING btree (destinatario_user_id) WHERE (destinatario_user_id IS NOT NULL);

CREATE INDEX alertas_fecha_objetivo_idx ON public.alertas USING btree (fecha_objetivo) WHERE (fecha_objetivo IS NOT NULL);

CREATE INDEX alertas_origen_estado_idx ON public.alertas USING btree (origen, estado);

CREATE INDEX app_error_logs_creado_idx ON public.app_error_logs USING btree (creado_en);

CREATE INDEX app_error_logs_usuario_creado_idx ON public.app_error_logs USING btree (usuario_id, creado_en);

CREATE UNIQUE INDEX avance_operativo_actividad_periodo_uniq ON public.avance_operativo USING btree (actividad_id, periodo);

CREATE INDEX idx_abp_entidad_fuente_fecha ON public.auxiliar_bancos_pendiente USING btree (entidad_id, fuente, fecha);

CREATE INDEX idx_actividad_metas_anuales_is_demo ON public.actividad_metas_anuales USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_actividades_codigo ON public.actividades USING btree (codigo);

CREATE INDEX idx_actividades_is_demo ON public.actividades USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_actividades_producto ON public.actividades USING btree (producto_id);

CREATE INDEX idx_alertas_destinatario_estado ON public.alertas USING btree (destinatario_user_id, estado) WHERE (destinatario_user_id IS NOT NULL);

CREATE INDEX idx_alertas_entidad ON public.alertas USING btree (entidad_id);

CREATE INDEX idx_alertas_estado ON public.alertas USING btree (estado);

CREATE INDEX idx_alertas_is_demo ON public.alertas USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_alertas_severidad ON public.alertas USING btree (severidad);

CREATE INDEX idx_alertas_tipo ON public.alertas USING btree (tipo);

CREATE INDEX idx_audit_log_actor ON public.audit_log USING btree (actor_id, created_at DESC);

CREATE INDEX idx_audit_log_table ON public.audit_log USING btree (table_name, created_at DESC);

CREATE INDEX idx_aux_bancos_ent_fuente_periodo ON public.auxiliar_bancos USING btree (entidad_id, fuente, periodo);

CREATE INDEX idx_aux_bancos_fecha ON public.auxiliar_bancos USING btree (fecha);

CREATE INDEX idx_avance_op_periodo ON public.avance_operativo USING btree (actividad_id, periodo);

CREATE INDEX idx_avance_operativo_is_demo ON public.avance_operativo USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_comprobante_imputacion_comprobante ON public.comprobante_imputacion USING btree (comprobante_id);

CREATE INDEX idx_comprobante_imputacion_desembolso ON public.comprobante_imputacion USING btree (desembolso_id);

CREATE INDEX idx_comprobantes_actividad ON public.comprobantes USING btree (actividad_id);

CREATE INDEX idx_comprobantes_fecha ON public.comprobantes USING btree (fecha);

CREATE INDEX idx_comprobantes_is_demo ON public.comprobantes USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_comprobantes_periodo ON public.comprobantes USING btree (periodo, fuente);

CREATE INDEX idx_concil_ent_fuente_periodo ON public.conciliacion_bancaria USING btree (entidad_id, fuente, periodo);

CREATE INDEX idx_concil_partida_concil ON public.conciliacion_partida USING btree (conciliacion_id);

CREATE INDEX idx_conector_vinculo_conector ON public.conector_mel_vinculo USING btree (conector_id);

CREATE INDEX idx_conector_vinculo_entidad ON public.conector_mel_vinculo USING btree (entidad_id);

CREATE INDEX idx_contratos_actividad ON public.contratos USING btree (actividad_id);

CREATE INDEX idx_contratos_fecha_fin ON public.contratos USING btree (fecha_fin);

CREATE INDEX idx_contratos_is_demo ON public.contratos USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_contrib_detalle_contribucion ON public.contribucion_indicador_detalle USING btree (contribucion_id);

CREATE INDEX idx_contrib_ind_prog_entidad ON public.contribucion_indicador_programa USING btree (entidad_id, anio);

CREATE INDEX idx_contrib_ind_prog_estado ON public.contribucion_indicador_programa USING btree (estado);

CREATE INDEX idx_contrib_ind_prog_indicador ON public.contribucion_indicador_programa USING btree (indicador_codigo, anio);

CREATE INDEX idx_core_entidad_entidad ON public.core_entidad USING btree (entidad_id);

CREATE INDEX idx_cph_entidad ON public.contrato_producto_historial USING btree (entidad_id);

CREATE INDEX idx_cph_producto ON public.contrato_producto_historial USING btree (contrato_producto_id, created_at);

CREATE INDEX idx_cronograma_actividad ON public.cronograma USING btree (actividad_id, periodo);

CREATE INDEX idx_cronograma_is_demo ON public.cronograma USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_desembolsos_entidad ON public.desembolsos USING btree (entidad_id, estado);

CREATE INDEX idx_desembolsos_is_demo ON public.desembolsos USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_ejec_anual_anio ON public.ejec_anual USING btree (ejecucion_id, anio);

CREATE INDEX idx_ejec_anual_is_demo ON public.ejec_anual USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_ejec_recurso_fuente ON public.ejecucion USING btree (recurso_ppto_id, fuente);

CREATE INDEX idx_ejec_trim_periodo ON public.ejec_trimestral USING btree (ejecucion_id, fuente, periodo);

CREATE INDEX idx_ejec_trimestral_is_demo ON public.ejec_trimestral USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_ejecucion_is_demo ON public.ejecucion USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_encuesta_estado ON public.encuesta USING btree (estado);

CREATE INDEX idx_encuesta_pregunta_enc ON public.encuesta_pregunta USING btree (encuesta_id);

CREATE INDEX idx_encuesta_resp_item_resp ON public.encuesta_respuesta_item USING btree (respuesta_id);

CREATE INDEX idx_encuesta_respuesta_ent ON public.encuesta_respuesta USING btree (entidad_id);

CREATE INDEX idx_entidades_is_demo ON public.entidades USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_gastos_admin_is_demo ON public.gastos_admin USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_meta_trim_rec_periodo ON public.meta_trimestral_recurso USING btree (periodo, fuente);

CREATE INDEX idx_meta_trimestral_periodo ON public.meta_trimestral USING btree (periodo, fuente);

CREATE INDEX idx_metas_anuales_act ON public.actividad_metas_anuales USING btree (actividad_id, anio);

CREATE INDEX idx_observaciones_avance_is_demo ON public.observaciones_avance USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_paso_reasignacion ON public.reasignacion_paso USING btree (reasignacion_id);

CREATE INDEX idx_perfiles_cnm_is_demo ON public.perfiles_cnm USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_ppto_trimestral_is_demo ON public.ppto_trimestral USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_productos_is_demo ON public.productos USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_productos_resultado ON public.productos USING btree (resultado_id);

CREATE INDEX idx_recursos_ppto_act ON public.recursos_ppto USING btree (actividad_id, fuente);

CREATE INDEX idx_recursos_ppto_is_demo ON public.recursos_ppto USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_resultados_entidad ON public.resultados USING btree (entidad_id);

CREATE INDEX idx_resultados_is_demo ON public.resultados USING btree (is_demo) WHERE (is_demo = true);

CREATE INDEX idx_resumen_avance_ent_nivel ON public.resumen_avance_ejecucion USING btree (entidad_id, nivel);

CREATE INDEX idx_snapshot_entidad ON public.reasignacion_snapshot USING btree (entidad_id);

CREATE INDEX idx_snapshot_reasignacion ON public.reasignacion_snapshot USING btree (reasignacion_id);

CREATE INDEX idx_tdr_entidad_estado ON public.tdr USING btree (entidad_id, estado);

CREATE INDEX idx_tdr_evento_tdr ON public.tdr_evento USING btree (tdr_id, created_at);

CREATE INDEX idx_tdr_paso_pendiente ON public.tdr_paso USING btree (tdr_id, estado, orden);

CREATE INDEX idx_traz_escrituras_usuario ON public.trazabilidad_actividad USING btree (usuario_id, created_at) WHERE (accion = ANY (ARRAY['INSERT'::text, 'UPDATE'::text, 'UPSERT'::text, 'DELETE'::text, 'INGRESO'::text]));

CREATE INDEX ix_comprobantes_contrato_producto ON public.comprobantes USING btree (contrato_producto_id) WHERE (contrato_producto_id IS NOT NULL);

CREATE INDEX ix_contrato_producto_grano ON public.contrato_producto USING btree (actividad_id, fuente, tipo_gasto_cat_id);

CREATE INDEX ix_mov_reasignacion ON public.reasignacion_movimiento USING btree (reasignacion_id);

CREATE INDEX ix_mov_recurso_ppto ON public.reasignacion_movimiento USING btree (recurso_ppto_id);

CREATE INDEX ix_reporte_cabecera_bandeja ON public.reporte_cabecera USING btree (tipo_reporte, estado);

CREATE INDEX ix_reporte_evento_cab ON public.reporte_evento USING btree (cabecera_id, created_at);

CREATE INDEX ix_reporte_paso_pendiente ON public.reporte_paso USING btree (cabecera_id, estado, orden);

CREATE INDEX observaciones_avance_act_per_idx ON public.observaciones_avance USING btree (actividad_id, periodo);

CREATE UNIQUE INDEX uq_contrato_tdr ON public.contrato USING btree (tdr_id) WHERE (tdr_id IS NOT NULL);

CREATE UNIQUE INDEX uq_innovacion_tipo_grupo_letra ON public.innovacion_tipo USING btree (grupo, letra) WHERE activo;

CREATE UNIQUE INDEX uq_reporte_config_final ON public.reporte_paso_config USING btree (tipo_reporte, mecanismo) WHERE (es_paso_final AND activo);

CREATE UNIQUE INDEX ux_desembolsos_remesa ON public.desembolsos USING btree (entidad_id, num_remesa);

CREATE UNIQUE INDEX ux_reasig_entidad_num ON public.reasignaciones USING btree (entidad_id, num_solicitud) WHERE (num_solicitud IS NOT NULL);
