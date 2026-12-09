-- demo-monitoreo · 25 · Fase 1 (9-dic-2026): IA simulada del trimestral y mensuales nov-dic.
-- Solo para el proyecto Supabase 'demo-monitoreo' (waybiccwmrrbdvudhlug). Datos ficticios.
--   1. Enciende la propuesta de redacción con IA (la hace la simulación del navegador,
--      src/lib/demo-ia-trimestral.ts; no hay función de IA real en la demo).
--   2. Instituto (Entidad A): octubre aprobado y noviembre-diciembre aprobados, para que
--      su trimestral del 4.º trimestre quede listo para correr la IA en vivo.
--   3. Q3 de Instituto, Cooperativa y Asociación con la IA ya corrida (propuesta,
--      preguntas respondidas e incorporación). La Agencia queda sin IA: su setiembre
--      está observado y muestra el aviso de bloqueo.
-- Sin DELETE. Re-ejecutable: ON CONFLICT DO NOTHING y updates que solo tocan lo que falta.
-- Para el editor SQL: sin líneas en blanco dentro de los bloques.
INSERT INTO system_config (key, value) VALUES ('trimestral.ia_habilitada', '"todas"'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
DO $$
DECLARE
  v_ent uuid := 'c5a8a359-4efd-4104-95dc-ceaabdd6eda1';
  v_mel record; v_autor text; v_cab uuid; v_m text; v_nom text; v_f numeric;
  meses text[] := ARRAY['2026-11','2026-12'];
  nombres text[] := ARRAY['noviembre','diciembre'];
  factor numeric[] := ARRAY[1.1, 0.8];
BEGIN
  SELECT id, nombre INTO v_mel FROM usuarios WHERE perfil = 'responsable_mel' LIMIT 1;
  v_autor := (SELECT nombre FROM usuarios WHERE entidad_id = v_ent LIMIT 1);
  -- Octubre: Monitoreo da la no objeción (un solo peldaño en la demo).
  SELECT id INTO v_cab FROM reporte_cabecera WHERE entidad_id = v_ent AND tipo_reporte = 'mensual' AND periodo = '2026-10';
  IF v_cab IS NOT NULL AND EXISTS (SELECT 1 FROM reporte_cabecera WHERE id = v_cab AND estado <> 'aprobado') THEN
    UPDATE reporte_paso SET estado = 'visado', actor_id = v_mel.id, actor_nombre = v_mel.nombre,
      comentarios = 'Sin observaciones.', fecha_decision = now() - interval '2 days'
    WHERE cabecera_id = v_cab AND estado = 'pendiente';
    INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
    VALUES (v_cab, 1, 'responsable_mel', 'visado', v_mel.id, v_mel.nombre, 'Sin observaciones.', false);
    UPDATE reporte_cabecera SET estado = 'aprobado', aprobador_nombre = v_mel.nombre, fecha_decision = now() - interval '2 days'
    WHERE id = v_cab;
    INSERT INTO reporte_evento (cabecera_id, accion, actor_nombre, is_demo) VALUES (v_cab, 'aprobado', v_mel.nombre, false);
  END IF;
  -- Noviembre y diciembre: fichas por actividad (a partir de octubre) y cabeceras aprobadas.
  FOR i IN 1..2 LOOP
    v_m := meses[i]; v_nom := nombres[i]; v_f := factor[i];
    INSERT INTO avance_operativo (actividad_id, periodo, ejecutado, descripcion_avance, logros, dificultades, medidas_correctivas, oportunidades, estado, is_demo)
    SELECT ao.actividad_id, v_m, round(coalesce(ao.ejecutado, 0) * v_f),
           replace(ao.descripcion_avance, 'octubre', v_nom), ao.logros,
           CASE WHEN i = 1 THEN 'Las lluvias dificultaron el acceso a algunas zonas altas durante dos semanas.' ELSE 'Parte de los participantes coincidió con las fiestas de fin de año.' END,
           CASE WHEN i = 1 THEN 'Se reprogramaron las visitas pendientes para la primera quincena del mes siguiente.' ELSE 'Se adelantaron las sesiones a la primera quincena de diciembre.' END,
           CASE WHEN i = 1 THEN 'Una cadena de supermercados pidió conocer la oferta de los productores capacitados.' ELSE 'El gobierno regional ofreció cofinanciar una segunda edición de los talleres.' END,
           'no_iniciado', false
    FROM avance_operativo ao
    JOIN actividades a ON a.id = ao.actividad_id JOIN productos p ON p.id = a.producto_id JOIN resultados r ON r.id = p.resultado_id
    WHERE r.entidad_id = v_ent AND ao.periodo = '2026-10'
    ON CONFLICT (actividad_id, periodo) DO NOTHING;
    INSERT INTO avance_cabecera (entidad_id, periodo, resumen_ejecutivo, prioridades, autor_nombre, is_demo)
    VALUES (v_ent, v_m,
      format('En %s el proyecto siguió el ritmo programado: talleres, asistencia técnica y avance de los productos normativos con la mesa técnica.', v_nom),
      E'- Cerrar los informes de las consultorías del año.\n- Preparar la programación del primer trimestre.', v_autor, false)
    ON CONFLICT (entidad_id, periodo) DO NOTHING;
    INSERT INTO reporte_cabecera (entidad_id, tipo_reporte, periodo, estado, enviado_at, autor_nombre, autor_cargo, aprobador_nombre, fecha_decision, is_demo)
    VALUES (v_ent, 'mensual', v_m, 'aprobado', now() - interval '4 days', v_autor, 'Coordinación del proyecto', v_mel.nombre, now() - interval '1 day', false)
    ON CONFLICT (entidad_id, tipo_reporte, periodo) DO NOTHING
    RETURNING id INTO v_cab;
    IF v_cab IS NOT NULL THEN
      INSERT INTO reporte_evento (cabecera_id, accion, actor_nombre, is_demo) VALUES (v_cab, 'enviado', v_autor, false);
      INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, actor_id, actor_nombre, comentarios, fecha_decision, is_demo)
      VALUES (v_cab, 1, 'responsable_mel', true, 'visado', v_mel.id, v_mel.nombre, 'Sin observaciones.', now() - interval '1 day', false)
      ON CONFLICT (cabecera_id, orden) DO NOTHING;
      INSERT INTO reporte_evento (cabecera_id, orden_paso, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
      VALUES (v_cab, 1, 'responsable_mel', 'visado', v_mel.id, v_mel.nombre, 'Sin observaciones.', false);
      INSERT INTO reporte_evento (cabecera_id, accion, actor_nombre, is_demo) VALUES (v_cab, 'aprobado', v_mel.nombre, false);
    END IF;
  END LOOP;
END $$;
-- 3. Q3 con la IA ya corrida (no toca la Agencia ni filas que ya pasaron por la IA).
WITH src AS (
  SELECT atp.id,
    '["Reporte mensual de julio","Reporte mensual de agosto","Reporte mensual de septiembre"]'::jsonb AS fu,
    atp.narrativa_ia, atp.logros, atp.oportunidades, atp.dificultades, atp.medidas_correctivas
  FROM avance_trimestral_producto atp
  JOIN productos p ON p.id = atp.producto_id JOIN resultados r ON r.id = p.resultado_id
  WHERE atp.periodo = '2026-Q3' AND coalesce(atp.ia_estado, 'sin_iniciar') = 'sin_iniciar'
    AND r.entidad_id IN ('c5a8a359-4efd-4104-95dc-ceaabdd6eda1', 'a8f85d3f-5259-4cbb-ba59-46f803eb036e', 'dddddddd-2026-4d00-8000-00000000000d')
), cajas AS (
  SELECT id, jsonb_build_object(
    'resumen', CASE WHEN coalesce(narrativa_ia, '') = '' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('texto', narrativa_ia, 'fuentes', fu)) END,
    'logros', CASE WHEN coalesce(logros, '') = '' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('texto', logros, 'fuentes', fu)) END,
    'oportunidades', CASE WHEN coalesce(oportunidades, '') = '' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('texto', oportunidades, 'fuentes', fu)) END,
    'dificultades', CASE WHEN coalesce(dificultades, '') = '' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('texto', dificultades, 'fuentes', fu)) END,
    'medidas', CASE WHEN coalesce(medidas_correctivas, '') = '' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('texto', medidas_correctivas, 'fuentes', fu)) END
  ) AS c
  FROM src
)
UPDATE avance_trimestral_producto atp SET
  preguntas_ia = '[{"numero":1,"pregunta":"¿Qué cambio concreto observaste en las personas o empresas que participaron en las actividades del trimestre?","sustento":"Los reportes mensuales describen lo ejecutado, pero no el resultado que dejó."},{"numero":2,"pregunta":"¿Surgió en el trimestre alguna alianza u oportunidad que no quedó en los reportes mensuales?","sustento":"Los reportes mensuales registran pocas oportunidades para este producto."}]',
  respuestas_ia = '{"1":"Los participantes aplicaron lo aprendido en sus unidades productivas y varios ya registran sus costos de producción.","2":"El gobierno local ofreció su auditorio para las sesiones del próximo trimestre."}'::jsonb,
  ia_redaccion = jsonb_build_object(
    'propuesta', jsonb_build_object('cajas', cajas.c, 'advertencias', '["Revisa cifras y nombres antes de enviar: la propuesta resume lo registrado en los reportes mensuales."]'::jsonb),
    'incorporacion', jsonb_build_object('cajas', cajas.c, 'advertencias', '[]'::jsonb)),
  ia_estado = 'redactado'
FROM cajas
WHERE atp.id = cajas.id;
