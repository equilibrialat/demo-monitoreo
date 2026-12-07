-- DEMO-23b · Cadenas de un solo paso (Monitoreo) en las funciones.
-- Complementa 23: en el editor SQL el bloque que reescribía las funciones no
-- se aplicó. Aquí van las funciones explícitas y reemplazos de texto exactos.
-- Proyecto Supabase: demo-monitoreo (waybiccwmrrbdvudhlug). Se puede correr
-- más de una vez.

-- Reasignaciones: un solo paso, Monitoreo da la no objeción y aplica
CREATE OR REPLACE FUNCTION public.fn_enviar_reasignacion(p_id uuid)
 RETURNS reasignaciones
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cab  reasignaciones;
    v_cls  record;
    v_proc procedimiento_reasignacion;
BEGIN
    SELECT * INTO v_cab FROM reasignaciones WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La solicitud % no existe', p_id;
    END IF;
    IF v_cab.estado <> 'borrador' THEN
        RAISE EXCEPTION 'Solo se puede enviar una solicitud en borrador (estado actual: %)', v_cab.estado;
    END IF;

    PERFORM fn_validar_reasignacion(p_id);

    SELECT * INTO v_cls FROM v_reasignacion_clasificada WHERE reasignacion_id = p_id;
    v_proc := v_cls.procedimiento;

    IF v_proc = 'monitoreo' THEN
        RETURN fn_aplicar_reasignacion(
            p_id, v_cab.solicitante_id, v_cab.solicitante_nombre,
            'Aplicación automática (procedimiento monitoreo)'
        );
    END IF;

    UPDATE reasignaciones
       SET estado = 'enviada', fecha_envio = now()
     WHERE id = p_id
     RETURNING * INTO v_cab;

    -- DEMO: un solo paso, Monitoreo da la no objeción y aplica
    INSERT INTO reasignacion_paso (reasignacion_id, orden, perfil_requerido, es_paso_final)
    VALUES (p_id, 1, 'responsable_mel', true);

    RETURN v_cab;
END;
$function$;

-- TDR: todo lo visa solo Monitoreo
CREATE OR REPLACE FUNCTION public.fn_tdr_calcular_cadena(p_monto numeric, p_estrategica boolean)
 RETURNS TABLE(orden smallint, perfil_requerido perfil_usuario, es_paso_final boolean, tramo smallint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  -- DEMO: un paso, Monitoreo
  orden := 1::smallint;
  perfil_requerido := 'responsable_mel';
  es_paso_final := true;
  tramo := fn_tdr_tramo(p_monto, p_estrategica);
  RETURN NEXT;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_tdr_calcular_cadena_mec(p_mecanismo mecanismo_tipo, p_monto numeric, p_estrategica boolean)
 RETURNS TABLE(orden smallint, perfil_requerido perfil_usuario, es_paso_final boolean, tramo smallint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  -- DEMO: misma cadena para las dos modalidades (un paso, Monitoreo)
  RETURN QUERY SELECT * FROM fn_tdr_calcular_cadena(p_monto, p_estrategica);
END;
$function$;

-- Funciones largas: reemplazos de texto exactos (sin expresiones regulares)
DO $$
DECLARE v_def text; v_new text;
BEGIN
  -- Vista previa de reasignaciones
  v_def := pg_get_functiondef('public.fn_previsualizar_reasignacion'::regproc);
  v_new := replace(v_def, $q$jsonb_build_object('orden',1,'perfil_requerido','coordinador_regional',     'es_paso_final',false),$q$,
                          $q$jsonb_build_object('orden',1,'perfil_requerido','responsable_mel','es_paso_final',true)$q$);
  v_new := replace(v_new, $q$jsonb_build_object('orden',2,'perfil_requerido','coordinador_cadenas_valor','es_paso_final',true)$q$, '');
  v_new := replace(v_new, $q$jsonb_build_object('orden',1,'perfil_requerido','asesora_politicas_publicas','es_paso_final',false),$q$,
                          $q$jsonb_build_object('orden',1,'perfil_requerido','responsable_mel','es_paso_final',true)$q$);
  v_new := replace(v_new, $q$jsonb_build_object('orden',2,'perfil_requerido','direccion_general',         'es_paso_final',true)$q$, '');
  IF v_new <> v_def THEN EXECUTE v_new; END IF;

  -- TDR: corregir la marca de estratégica la hace Monitoreo
  v_def := pg_get_functiondef('public.fn_tdr_visar_paso'::regproc);
  v_new := replace(v_def, $q$v_paso.perfil_requerido <> 'coordinador_regional'$q$, $q$v_paso.perfil_requerido <> 'responsable_mel'$q$);
  v_new := replace(v_new, 'Solo el CORE puede corregir', 'Solo Monitoreo puede corregir');
  IF v_new <> v_def THEN EXECUTE v_new; END IF;

  -- Tablero de productos: Monitoreo da la no objeción en las dos modalidades
  v_def := pg_get_functiondef('public.fn_mover_etapa_producto'::regproc);
  v_new := replace(v_def, $q$v_es_core := (v_con.mecanismo = 'B' AND v_perfil = 'coordinador_regional')$q$,
                          $q$v_es_core := (v_perfil = 'responsable_mel')  -- DEMO$q$);
  v_new := replace(v_new, $q$OR (v_con.mecanismo = 'A' AND v_perfil = 'asesora_politicas_publicas');$q$, ';');
  IF v_new <> v_def THEN EXECUTE v_new; END IF;

  -- Comprobación: si algo no quedó, no se guarda nada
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
