-- DEMO-39 · Inicio del Socio (maqueta de Diego, fase 2): dos vistas para las
-- curvas de ejecución por resultado. Solo lectura, sin DELETE.
-- Proyecto Supabase: waybiccwmrrbdvudhlug (demo-monitoreo).
--
-- 1) v_inicio_fisico_resultado_trimestre: % de avance físico acumulado por
--    resultado y trimestre. Misma regla que v_avance_fisico_entidad_trimestre
--    (promedio de actividades; cada actividad = promedio de sus metas, con tope
--    de 100), agrupada por resultado. Incluye una fila 'TOTAL' por trimestre.
-- 2) v_inicio_financiero_resultado_trimestre: ejecutado acumulado y meta
--    acumulada (meta_trimestral) por resultado, fuente y trimestre. Misma regla
--    que v_avance_financiero_trimestre: capa 1 (carga al corte) + comprobantes
--    + valorizaciones CNM. Incluye filas 'TOTAL' por resultado.
CREATE OR REPLACE VIEW public.v_inicio_fisico_resultado_trimestre WITH (security_invoker = on) AS
WITH meses AS (
  SELECT v.actividad_id, v.n_meta,
         substring(v.periodo, 1, 4) || '-Q' || (((substring(v.periodo, 6, 2))::int - 1) / 3 + 1)::text AS trimestre,
         v.ejecutado
  FROM v_avance_metas_mes v
), trims AS (
  SELECT DISTINCT trimestre FROM meses
), acts AS (
  SELECT a.id AS actividad_id, r.entidad_id, r.codigo AS resultado, r.descripcion AS resultado_desc
  FROM actividades a
  JOIN productos p ON p.id = a.producto_id
  JOIN resultados r ON r.id = p.resultado_id
  WHERE COALESCE(a.meta_total, 0) > 0
), corte_meta AS (
  SELECT ac.entidad_id, ac.resultado, ac.resultado_desc, ac.actividad_id, mt.n_meta, mt.meta, t.trimestre,
         COALESCE(sum(m.ejecutado), 0) AS acumulado
  FROM acts ac
  JOIN v_metas_actividad mt ON mt.actividad_id = ac.actividad_id
  CROSS JOIN trims t
  LEFT JOIN meses m ON m.actividad_id = ac.actividad_id AND m.n_meta = mt.n_meta AND m.trimestre <= t.trimestre
  GROUP BY ac.entidad_id, ac.resultado, ac.resultado_desc, ac.actividad_id, mt.n_meta, mt.meta, t.trimestre
), corte AS (
  SELECT entidad_id, resultado, resultado_desc, actividad_id, trimestre,
         avg(LEAST(100, GREATEST(0, acumulado / NULLIF(meta, 0) * 100))) AS pct
  FROM corte_meta
  GROUP BY entidad_id, resultado, resultado_desc, actividad_id, trimestre
)
SELECT entidad_id, resultado, resultado_desc, trimestre AS periodo_trimestre,
       round(avg(pct), 1) AS pct_fisico, count(*) AS n_actividades
