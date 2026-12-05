-- demo-monitoreo · estructura SIN DATOS · parte 06_triggers_y_rls
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

CREATE TRIGGER trg_meta_adic_updated_at BEFORE UPDATE ON public.actividad_meta_adicional FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER alerta_pref_set_updated_at BEFORE UPDATE ON public.alerta_preferencia_usuario FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER alerta_regla_set_updated_at BEFORE UPDATE ON public.alerta_regla FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_set_creada_por BEFORE INSERT ON public.alertas FOR EACH ROW EXECUTE FUNCTION fn_set_creada_por();

CREATE TRIGGER trg_bancos_valida_candado BEFORE INSERT OR DELETE OR UPDATE ON public.auxiliar_bancos FOR EACH ROW EXECUTE FUNCTION fn_bancos_valida_y_candado();

CREATE TRIGGER trg_bancos_valida_candado BEFORE INSERT OR DELETE OR UPDATE ON public.auxiliar_bancos_apertura FOR EACH ROW EXECUTE FUNCTION fn_bancos_valida_y_candado();

CREATE TRIGGER trg_abp_antes_de_guardar BEFORE INSERT OR UPDATE ON public.auxiliar_bancos_pendiente FOR EACH ROW EXECUTE FUNCTION fn_abp_antes_de_guardar();

CREATE TRIGGER trg_avance_meta_adic_updated_at BEFORE UPDATE ON public.avance_meta_adicional FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_autocierre_observacion AFTER UPDATE ON public.avance_operativo FOR EACH ROW EXECUTE FUNCTION trg_autocierre_observacion();

CREATE TRIGGER trg_avance_op_updated_at BEFORE UPDATE ON public.avance_operativo FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_ate_updated_at BEFORE UPDATE ON public.avance_trimestral_entidad FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_cov2_updated_at BEFORE UPDATE ON public.cobertura_trimestral_v2 FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_bloquea_imputacion_en_ruta BEFORE INSERT OR DELETE OR UPDATE ON public.comprobante_imputacion FOR EACH ROW EXECUTE FUNCTION fn_bloquea_imputacion_en_ruta();

CREATE TRIGGER trg_a_periodo_desde_fecha_comprobante BEFORE INSERT OR UPDATE ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_periodo_desde_fecha();

CREATE TRIGGER trg_bloquea_del_comprobante_en_ruta BEFORE DELETE ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_financiero_en_ruta();

CREATE TRIGGER trg_bloquea_ins_comprobante_en_ruta BEFORE INSERT ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_financiero_en_ruta();

CREATE TRIGGER trg_bloquea_upd_comprobante_en_ruta BEFORE UPDATE ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_financiero_en_ruta();

CREATE TRIGGER trg_check_linea_comprobante BEFORE INSERT OR UPDATE OF actividad_id, fuente, tipo_gasto, socio, fecha, nota_regularizacion ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_check_linea_comprobante();

CREATE TRIGGER trg_check_producto_cerrado BEFORE INSERT OR UPDATE OF contrato_producto_id ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_check_producto_cerrado();

CREATE TRIGGER trg_check_sobregiro_entregable BEFORE INSERT OR UPDATE ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_check_sobregiro_entregable();

CREATE TRIGGER trg_comprobante_reportado AFTER INSERT OR DELETE OR UPDATE OF contrato_producto_id ON public.comprobantes FOR EACH ROW EXECUTE FUNCTION fn_trg_comprobante_reportado();

CREATE TRIGGER trg_bancos_valida_candado BEFORE INSERT OR DELETE OR UPDATE ON public.conciliacion_bancaria FOR EACH ROW EXECUTE FUNCTION fn_bancos_valida_y_candado();

CREATE TRIGGER trg_bancos_valida_candado BEFORE INSERT OR DELETE OR UPDATE ON public.conciliacion_partida FOR EACH ROW EXECUTE FUNCTION fn_bancos_valida_y_candado();

CREATE TRIGGER trg_conector_mel_updated BEFORE UPDATE ON public.conector_mel FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_consolidado_mel_updated BEFORE UPDATE ON public.consolidado_mel FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_contenido_seco_updated_at BEFORE UPDATE ON public.contenido_seco FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_a_contrato_tc_defecto BEFORE INSERT OR UPDATE ON public.contrato FOR EACH ROW EXECUTE FUNCTION fn_contrato_tc_defecto();

CREATE TRIGGER trg_bloquea_borrado_contrato BEFORE DELETE ON public.contrato FOR EACH ROW EXECUTE FUNCTION fn_bloquea_borrado_contrato();

CREATE TRIGGER trg_bloquea_edicion_contrato BEFORE UPDATE ON public.contrato FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_contrato();

CREATE TRIGGER trg_contrato_registra_conversion AFTER INSERT OR UPDATE OF tdr_id ON public.contrato FOR EACH ROW EXECUTE FUNCTION fn_contrato_registra_conversion();

CREATE TRIGGER trg_contrato_valida_tdr BEFORE INSERT OR UPDATE OF tdr_id, mecanismo, entidad_id ON public.contrato FOR EACH ROW EXECUTE FUNCTION fn_contrato_valida_tdr();

CREATE TRIGGER trg_z_check_sobrecompromiso_tc AFTER UPDATE OF tc_referencia ON public.contrato FOR EACH ROW EXECUTE FUNCTION fn_check_sobrecompromiso_tc_contrato();

CREATE TRIGGER trg_bloquea_edicion_contrato_producto BEFORE UPDATE ON public.contrato_producto FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_contrato_producto();

CREATE TRIGGER trg_check_sobrecompromiso BEFORE INSERT OR UPDATE OF monto_soles, monto_usd, actividad_id, tipo_gasto_cat_id, fuente, nombre_socio, ejecutado_pre_corte ON public.contrato_producto FOR EACH ROW EXECUTE FUNCTION fn_check_sobrecompromiso_contrato_producto();

CREATE TRIGGER trg_check_tipo_gasto_mecanismo BEFORE INSERT OR UPDATE ON public.contrato_producto FOR EACH ROW EXECUTE FUNCTION fn_check_tipo_gasto_mecanismo();

CREATE TRIGGER trg_normaliza_estado_producto BEFORE INSERT ON public.contrato_producto FOR EACH ROW EXECUTE FUNCTION fn_normaliza_estado_producto();

