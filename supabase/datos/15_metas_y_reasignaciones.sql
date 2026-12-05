-- 15 · Metas trimestrales 2026 y reasignaciones de la demo.
-- Proyecto Supabase: demo-monitoreo (waybiccwmrrbdvudhlug). Solo datos ficticios.
-- Re-ejecutable: no borra nada; lo que ya existe se salta.

-- 1) Metas trimestrales: vigente de cada línea repartido 20/25/30/25 % en 2026-Q1..Q4
INSERT INTO meta_trimestral_recurso (actividad_id, fuente, tipo_gasto_cat, periodo, meta_usd, recurso_anexo, origen)
SELECT ls.actividad_id, ls.fuente, ls.tipo_gasto_cat, '2026-Q'||q.n, round(sum(ls.ppto_vigente_usd) * q.pct, 2), 'Distribución de la demo', 'demo'
FROM v_linea_saldo ls CROSS JOIN (VALUES (1,0.20),(2,0.25),(3,0.30),(4,0.25)) q(n,pct)
WHERE ls.entidad_id IN ('c5a8a359-4efd-4104-95dc-ceaabdd6eda1','a8f85d3f-5259-4cbb-ba59-46f803eb036e') AND ls.tipo_gasto_cat IS NOT NULL
GROUP BY ls.actividad_id, ls.fuente, ls.tipo_gasto_cat, q.n, q.pct
ON CONFLICT DO NOTHING;

INSERT INTO meta_trimestral (actividad_id, fuente, periodo, meta_usd, origen)
SELECT actividad_id, fuente, periodo, sum(meta_usd), 'demo' FROM meta_trimestral_recurso
WHERE actividad_id IN (SELECT actividad_id FROM v_linea_saldo WHERE entidad_id IN ('c5a8a359-4efd-4104-95dc-ceaabdd6eda1','a8f85d3f-5259-4cbb-ba59-46f803eb036e'))
GROUP BY actividad_id, fuente, periodo
ON CONFLICT DO NOTHING;

-- 1b) ppto_trimestral (lo leen el trimestral financiero, la vista semestral del gestor y v_reporte_trimestral*)
INSERT INTO ppto_trimestral (recurso_ppto_id, periodo, cantidad, ppto_usd, is_demo)
SELECT ls.recurso_ppto_id, '2026-Q'||q.n, NULL, round(ls.ppto_vigente_usd * q.pct, 2), false
FROM v_linea_saldo ls CROSS JOIN (VALUES (1,0.20),(2,0.25),(3,0.30),(4,0.25)) q(n,pct)
WHERE ls.entidad_id IN ('c5a8a359-4efd-4104-95dc-ceaabdd6eda1','a8f85d3f-5259-4cbb-ba59-46f803eb036e')
ON CONFLICT DO NOTHING;

-- 2) Reasignaciones, con las funciones de la plataforma (clasificación y pasos reales)
--    Mec A: recomposición interna en A0 → procedimiento "monitoreo" → se aplica al enviar (aprobada)
--    Mec B: R1 → R2 (17.6 %) → "aprobacion_fn" → enviada; paso 1 visado por el CORE, paso 2 pendiente
DO $$
DECLARE v_id uuid; v_u record; v_core record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM reasignaciones WHERE entidad_id='c5a8a359-4efd-4104-95dc-ceaabdd6eda1') THEN
    SELECT id, nombre INTO v_u FROM usuarios WHERE email='entidad.a@demo-monitoreo.test';
    INSERT INTO reasignaciones (entidad_id, fuente, anio, titulo, justificacion, estado, solicitante_id, solicitante_nombre)
    VALUES ('c5a8a359-4efd-4104-95dc-ceaabdd6eda1','SECO',2026,'Ajuste entre recursos de operación',
      'Los materiales de oficina costaron menos de lo previsto; el saldo se usa para el servicio de mensajería de los expedientes.',
      'borrador', v_u.id, v_u.nombre) RETURNING id INTO v_id;
    INSERT INTO reasignacion_movimiento (reasignacion_id, recurso_ppto_id, monto_usd, justificacion) VALUES
      (v_id,'884e3565-4ded-4113-a989-1789605ee850',-1500,'Ahorro en materiales'),
      (v_id,'71dba6c3-a69e-48b8-865f-aecb225243a5', 1500,'Servicio de mensajería');
    PERFORM fn_enviar_reasignacion(v_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM reasignaciones WHERE entidad_id='a8f85d3f-5259-4cbb-ba59-46f803eb036e') THEN
    SELECT id, nombre INTO v_u FROM usuarios WHERE email='entidad.b@demo-monitoreo.test';
    INSERT INTO reasignaciones (entidad_id, fuente, anio, titulo, justificacion, estado, solicitante_id, solicitante_nombre)
    VALUES ('a8f85d3f-5259-4cbb-ba59-46f803eb036e','SECO',2026,'Equipos de secado para el centro de acopio',
      'La contratación del segundo técnico de campo se cubrió con contrapartida. Se propone mover ese saldo a la compra de equipos de secado, que la cosecha adelantada volvió urgente.',
      'borrador', v_u.id, v_u.nombre) RETURNING id INTO v_id;
    INSERT INTO reasignacion_movimiento (reasignacion_id, recurso_ppto_id, monto_usd, justificacion) VALUES
      (v_id,'db7d1c5c-a084-4e81-8083-766dbac0a2f8',-9000,'Saldo no utilizado de remuneración del equipo'),
      (v_id,'6e75c379-6264-44bb-9b1c-236866b473ea', 9000,'Compra de dos secadores solares');
    PERFORM fn_enviar_reasignacion(v_id);
    SELECT id, nombre INTO v_core FROM usuarios WHERE email='core@demo-monitoreo.test';
    UPDATE reasignacion_paso SET estado='visado', actor_id=v_core.id, actor_nombre=v_core.nombre,
      comentarios='Conforme. La compra de secadores está alineada al plan de la cadena.', fecha_decision=now() - interval '1 day'
    WHERE reasignacion_id=v_id AND orden=1;
  END IF;
END $$;
