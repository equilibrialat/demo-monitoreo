-- demo-monitoreo · 22 · Versión 2: contratos, remesas, TDR, indicadores, metas y reasignación de C y D.
-- Solo para el proyecto Supabase 'demo-monitoreo'. Datos ficticios. Correr sin sesión de usuario.
-- Re-ejecutable: cada bloque se salta si su dato ya existe; no borra nada.
DO $$
DECLARE
  e_c uuid := 'cccccccc-2026-4c00-8000-00000000000c';  -- Agencia Regional de Desarrollo Exportador (demo), Mec A
  e_d uuid := 'dddddddd-2026-4d00-8000-00000000000d';  -- Asociación de Caficultores Selva Alta (demo), Mec B
  v_adm uuid; v_mel uuid; v_core record; v_c uuid; v_act uuid; v_cat uuid; v_t uuid; v_id uuid; v_u record;
  r record; n int; v_ultimo int; v_mes int; v_estado text; v_user uuid;
  l_a222 uuid; l_a212 uuid; l_a111 uuid;
BEGIN
  SELECT id INTO v_adm FROM usuarios WHERE perfil = 'responsable_administracion' LIMIT 1;
  SELECT id INTO v_mel FROM usuarios WHERE email = 'mel@demo-monitoreo.test';
  SELECT id, nombre INTO v_core FROM usuarios WHERE email = 'core@demo-monitoreo.test';

  -- 1) Remesas de la Asociación (adelantada: tres aprobadas y la cuarta enviada)
  IF NOT EXISTS (SELECT 1 FROM desembolsos WHERE entidad_id = e_d) THEN
    INSERT INTO desembolsos (entidad_id, proyecto, num_remesa, requisito, fecha, monto_soles, tipo_cambio, monto_usd, estado, autorizado_por, autorizado_at, periodo, is_demo) VALUES
     (e_d, 'Café especial (demo)', 'R1', 'Firma de convenio y plan operativo', DATE '2025-03-05', 250000, 3.72, round(250000/3.72,2), 'aprobada', v_adm, TIMESTAMP '2025-03-07', '2025-03', false),
     (e_d, 'Café especial (demo)', 'R2', 'Rendición de al menos 70 % de la remesa anterior', DATE '2025-09-10', 220000, 3.74, round(220000/3.74,2), 'aprobada', v_adm, TIMESTAMP '2025-09-12', '2025-09', false),
     (e_d, 'Café especial (demo)', 'R3', 'Rendición de al menos 70 % de la remesa anterior', DATE '2026-04-08', 200000, 3.70, round(200000/3.70,2), 'aprobada', v_adm, TIMESTAMP '2026-04-10', '2026-04', false),
     (e_d, 'Café especial (demo)', 'R4', 'Rendición de al menos 70 % de la remesa anterior', DATE '2026-11-20', 180000, 3.71, round(180000/3.71,2), 'enviada', NULL, NULL, '2026-11', false);
  END IF;

  -- 2) Contrato de la Agencia (USD, A211): primer producto vencido sin presentar
  IF NOT EXISTS (SELECT 1 FROM contrato WHERE entidad_id = e_c) THEN
    SELECT a.id INTO v_act FROM actividades a JOIN productos p ON p.id=a.producto_id JOIN resultados rs ON rs.id=p.resultado_id WHERE rs.entidad_id=e_c AND a.codigo='A211';
    SELECT tipo_gasto_cat_id INTO v_cat FROM recursos_ppto WHERE actividad_id=v_act AND fuente='SECO' LIMIT 1;
    INSERT INTO contrato (num_contrato, mecanismo, entidad_id, proveedor_nombre, proveedor_doc, proveedor_doc_tipo, objetivo, fecha_inicio, fecha_fin, vigencia_fin,
                          monto_total_usd, estado, clase, moneda, is_demo)
    VALUES ('ADRE-OS-2026-031', 'A', e_c, 'Estudios de Mercado Pacífico SAC (demo)', '20000000003', 'RUC',
            'Estudio de mercados de destino para cinco productos regionales', DATE '2026-08-01', DATE '2026-12-31', DATE '2026-12-31',
            10000, 'vigente', 'orden_servicio', 'USD', false)
    RETURNING id INTO v_c;
    INSERT INTO contrato_producto (contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, fuente, monto_usd, plazo_limite_entrega, estado_producto, is_demo) VALUES
     (v_c, 1, 'Plan de trabajo y mapeo de mercados', v_act, v_cat, 'SECO', 4000, DATE '2026-10-15', 'en_ejecucion', false),
     (v_c, 2, 'Estudio final con fichas por mercado', v_act, v_cat, 'SECO', 6000, DATE '2026-12-20', 'planificado', false);
  END IF;

  -- 3) Contrato de la Asociación (PEN, A112): conforme, en revisión y en plazo
  IF NOT EXISTS (SELECT 1 FROM contrato WHERE entidad_id = e_d) THEN
    SELECT a.id INTO v_act FROM actividades a JOIN productos p ON p.id=a.producto_id JOIN resultados rs ON rs.id=p.resultado_id WHERE rs.entidad_id=e_d AND a.codigo='A112';
    SELECT tipo_gasto_cat_id INTO v_cat FROM recursos_ppto WHERE actividad_id=v_act AND fuente='SECO' LIMIT 1;
    INSERT INTO contrato (num_contrato, mecanismo, entidad_id, proveedor_nombre, proveedor_doc, proveedor_doc_tipo, objetivo, fecha_inicio, fecha_fin, vigencia_fin,
                          monto_total_soles, estado, clase, moneda, tc_referencia, tc_origen, tc_nota, is_demo)
    VALUES ('ACSA-CV-2026-007', 'B', e_d, 'Laboratorio de Catación Amazónico EIRL (demo)', '20000000004', 'RUC',
            'Evaluación de calidad de taza y asistencia en beneficio húmedo', DATE '2026-06-01', DATE '2027-03-31', DATE '2027-03-31',
            27000, 'vigente', 'contrato', 'PEN', 3.75, 'manual', 'Tipo de cambio ficticio de demostración', false)
    RETURNING id INTO v_c;
    INSERT INTO contrato_producto (contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, fuente, monto_soles, plazo_limite_entrega, fecha_presentacion, fecha_recepcion, estado_producto, fecha_no_objecion, is_demo) VALUES
     (v_c, 1, 'Línea de base de calidad de taza', v_act, v_cat, 'SECO', 9000, DATE '2026-08-31', DATE '2026-08-28', NULL, 'conforme', DATE '2026-09-04', false),
     (v_c, 2, 'Informe de la campaña principal', v_act, v_cat, 'SECO', 9000, DATE '2026-12-15', NULL, DATE '2026-11-28', 'en_ejecucion', NULL, false),
     (v_c, 3, 'Informe final y protocolo de beneficio', v_act, v_cat, 'SECO', 9000, DATE '2027-02-28', NULL, NULL, 'planificado', NULL, false);
    -- Pago del producto 1 (octubre: el financiero Q3 de la Asociación está aprobado y bloquea Q3).
    -- Ojo: con un comprobante, el trigger fn_bloquea_edicion_contrato_producto impide editar
    -- cualquier producto del contrato; cambiar plazos antes de registrar pagos.
    INSERT INTO comprobantes (ruc, fecha, fuente, moneda, is_demo, num_doc, periodo, concepto, clase_doc, igv_soles, proveedor, tipo_gasto,
                              importe_usd, tipo_cambio, actividad_id, clasificacion, exonerado_igv, importe_soles, tipo_gasto_cat_id,
                              total_registro_usd, contrato_producto_id, cierra_producto)
    SELECT '20000000004', DATE '2026-10-09', 'SECO', 'PEN', false, 'E001-0112', '2026-Q4', 'Pago producto 1 · línea de base de calidad de taza', 'RHP', 0,
           'Laboratorio de Catación Amazónico EIRL (demo)', 'servicios_consultoria', 2400, 3.75, cp.actividad_id, 'contrato', false, 9000,
           cp.tipo_gasto_cat_id, 2400, cp.id, true
    FROM contrato_producto cp WHERE cp.contrato_id = v_c AND cp.num_producto = 1;
  END IF;

  -- 4) TDR de la Asociación esperando el visado del CORE
  IF NOT EXISTS (SELECT 1 FROM tdr WHERE entidad_id = e_d) THEN
    SELECT a.id INTO v_act FROM actividades a JOIN productos p ON p.id=a.producto_id JOIN resultados rs ON rs.id=p.resultado_id WHERE rs.entidad_id=e_d AND a.codigo='A221';
    INSERT INTO tdr (entidad_id, numero, url_documento, actividad_id, varias_actividades, monto_total_soles, es_estrategica, estado, autor_nombre, enviado_at, is_demo)
    VALUES (e_d, 0, 'https://ejemplo.org/demo/tdr-escuela-de-catadores.pdf', v_act, false, 8000, false, 'en_aprobacion',
            (SELECT nombre FROM usuarios WHERE entidad_id = e_d LIMIT 1), now() - interval '2 days', false)
    RETURNING id INTO v_t;
    INSERT INTO tdr_producto (tdr_id, num_producto, monto_soles, actividad_id) VALUES (v_t, 1, 4000, v_act), (v_t, 2, 4000, v_act);
    INSERT INTO tdr_paso (tdr_id, orden, perfil_requerido, es_paso_final, estado) VALUES (v_t, 1, 'coordinador_regional', true, 'pendiente');
  END IF;

  -- 5) Indicadores de programa: C aporta al Resultado 1, D al Resultado 2
  INSERT INTO indicador_entidad_asignacion (indicador_codigo, entidad_id, aplica, fecha_desde, observaciones)
  SELECT c, e_c, true, DATE '2026-01-01', 'Asignación de la demo' FROM unnest(ARRAY['R1.I2','R1.P1.I1','R1.P3.I1']) c
  UNION ALL
  SELECT c, e_d, true, DATE '2026-01-01', 'Asignación de la demo' FROM unnest(ARRAY['R2.I2','R2.I5','R2.P1.I2','R2.P3.I1']) c
  ON CONFLICT DO NOTHING;

  FOR r IN SELECT a.indicador_codigo, a.entidad_id, c.frecuencia_tipo::text f
           FROM indicador_entidad_asignacion a JOIN indicadores_programa_catalogo c ON c.codigo=a.indicador_codigo
           WHERE a.entidad_id IN (e_c, e_d) AND c.frecuencia_tipo::text IN ('trimestral','semestral') LOOP
    v_user := (SELECT id FROM usuarios WHERE entidad_id=r.entidad_id LIMIT 1);
    v_ultimo := CASE r.f WHEN 'trimestral' THEN 3 ELSE 1 END;
    FOR n IN 1..v_ultimo LOOP
      v_mes := CASE r.f WHEN 'trimestral' THEN n*3 ELSE 6 END;
      v_estado := CASE
        WHEN r.entidad_id = e_d THEN CASE WHEN n < v_ultimo OR r.indicador_codigo IN ('R2.I2','R2.P3.I1') THEN 'aprobado' ELSE 'enviado' END
        WHEN n < v_ultimo THEN 'aprobado'
        WHEN r.indicador_codigo = 'R1.I2' THEN 'observado'
        ELSE 'borrador' END;
      INSERT INTO contribucion_indicador_programa (indicador_codigo, entidad_id, tipo_periodo, anio, numero_periodo, valor_numerico, descripcion_avance, estado, creado_por, validado_por, fecha_envio, fecha_validacion, observacion_mel)
      VALUES (r.indicador_codigo, r.entidad_id, r.f::tipo_periodo_indicador, 2026, n,
        CASE WHEN r.indicador_codigo='R2.I5' THEN 210 + 80*n WHEN r.indicador_codigo='R2.I2' THEN 4 WHEN r.indicador_codigo='R1.I2' THEN 3 + n ELSE n END,
        CASE WHEN r.entidad_id = e_c
          THEN 'Avance reportado por la agencia, sustentado con listas de participantes de los talleres con empresas exportadoras.'
          ELSE 'Avance reportado por la asociación, sustentado con padrón de productores, registros de catación y contratos de venta.' END,
        v_estado, v_user,
        CASE WHEN v_estado='aprobado' THEN v_mel END,
        CASE WHEN v_estado<>'borrador' THEN make_date(2026, v_mes, 28) + 10 END,
        CASE WHEN v_estado='aprobado' THEN make_date(2026, v_mes, 28) + 20 END,
        CASE WHEN v_estado='observado' THEN 'El número de MIPYME no coincide con el padrón adjunto. Revisa y vuelve a enviar.' END)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  INSERT INTO avance_indicador (indicador_id, periodo, avance, acciones, avance_valor, estado, autor_nombre, enviado_at, is_demo, tipo_periodo, anio, numero_periodo)
  SELECT ir.id, '2025', 'Primer año: se instalaron las condiciones de trabajo.', 'Diagnóstico, conformación de equipos y primeras capacitaciones.',
         CASE WHEN ir.unidad_medida='%' THEN CASE WHEN ir.entidad_id=e_c THEN 10 ELSE 40 END ELSE CASE WHEN ir.entidad_id=e_c THEN 0 ELSE 2 END END,
         'aprobado'::estado_reporte_avance, u.nombre, TIMESTAMPTZ '2026-01-20 10:00-05', false, 'anual'::tipo_periodo_indicador, 2025, NULL
  FROM indicador_resultado ir LEFT JOIN LATERAL (SELECT nombre FROM usuarios WHERE entidad_id=ir.entidad_id LIMIT 1) u ON true
  WHERE ir.entidad_id IN (e_c, e_d)
  ON CONFLICT DO NOTHING;
  INSERT INTO avance_indicador (indicador_id, periodo, avance, acciones, avance_valor, estado, autor_nombre, enviado_at, is_demo, tipo_periodo, anio, numero_periodo)
  SELECT ir.id, '2026-S1',
         CASE WHEN ir.entidad_id=e_c THEN 'Avance por debajo de lo previsto por la demora en la firma del convenio con los gremios.'
              ELSE 'Avance por encima de lo previsto; la meta anual podría superarse.' END,
         'Seguimiento con las organizaciones y verificación en campo.',
         CASE WHEN ir.unidad_medida='%' THEN CASE WHEN ir.entidad_id=e_c THEN 20 ELSE 75 END ELSE CASE WHEN ir.entidad_id=e_c THEN 1 ELSE 4 END END,
         (CASE WHEN ir.entidad_id=e_d THEN 'aprobado' ELSE 'observado' END)::estado_reporte_avance,
         u.nombre, TIMESTAMPTZ '2026-07-15 10:00-05', false, 'semestral'::tipo_periodo_indicador, 2026, 1
  FROM indicador_resultado ir LEFT JOIN LATERAL (SELECT nombre FROM usuarios WHERE entidad_id=ir.entidad_id LIMIT 1) u ON true
  WHERE ir.entidad_id IN (e_c, e_d)
  ON CONFLICT DO NOTHING;

  -- 6) Metas trimestrales y ppto_trimestral 2026 (20/25/30/25 %)
  INSERT INTO meta_trimestral_recurso (actividad_id, fuente, tipo_gasto_cat, periodo, meta_usd, recurso_anexo, origen)
  SELECT ls.actividad_id, ls.fuente, ls.tipo_gasto_cat, '2026-Q'||q.n, round(sum(ls.ppto_vigente_usd) * q.pct, 2), 'Distribución de la demo', 'demo'
  FROM v_linea_saldo ls CROSS JOIN (VALUES (1,0.20),(2,0.25),(3,0.30),(4,0.25)) q(n,pct)
  WHERE ls.entidad_id IN (e_c, e_d) AND ls.tipo_gasto_cat IS NOT NULL
  GROUP BY ls.actividad_id, ls.fuente, ls.tipo_gasto_cat, q.n, q.pct
  ON CONFLICT DO NOTHING;
  INSERT INTO meta_trimestral (actividad_id, fuente, periodo, meta_usd, origen)
  SELECT actividad_id, fuente, periodo, sum(meta_usd), 'demo' FROM meta_trimestral_recurso
  WHERE actividad_id IN (SELECT actividad_id FROM v_linea_saldo WHERE entidad_id IN (e_c, e_d))
  GROUP BY actividad_id, fuente, periodo
  ON CONFLICT DO NOTHING;
  INSERT INTO ppto_trimestral (recurso_ppto_id, periodo, cantidad, ppto_usd, is_demo)
  SELECT ls.recurso_ppto_id, '2026-Q'||q.n, NULL, round(ls.ppto_vigente_usd * q.pct, 2), false
  FROM v_linea_saldo ls CROSS JOIN (VALUES (1,0.20),(2,0.25),(3,0.30),(4,0.25)) q(n,pct)
  WHERE ls.entidad_id IN (e_c, e_d)
  ON CONFLICT DO NOTHING;

  -- 7) Reasignación de la Asociación: R2 → R1 (USD 7,000), recién enviada; paso 1 pendiente del CORE
  IF NOT EXISTS (SELECT 1 FROM reasignaciones WHERE entidad_id = e_d) THEN
    SELECT ls.recurso_ppto_id INTO l_a222 FROM v_linea_saldo ls JOIN actividades a ON a.id=ls.actividad_id WHERE ls.entidad_id=e_d AND ls.fuente='SECO' AND a.codigo='A222';
    SELECT ls.recurso_ppto_id INTO l_a212 FROM v_linea_saldo ls JOIN actividades a ON a.id=ls.actividad_id WHERE ls.entidad_id=e_d AND ls.fuente='SECO' AND a.codigo='A212';
    SELECT ls.recurso_ppto_id INTO l_a111 FROM v_linea_saldo ls JOIN actividades a ON a.id=ls.actividad_id WHERE ls.entidad_id=e_d AND ls.fuente='SECO' AND a.codigo='A111';
    SELECT id, nombre INTO v_u FROM usuarios WHERE entidad_id = e_d LIMIT 1;
    INSERT INTO reasignaciones (entidad_id, fuente, anio, titulo, justificacion, estado, solicitante_id, solicitante_nombre)
    VALUES (e_d, 'SECO', 2026, 'Ampliar el equipo técnico de campo',
      'La adopción de buenas prácticas superó lo previsto y faltan técnicos para atender a los nuevos productores. Se propone mover saldos de equipos y gastos de gestión del Resultado 2 a la remuneración del equipo técnico del Resultado 1.',
      'borrador', v_u.id, v_u.nombre) RETURNING id INTO v_id;
    INSERT INTO reasignacion_movimiento (reasignacion_id, recurso_ppto_id, monto_usd, justificacion) VALUES
      (v_id, l_a222, -4000, 'Ahorro en gastos de gestión'),
      (v_id, l_a212, -3000, 'Los equipos se compraron por debajo del presupuesto'),
      (v_id, l_a111,  7000, 'Dos técnicos de campo adicionales por seis meses');
    PERFORM fn_enviar_reasignacion(v_id);
  END IF;
END $$;