CREATE TRIGGER trg_autocierre_contrato_vencer AFTER UPDATE ON public.contratos FOR EACH ROW EXECUTE FUNCTION trg_autocierre_contrato_vencer();

CREATE TRIGGER trg_contratos_updated_at BEFORE UPDATE ON public.contratos FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_contrib_ind_prog_updated BEFORE UPDATE ON public.contribucion_indicador_programa FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_autocierre_desembolso AFTER UPDATE ON public.desembolsos FOR EACH ROW EXECUTE FUNCTION trg_autocierre_desembolso();

CREATE TRIGGER trg_ejecucion_updated_at BEFORE UPDATE ON public.ejecucion FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_encuesta_congelada BEFORE DELETE OR UPDATE ON public.encuesta FOR EACH ROW EXECUTE FUNCTION fn_trg_encuesta_congelada();

CREATE TRIGGER trg_encuesta_entidad_congelada BEFORE INSERT OR DELETE OR UPDATE ON public.encuesta_entidad FOR EACH ROW EXECUTE FUNCTION fn_trg_encuesta_hijo_congelado();

CREATE TRIGGER trg_encuesta_pregunta_congelada BEFORE INSERT OR DELETE OR UPDATE ON public.encuesta_pregunta FOR EACH ROW EXECUTE FUNCTION fn_trg_encuesta_hijo_congelado();

CREATE TRIGGER trg_encuesta_respuesta_inmutable BEFORE DELETE OR UPDATE ON public.encuesta_respuesta FOR EACH ROW EXECUTE FUNCTION fn_trg_encuesta_respuesta_inmutable();

CREATE TRIGGER trg_encuesta_respuesta_item_inmutable BEFORE DELETE OR UPDATE ON public.encuesta_respuesta_item FOR EACH ROW EXECUTE FUNCTION fn_trg_encuesta_respuesta_inmutable();

CREATE TRIGGER trg_entidades_updated_at BEFORE UPDATE ON public.entidades FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_externo_mel_updated BEFORE UPDATE ON public.indicador_externo_mel FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_catalogo_updated_at BEFORE UPDATE ON public.indicadores_programa_catalogo FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_meta_trim_rec_updated_at BEFORE UPDATE ON public.meta_trimestral_recurso FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER observaciones_avance_updated_at BEFORE UPDATE ON public.observaciones_avance FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_parametros_seco_updated_at BEFORE UPDATE ON public.parametros_seco FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER tg_mov_inmutable BEFORE INSERT OR UPDATE ON public.reasignacion_movimiento FOR EACH ROW EXECUTE FUNCTION trg_mov_inmutable();

CREATE TRIGGER tg_reasig_defaults BEFORE INSERT ON public.reasignaciones FOR EACH ROW EXECUTE FUNCTION trg_reasig_defaults();

CREATE TRIGGER tg_reasig_numero BEFORE INSERT OR UPDATE OF estado ON public.reasignaciones FOR EACH ROW EXECUTE FUNCTION trg_reasig_numerar();

CREATE TRIGGER tg_reasig_updated_at BEFORE UPDATE ON public.reasignaciones FOR EACH ROW EXECUTE FUNCTION trg_reasig_set_updated_at();

CREATE TRIGGER trg_financiero_exige_pdf_firmado BEFORE UPDATE OF estado ON public.reporte_cabecera FOR EACH ROW EXECUTE FUNCTION fn_financiero_exige_pdf_firmado();

CREATE TRIGGER trg_reporte_cabecera_updated BEFORE UPDATE ON public.reporte_cabecera FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_sync_semestral_anual AFTER UPDATE OF estado ON public.reporte_cabecera FOR EACH ROW EXECUTE FUNCTION fn_sync_semestral_anual();

CREATE TRIGGER trg_tdr_antes_de_insertar BEFORE INSERT ON public.tdr FOR EACH ROW EXECUTE FUNCTION fn_tdr_antes_de_insertar();

CREATE TRIGGER trg_tdr_guardian BEFORE UPDATE ON public.tdr FOR EACH ROW EXECUTE FUNCTION fn_tdr_guardian();

CREATE TRIGGER trg_a_periodo_desde_fecha_cnm BEFORE INSERT OR UPDATE ON public.valorizaciones_cnm FOR EACH ROW EXECUTE FUNCTION fn_periodo_desde_fecha();

CREATE TRIGGER trg_bloquea_del_valorizacion_en_ruta BEFORE DELETE ON public.valorizaciones_cnm FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_financiero_en_ruta();

CREATE TRIGGER trg_bloquea_ins_cnm_en_ruta BEFORE INSERT ON public.valorizaciones_cnm FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_financiero_en_ruta();

CREATE TRIGGER trg_bloquea_upd_valorizacion_en_ruta BEFORE UPDATE ON public.valorizaciones_cnm FOR EACH ROW EXECUTE FUNCTION fn_bloquea_edicion_financiero_en_ruta();

CREATE TRIGGER trg_check_linea_valorizacion BEFORE INSERT OR UPDATE OF actividad_id, tipo_gasto, socio, importe_usd, costo_unitario_usd, cantidad, fecha_inicio, fecha_fin, nota_regularizacion, costo_unitario_soles, tipo_cambio, importe_soles ON public.valorizaciones_cnm FOR EACH ROW EXECUTE FUNCTION fn_check_linea_valorizacion();

