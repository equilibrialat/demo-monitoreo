-- demo-monitoreo · 21 · Versión 2: reportes de las dos entidades nuevas (misma lógica que 10 y 13).
-- Solo para el proyecto Supabase 'demo-monitoreo'. Datos ficticios.
--   Agencia (C, Mec A, atrasada): jul-ago aprobados, set observado por la asesora, oct sin enviar;
--     trimestral Q2 aprobado, Q3 en progreso (no enviado); financiero Q2 aprobado, Q3 enviado.
--   Asociación (D, Mec B, adelantada): jul-oct aprobados; trimestral Q2 y Q3 aprobados;
--     financiero Q2 aprobado, Q3 en revisión.
-- Re-ejecutable: borra y rehace solo los reportes de C y D.
DO $$
DECLARE
  v_ent record; v_act record; v_m int; v_ej numeric; v_i int; v_ctx text; v_cab uuid;
  v_spec record; v_cfg record; v_n int; v_actor record; v_autor text; v_p record; v_q text;
  meses text[] := ARRAY['2026-07','2026-08','2026-09','2026-10'];
  nombres_mes text[] := ARRAY['julio','agosto','setiembre','octubre'];
  ej_c int[][] := ARRAY[[10,12,8,0],[5,6,4,0],[0,0,0,0],[0,0,0,0],[0,0,1,0],[0,0,0,0],[12,10,8,0],[0,0,0,0]];
  ej_d int[][] := ARRAY[[35,40,30,28],[20,18,22,15],[0,0,1,0],[0,1,0,1],[1,0,1,0],[1,1,0,1],[40,45,35,30],[0,0,1,0]];
  descr text[] := ARRAY[
   'En %s se realizaron talleres de fortalecimiento de capacidades en %s con %s participantes (%s mujeres).',
   'En %s se brindó asistencia técnica en %s a %s participantes (%s mujeres), con un plan de mejora firmado por cada unidad productiva.',
   'En %s se avanzó en la propuesta de lineamiento para %s con la mesa técnica. Avance físico del mes: %s (%s).',
   'En %s se trabajó en el proceso de mejora de gestión de %s. Procesos implementados en el mes: %s (%s).',
   'En %s se avanzó con los estudios técnicos de %s. Documentos aprobados en el mes: %s (%s).',
   'En %s se organizaron eventos de articulación en %s con compradores y gobiernos locales. Eventos realizados: %s (%s).',
   'En %s se formó y acompañó a beneficiarios en %s: %s participantes (%s mujeres) en módulos prácticos.',
   'En %s se avanzó en la validación de la herramienta de gestión en %s. Documentos validados en el mes: %s (%s).'];
