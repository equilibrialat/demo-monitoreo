-- demo-monitoreo · 11 · Contratos, TDR y remesas ficticios. Solo para el proyecto Supabase 'demo-monitoreo'.
-- Respeta los triggers de la plataforma (sobrecompromiso, TC, guardián de TDR): cada contrato va sobre
-- una línea SECO con saldo libre. Correr sin sesión de usuario (SQL Editor). Idempotente.
DO $$
DECLARE
  e_a uuid := (SELECT id FROM entidades WHERE nombre = 'Instituto Regional de Innovación Productiva (demo)');
  e_b uuid := (SELECT id FROM entidades WHERE nombre = 'Cooperativa Agraria Valle Verde (demo)');
  v_adm uuid; v_c uuid; v_act uuid; v_cat uuid; v_t uuid; v_core record; v_autor text;
BEGIN
  DELETE FROM contrato_producto WHERE contrato_id IN (SELECT id FROM contrato WHERE entidad_id IN (e_a, e_b));
  DELETE FROM contrato WHERE entidad_id IN (e_a, e_b);
  DELETE FROM tdr WHERE entidad_id IN (e_a, e_b);
  DELETE FROM desembolsos WHERE entidad_id = e_b;
  SELECT id INTO v_adm FROM usuarios WHERE perfil = 'responsable_administracion' LIMIT 1;
  SELECT id, nombre INTO v_core FROM usuarios WHERE perfil = 'coordinador_regional' LIMIT 1;
  SELECT nombre INTO v_autor FROM usuarios WHERE entidad_id = e_b LIMIT 1;

  -- Remesas (solo Mec B)
  INSERT INTO desembolsos (entidad_id, proyecto, num_remesa, requisito, fecha, monto_soles, tipo_cambio, monto_usd, estado, autorizado_por, autorizado_at, periodo, is_demo) VALUES
   (e_b, 'Cacao fino de aroma (demo)', 'R1', 'Firma de convenio y plan operativo', DATE '2025-04-10', 180000, 3.70, round(180000/3.70,2), 'aprobada', v_adm, TIMESTAMP '2025-04-12', '2025-04', true),
   (e_b, 'Cacao fino de aroma (demo)', 'R2', 'Rendición de al menos 70 % de la remesa anterior', DATE '2025-10-15', 150000, 3.75, round(150000/3.75,2), 'aprobada', v_adm, TIMESTAMP '2025-10-17', '2025-10', true),
   (e_b, 'Cacao fino de aroma (demo)', 'R3', 'Rendición de al menos 70 % de la remesa anterior', DATE '2026-10-20', 120000, 3.72, round(120000/3.72,2), 'enviada', NULL, NULL, '2026-10', true);

  -- Contrato Mec B: A112, servicios de consultoría
  SELECT a.id INTO v_act FROM actividades a JOIN productos p ON p.id=a.producto_id JOIN resultados r ON r.id=p.resultado_id WHERE r.entidad_id=e_b AND a.codigo='A112';
  SELECT tipo_gasto_cat_id INTO v_cat FROM recursos_ppto WHERE actividad_id=v_act AND fuente='SECO' LIMIT 1;
  INSERT INTO contrato (num_contrato, mecanismo, entidad_id, proveedor_nombre, proveedor_doc, proveedor_doc_tipo, objetivo, fecha_inicio, fecha_fin, vigencia_fin,
                        monto_total_soles, estado, clase, moneda, tc_referencia, tc_origen, tc_nota, is_demo)
  VALUES ('CV-2026-001', 'B', e_b, 'Consultora Andina de Asistencia Técnica SAC (demo)', '20000000001', 'RUC',
          'Asistencia técnica en campo a productores de cacao y planes de mejora por finca', DATE '2026-05-01', DATE '2026-12-31', DATE '2026-12-31',
          30000, 'vigente', 'contrato', 'PEN', 3.75, 'manual', 'Tipo de cambio ficticio de demostración', true)
  RETURNING id INTO v_c;
  INSERT INTO contrato_producto (contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, fuente, monto_soles, plazo_limite_entrega, fecha_presentacion, estado_producto, fecha_no_objecion, is_demo) VALUES
   (v_c, 1, 'Diagnóstico de fincas y planes de mejora (primer tramo)', v_act, v_cat, 'SECO', 15000, DATE '2026-07-31', DATE '2026-07-28', 'conforme', DATE '2026-08-05', true),
   (v_c, 2, 'Informe final de asistencia técnica', v_act, v_cat, 'SECO', 15000, DATE '2026-12-15', NULL, 'en_ejecucion', NULL, true);

  -- Contrato Mec A: A212, servicios de terceros
  SELECT a.id INTO v_act FROM actividades a JOIN productos p ON p.id=a.producto_id JOIN resultados r ON r.id=p.resultado_id WHERE r.entidad_id=e_a AND a.codigo='A212';
  SELECT tipo_gasto_cat_id INTO v_cat FROM recursos_ppto WHERE actividad_id=v_act AND fuente='SECO' LIMIT 1;
  INSERT INTO contrato (num_contrato, mecanismo, entidad_id, proveedor_nombre, proveedor_doc, proveedor_doc_tipo, objetivo, fecha_inicio, fecha_fin, vigencia_fin,
                        monto_total_usd, estado, clase, moneda, is_demo)
  VALUES ('IRIP-OS-2026-014', 'A', e_a, 'Productora de Eventos Horizonte EIRL (demo)', '20000000002', 'RUC',
          'Organización de dos encuentros regionales de difusión y articulación', DATE '2026-06-01', DATE '2026-11-30', DATE '2026-11-30',
          8000, 'vigente', 'orden_servicio', 'USD', true)
  RETURNING id INTO v_c;
  INSERT INTO contrato_producto (contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id, fuente, monto_usd, plazo_limite_entrega, fecha_presentacion, estado_producto, is_demo) VALUES
   (v_c, 1, 'Primer encuentro regional e informe', v_act, v_cat, 'SECO', 4000, DATE '2026-08-31', DATE '2026-09-02', 'espera_no_objecion', true),
   (v_c, 2, 'Segundo encuentro regional e informe', v_act, v_cat, 'SECO', 4000, DATE '2026-11-30', NULL, 'planificado', true);

  -- TDR Mec B: A221
  SELECT a.id INTO v_act FROM actividades a JOIN productos p ON p.id=a.producto_id JOIN resultados r ON r.id=p.resultado_id WHERE r.entidad_id=e_b AND a.codigo='A221';
  INSERT INTO tdr (entidad_id, numero, url_documento, actividad_id, varias_actividades, monto_total_soles, es_estrategica, estado,
                   autor_nombre, enviado_at, aprobado_at, aprobador_id, aprobador_nombre, comentarios_decision, tramo_aprobado, monto_aprobado_soles, is_demo)
  VALUES (e_b, 0, 'https://ejemplo.org/demo/tdr-escuela-de-promotores.pdf', v_act, false, 7500, false, 'aprobado',
          v_autor, now() - interval '40 days', now() - interval '35 days', v_core.id, v_core.nombre, 'Conforme. Pueden proceder con la contratación.', 1, 7500, true)
  RETURNING id INTO v_t;
  INSERT INTO tdr_producto (tdr_id, num_producto, monto_soles, actividad_id) VALUES (v_t, 1, 3500, v_act), (v_t, 2, 4000, v_act);
  INSERT INTO tdr_paso (tdr_id, orden, perfil_requerido, es_paso_final, estado, actor_id, actor_nombre, comentarios, fecha_decision)
  VALUES (v_t, 1, 'coordinador_regional', true, 'visado', v_core.id, v_core.nombre, 'Conforme. Pueden proceder con la contratación.', now() - interval '35 days');
  INSERT INTO tdr (entidad_id, numero, url_documento, actividad_id, varias_actividades, monto_total_soles, es_estrategica, estado, autor_nombre, enviado_at, is_demo)
  VALUES (e_b, 0, 'https://ejemplo.org/demo/tdr-materiales-de-capacitacion.pdf', v_act, false, 6000, false, 'en_aprobacion', v_autor, now() - interval '3 days', true)
  RETURNING id INTO v_t;
  INSERT INTO tdr_producto (tdr_id, num_producto, monto_soles, actividad_id) VALUES (v_t, 1, 6000, v_act);
  INSERT INTO tdr_paso (tdr_id, orden, perfil_requerido, es_paso_final, estado) VALUES (v_t, 1, 'coordinador_regional', true, 'pendiente');
END $$;