ALTER TABLE public.actividad_meta_adicional ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.actividad_metas_anuales ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.actividades ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.alerta_preferencia_usuario ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.alerta_regla ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.alertas ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_error_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_query_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.area_estrategica_catalogo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.auxiliar_bancos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.auxiliar_bancos_apertura ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.auxiliar_bancos_pendiente ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_cabecera ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_cobertura ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_evidencia ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_indicador ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_meta_adicional ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_operativo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_trimestral_entidad ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.avance_trimestral_producto ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.clase_documento ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cobertura_categoria ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cobertura_tipo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cobertura_trimestral ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cobertura_trimestral_v2 ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.comprobante_imputacion ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.comprobantes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conciliacion_bancaria ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conciliacion_partida ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conector_mel ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conector_mel_vinculo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.consolidado_mel ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contenido_seco ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contrato ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contrato_producto ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contrato_producto_historial ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contratos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contribucion_indicador_detalle ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.contribucion_indicador_programa ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.core_entidad ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cronograma ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.demo_seed_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.desembolsos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ejec_anual ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ejec_trimestral ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ejecucion ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.encuesta ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.encuesta_entidad ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.encuesta_pregunta ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.encuesta_respuesta ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.encuesta_respuesta_item ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.entidad_region ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.entidades ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.gastos_admin ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.impersonation_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.indicador_entidad_asignacion ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.indicador_externo_mel ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.indicador_resultado ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.indicadores_programa_catalogo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.informe_anual ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.innovacion_tipo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.innovacion_trimestral ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meta_trimestral ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meta_trimestral_recurso ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.observaciones ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.observaciones_avance ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.parametros_seco ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.perfiles_cnm ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ppto_trimestral ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.producto_conocimiento ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reasignacion_movimiento ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reasignacion_paso ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reasignacion_snapshot ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reasignaciones ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.recursos_ppto ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.region ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reglas_reasignacion ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reporte_cabecera ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reporte_evento ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reporte_paso ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reporte_paso_config ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.resultados ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.resumen_avance_ejecucion ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.socios ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tdr ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tdr_evento ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tdr_paso ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tdr_producto ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tipo_gasto_catalogo ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tipos_gasto ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tipos_gasto_alias ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.trazabilidad_actividad ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.uso_enlace_publico ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.valorizaciones_cnm ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.visibilidad_widgets_seco ENABLE ROW LEVEL SECURITY;

CREATE POLICY admin_full_access ON public.actividad_meta_adicional AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY ver_metas_adicionales ON public.actividad_meta_adicional AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_de_actividad(actividad_id))));

CREATE POLICY admin_full_access ON public.actividad_metas_anuales AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_metas_anuales ON public.actividad_metas_anuales AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id())));

CREATE POLICY ver_metas_anuales ON public.actividad_metas_anuales AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY admin_full_access ON public.actividades AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_actividades ON public.actividades AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(id) = get_user_entidad_id())));

CREATE POLICY ver_actividades ON public.actividades AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_de_actividad(id))));

CREATE POLICY alerta_pref_delete ON public.alerta_preferencia_usuario AS PERMISSIVE FOR DELETE TO authenticated USING ((user_id = auth.uid()));

CREATE POLICY alerta_pref_insert ON public.alerta_preferencia_usuario AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));

CREATE POLICY alerta_pref_select ON public.alerta_preferencia_usuario AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));

CREATE POLICY alerta_pref_update ON public.alerta_preferencia_usuario AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

CREATE POLICY alerta_regla_delete ON public.alerta_regla AS PERMISSIVE FOR DELETE TO authenticated USING ((get_user_perfil() = ANY (ARRAY['admin'::perfil_usuario, 'direccion_general'::perfil_usuario])));

CREATE POLICY alerta_regla_insert ON public.alerta_regla AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((get_user_perfil() = ANY (ARRAY['admin'::perfil_usuario, 'direccion_general'::perfil_usuario, 'responsable_mel'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'coordinador_regional'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario, 'asesora_politicas_publicas'::perfil_usuario])));

CREATE POLICY alerta_regla_select ON public.alerta_regla AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY alerta_regla_update ON public.alerta_regla AS PERMISSIVE FOR UPDATE TO authenticated USING ((get_user_perfil() = ANY (ARRAY['admin'::perfil_usuario, 'direccion_general'::perfil_usuario, 'responsable_mel'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'coordinador_regional'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario, 'asesora_politicas_publicas'::perfil_usuario])));

CREATE POLICY actualizar_alertas ON public.alertas AS PERMISSIVE FOR UPDATE TO authenticated USING (((get_user_perfil() = ANY (ARRAY['coordinador_regional'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'asesora_politicas_publicas'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario, 'responsable_mel'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario, 'admin'::perfil_usuario])) OR (destinatario_user_id = auth.uid()) OR (creada_por = auth.uid())));

CREATE POLICY admin_full_access ON public.alertas AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY eliminar_alertas ON public.alertas AS PERMISSIVE FOR DELETE TO authenticated USING (is_admin());

CREATE POLICY insertar_alertas ON public.alertas AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((((origen = 'sistema'::text) AND is_admin()) OR ((origen = 'gestor'::text) AND (creada_por = auth.uid()) AND (get_user_perfil() = ANY (ARRAY['admin'::perfil_usuario, 'direccion_general'::perfil_usuario, 'responsable_mel'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'coordinador_regional'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario, 'asesora_politicas_publicas'::perfil_usuario]))) OR ((origen = 'usuario'::text) AND (creada_por = auth.uid()) AND (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())) OR (destinatario_user_id = auth.uid())))));

CREATE POLICY ver_alertas ON public.alertas AS PERMISSIVE FOR SELECT TO authenticated USING (((entidad_id IS NULL) OR puede_ver_entidad(entidad_id) OR (destinatario_user_id = auth.uid()) OR (creada_por = auth.uid())));

CREATE POLICY ver_error_logs_admin ON public.app_error_logs AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());

CREATE POLICY ver_query_logs_admin ON public.app_query_logs AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());

CREATE POLICY area_estrategica_admin ON public.area_estrategica_catalogo AS PERMISSIVE FOR ALL TO public USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY area_estrategica_select ON public.area_estrategica_catalogo AS PERMISSIVE FOR SELECT TO public USING (true);

CREATE POLICY admin_audit_log ON public.audit_log AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY admin_auxiliar_bancos ON public.auxiliar_bancos AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_auxiliar_bancos ON public.auxiliar_bancos AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_auxiliar_bancos ON public.auxiliar_bancos AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_auxiliar_bancos_apertura ON public.auxiliar_bancos_apertura AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_auxiliar_bancos_apertura ON public.auxiliar_bancos_apertura AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_auxiliar_bancos_apertura ON public.auxiliar_bancos_apertura AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_auxiliar_bancos_pendiente ON public.auxiliar_bancos_pendiente AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY gestionar_auxiliar_bancos_pendiente ON public.auxiliar_bancos_pendiente AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()))) WITH CHECK (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_auxiliar_bancos_pendiente ON public.auxiliar_bancos_pendiente AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY avance_cabecera_select ON public.avance_cabecera AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY avance_cabecera_write ON public.avance_cabecera AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()))));

