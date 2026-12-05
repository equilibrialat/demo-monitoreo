-- 14 · Indicadores de la demo: asignación de indicadores de programa por entidad,
-- contribuciones 2026 en varios estados y avance de los indicadores propios de cada matriz.
-- Proyecto Supabase: demo-monitoreo (waybiccwmrrbdvudhlug). Solo datos ficticios.
-- Re-ejecutable: no borra nada; lo que ya existe se salta.
DO $$
DECLARE
  v_a uuid := 'c5a8a359-4efd-4104-95dc-ceaabdd6eda1';  -- Instituto Regional de Innovación Productiva (demo), Mec A
  v_b uuid := 'a8f85d3f-5259-4cbb-ba59-46f803eb036e';  -- Cooperativa Agraria Valle Verde (demo), Mec B
  v_mel uuid := (SELECT id FROM usuarios WHERE email='mel@demo-monitoreo.test');
  r record; v_user uuid; n int; v_estado text; v_ultimo int; v_mes int;
BEGIN
  -- 1) Asignación: Mec A aporta a indicadores del Resultado 1; Mec B a los del Resultado 2
  INSERT INTO indicador_entidad_asignacion (indicador_codigo, entidad_id, aplica, fecha_desde, observaciones)
  SELECT c, v_a, true, DATE '2026-01-01', 'Asignación de la demo' FROM unnest(ARRAY['R1.I2','R1.P1.I1','R1.P3.I1','R1.P4.I1']) c
  UNION ALL
  SELECT c, v_b, true, DATE '2026-01-01', 'Asignación de la demo' FROM unnest(ARRAY['R2.I2','R2.I5','R2.P1.I2','R2.P3.I1','R2.P4.I1']) c
  ON CONFLICT DO NOTHING;

  -- 2) Contribuciones 2026: periodos anteriores aprobados, el último en un estado distinto por indicador
  FOR r IN SELECT a.indicador_codigo, a.entidad_id, c.frecuencia_tipo::text f
           FROM indicador_entidad_asignacion a JOIN indicadores_programa_catalogo c ON c.codigo=a.indicador_codigo
           WHERE a.entidad_id IN (v_a, v_b) AND c.frecuencia_tipo::text IN ('trimestral','semestral') LOOP
    v_user := (SELECT id FROM usuarios WHERE entidad_id=r.entidad_id LIMIT 1);
    v_ultimo := CASE r.f WHEN 'trimestral' THEN 3 ELSE 1 END;
    FOR n IN 1..v_ultimo LOOP
      v_mes := CASE r.f WHEN 'trimestral' THEN n*3 ELSE 6 END;
      v_estado := CASE
        WHEN n < v_ultimo THEN 'aprobado'
        WHEN r.indicador_codigo IN ('R1.I2','R2.I5') THEN 'en_revision'
        WHEN r.indicador_codigo IN ('R1.P3.I1','R2.P3.I1') THEN 'observado'
        WHEN r.indicador_codigo = 'R2.P4.I1' THEN 'borrador'
        ELSE 'enviado' END;
      INSERT INTO contribucion_indicador_programa (indicador_codigo, entidad_id, tipo_periodo, anio, numero_periodo, valor_numerico, descripcion_avance, estado, creado_por, validado_por, fecha_envio, fecha_validacion, observacion_mel)
      VALUES (r.indicador_codigo, r.entidad_id, r.f::tipo_periodo_indicador, 2026, n,
        CASE WHEN r.indicador_codigo='R2.I5' THEN 120 + 45*n WHEN r.indicador_codigo='R1.I2' THEN 18 + 6*n ELSE n END,
        CASE WHEN r.entidad_id=v_a
          THEN 'Avance reportado por el instituto en el periodo, sustentado con actas de la mesa técnica y listas de participantes.'
          ELSE 'Avance reportado por la cooperativa en el periodo, sustentado con registros de campo, listas de asistencia y fotos.' END,
        v_estado, v_user,
        CASE WHEN v_estado='aprobado' THEN v_mel END,
        CASE WHEN v_estado<>'borrador' THEN make_date(2026, v_mes, 28) + 10 END,
        CASE WHEN v_estado='aprobado' THEN make_date(2026, v_mes, 28) + 20 END,
        CASE WHEN v_estado='observado' THEN 'Falta adjuntar el medio de verificación y desagregar por sexo.' END)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  -- 3) Avance de los indicadores propios de la matriz: anual 2025 (aprobado) y semestre 2026-S1
  INSERT INTO avance_indicador (indicador_id, periodo, avance, acciones, avance_valor, estado, autor_nombre, enviado_at, is_demo, tipo_periodo, anio, numero_periodo)
  SELECT ir.id, '2025',
         'Primer año: se instalaron las condiciones de trabajo y se cumplió la línea de arranque prevista.',
         'Diagnóstico, conformación de equipos y primeras capacitaciones.',
         CASE WHEN ir.unidad_medida='%' THEN 30 ELSE 1 END,
         'aprobado'::estado_reporte_avance, u.nombre, TIMESTAMPTZ '2026-01-20 10:00-05', false,
         'anual'::tipo_periodo_indicador, 2025, NULL
  FROM indicador_resultado ir LEFT JOIN LATERAL (SELECT nombre FROM usuarios WHERE entidad_id=ir.entidad_id LIMIT 1) u ON true
  WHERE ir.entidad_id IN (v_a, v_b)
  ON CONFLICT DO NOTHING;

  INSERT INTO avance_indicador (indicador_id, periodo, avance, acciones, avance_valor, estado, autor_nombre, enviado_at, is_demo, tipo_periodo, anio, numero_periodo)
  SELECT ir.id, '2026-S1',
         'El indicador avanzó según lo previsto para el semestre; el detalle está en los informes trimestrales.',
         'Seguimiento con las organizaciones y verificación en campo.',
         CASE WHEN ir.unidad_medida='%' THEN 55 ELSE 3 END,
         (CASE WHEN ir.entidad_id=v_b THEN 'aprobado' ELSE 'enviado' END)::estado_reporte_avance,
         u.nombre, TIMESTAMPTZ '2026-07-15 10:00-05', false,
         'semestral'::tipo_periodo_indicador, 2026, 1
  FROM indicador_resultado ir LEFT JOIN LATERAL (SELECT nombre FROM usuarios WHERE entidad_id=ir.entidad_id LIMIT 1) u ON true
  WHERE ir.entidad_id IN (v_a, v_b)
  ON CONFLICT DO NOTHING;
END $$;
