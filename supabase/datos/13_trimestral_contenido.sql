-- 13 · Contenido del trimestral técnico (Q2 y Q3 2026) de las dos entidades (demo).
-- Proyecto Supabase: demo-monitoreo (waybiccwmrrbdvudhlug). Solo datos ficticios.
-- Re-ejecutable: no borra nada; las filas que ya existen se saltan (ON CONFLICT DO NOTHING).
DO $$
DECLARE
  v_ent record; v_p record; v_q text; v_reg uuid; v_ctx text; v_i int;
  logros text[] := ARRAY[
    'Se completaron los talleres del trimestre y la asistencia técnica en campo, con planes de mejora firmados por los participantes.',
    'Se avanzó en la propuesta de lineamiento con la mesa técnica: se validaron el diagnóstico y el índice, y se incorporaron los comentarios recibidos.',
    'Se realizaron los eventos de articulación previstos y se firmaron cartas de intención entre organizaciones y compradores.',
    'Se formó a promotores comunales y se validó la herramienta de gestión con dos organizaciones usuarias.'];
BEGIN
  FOR v_ent IN SELECT id, mecanismo::text mec FROM entidades WHERE nombre LIKE '%(demo)' LOOP
    v_ctx := CASE WHEN v_ent.mec='A' THEN 'las oficinas zonales del instituto' ELSE 'las zonas cacaoteras del valle' END;
    SELECT region_id INTO v_reg FROM entidad_region WHERE entidad_id = v_ent.id LIMIT 1;
    FOREACH v_q IN ARRAY ARRAY['2026-Q2','2026-Q3'] LOOP
      INSERT INTO avance_trimestral_entidad (entidad_id, periodo, resumen_ejecutivo)
      VALUES (v_ent.id, v_q, format('En el trimestre %s el proyecto avanzó en sus dos resultados. En el Resultado 1 se fortalecieron capacidades y se brindó asistencia técnica en %s; en el Resultado 2 se formó a beneficiarios y se realizaron eventos de articulación con compradores y gobiernos locales. La ejecución financiera sigue el ritmo previsto, con líneas por debajo de lo programado que se recuperarán en el siguiente trimestre.', v_q, v_ctx))
      ON CONFLICT DO NOTHING;
      v_i := 0;
      FOR v_p IN SELECT p.id, p.codigo FROM productos p JOIN resultados r ON r.id=p.resultado_id WHERE r.entidad_id=v_ent.id AND p.codigo <> 'P0' ORDER BY p.codigo LOOP
        v_i := v_i + 1;
        INSERT INTO avance_trimestral_producto (producto_id, periodo, logros, dificultades, medidas_correctivas, prox_trimestre, oportunidades, estado, autor_nombre, enviado_at, ia_estado)
        VALUES (v_p.id, v_q, logros[1 + (v_i - 1) % 4],
          'Algunas actividades de campo se reprogramaron por lluvias y por coincidir con la cosecha.',
          'Se ajustó el calendario con las organizaciones y se reforzó la convocatoria con los gobiernos locales.',
          'Completar las actividades reprogramadas y presentar los entregables pendientes a la mesa técnica.',
          'El gobierno local ofreció cofinanciar la logística de los siguientes eventos.',
          'enviado', (SELECT nombre FROM usuarios WHERE entidad_id=v_ent.id LIMIT 1), now() - interval '10 days', 'sin_iniciar')
        ON CONFLICT DO NOTHING;
      END LOOP;
      INSERT INTO cobertura_trimestral_v2 (entidad_id, periodo_trimestre, region_id, categoria_id, bloque, pide_parcelas, pide_especificar, hombres, mujeres, hombres_capacitados, mujeres_capacitadas, temas_capacitacion)
      SELECT v_ent.id, v_q, v_reg, id, 'personas', false, false,
             CASE letra WHEN 'a' THEN 62 ELSE 9 END, CASE letra WHEN 'a' THEN 48 ELSE 7 END,
             CASE letra WHEN 'a' THEN 40 ELSE 9 END, CASE letra WHEN 'a' THEN 33 ELSE 7 END,
             'Buenas prácticas de cosecha y poscosecha, registro de costos y gestión organizativa'
      FROM cobertura_categoria WHERE bloque='personas' AND letra IN ('a','d')
      ON CONFLICT DO NOTHING;
      INSERT INTO cobertura_trimestral_v2 (entidad_id, periodo_trimestre, region_id, categoria_id, bloque, pide_parcelas, pide_especificar, cantidad)
      SELECT v_ent.id, v_q, v_reg, id, 'organizaciones', false, false, CASE letra WHEN 'a' THEN 3 ELSE 2 END
      FROM cobertura_categoria WHERE bloque='organizaciones' AND letra IN ('a','b')
      ON CONFLICT DO NOTHING;
      INSERT INTO cobertura_trimestral_v2 (entidad_id, periodo_trimestre, region_id, categoria_id, bloque, pide_parcelas, pide_especificar, hectareas, practica)
      SELECT v_ent.id, v_q, v_reg, id, 'superficie', false, false, 85.5, 'Podas de formación, manejo de sombra y abonamiento orgánico en parcelas de los productores participantes.'
      FROM cobertura_categoria WHERE bloque='superficie' AND letra='a'
      ON CONFLICT DO NOTHING;
      INSERT INTO innovacion_trimestral (entidad_id, periodo_trimestre, tipo_innovacion_id, cantidad, estado, detalle)
      SELECT v_ent.id, v_q, id, 1, CASE WHEN v_q='2026-Q2' THEN 'Disenado' ELSE 'Implementado' END,
             'Herramienta de registro de acopio y calidad por socio, usada por dos organizaciones.'
      FROM innovacion_tipo WHERE grupo='innovacion' AND letra='c'
      ON CONFLICT DO NOTHING;
      INSERT INTO innovacion_trimestral (entidad_id, periodo_trimestre, tipo_innovacion_id, cantidad, estado, detalle)
      SELECT v_ent.id, v_q, id, 2, 'Operativo', 'Dos parcelas demostrativas de manejo de sombra con registro de rendimientos.'
      FROM innovacion_tipo WHERE grupo='espacio' AND letra='a'
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;
END $$;