CREATE POLICY avance_cobertura_select ON public.avance_cobertura AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY avance_cobertura_write ON public.avance_cobertura AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id()))));

CREATE POLICY avance_evidencia_select ON public.avance_evidencia AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY avance_evidencia_write ON public.avance_evidencia AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id()))));

CREATE POLICY admin_avance_indicador ON public.avance_indicador AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_avance_indicador ON public.avance_indicador AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (( SELECT indicador_resultado.entidad_id
   FROM indicador_resultado
  WHERE (indicador_resultado.id = avance_indicador.indicador_id)) = get_user_entidad_id())));

CREATE POLICY ver_avance_indicador ON public.avance_indicador AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(( SELECT indicador_resultado.entidad_id
   FROM indicador_resultado
  WHERE (indicador_resultado.id = avance_indicador.indicador_id))));

CREATE POLICY admin_full_access ON public.avance_meta_adicional AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY avance_meta_adicional_select ON public.avance_meta_adicional AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(( SELECT m.actividad_id
   FROM actividad_meta_adicional m
  WHERE (m.id = avance_meta_adicional.actividad_meta_id)))));

CREATE POLICY avance_meta_adicional_write ON public.avance_meta_adicional AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(( SELECT m.actividad_id
   FROM actividad_meta_adicional m
  WHERE (m.id = avance_meta_adicional.actividad_meta_id))) = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(( SELECT m.actividad_id
   FROM actividad_meta_adicional m
  WHERE (m.id = avance_meta_adicional.actividad_meta_id))) = get_user_entidad_id()))));

CREATE POLICY admin_full_access ON public.avance_operativo AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY avance_operativo_select ON public.avance_operativo AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY avance_operativo_write ON public.avance_operativo AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id()))));

CREATE POLICY avance_trim_ent_select ON public.avance_trimestral_entidad AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY avance_trim_ent_write ON public.avance_trimestral_entidad AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()))));

CREATE POLICY avance_trim_prod_select ON public.avance_trimestral_producto AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_producto(producto_id)));

CREATE POLICY avance_trim_prod_write ON public.avance_trimestral_producto AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_producto(producto_id) = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_producto(producto_id) = get_user_entidad_id()))));

CREATE POLICY clase_documento_lectura ON public.clase_documento AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY cobertura_categoria_select ON public.cobertura_categoria AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY cobertura_categoria_write ON public.cobertura_categoria AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY cobertura_tipo_admin ON public.cobertura_tipo AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY cobertura_tipo_lectura ON public.cobertura_tipo AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() IS NOT NULL));

CREATE POLICY cobertura_trimestral_select ON public.cobertura_trimestral AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY cobertura_trimestral_write ON public.cobertura_trimestral AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()))));

CREATE POLICY cobertura_trimestral_v2_select ON public.cobertura_trimestral_v2 AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY cobertura_trimestral_v2_write ON public.cobertura_trimestral_v2 AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()))));

CREATE POLICY admin_full_access ON public.comprobante_imputacion AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY borrar_comprobante_imputacion ON public.comprobante_imputacion AS PERMISSIVE FOR DELETE TO authenticated USING (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND puede_ver_entidad(( SELECT d.entidad_id
   FROM desembolsos d
  WHERE (d.id = comprobante_imputacion.desembolso_id))) AND ((get_user_perfil() <> 'entidad_implementadora'::perfil_usuario) OR (( SELECT d.entidad_id
   FROM desembolsos d
  WHERE (d.id = comprobante_imputacion.desembolso_id)) = get_user_entidad_id()))));

CREATE POLICY editar_comprobante_imputacion ON public.comprobante_imputacion AS PERMISSIVE FOR UPDATE TO authenticated USING (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND puede_ver_entidad(( SELECT d.entidad_id
   FROM desembolsos d
  WHERE (d.id = comprobante_imputacion.desembolso_id))) AND ((get_user_perfil() <> 'entidad_implementadora'::perfil_usuario) OR (( SELECT d.entidad_id
   FROM desembolsos d
  WHERE (d.id = comprobante_imputacion.desembolso_id)) = get_user_entidad_id()))));

CREATE POLICY insertar_comprobante_imputacion ON public.comprobante_imputacion AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND puede_ver_entidad(( SELECT d.entidad_id
   FROM desembolsos d
  WHERE (d.id = comprobante_imputacion.desembolso_id))) AND ((get_user_perfil() <> 'entidad_implementadora'::perfil_usuario) OR (( SELECT d.entidad_id
   FROM desembolsos d
  WHERE (d.id = comprobante_imputacion.desembolso_id)) = get_user_entidad_id()))));

CREATE POLICY ver_comprobante_imputacion ON public.comprobante_imputacion AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(( SELECT d.entidad_id
   FROM desembolsos d
  WHERE (d.id = comprobante_imputacion.desembolso_id)))));

CREATE POLICY admin_full_access ON public.comprobantes AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY borrar_comprobantes ON public.comprobantes AS PERMISSIVE FOR DELETE TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(COALESCE(actividad_id, ( SELECT cp.actividad_id
   FROM contrato_producto cp
  WHERE (cp.id = comprobantes.contrato_producto_id)))) = get_user_entidad_id())));

CREATE POLICY editar_comprobantes ON public.comprobantes AS PERMISSIVE FOR UPDATE TO authenticated USING (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND puede_ver_entidad(entidad_de_actividad(COALESCE(actividad_id, ( SELECT cp.actividad_id
   FROM contrato_producto cp
  WHERE (cp.id = comprobantes.contrato_producto_id))))))) WITH CHECK (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND puede_ver_entidad(entidad_de_actividad(COALESCE(actividad_id, ( SELECT cp.actividad_id
   FROM contrato_producto cp
  WHERE (cp.id = comprobantes.contrato_producto_id)))))));

CREATE POLICY insertar_comprobantes ON public.comprobantes AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND ((actividad_id IS NULL) OR puede_ver_entidad(entidad_de_actividad(actividad_id)))));

CREATE POLICY ver_comprobantes ON public.comprobantes AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_de_actividad(actividad_id))));