BEGIN
  FOR v_ent IN SELECT id, mecanismo::text AS mec FROM entidades
               WHERE id IN ('cccccccc-2026-4c00-8000-00000000000c','dddddddd-2026-4d00-8000-00000000000d') LOOP
    v_ctx := CASE WHEN v_ent.mec = 'A' THEN 'las empresas exportadoras de la región' ELSE 'las zonas cafetaleras de la selva alta' END;
    v_autor := (SELECT nombre FROM usuarios WHERE entidad_id = v_ent.id LIMIT 1);

    DELETE FROM reporte_cabecera WHERE entidad_id = v_ent.id;
    DELETE FROM avance_cabecera WHERE entidad_id = v_ent.id;
    DELETE FROM avance_operativo ao USING actividades a, productos p, resultados r
     WHERE a.id = ao.actividad_id AND p.id = a.producto_id AND r.id = p.resultado_id AND r.entidad_id = v_ent.id;
    DELETE FROM avance_trimestral_entidad WHERE entidad_id = v_ent.id;
    DELETE FROM avance_trimestral_producto WHERE producto_id IN (SELECT p.id FROM productos p JOIN resultados r ON r.id = p.resultado_id WHERE r.entidad_id = v_ent.id);

    -- 1. Fichas mensuales por actividad
    v_i := 0;
    FOR v_act IN SELECT a.id, a.unidad_medida FROM actividades a JOIN productos p ON p.id = a.producto_id JOIN resultados r ON r.id = p.resultado_id
                 WHERE r.entidad_id = v_ent.id AND a.requiere_reporte_tecnico ORDER BY a.codigo LOOP
      v_i := v_i + 1;
      FOR v_m IN 1..4 LOOP
        v_ej := CASE WHEN v_ent.mec = 'A' THEN ej_c[v_i][v_m] ELSE ej_d[v_i][v_m] END;
        INSERT INTO avance_operativo (actividad_id, periodo, ejecutado, descripcion_avance, dificultades, medidas_correctivas, oportunidades, estado, is_demo)
        VALUES (v_act.id, meses[v_m], v_ej,
          format(descr[v_i], nombres_mes[v_m], v_ctx, v_ej,
                 CASE WHEN v_act.unidad_medida = 'participantes' THEN round(v_ej * 0.45)::text ELSE v_act.unidad_medida END),
          CASE WHEN v_ent.mec = 'A' THEN 'La firma del convenio con los gremios se demoró y varias actividades no arrancaron.'
               ELSE 'Ninguna relevante en el mes.' END,
          CASE WHEN v_ent.mec = 'A' THEN 'Se acordó con los gremios un calendario de reuniones quincenales para recuperar el atraso.'
               ELSE 'No se requirieron medidas correctivas.' END,
          CASE WHEN v_ent.mec = 'A' THEN 'Ninguna en el mes.'
               ELSE 'Un tostador de Lima pidió muestras de los lotes de mejor puntaje.' END,
          'no_iniciado', false);
      END LOOP;
    END LOOP;

    FOR v_m IN 1..4 LOOP
      INSERT INTO avance_cabecera (entidad_id, periodo, resumen_ejecutivo, prioridades, autor_nombre, is_demo)
      VALUES (v_ent.id, meses[v_m],
        CASE WHEN v_ent.mec = 'A'
          THEN format('En %s el proyecto siguió con atraso: solo avanzaron los talleres con %s. Los productos normativos esperan la instalación de la mesa técnica.', nombres_mes[v_m], v_ctx)
          ELSE format('En %s el proyecto avanzó según lo programado en %s: asistencia técnica, formación de beneficiarios y articulación comercial.', nombres_mes[v_m], v_ctx) END,
        CASE WHEN v_ent.mec = 'A' THEN E'- Instalar la mesa técnica con los gremios.\n- Contratar la consultoría de estudios de mercado.'
             ELSE E'- Cerrar la evaluación de calidad de taza.\n- Preparar la rueda de negocios con compradores.' END,
        v_autor, false);
    END LOOP;

    -- 2. Cabeceras y pasos de visado
    FOR v_spec IN SELECT * FROM (VALUES
        ('mensual','2026-07', 99, false, NULL),
        ('mensual','2026-08', 99, false, NULL),
        ('mensual','2026-09', CASE WHEN v_ent.mec='A' THEN 0 ELSE 99 END, (v_ent.mec='A'),
           'El avance físico de setiembre no coincide con las listas de asistencia adjuntas. Corrige y vuelve a enviar.'),
        ('mensual','2026-10', CASE WHEN v_ent.mec='A' THEN -1 ELSE 99 END, false, NULL),
        ('trimestral','2026-Q2', 99, false, NULL),
        ('trimestral','2026-Q3', CASE WHEN v_ent.mec='A' THEN -1 ELSE 99 END, false, NULL),
        ('trimestral_financiero','2026-Q2', 99, false, NULL),
        ('trimestral_financiero','2026-Q3', CASE WHEN v_ent.mec='A' THEN 0 ELSE 1 END, false, NULL)
      ) AS t(tipo, periodo, visados, observar, comentario)
    LOOP
      CONTINUE WHEN v_spec.visados < 0;  -- -1 = la entidad todavía no lo envía
      INSERT INTO reporte_cabecera (entidad_id, tipo_reporte, periodo, estado, enviado_at, autor_nombre, autor_cargo, is_demo)
      VALUES (v_ent.id, v_spec.tipo::tipo_reporte_noobjecion, v_spec.periodo, 'enviado', now() - interval '12 days', v_autor, 'Coordinación del proyecto', false)
      RETURNING id INTO v_cab;
      INSERT INTO reporte_evento (cabecera_id, accion, actor_nombre, is_demo) VALUES (v_cab, 'enviado', v_autor, false);
      v_n := 0;
      FOR v_cfg IN SELECT * FROM reporte_paso_config
                   WHERE tipo_reporte = v_spec.tipo::tipo_reporte_noobjecion AND mecanismo::text = v_ent.mec AND activo ORDER BY orden LOOP
        v_n := v_n + 1;
        SELECT id, nombre INTO v_actor FROM usuarios WHERE perfil = v_cfg.perfil_requerido LIMIT 1;
        IF v_n <= v_spec.visados THEN
          INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, actor_id, actor_nombre, comentarios, fecha_decision, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, v_cfg.es_paso_final, 'visado', v_actor.id, v_actor.nombre, 'Sin observaciones.', now() - interval '6 days', false);
          INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, 'visado', v_actor.id, v_actor.nombre, 'Sin observaciones.', false);
        ELSIF v_n = v_spec.visados + 1 AND v_spec.observar THEN
          INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, actor_id, actor_nombre, comentarios, fecha_decision, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, v_cfg.es_paso_final, 'observado', v_actor.id, v_actor.nombre, v_spec.comentario, now() - interval '3 days', false);
          INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, 'observado', v_actor.id, v_actor.nombre, v_spec.comentario, false);
        ELSE
          INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, v_cfg.es_paso_final, 'pendiente', false);
        END IF;
      END LOOP;
      UPDATE reporte_cabecera c SET
        estado = CASE WHEN v_spec.observar THEN 'observado' WHEN v_spec.visados >= v_n THEN 'aprobado'
                      WHEN v_spec.visados > 0 THEN 'en_revision' ELSE 'enviado' END::estado_reporte_avance,
        aprobador_nombre = CASE WHEN v_spec.visados >= v_n AND NOT v_spec.observar
                                THEN (SELECT actor_nombre FROM reporte_paso WHERE cabecera_id = v_cab AND es_paso_final LIMIT 1) END,
        fecha_decision = CASE WHEN v_spec.visados >= v_n OR v_spec.observar THEN now() - interval '3 days' END,
        comentarios_decision = CASE WHEN v_spec.observar THEN v_spec.comentario END
      WHERE c.id = v_cab;
      IF v_spec.visados >= v_n AND NOT v_spec.observar THEN
        INSERT INTO reporte_evento (cabecera_id, accion, actor_nombre, is_demo)
        VALUES (v_cab, 'aprobado', (SELECT actor_nombre FROM reporte_paso WHERE cabecera_id = v_cab AND es_paso_final LIMIT 1), false);
      END IF;
    END LOOP;

    -- 3. Contenido del trimestral técnico (Q3 de la Agencia queda en progreso, sin enviar)
    FOREACH v_q IN ARRAY ARRAY['2026-Q2','2026-Q3'] LOOP
      INSERT INTO avance_trimestral_entidad (entidad_id, periodo, resumen_ejecutivo)
      VALUES (v_ent.id, v_q, CASE WHEN v_ent.mec = 'A'
        THEN format('En el trimestre %s el proyecto tuvo un avance bajo. Los talleres con %s se realizaron, pero los productos normativos y los estudios esperan la instalación de la mesa técnica, que depende de la firma del convenio con los gremios.', v_q, v_ctx)
        ELSE format('En el trimestre %s el proyecto superó lo programado en %s: más productores con asistencia técnica, mejor puntaje de taza en los lotes evaluados y dos acuerdos comerciales nuevos.', v_q, v_ctx) END);
      FOR v_p IN SELECT p.id FROM productos p JOIN resultados r ON r.id = p.resultado_id WHERE r.entidad_id = v_ent.id AND p.codigo <> 'P0' ORDER BY p.codigo LOOP
        INSERT INTO avance_trimestral_producto (producto_id, periodo, logros, dificultades, medidas_correctivas, prox_trimestre, oportunidades, estado, autor_nombre, enviado_at, ia_estado)
        VALUES (v_p.id, v_q,
          CASE WHEN v_ent.mec = 'A' THEN 'Se realizaron los talleres previstos con las empresas participantes; el resto de actividades del producto no arrancó.'
               ELSE 'Se cumplieron las metas del trimestre y se adelantaron actividades del siguiente.' END,
          CASE WHEN v_ent.mec = 'A' THEN 'La firma del convenio con los gremios se demoró más de lo previsto.'
               ELSE 'Ninguna relevante.' END,
          CASE WHEN v_ent.mec = 'A' THEN 'Reuniones quincenales con los gremios y reprogramación del cronograma.'
               ELSE 'No se requirieron.' END,
          CASE WHEN v_ent.mec = 'A' THEN 'Instalar la mesa técnica y contratar los estudios de mercado.'
               ELSE 'Rueda de negocios con compradores y cierre de la evaluación de calidad.' END,
          CASE WHEN v_ent.mec = 'A' THEN 'La cámara de comercio ofreció su sala para las reuniones de la mesa técnica.'
               ELSE 'Un tostador de Lima pidió muestras de los mejores lotes.' END,
          (CASE WHEN v_ent.mec = 'A' AND v_q = '2026-Q3' THEN 'en_progreso' ELSE 'enviado' END)::estado_reporte_avance,
          v_autor, CASE WHEN v_ent.mec = 'A' AND v_q = '2026-Q3' THEN NULL ELSE now() - interval '12 days' END, 'sin_iniciar');
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

