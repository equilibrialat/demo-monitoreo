-- DEMO-23c · Funciones largas (un paso, Monitoreo). Sin líneas en blanco: el editor SQL corta ahí.
DO $$
DECLARE v_def text; v_new text;
BEGIN
  v_def := pg_get_functiondef('public.fn_previsualizar_reasignacion'::regproc);
  v_new := replace(v_def, $q$jsonb_build_object('orden',1,'perfil_requerido','coordinador_regional',     'es_paso_final',false),$q$,
                          $q$jsonb_build_object('orden',1,'perfil_requerido','responsable_mel','es_paso_final',true)$q$);
  v_new := replace(v_new, $q$jsonb_build_object('orden',2,'perfil_requerido','coordinador_cadenas_valor','es_paso_final',true)$q$, '');
  v_new := replace(v_new, $q$jsonb_build_object('orden',1,'perfil_requerido','asesora_politicas_publicas','es_paso_final',false),$q$,
                          $q$jsonb_build_object('orden',1,'perfil_requerido','responsable_mel','es_paso_final',true)$q$);
  v_new := replace(v_new, $q$jsonb_build_object('orden',2,'perfil_requerido','direccion_general',         'es_paso_final',true)$q$, '');
  IF v_new <> v_def THEN EXECUTE v_new; END IF;
  v_def := pg_get_functiondef('public.fn_tdr_visar_paso'::regproc);
  v_new := replace(v_def, $q$v_paso.perfil_requerido <> 'coordinador_regional'$q$, $q$v_paso.perfil_requerido <> 'responsable_mel'$q$);
  v_new := replace(v_new, 'Solo el CORE puede corregir', 'Solo Monitoreo puede corregir');
  IF v_new <> v_def THEN EXECUTE v_new; END IF;
  v_def := pg_get_functiondef('public.fn_mover_etapa_producto'::regproc);
  v_new := replace(v_def, $q$v_es_core := (v_con.mecanismo = 'B' AND v_perfil = 'coordinador_regional')$q$,
                          $q$v_es_core := (v_perfil = 'responsable_mel')  -- DEMO$q$);
  v_new := replace(v_new, $q$OR (v_con.mecanismo = 'A' AND v_perfil = 'asesora_politicas_publicas');$q$, ';');
  IF v_new <> v_def THEN EXECUTE v_new; END IF;
  IF pg_get_functiondef('public.fn_previsualizar_reasignacion'::regproc) LIKE '%coordinador_regional%'
     OR pg_get_functiondef('public.fn_previsualizar_reasignacion'::regproc) LIKE '%asesora_politicas_publicas%' THEN
    RAISE EXCEPTION 'fn_previsualizar_reasignacion no quedó ajustada';
  END IF;
  IF pg_get_functiondef('public.fn_tdr_visar_paso'::regproc) NOT LIKE '%Solo Monitoreo%' THEN
    RAISE EXCEPTION 'fn_tdr_visar_paso no quedó ajustada';
  END IF;
  IF pg_get_functiondef('public.fn_mover_etapa_producto'::regproc) LIKE '%asesora_politicas_publicas%' THEN
    RAISE EXCEPTION 'fn_mover_etapa_producto no quedó ajustada';
  END IF;
END $$;