CREATE POLICY ver_comprobantes_admin ON public.comprobantes AS PERMISSIVE FOR SELECT TO authenticated USING (((get_user_perfil() = 'responsable_administracion'::perfil_usuario) OR (get_user_perfil() = 'direccion_general'::perfil_usuario) OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (actividad_id IN ( SELECT a.id
   FROM ((actividades a
     JOIN productos p ON ((p.id = a.producto_id)))
     JOIN resultados r ON ((r.id = p.resultado_id)))
  WHERE (r.entidad_id = get_user_entidad_id()))))));

CREATE POLICY admin_conciliacion_bancaria ON public.conciliacion_bancaria AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_conciliacion_bancaria ON public.conciliacion_bancaria AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_conciliacion_bancaria ON public.conciliacion_bancaria AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_conciliacion_partida ON public.conciliacion_partida AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_conciliacion_partida ON public.conciliacion_partida AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (( SELECT conciliacion_bancaria.entidad_id
   FROM conciliacion_bancaria
  WHERE (conciliacion_bancaria.id = conciliacion_partida.conciliacion_id)) = get_user_entidad_id())));

CREATE POLICY ver_conciliacion_partida ON public.conciliacion_partida AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(( SELECT conciliacion_bancaria.entidad_id
   FROM conciliacion_bancaria
  WHERE (conciliacion_bancaria.id = conciliacion_partida.conciliacion_id))));

CREATE POLICY conector_lectura_autenticados ON public.conector_mel AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY conector_mel_admin_escribe ON public.conector_mel AS PERMISSIVE FOR ALL TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY conector_vinculo_lectura_autenticados ON public.conector_mel_vinculo AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY conector_vinculo_mel_admin_escribe ON public.conector_mel_vinculo AS PERMISSIVE FOR ALL TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY consolidado_lectura_autenticados ON public.consolidado_mel AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY consolidado_mel_admin_escribe ON public.consolidado_mel AS PERMISSIVE FOR ALL TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY contenido_seco_select ON public.contenido_seco AS PERMISSIVE FOR SELECT TO public USING ((es_rol_mel_o_admin(auth.uid()) OR (get_user_perfil() = 'direccion_general'::perfil_usuario)));

CREATE POLICY contenido_seco_write ON public.contenido_seco AS PERMISSIVE FOR ALL TO public USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY admin_contrato ON public.contrato AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_contrato ON public.contrato AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_contrato ON public.contrato AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_id)));

CREATE POLICY admin_contrato_producto ON public.contrato_producto AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_contrato_producto ON public.contrato_producto AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (( SELECT contrato.entidad_id
   FROM contrato
  WHERE (contrato.id = contrato_producto.contrato_id)) = get_user_entidad_id())));

CREATE POLICY ver_contrato_producto ON public.contrato_producto AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(( SELECT contrato.entidad_id
   FROM contrato
  WHERE (contrato.id = contrato_producto.contrato_id)))));

CREATE POLICY ver_contrato_producto_historial ON public.contrato_producto_historial AS PERMISSIVE FOR SELECT TO public USING ((is_admin() OR puede_ver_entidad(entidad_id)));

CREATE POLICY admin_full_access ON public.contratos AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY entidad_ver_contratos ON public.contratos AS PERMISSIVE FOR SELECT TO authenticated USING (((get_user_perfil() <> 'entidad_implementadora'::perfil_usuario) OR (actividad_id IN ( SELECT a.id
   FROM ((actividades a
     JOIN productos p ON ((p.id = a.producto_id)))
     JOIN resultados r ON ((r.id = p.resultado_id)))
  WHERE (r.entidad_id = get_user_entidad_id())))));

CREATE POLICY ver_contratos ON public.contratos AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY det_escritura_solo_mel_admin ON public.contribucion_indicador_detalle AS PERMISSIVE FOR ALL TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY det_lectura_via_cabecera ON public.contribucion_indicador_detalle AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM contribucion_indicador_programa c
  WHERE ((c.id = contribucion_indicador_detalle.contribucion_id) AND ((c.entidad_id = get_user_entidad_id()) OR es_rol_mel_o_admin(auth.uid()))))));

CREATE POLICY contrib_lectura_por_perfil ON public.contribucion_indicador_programa AS PERMISSIVE FOR SELECT TO authenticated USING ((es_rol_mel_o_admin(auth.uid()) OR (get_user_perfil() = ANY (ARRAY['direccion_general'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'asesora_politicas_publicas'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario])) OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())) OR ((get_user_perfil() = 'coordinador_regional'::perfil_usuario) AND puede_ver_entidad(entidad_id))));

CREATE POLICY contrib_mel_admin_borra ON public.contribucion_indicador_programa AS PERMISSIVE FOR DELETE TO authenticated USING (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY contrib_responsable_actualiza ON public.contribucion_indicador_programa AS PERMISSIVE FOR UPDATE TO authenticated USING (((estado <> 'aprobado'::text) AND (EXISTS ( SELECT 1
   FROM indicadores_programa_catalogo cat
  WHERE ((cat.codigo = contribucion_indicador_programa.indicador_codigo) AND (cat.rol_responsable = get_user_perfil())))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM indicadores_programa_catalogo cat
  WHERE ((cat.codigo = contribucion_indicador_programa.indicador_codigo) AND (cat.rol_responsable = get_user_perfil())))));

CREATE POLICY contrib_responsable_inserta ON public.contribucion_indicador_programa AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM indicadores_programa_catalogo cat
  WHERE ((cat.codigo = contribucion_indicador_programa.indicador_codigo) AND (cat.rol_responsable = get_user_perfil())))));

CREATE POLICY contrib_solo_mel_admin_actualiza ON public.contribucion_indicador_programa AS PERMISSIVE FOR UPDATE TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY contrib_solo_mel_admin_inserta ON public.contribucion_indicador_programa AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY core_entidad_admin_all ON public.core_entidad AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY core_entidad_lectura_supervision ON public.core_entidad AS PERMISSIVE FOR SELECT TO authenticated USING ((get_user_perfil() = ANY (ARRAY['coordinador_cadenas_valor'::perfil_usuario, 'responsable_mel'::perfil_usuario, 'direccion_general'::perfil_usuario])));

CREATE POLICY core_entidad_self_read ON public.core_entidad AS PERMISSIVE FOR SELECT TO authenticated USING ((usuario_id = auth.uid()));

