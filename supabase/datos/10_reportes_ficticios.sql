-- demo-monitoreo · 10 · Reportes ficticios (mensuales, trimestrales, financieros) con sus pasos de visado
-- Adaptado de P255 (mensuales), P257 (próximos pasos) y P86 (envíos y pasos) de la plataforma real.
-- Solo para el proyecto Supabase 'demo-monitoreo'. Idempotente: borra y rehace los reportes de las 2 entidades demo.
DO $$
DECLARE
  v_ent record; v_act record; v_m int; v_per text; v_mes text; v_ej numeric; v_i int;
  v_ctx text; v_cab uuid; v_mec text; v_spec record; v_cfg record; v_n int; v_actor record;
  meses text[] := ARRAY['2026-07','2026-08','2026-09','2026-10'];
  nombres_mes text[] := ARRAY['julio','agosto','setiembre','octubre'];
  -- ejecutado por actividad (1..8) y mes (jul..oct)
  ej int[][] := ARRAY[[30,35,25,20],[15,10,20,12],[0,0,0,0],[0,1,0,0],[0,1,1,0],[1,0,1,1],[30,40,25,20],[0,0,0,0]];
  descr text[] := ARRAY[
   'En %s se realizaron talleres de fortalecimiento de capacidades en %s con %s participantes (%s mujeres). Se aplicó una prueba de entrada y salida; la nota promedio subió de 10 a 14.',
   'En %s se brindó asistencia técnica en campo en %s a %s participantes (%s mujeres). Cada visita dejó un plan de mejora firmado por el productor y el técnico.',
   'En %s se avanzó en la redacción de la propuesta de lineamiento para %s con la mesa técnica. Se revisaron los capítulos pendientes y se incorporaron los comentarios recibidos. Avance físico del mes: %s (%s).',
   'En %s se trabajó en el proceso de mejora de gestión de %s. Se mapearon los pasos, se eliminaron duplicidades y se validó el nuevo flujo con el personal. Procesos implementados en el mes: %s (%s).',
   'En %s se avanzó con los estudios técnicos de %s: términos de referencia, levantamiento de información y revisión de borradores. Documentos aprobados en el mes: %s (%s).',
   'En %s se organizaron eventos de difusión y articulación en %s con organizaciones, compradores y gobiernos locales. Eventos realizados en el mes: %s (%s).',
   'En %s se formó y acompañó a beneficiarios en %s: %s participantes (%s mujeres) en módulos prácticos y réplicas comunales.',
   'En %s se avanzó en la validación de la herramienta de gestión con dos organizaciones de %s. Se recogieron mejoras de los usuarios y se ajustó la guía de uso. Documentos validados en el mes: %s (%s).'];
  dific text[] := ARRAY[
   'Las lluvias dificultaron el acceso a algunas zonas altas durante la segunda quincena.',
   'Parte de los participantes coincidió con actividades de cosecha y la asistencia bajó.',
   'La revisión de la contraparte tomó más tiempo del previsto.',
   'Ninguna relevante en el mes.'];
  medida text[] := ARRAY[
   'Se reprogramaron las visitas pendientes para la primera semana del mes siguiente.',
   'Se coordinaron nuevas fechas con las juntas directivas de las organizaciones.',
   'Se acordó un plazo máximo de cinco días hábiles para los comentarios.',
   'No se requirieron medidas correctivas.'];
  oport text[] := ARRAY[
   'El gobierno local ofreció su auditorio y movilidad para las siguientes actividades.',
   'Una empresa compradora pidió conocer a las organizaciones participantes.',
   'Otra organización pidió replicar la experiencia en su zona.',
   'Ninguna en el mes.'];