FROM corte
GROUP BY entidad_id, resultado, resultado_desc, trimestre
UNION ALL
SELECT entidad_id, 'TOTAL', 'Total', trimestre, round(avg(pct), 1), count(*)
FROM corte
GROUP BY entidad_id, trimestre;
GRANT SELECT ON public.v_inicio_fisico_resultado_trimestre TO authenticated;
CREATE OR REPLACE VIEW public.v_inicio_financiero_resultado_trimestre WITH (security_invoker = on) AS
WITH base AS (
  SELECT rp.id AS recurso_ppto_id, r.entidad_id, r.codigo AS resultado, r.descripcion AS resultado_desc,
         e.mecanismo, rp.actividad_id, rp.fuente, rp.tipo_gasto_cat,
         CASE WHEN rp.fuente = 'SECO' THEN '' ELSE COALESCE(rp.nombre_socio, '') END AS socio_llave,
         COALESCE(ej.ppto_actualizado_usd, 0) AS vigente,
         COALESCE(ej.avance_acumulado_usd, 0) AS capa1
  FROM recursos_ppto rp
  JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
  JOIN actividades a ON a.id = rp.actividad_id
  JOIN productos p ON p.id = a.producto_id
  JOIN resultados r ON r.id = p.resultado_id
  JOIN entidades e ON e.id = r.entidad_id
  WHERE NOT COALESCE(e.is_demo, false)
), mov AS (
  SELECT b.entidad_id, b.resultado, b.fuente, NULL::text AS periodo, b.capa1 AS usd FROM base b
  UNION ALL
  SELECT b.entidad_id, b.resultado, b.fuente, c.periodo,
         CASE WHEN c.clase_doc = 'RESUMEN_MENSUAL' OR b.mecanismo = 'A' THEN COALESCE(c.importe_usd, 0)
              ELSE COALESCE((SELECT sum(ci.importe_usd) FROM comprobante_imputacion ci WHERE ci.comprobante_id = c.id), c.importe_usd, 0) END
  FROM base b
  JOIN comprobantes c ON c.actividad_id = b.actividad_id AND c.fuente = b.fuente
       AND c.tipo_gasto::text = b.tipo_gasto_cat::text
       AND (CASE WHEN c.fuente = 'SECO' THEN '' ELSE COALESCE(c.socio, '') END) = b.socio_llave
       AND NOT COALESCE(c.is_demo, false)
  UNION ALL
  SELECT b.entidad_id, b.resultado, b.fuente, v.periodo,
         COALESCE(v.importe_usd, round(v.importe_soles / NULLIF(d.tipo_cambio, 0), 2), 0)
  FROM base b
  JOIN valorizaciones_cnm v ON b.fuente = 'CNM' AND v.actividad_id = b.actividad_id
       AND v.tipo_gasto = b.tipo_gasto_cat::text AND COALESCE(v.socio, '') = b.socio_llave
  LEFT JOIN desembolsos d ON d.id = v.desembolso_id
), per AS (
  SELECT to_char(d, 'YYYY"-Q"Q') AS periodo
  FROM generate_series('2026-01-01'::date, date_trunc('quarter', now() AT TIME ZONE 'America/Lima')::date, interval '3 mons') d
), mov_n AS (
  SELECT entidad_id, resultado, fuente::text AS fuente,
         CASE WHEN periodo IS NULL OR periodo !~ '^\d{4}-Q[1-4]$' OR periodo < '2026-Q1' THEN '2026-Q1' ELSE periodo END AS periodo,
         sum(usd) AS usd
  FROM mov GROUP BY 1, 2, 3, 4
), meta AS (
  SELECT r.entidad_id, r.codigo AS resultado, mt.fuente::text AS fuente, mt.periodo, sum(mt.meta_usd) AS usd
  FROM meta_trimestral mt
  JOIN actividades a ON a.id = mt.actividad_id
  JOIN productos p ON p.id = a.producto_id
  JOIN resultados r ON r.id = p.resultado_id
  GROUP BY 1, 2, 3, 4
), vig AS (
  SELECT entidad_id, resultado, resultado_desc, fuente::text AS fuente, sum(vigente) AS vigente
  FROM base GROUP BY 1, 2, 3, 4
), grid AS (
  SELECT v.entidad_id, v.resultado, v.resultado_desc, v.fuente, v.vigente, p.periodo,
         COALESCE(m.usd, 0) AS trim_usd, COALESCE(mt.usd, 0) AS meta_usd
  FROM vig v CROSS JOIN per p
  LEFT JOIN mov_n m ON m.entidad_id = v.entidad_id AND m.resultado = v.resultado AND m.fuente = v.fuente AND m.periodo = p.periodo
  LEFT JOIN meta mt ON mt.entidad_id = v.entidad_id AND mt.resultado = v.resultado AND mt.fuente = v.fuente AND mt.periodo = p.periodo
), acum AS (
  SELECT entidad_id, resultado, resultado_desc, fuente, periodo, vigente,
         sum(trim_usd) OVER w AS ejecutado_acum_usd,
         sum(meta_usd) OVER w AS meta_acum_usd
  FROM grid
  WINDOW w AS (PARTITION BY entidad_id, resultado, fuente ORDER BY periodo)
)
SELECT entidad_id, resultado, resultado_desc, fuente, periodo AS periodo_trimestre,
       round(vigente, 2) AS ppto_vigente_usd, round(ejecutado_acum_usd, 2) AS ejecutado_acum_usd,
       round(meta_acum_usd, 2) AS meta_acum_usd
FROM acum
UNION ALL
SELECT entidad_id, 'TOTAL', 'Total', fuente, periodo,
       round(sum(vigente), 2), round(sum(ejecutado_acum_usd), 2), round(sum(meta_acum_usd), 2)
FROM acum
GROUP BY entidad_id, fuente, periodo;
GRANT SELECT ON public.v_inicio_financiero_resultado_trimestre TO authenticated;