CREATE POLICY admin_full_access ON public.cronograma AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_cronograma ON public.cronograma AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id())));

CREATE POLICY ver_cronograma ON public.cronograma AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY admin_demo_seed_log ON public.demo_seed_log AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY admin_full_access ON public.desembolsos AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY entidad_editar_desembolsos ON public.desembolsos AS PERMISSIVE FOR UPDATE TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY entidad_insertar_desembolsos ON public.desembolsos AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY gestionar_desembolsos ON public.desembolsos AS PERMISSIVE FOR ALL TO authenticated USING ((get_user_perfil() = ANY (ARRAY['responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario])));

CREATE POLICY ver_desembolsos ON public.desembolsos AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_id)));

CREATE POLICY admin_full_access ON public.ejec_anual AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_ejec_anual ON public.ejec_anual AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_recurso(( SELECT ejecucion.recurso_ppto_id
   FROM ejecucion
  WHERE (ejecucion.id = ejec_anual.ejecucion_id))) = get_user_entidad_id())));

CREATE POLICY ver_ejec_anual ON public.ejec_anual AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_recurso(( SELECT ejecucion.recurso_ppto_id
   FROM ejecucion
  WHERE (ejecucion.id = ejec_anual.ejecucion_id)))));

CREATE POLICY admin_full_access ON public.ejec_trimestral AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_ejec_trimestral ON public.ejec_trimestral AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_recurso(( SELECT ejecucion.recurso_ppto_id
   FROM ejecucion
  WHERE (ejecucion.id = ejec_trimestral.ejecucion_id))) = get_user_entidad_id())));

CREATE POLICY ver_ejec_trimestral ON public.ejec_trimestral AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_recurso(( SELECT ejecucion.recurso_ppto_id
   FROM ejecucion
  WHERE (ejecucion.id = ejec_trimestral.ejecucion_id)))));

CREATE POLICY admin_full_access ON public.ejecucion AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_ejecucion ON public.ejecucion AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_recurso(recurso_ppto_id) = get_user_entidad_id())));

CREATE POLICY ver_ejecucion ON public.ejecucion AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_de_recurso(recurso_ppto_id))));

CREATE POLICY encuesta_admin_all ON public.encuesta AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY encuesta_entidad_select ON public.encuesta AS PERMISSIVE FOR SELECT TO authenticated USING (((estado = ANY (ARRAY['publicada'::encuesta_estado, 'cerrada'::encuesta_estado])) AND fn_encuesta_es_destinataria(id, get_user_entidad_id())));

CREATE POLICY encuesta_entidad_admin_all ON public.encuesta_entidad AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY encuesta_pregunta_admin_all ON public.encuesta_pregunta AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY encuesta_pregunta_entidad_select ON public.encuesta_pregunta AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM encuesta e
  WHERE ((e.id = encuesta_pregunta.encuesta_id) AND (e.estado = ANY (ARRAY['publicada'::encuesta_estado, 'cerrada'::encuesta_estado])) AND fn_encuesta_es_destinataria(e.id, get_user_entidad_id())))));

CREATE POLICY encuesta_respuesta_admin_select ON public.encuesta_respuesta AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());

CREATE POLICY encuesta_respuesta_entidad_select ON public.encuesta_respuesta AS PERMISSIVE FOR SELECT TO authenticated USING ((entidad_id = get_user_entidad_id()));

CREATE POLICY encuesta_resp_item_admin_select ON public.encuesta_respuesta_item AS PERMISSIVE FOR SELECT TO authenticated USING (is_admin());

CREATE POLICY encuesta_resp_item_entidad_select ON public.encuesta_respuesta_item AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM encuesta_respuesta r
  WHERE ((r.id = encuesta_respuesta_item.respuesta_id) AND (r.entidad_id = get_user_entidad_id())))));

CREATE POLICY entidad_region_select ON public.entidad_region AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY entidad_region_write ON public.entidad_region AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY admin_full_access ON public.entidades AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY editar_entidades ON public.entidades AS PERMISSIVE FOR ALL TO authenticated USING ((get_user_perfil() = ANY (ARRAY['coordinador_cadenas_valor'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])));

CREATE POLICY ver_entidades ON public.entidades AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(id)));

CREATE POLICY admin_full_access ON public.gastos_admin AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_gastos_admin ON public.gastos_admin AS PERMISSIVE FOR ALL TO authenticated USING ((get_user_perfil() = ANY (ARRAY['responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])));

CREATE POLICY ver_gastos_admin ON public.gastos_admin AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_impersonation_log ON public.impersonation_log AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY asig_lectura_por_perfil ON public.indicador_entidad_asignacion AS PERMISSIVE FOR SELECT TO authenticated USING ((es_rol_mel_o_admin(auth.uid()) OR (get_user_perfil() = ANY (ARRAY['direccion_general'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'asesora_politicas_publicas'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario])) OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())) OR ((get_user_perfil() = 'coordinador_regional'::perfil_usuario) AND puede_ver_entidad(entidad_id))));

CREATE POLICY asig_mel_admin_escribe ON public.indicador_entidad_asignacion AS PERMISSIVE FOR ALL TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY externo_lectura_autenticados ON public.indicador_externo_mel AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY externo_mel_admin_escribe ON public.indicador_externo_mel AS PERMISSIVE FOR ALL TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY admin_indicador_resultado ON public.indicador_resultado AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_indicador_resultado ON public.indicador_resultado AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY supervisor_alta_indicador_resultado ON public.indicador_resultado AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((get_user_perfil() = ANY (ARRAY['asesora_politicas_publicas'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario])));

CREATE POLICY supervisor_edita_indicador_resultado ON public.indicador_resultado AS PERMISSIVE FOR UPDATE TO authenticated USING ((get_user_perfil() = ANY (ARRAY['asesora_politicas_publicas'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario]))) WITH CHECK ((get_user_perfil() = ANY (ARRAY['asesora_politicas_publicas'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario])));

CREATE POLICY ver_indicador_resultado ON public.indicador_resultado AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY catalogo_lectura_autenticados ON public.indicadores_programa_catalogo AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY catalogo_mel_admin_escribe ON public.indicadores_programa_catalogo AS PERMISSIVE FOR ALL TO authenticated USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY admin_informe_anual ON public.informe_anual AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_informe_anual ON public.informe_anual AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_informe_anual ON public.informe_anual AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY innovacion_tipo_admin ON public.innovacion_tipo AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY innovacion_tipo_lectura ON public.innovacion_tipo AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY innovacion_trimestral_select ON public.innovacion_trimestral AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY innovacion_trimestral_write ON public.innovacion_trimestral AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()))));