-- 4. Cobertura e innovaciones de C y D, proporcionales al ritmo de cada una (C ×0.3, D ×1.8)
DO $$
DECLARE v_ent record; v_q text; v_reg uuid; f numeric;
BEGIN
  FOR v_ent IN SELECT id, mecanismo::text mec FROM entidades WHERE id IN ('cccccccc-2026-4c00-8000-00000000000c','dddddddd-2026-4d00-8000-00000000000d') LOOP
    SELECT region_id INTO v_reg FROM entidad_region WHERE entidad_id = v_ent.id LIMIT 1;
    f := CASE WHEN v_ent.mec='A' THEN 0.3 ELSE 1.8 END;
    FOREACH v_q IN ARRAY ARRAY['2026-Q2','2026-Q3'] LOOP
      INSERT INTO cobertura_trimestral_v2 (entidad_id, periodo_trimestre, region_id, categoria_id, bloque, pide_parcelas, pide_especificar, hombres, mujeres, hombres_capacitados, mujeres_capacitadas, temas_capacitacion)
      SELECT v_ent.id, v_q, v_reg, id, 'personas', false, false,
             round(CASE letra WHEN 'a' THEN 62 ELSE 9 END*f), round(CASE letra WHEN 'a' THEN 48 ELSE 7 END*f),
             round(CASE letra WHEN 'a' THEN 40 ELSE 9 END*f), round(CASE letra WHEN 'a' THEN 33 ELSE 7 END*f),
             CASE WHEN v_ent.mec='A' THEN 'Gestión comercial, requisitos de exportación y costeo' ELSE 'Manejo de cafetal, cosecha selectiva, beneficio húmedo y catación' END
      FROM cobertura_categoria WHERE bloque='personas' AND letra IN ('a','d') ON CONFLICT DO NOTHING;
      INSERT INTO cobertura_trimestral_v2 (entidad_id, periodo_trimestre, region_id, categoria_id, bloque, pide_parcelas, pide_especificar, cantidad)
      SELECT v_ent.id, v_q, v_reg, id, 'organizaciones', false, false, CASE WHEN v_ent.mec='A' THEN 1 ELSE CASE letra WHEN 'a' THEN 6 ELSE 4 END END
      FROM cobertura_categoria WHERE bloque='organizaciones' AND letra IN ('a','b') ON CONFLICT DO NOTHING;
      IF v_ent.mec='B' THEN
        INSERT INTO cobertura_trimestral_v2 (entidad_id, periodo_trimestre, region_id, categoria_id, bloque, pide_parcelas, pide_especificar, hectareas, practica)
        SELECT v_ent.id, v_q, v_reg, id, 'superficie', false, false, 210, 'Renovación de cafetales con variedades tolerantes a roya y manejo de sombra.'
        FROM cobertura_categoria WHERE bloque='superficie' AND letra='a' ON CONFLICT DO NOTHING;
        INSERT INTO innovacion_trimestral (entidad_id, periodo_trimestre, tipo_innovacion_id, cantidad, estado, detalle)
        SELECT v_ent.id, v_q, id, 1, CASE WHEN v_q='2026-Q2' THEN 'Implementado' ELSE 'Escalado' END,
               'Secado solar en camas africanas con registro de humedad por lote, adoptado por tres organizaciones.'
        FROM innovacion_tipo WHERE grupo='innovacion' AND letra='c' ON CONFLICT DO NOTHING;
        INSERT INTO innovacion_trimestral (entidad_id, periodo_trimestre, tipo_innovacion_id, cantidad, estado, detalle)
        SELECT v_ent.id, v_q, id, 3, 'Operativo', 'Tres parcelas demostrativas de renovación de cafetal con registro de rendimientos.'
        FROM innovacion_tipo WHERE grupo='espacio' AND letra='a' ON CONFLICT DO NOTHING;
      ELSE
        INSERT INTO innovacion_trimestral (entidad_id, periodo_trimestre, tipo_innovacion_id, cantidad, estado, detalle)
        SELECT v_ent.id, v_q, id, 1, 'Disenado', 'Ventanilla única de orientación al exportador, en diseño con los gremios.'
        FROM innovacion_tipo WHERE grupo='innovacion' AND letra='c' ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END LOOP;
END $$;
