-- 30b · DEMO-55 · Ajuste del script 30: APROBO_CERTIFICADO (R2.P5.I2) y APLICO_APRENDIZAJE (R2.P3.I1)
-- salían ligados al departamento por reusar el mismo número aleatorio. Solo UPDATE, sin DELETE.
select setseed(0.77);
update contribucion_indicador_detalle d set campos_json = case when c.indicador_codigo='R2.P5.I2' then
  (case when random()<0.8 then d.campos_json || '{"APROBO_CERTIFICADO":"SI","FECHA_APROBACION":"2026-06-30"}'::jsonb else (d.campos_json - 'FECHA_APROBACION') || '{"APROBO_CERTIFICADO":"NO"}'::jsonb end)
  else d.campos_json || jsonb_build_object('APLICO_APRENDIZAJE', case when random()<0.75 then 'SI' else 'NO' end) end
from contribucion_indicador_programa c where c.id=d.contribucion_id and c.indicador_codigo in ('R2.P5.I2','R2.P3.I1');