CREATE POLICY admin_full_access ON public.meta_trimestral AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY ver_meta_trimestral ON public.meta_trimestral AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY admin_full_access ON public.meta_trimestral_recurso AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY ver_meta_trimestral_recurso ON public.meta_trimestral_recurso AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY admin_observaciones ON public.observaciones AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_observaciones ON public.observaciones AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_observaciones ON public.observaciones AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_full_access ON public.observaciones_avance AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY editar_observaciones ON public.observaciones_avance AS PERMISSIVE FOR ALL TO authenticated USING ((get_user_perfil() = ANY (ARRAY['coordinador_regional'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario, 'asesora_politicas_publicas'::perfil_usuario, 'responsable_mel'::perfil_usuario, 'direccion_general'::perfil_usuario])));

CREATE POLICY responder_observaciones ON public.observaciones_avance AS PERMISSIVE FOR UPDATE TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (actividad_id IN ( SELECT a.id
   FROM ((actividades a
     JOIN productos p ON ((p.id = a.producto_id)))
     JOIN resultados r ON ((r.id = p.resultado_id)))
  WHERE (r.entidad_id = get_user_entidad_id())))));

CREATE POLICY ver_observaciones ON public.observaciones_avance AS PERMISSIVE FOR SELECT TO authenticated USING ((actividad_id IN ( SELECT a.id
   FROM ((actividades a
     JOIN productos p ON ((p.id = a.producto_id)))
     JOIN resultados r ON ((r.id = p.resultado_id)))
  WHERE puede_ver_entidad(r.entidad_id))));

CREATE POLICY parametros_seco_select ON public.parametros_seco AS PERMISSIVE FOR SELECT TO public USING ((es_rol_mel_o_admin(auth.uid()) OR (get_user_perfil() = 'direccion_general'::perfil_usuario)));

CREATE POLICY parametros_seco_write ON public.parametros_seco AS PERMISSIVE FOR ALL TO public USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE POLICY admin_full_access ON public.perfiles_cnm AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY editar_perfiles_cnm ON public.perfiles_cnm AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'coordinador_regional'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND puede_ver_entidad(entidad_id))) WITH CHECK (((get_user_perfil() = ANY (ARRAY['entidad_implementadora'::perfil_usuario, 'coordinador_regional'::perfil_usuario, 'coordinador_cadenas_valor'::perfil_usuario, 'gestor_mecanismo_a'::perfil_usuario, 'responsable_administracion'::perfil_usuario, 'direccion_general'::perfil_usuario])) AND puede_ver_entidad(entidad_id)));

CREATE POLICY ver_perfiles_cnm ON public.perfiles_cnm AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_full_access ON public.ppto_trimestral AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_ppto_trimestral ON public.ppto_trimestral AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_recurso(recurso_ppto_id) = get_user_entidad_id())));

CREATE POLICY ver_ppto_trimestral ON public.ppto_trimestral AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_recurso(recurso_ppto_id)));

CREATE POLICY producto_conocimiento_select ON public.producto_conocimiento AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_de_actividad(actividad_id)));

CREATE POLICY producto_conocimiento_write ON public.producto_conocimiento AS PERMISSIVE FOR ALL TO authenticated USING ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id())))) WITH CHECK ((is_admin() OR ((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id()))));

CREATE POLICY admin_full_access ON public.productos AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_productos ON public.productos AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (( SELECT resultados.entidad_id
   FROM resultados
  WHERE (resultados.id = productos.resultado_id)) = get_user_entidad_id())));

CREATE POLICY ver_productos ON public.productos AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(( SELECT resultados.entidad_id
   FROM resultados
  WHERE (resultados.id = productos.resultado_id)))));

CREATE POLICY admin_reasignacion_movimiento ON public.reasignacion_movimiento AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_reasignacion_movimiento ON public.reasignacion_movimiento AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (( SELECT reasignaciones.entidad_id
   FROM reasignaciones
  WHERE (reasignaciones.id = reasignacion_movimiento.reasignacion_id)) = get_user_entidad_id())));

CREATE POLICY ver_reasignacion_movimiento ON public.reasignacion_movimiento AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(( SELECT reasignaciones.entidad_id
   FROM reasignaciones
  WHERE (reasignaciones.id = reasignacion_movimiento.reasignacion_id))));

CREATE POLICY admin_reasignacion_paso ON public.reasignacion_paso AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_reasignacion_paso ON public.reasignacion_paso AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (( SELECT reasignaciones.entidad_id
   FROM reasignaciones
  WHERE (reasignaciones.id = reasignacion_paso.reasignacion_id)) = get_user_entidad_id())));

CREATE POLICY ver_reasignacion_paso ON public.reasignacion_paso AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(( SELECT reasignaciones.entidad_id
   FROM reasignaciones
  WHERE (reasignaciones.id = reasignacion_paso.reasignacion_id))));

CREATE POLICY admin_reasignacion_snapshot ON public.reasignacion_snapshot AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_reasignacion_snapshot ON public.reasignacion_snapshot AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_reasignacion_snapshot ON public.reasignacion_snapshot AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_reasignaciones ON public.reasignaciones AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_reasignaciones ON public.reasignaciones AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_reasignaciones ON public.reasignaciones AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_full_access ON public.recursos_ppto AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_recursos_ppto ON public.recursos_ppto AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_de_actividad(actividad_id) = get_user_entidad_id())));

CREATE POLICY ver_recursos_ppto ON public.recursos_ppto AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_de_actividad(actividad_id))));