BEGIN
  FOR v_ent IN SELECT id, mecanismo::text AS mec FROM entidades WHERE nombre LIKE '%(demo)' ORDER BY mecanismo LOOP
    v_ctx := CASE WHEN v_ent.mec = 'A' THEN 'las oficinas zonales del instituto' ELSE 'las zonas cacaoteras del valle' END;

    -- limpieza idempotente
    DELETE FROM reporte_cabecera WHERE entidad_id = v_ent.id;
    DELETE FROM avance_cabecera WHERE entidad_id = v_ent.id;
    DELETE FROM avance_operativo ao USING actividades a, productos p, resultados r
     WHERE a.id = ao.actividad_id AND p.id = a.producto_id AND r.id = p.resultado_id AND r.entidad_id = v_ent.id;

    -- 1. Fichas mensuales por actividad técnica (adaptado de P255)
    v_i := 0;
    FOR v_act IN SELECT a.id, a.codigo, a.unidad_medida FROM actividades a JOIN productos p ON p.id = a.producto_id
                 JOIN resultados r ON r.id = p.resultado_id
                 WHERE r.entidad_id = v_ent.id AND a.requiere_reporte_tecnico ORDER BY a.codigo LOOP
      v_i := v_i + 1;
      FOR v_m IN 1..4 LOOP
        v_ej := ej[v_i][v_m];
        INSERT INTO avance_operativo (actividad_id, periodo, ejecutado, descripcion_avance, dificultades,
                                      medidas_correctivas, oportunidades, estado, is_demo)
        VALUES (v_act.id, meses[v_m], v_ej,
          format(descr[v_i], nombres_mes[v_m], v_ctx, v_ej,
                 CASE WHEN v_act.unidad_medida = 'participantes' THEN round(v_ej * 0.45)::text ELSE v_act.unidad_medida END),
          dific[1 + (v_i + v_m) % 4], medida[1 + (v_i + v_m) % 4], oport[1 + (v_i * 2 + v_m) % 4],
          'no_iniciado', true);
      END LOOP;
    END LOOP;

    -- 2. Resumen ejecutivo y próximos pasos por mes (adaptado de P257)
    FOR v_m IN 1..4 LOOP
      INSERT INTO avance_cabecera (entidad_id, periodo, resumen_ejecutivo, prioridades, autor_nombre, is_demo)
      VALUES (v_ent.id, meses[v_m],
        format('En %s el proyecto avanzó en el Resultado 1 con talleres y asistencia técnica en %s, y en el Resultado 2 con la formación de beneficiarios y eventos de articulación. Los productos normativos y de gestión siguen su cronograma con la mesa técnica.', nombres_mes[v_m], v_ctx),
        E'- Completar las visitas de asistencia técnica reprogramadas.\n- Presentar a la mesa técnica los capítulos pendientes de la propuesta de lineamiento.\n- Preparar el siguiente evento de articulación con compradores y gobiernos locales.',
        (SELECT nombre FROM usuarios WHERE entidad_id = v_ent.id LIMIT 1), true);
    END LOOP;

    -- 3. Cabeceras de reporte y pasos de visado (adaptado de P86)
    FOR v_spec IN SELECT * FROM (VALUES
        -- tipo, periodo, cuántos pasos visados, observar el siguiente paso, comentario
        ('mensual','2026-07', 99, false, NULL),
        ('mensual','2026-08', 99, false, NULL),
        ('mensual','2026-09', 99, false, NULL),
        ('mensual','2026-10', CASE WHEN v_ent.mec='B' THEN 1 ELSE 0 END, false, NULL),
        ('trimestral','2026-Q2', 99, false, NULL),
        ('trimestral','2026-Q3', 0, (v_ent.mec='B'), 'Revisar la desagregación por sexo de los participantes del Resultado 2 y completar los medios de verificación.'),
        ('trimestral_financiero','2026-Q2', 99, false, NULL),
        ('trimestral_financiero','2026-Q3', CASE WHEN v_ent.mec='A' THEN 99 ELSE 0 END, false, NULL)
      ) AS t(tipo, periodo, visados, observar, comentario)
    LOOP
      INSERT INTO reporte_cabecera (entidad_id, tipo_reporte, periodo, estado, enviado_at, autor_nombre, autor_cargo, is_demo)
      VALUES (v_ent.id, v_spec.tipo::tipo_reporte_noobjecion, v_spec.periodo, 'enviado', now() - interval '10 days',
              (SELECT nombre FROM usuarios WHERE entidad_id = v_ent.id LIMIT 1), 'Coordinación del proyecto', true)
      RETURNING id INTO v_cab;
      INSERT INTO reporte_evento (cabecera_id, accion, actor_nombre, is_demo)
      VALUES (v_cab, 'enviado', (SELECT nombre FROM usuarios WHERE entidad_id = v_ent.id LIMIT 1), true);

      v_n := 0;
      FOR v_cfg IN SELECT * FROM reporte_paso_config
                   WHERE tipo_reporte = v_spec.tipo::tipo_reporte_noobjecion AND mecanismo::text = v_ent.mec AND activo
                   ORDER BY orden LOOP
        v_n := v_n + 1;
        SELECT id, nombre INTO v_actor FROM usuarios WHERE perfil = v_cfg.perfil_requerido LIMIT 1;
        IF v_n <= v_spec.visados THEN
          INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, actor_id, actor_nombre, comentarios, fecha_decision, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, v_cfg.es_paso_final, 'visado', v_actor.id, v_actor.nombre, 'Sin observaciones.', now() - interval '5 days', true);
          INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, 'visado', v_actor.id, v_actor.nombre, 'Sin observaciones.', true);
        ELSIF v_n = v_spec.visados + 1 AND v_spec.observar THEN
          INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, actor_id, actor_nombre, comentarios, fecha_decision, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, v_cfg.es_paso_final, 'observado', v_actor.id, v_actor.nombre, v_spec.comentario, now() - interval '2 days', true);
          INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, 'observado', v_actor.id, v_actor.nombre, v_spec.comentario, true);
        ELSE
          INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, is_demo)
          VALUES (v_cab, v_cfg.orden, v_cfg.perfil_requerido, v_cfg.es_paso_final, 'pendiente', true);
        END IF;
      END LOOP;

      -- estado de la cabecera según sus pasos
      UPDATE reporte_cabecera c SET
        estado = CASE
          WHEN v_spec.observar THEN 'observado'
          WHEN v_spec.visados >= v_n THEN 'aprobado'
          WHEN v_spec.visados > 0 THEN 'en_revision'
          ELSE 'enviado' END::estado_reporte_avance,
        aprobador_nombre = CASE WHEN v_spec.visados >= v_n AND NOT v_spec.observar
                                THEN (SELECT actor_nombre FROM reporte_paso WHERE cabecera_id = v_cab AND es_paso_final LIMIT 1) END,
        fecha_decision = CASE WHEN v_spec.visados >= v_n OR v_spec.observar THEN now() - interval '2 days' END,
        comentarios_decision = CASE WHEN v_spec.observar THEN v_spec.comentario END
      WHERE c.id = v_cab;
      IF v_spec.visados >= v_n AND NOT v_spec.observar THEN
        INSERT INTO reporte_evento (cabecera_id, accion, actor_nombre, is_demo)
        VALUES (v_cab, 'aprobado', (SELECT actor_nombre FROM reporte_paso WHERE cabecera_id = v_cab AND es_paso_final LIMIT 1), true);
      END IF;
    END LOOP;
  END LOOP;
END $$;

SELECT e.nombre, c.tipo_reporte, c.periodo, c.estado,
       (SELECT string_agg(p.orden || ' ' || p.perfil_requerido || ' ' || p.estado, ' → ' ORDER BY p.orden) FROM reporte_paso p WHERE p.cabecera_id = c.id) AS pasos
FROM reporte_cabecera c JOIN entidades e ON e.id = c.entidad_id
ORDER BY e.mecanismo, c.tipo_reporte, c.periodo;
