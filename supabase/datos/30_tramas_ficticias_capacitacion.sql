-- 30 · DEMO-53 · Tramas ficticias de capacitación para el Tablero de control y Fortalecimiento de capacidades.
-- Datos inventados (nombres "Demo", DNI 9xxxxxxx). Sin DELETE: ON CONFLICT DO NOTHING y NOT EXISTS.
-- Se cuelgan del detalle de las contribuciones con no objeción de R2.I5, R2.P3.I1 y R2.P5.I2.
insert into indicador_entidad_asignacion (indicador_codigo, entidad_id) values
('R2.P5.I2','a8f85d3f-5259-4cbb-ba59-46f803eb036e'),('R2.P5.I2','dddddddd-2026-4d00-8000-00000000000d')
on conflict do nothing;
update indicadores_programa_catalogo set meta_numerica = 300, meta_programa = '300 (meta ficticia de demostración)' where codigo = 'R2.P5.I2' and meta_numerica is null;
insert into contribucion_indicador_programa (indicador_codigo, entidad_id, tipo_periodo, anio, numero_periodo, valor_numerico, descripcion_avance, estado, validado_por, fecha_envio, fecha_validacion)
values
('R2.P5.I2','a8f85d3f-5259-4cbb-ba59-46f803eb036e','trimestral',2026,2,40,'Trama de personas evaluadas por el centro de certificación (40 filas).','aprobado','331684e4-20ae-4810-a393-8323952ebb90','2026-07-08','2026-07-20'),
('R2.P5.I2','dddddddd-2026-4d00-8000-00000000000d','trimestral',2026,2,65,'Trama de personas evaluadas por el centro de certificación (65 filas).','aprobado','331684e4-20ae-4810-a393-8323952ebb90','2026-07-08','2026-07-20')
on conflict do nothing;
select setseed(0.2026);
-- Filas por contribución: R2.I5 una fila por persona que culmina (CUMPLE_INDICADOR = 1, la regla suma ese campo);
-- R2.P3.I1 ~14 participantes por organización acompañada; R2.P5.I2 una fila por persona evaluada.
with p(cod, ent, per, n) as (values
('R2.I5','a8f85d3f-5259-4cbb-ba59-46f803eb036e',1,165),('R2.I5','dddddddd-2026-4d00-8000-00000000000d',1,290),
('R2.I5','a8f85d3f-5259-4cbb-ba59-46f803eb036e',2,210),('R2.I5','dddddddd-2026-4d00-8000-00000000000d',2,370),
('R2.P3.I1','a8f85d3f-5259-4cbb-ba59-46f803eb036e',1,14),('R2.P3.I1','dddddddd-2026-4d00-8000-00000000000d',1,15),
('R2.P3.I1','a8f85d3f-5259-4cbb-ba59-46f803eb036e',2,27),('R2.P3.I1','dddddddd-2026-4d00-8000-00000000000d',2,29),
('R2.P3.I1','dddddddd-2026-4d00-8000-00000000000d',3,44),
('R2.P5.I2','a8f85d3f-5259-4cbb-ba59-46f803eb036e',2,40),('R2.P5.I2','dddddddd-2026-4d00-8000-00000000000d',2,65)),
base as (
select c.id cid, p.cod, p.per, g, c.entidad_id = 'a8f85d3f-5259-4cbb-ba59-46f803eb036e' vv,
replace(e.nombre,' (demo)','') ent_nom,
random() rs, random() ra, random() rn, random() rd, random() r1, random() r2, random() r3, random() r4
from p join contribucion_indicador_programa c on c.indicador_codigo=p.cod and c.entidad_id=p.ent::uuid and c.tipo_periodo='trimestral' and c.anio=2026 and c.numero_periodo=p.per
join entidades e on e.id=c.entidad_id
cross join generate_series(1,p.n) g
where not exists (select 1 from contribucion_indicador_detalle d where d.contribucion_id=c.id and d.tipo_registro='principal')),
x as (
select b.*, (b.rs < case when b.cod='R2.P5.I2' then 0.5 else 0.58 end) fem,
(date '2026-06-30' - ((18 + floor(power(b.ra,1.4)*54))::int*365 + floor(b.rd*300)::int))::text nac,
(array['2026-03-31','2026-06-30','2026-09-30'])[b.per] corte,
case when b.vv then (array['JUNIN','JUNIN','JUNIN','PASCO'])[1+floor(b.r4*4)::int] else (array['SAN MARTIN','SAN MARTIN','SAN MARTIN','AMAZONAS'])[1+floor(b.r4*4)::int] end dep
from base b),
j as (
select cid, fem, dep, corte, cod, jsonb_strip_nulls(
jsonb_build_object('ITEM',g,'FECHA_CORTE',corte,'COD_PROY E INICIATIVA',ent_nom,'MECANISMO DE FINANCIAMIENTO','MECANISMO B','TIPO_DOCUMENTO','DNI',
 'NUM_DOCUMENTO',90000000+floor(rn*9999999)::int,'PAIS_ORIGEN','PERU')
|| case cod
 when 'R2.I5' then jsonb_build_object('APELLIDOS_PARTICIPANTE','Demo '||(array['Quispe','Huamán','Rojas','Flores','Ccama','Torres'])[1+floor(r1*6)::int],
   'NOMBRES_PARTICIPANTE',case when fem then (array['Rosa','Elena','Marisol','Carmen','Lucía','Ruth'])[1+floor(r2*6)::int] else (array['Juan','Pedro','Wilmer','Edwin','Raúl','Hugo'])[1+floor(r2*6)::int] end,
   'FEC_NAC_PARTICIPANTE',nac,'GENERO_PARTICIPANTE',case when fem then 'FEMENINO' else 'MASCULINO' end,'RECIBIO_ACCION_FORMATIVA','SI',
   'APLICA_APRENDIZAJE_AF',case when r1<0.8 then 'SI' else 'NO' end,'EVALUADO_CCL',case when r3<0.35 then 'SI' else 'NO' end,
   'CERTIFICO_CCL',case when r3<0.22 then 'SI' else 'NO' end,'CUMPLE_INDICADOR',1,'AF_Y_AA',1)
 when 'R2.P3.I1' then jsonb_build_object('APELLIDOS_PARTICIPANTE','Demo '||(array['Quispe','Huamán','Rojas','Flores','Ccama','Torres'])[1+floor(r1*6)::int],
   'NOMBRES_PARTICIPANTE',case when fem then (array['Rosa','Elena','Marisol','Carmen','Lucía','Ruth'])[1+floor(r2*6)::int] else (array['Juan','Pedro','Wilmer','Edwin','Raúl','Hugo'])[1+floor(r2*6)::int] end,
   'FEC_NAC_PARTICIPANTE',nac,'GENERO_PARTICIPANTE',case when fem then 'FEMENINO' else 'MASCULINO' end,
   'TIPO_ACCION_FORMATIVA',(array['CAPACITACION','CAPACITACION','CAPACITACION','CAPACITACION','CAPACITACION','CAPACITACION','ASISTENCIA TECNICA','ASISTENCIA TECNICA','ASISTENCIA TECNICA','FORMACION DE FORMADORES'])[1+floor(r3*10)::int],
   'DETALLE_ACCION_FORMATIVA','Taller práctico',
   'TEMA_ACCION FORMATIVA',case when vv then (array['Manejo poscosecha de palta','Gestión asociativa','Costos de producción'])[1+floor(r1*3)::int] else (array['Catación de café','Secado y almacenamiento','Gestión asociativa'])[1+floor(r1*3)::int] end,
   'FEC_CULM_ACCION FORMATIVA',corte,'DEPARTAMENTO_ACCION FORMATIVA',dep,'MODALIDAD_ACCION FORMATIVA',case when r2<0.7 then 'PRESENCIAL' else 'VIRTUAL' end,
   'APLICO_APRENDIZAJE',case when r4<0.75 then 'SI' else 'NO' end,'NOMBRE_EMPRESA_ORGANIZACION','Organización demo '||case when vv then 'VV' else 'SA' end||per||(1+(g-1)/15),
   'TIPO_ORGANIZACION',case when vv then 'COOPERATIVA' else 'ASOCIACION' end,'TIPO_ORG_PRODUCTIVA_ENT_GUB','ORGANIZACION PRODUCTIVA','CdV',case when vv then 'PALTA' else 'CAFE' end)
 else jsonb_build_object('COD_RESULTADO','R2','APELLIDOS_PERS_EVAL','Demo '||(array['Quispe','Huamán','Rojas','Flores','Ccama','Torres'])[1+floor(r1*6)::int],
   'NOMBRES_PERS_EVAL',case when fem then (array['Rosa','Elena','Marisol','Carmen','Lucía','Ruth'])[1+floor(r2*6)::int] else (array['Juan','Pedro','Wilmer','Edwin','Raúl','Hugo'])[1+floor(r2*6)::int] end,
   'DEPARTAMENTO_PROCEDENCIA',dep,'FEC_NAC_PERS_EVAL',nac,'GENERO_PERS_EVAL',case when fem then 'FEMENINO' else 'MASCULINO' end,
   'PERFIL_OCUPACIONAL_EVALUADO',case when vv then (array['Operario de cosecha de palta','Operario de empaque','Técnico en riego tecnificado'])[1+floor(r3*3)::int] else (array['Catador de café','Operario de beneficio de café','Promotor de buenas prácticas agrícolas'])[1+floor(r3*3)::int] end,
   'CCL_EVALUADOR','Centro de certificación demo','SEDE_CCL_EVALUADOR','Sede regional demo','DEPARTAMENTO_SEDE_CCL',case when vv then 'JUNIN' else 'SAN MARTIN' end,
   'FECHA_EVALUACION','2026-06-15','APROBO_CERTIFICADO',case when r4<0.8 then 'SI' else 'NO' end,'FECHA_APROBACION',case when r4<0.8 then '2026-06-30' end,
   'CdV_PERFIL',case when vv then 'PALTA' else 'CAFE' end,'NOMBRE_EMPRESA_ORGANIZACION','Organización demo '||case when vv then 'VV' else 'SA' end||(1+floor(r1*4)::int),
   'TIPO_ORGANIZACION','COOPERATIVA','TIPO_ORG_PRODUCTIVA','ORGANIZACION PRODUCTIVA')
 end) js
from x)
insert into contribucion_indicador_detalle (contribucion_id, tipo_registro, campos_json, genero, region, fecha_registro, cod_resultado)
select cid, 'principal', js, case when fem then 'F' else 'M' end, case when cod='R2.I5' then null else dep end, corte::date, js->>'COD_RESULTADO'
from j;