CREATE POLICY region_select ON public.region AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY region_write ON public.region AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY admin_reglas_reasignacion ON public.reglas_reasignacion AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY ver_reglas_reasignacion ON public.reglas_reasignacion AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY reporte_cabecera_admin_write ON public.reporte_cabecera AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY reporte_cabecera_select ON public.reporte_cabecera AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY reporte_evento_admin_write ON public.reporte_evento AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY reporte_evento_select ON public.reporte_evento AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM reporte_cabecera c
  WHERE ((c.id = reporte_evento.cabecera_id) AND puede_ver_entidad(c.entidad_id)))));

CREATE POLICY reporte_paso_admin_write ON public.reporte_paso AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY reporte_paso_select ON public.reporte_paso AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM reporte_cabecera c
  WHERE ((c.id = reporte_paso.cabecera_id) AND puede_ver_entidad(c.entidad_id)))));

CREATE POLICY reporte_paso_config_admin_write ON public.reporte_paso_config AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY reporte_paso_config_select ON public.reporte_paso_config AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY admin_full_access ON public.resultados AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY ver_resultados ON public.resultados AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_id)));

CREATE POLICY resumen_avance_admin ON public.resumen_avance_ejecucion AS PERMISSIVE FOR ALL TO public USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY resumen_avance_sel ON public.resumen_avance_ejecucion AS PERMISSIVE FOR SELECT TO public USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_socios ON public.socios AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_socios ON public.socios AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_socios ON public.socios AS PERMISSIVE FOR SELECT TO authenticated USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_system_config ON public.system_config AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY read_system_config_authenticated ON public.system_config AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() IS NOT NULL));

CREATE POLICY admin_tdr ON public.tdr AS PERMISSIVE FOR ALL TO public USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY borrar_tdr ON public.tdr AS PERMISSIVE FOR DELETE TO public USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()) AND (estado = 'borrador'::estado_tdr)));

CREATE POLICY crear_tdr ON public.tdr AS PERMISSIVE FOR INSERT TO public WITH CHECK (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY editar_tdr ON public.tdr AS PERMISSIVE FOR UPDATE TO public USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id()) AND (estado = ANY (ARRAY['borrador'::estado_tdr, 'observado'::estado_tdr])))) WITH CHECK (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_tdr ON public.tdr AS PERMISSIVE FOR SELECT TO public USING (puede_ver_entidad(entidad_id));

CREATE POLICY admin_tdr_evento ON public.tdr_evento AS PERMISSIVE FOR ALL TO public USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY ver_tdr_evento ON public.tdr_evento AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM tdr t
  WHERE ((t.id = tdr_evento.tdr_id) AND puede_ver_entidad(t.entidad_id)))));

CREATE POLICY admin_tdr_paso ON public.tdr_paso AS PERMISSIVE FOR ALL TO public USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY ver_tdr_paso ON public.tdr_paso AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM tdr t
  WHERE ((t.id = tdr_paso.tdr_id) AND puede_ver_entidad(t.entidad_id)))));

CREATE POLICY admin_tdr_producto ON public.tdr_producto AS PERMISSIVE FOR ALL TO public USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY gestionar_tdr_producto ON public.tdr_producto AS PERMISSIVE FOR ALL TO public USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (EXISTS ( SELECT 1
   FROM tdr t
  WHERE ((t.id = tdr_producto.tdr_id) AND (t.entidad_id = get_user_entidad_id()) AND (t.estado = ANY (ARRAY['borrador'::estado_tdr, 'observado'::estado_tdr]))))))) WITH CHECK (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (EXISTS ( SELECT 1
   FROM tdr t
  WHERE ((t.id = tdr_producto.tdr_id) AND (t.entidad_id = get_user_entidad_id()) AND (t.estado = ANY (ARRAY['borrador'::estado_tdr, 'observado'::estado_tdr])))))));

CREATE POLICY ver_tdr_producto ON public.tdr_producto AS PERMISSIVE FOR SELECT TO public USING ((EXISTS ( SELECT 1
   FROM tdr t
  WHERE ((t.id = tdr_producto.tdr_id) AND puede_ver_entidad(t.entidad_id)))));

CREATE POLICY admin_tipo_gasto_catalogo ON public.tipo_gasto_catalogo AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY ver_tipo_gasto_catalogo ON public.tipo_gasto_catalogo AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY admin_tipos_gasto ON public.tipos_gasto AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY ver_tipos_gasto ON public.tipos_gasto AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY admin_tipos_gasto_alias ON public.tipos_gasto_alias AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY ver_tipos_gasto_alias ON public.tipos_gasto_alias AS PERMISSIVE FOR SELECT TO authenticated USING (true);

CREATE POLICY admin_all_trazabilidad ON public.trazabilidad_actividad AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY admin_all_uso_enlace ON public.uso_enlace_publico AS PERMISSIVE FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

CREATE POLICY admin_full_access_usuarios ON public.usuarios AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY usuarios_self_select ON public.usuarios AS PERMISSIVE FOR SELECT TO authenticated USING ((id = auth.uid()));

CREATE POLICY admin_valorizaciones_cnm ON public.valorizaciones_cnm AS PERMISSIVE FOR ALL TO authenticated USING (is_admin());

CREATE POLICY gestionar_valorizaciones_cnm ON public.valorizaciones_cnm AS PERMISSIVE FOR ALL TO authenticated USING (((get_user_perfil() = 'entidad_implementadora'::perfil_usuario) AND (entidad_id = get_user_entidad_id())));

CREATE POLICY ver_valorizaciones_cnm ON public.valorizaciones_cnm AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT ve_todas_las_entidades() AS ve_todas_las_entidades) OR puede_ver_entidad(entidad_id)));

CREATE POLICY widgets_seco_select ON public.visibilidad_widgets_seco AS PERMISSIVE FOR SELECT TO public USING ((es_rol_mel_o_admin(auth.uid()) OR (get_user_perfil() = 'direccion_general'::perfil_usuario)));

CREATE POLICY widgets_seco_write ON public.visibilidad_widgets_seco AS PERMISSIVE FOR ALL TO public USING (es_rol_mel_o_admin(auth.uid())) WITH CHECK (es_rol_mel_o_admin(auth.uid()));

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_auth_user();

INSERT INTO storage.buckets (id, name, public) VALUES ('evidencias-avance', 'evidencias-avance', false) ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public) VALUES ('reportes-firmados', 'reportes-firmados', false) ON CONFLICT (id) DO NOTHING;
