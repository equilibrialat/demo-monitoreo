-- DEMO-42 · Datos para la nueva vista del Donante (fase 1).
-- Proyecto Supabase: waybiccwmrrbdvudhlug (demo-monitoreo). Sin DELETE.
-- 1) Metas ficticias que faltaban en el catálogo (solo si están vacías).
-- 2) Consolidado anual 2026 de Monitoreo con lo validado, visible para el Donante.
-- 3) Riesgos, medidas y logro del trimestre en contenido_seco (publicados).
-- 4) Dos funciones de solo lectura (SECURITY DEFINER, como fn_inicio_programa_trimestre):
--    fn_donante_indicadores: por indicador, meta, validado (consolidado visible) y por validar.
--    fn_donante_hilo: por entidad e indicador, cada reporte con su estado.
--    La entidad implementadora no recibe filas.
UPDATE indicadores_programa_catalogo SET meta_numerica = 30, updated_at = now() WHERE codigo = 'R2.P3.I1' AND meta_numerica IS NULL;
UPDATE indicadores_programa_catalogo SET meta_numerica = 15, updated_at = now() WHERE codigo = 'R2.P4.I1' AND meta_numerica IS NULL;
UPDATE indicadores_programa_catalogo SET meta_numerica = 1200, updated_at = now() WHERE codigo = 'I.I.2' AND meta_numerica IS NULL;
INSERT INTO consolidado_mel (indicador_codigo, tipo_periodo, anio, numero_periodo, valor_consolidado, analisis_cualitativo, es_indicador_seco, validado_mel, fecha_validacion, visible_seco)
SELECT c.indicador_codigo, 'anual', 2026, NULL, SUM(c.valor_numerico),
  CASE c.indicador_codigo
    WHEN 'R2.I5' THEN 'Formación técnica en poscosecha y gestión en las dos organizaciones de la Modalidad Productiva. El tercer trimestre (705 personas) está en revisión.'
    WHEN 'R2.I2' THEN 'Selva Alta amplió su oferta con café de especialidad por lote. Valle Verde reportó una organización más, por revisar.'
    WHEN 'R2.P1.I2' THEN 'Mejoras en fermentación, secado y control de calidad. Seis mejoras más esperan revisión.'
    WHEN 'R2.P3.I1' THEN 'Organizaciones que terminaron el acompañamiento en gestión comercial y administrativa.'
    WHEN 'R2.P4.I1' THEN 'Planes de gobernanza aprobados en asamblea en la Cooperativa Valle Verde.'
  END,
  COALESCE(bool_or(k.vinculo_seco IS NOT NULL), false), true, now(), true
FROM contribucion_indicador_programa c
JOIN indicadores_programa_catalogo k ON k.codigo = c.indicador_codigo
JOIN entidades e ON e.id = c.entidad_id
WHERE c.estado = 'aprobado' AND c.anio = 2026 AND NOT COALESCE(e.is_demo, false)
  AND NOT EXISTS (SELECT 1 FROM consolidado_mel x WHERE x.indicador_codigo = c.indicador_codigo AND x.tipo_periodo = 'anual' AND x.anio = 2026 AND x.numero_periodo IS NULL)
GROUP BY c.indicador_codigo;
INSERT INTO contenido_seco (periodo, seccion, clave, borrador, publicado, publicado_at, updated_at) VALUES
('2026-T3', 'riesgo:1', 'riesgo', NULL, '{"nivel":"alto","riesgo":"El Resultado 1 todavía no tiene reportes validados","medida":"Monitoreo revisa con el Instituto y la Agencia los sustentos observados; las listas de participantes se completan antes del 15 de enero."}', now(), now()),
('2026-T3', 'riesgo:2', 'riesgo', NULL, '{"nivel":"medio","riesgo":"La Agencia Regional de Desarrollo Exportador lleva el 25 % de su presupuesto","medida":"Plan de aceleración acordado: dos contratos de asistencia técnica se firman en diciembre."}', now(), now()),
('2026-T3', 'riesgo:3', 'riesgo', NULL, '{"nivel":"medio","riesgo":"Las metas de resultado van por debajo del 20 %","medida":"Las capacitaciones del tercer trimestre (705 personas) entran en la próxima revisión de Monitoreo."}', now(), now()),
('2026-T3', 'hito', 'hito', NULL, '{"titulo":"660 caficultores de la Región Oriente completaron su formación técnica","texto":"La Asociación de Caficultores Selva Alta terminó dos ciclos de formación en poscosecha y catación. Ahora cada socio conoce el puntaje de su lote antes de venderlo.","cita":"Antes vendíamos todo al mismo precio; ahora separamos el café que vale más.","autor":"Socia de la asociación (dato ficticio)","indicador":"R2.I5"}', now(), now())
ON CONFLICT (periodo, seccion) DO NOTHING;
CREATE OR REPLACE FUNCTION public.fn_donante_indicadores()
RETURNS TABLE (codigo text, nivel text, denominacion text, unidad_medida text, meta numeric, validado numeric, por_validar numeric, analisis text, aportantes text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH ok AS (SELECT get_user_perfil()::text <> 'entidad_implementadora' AS v),
  ents AS (SELECT id, nombre FROM entidades WHERE NOT COALESCE(is_demo, false)),
  pend AS (
    SELECT c.indicador_codigo, SUM(c.valor_numerico) AS v
    FROM contribucion_indicador_programa c JOIN ents e ON e.id = c.entidad_id
    WHERE c.anio = 2026 AND c.estado IN ('enviado', 'en_revision', 'observado')
    GROUP BY 1
  ),
  quien AS (
    SELECT x.indicador_codigo, string_agg(DISTINCT e.nombre, ' · ') AS q
    FROM (SELECT indicador_codigo, entidad_id FROM indicador_entidad_asignacion
          UNION SELECT indicador_codigo, entidad_id FROM contribucion_indicador_programa) x
    JOIN ents e ON e.id = x.entidad_id
    GROUP BY 1
  )
  SELECT k.codigo, k.nivel::text, k.denominacion, k.unidad_medida, k.meta_numerica,
         cm.valor_consolidado, p.v, cm.analisis_cualitativo, q.q
  FROM indicadores_programa_catalogo k
  CROSS JOIN ok
  LEFT JOIN consolidado_mel cm ON cm.indicador_codigo = k.codigo AND cm.tipo_periodo = 'anual'
       AND cm.anio = 2026 AND cm.numero_periodo IS NULL AND cm.visible_seco AND cm.validado_mel
  LEFT JOIN pend p ON p.indicador_codigo = k.codigo
  LEFT JOIN quien q ON q.indicador_codigo = k.codigo
  WHERE ok.v
  ORDER BY k.codigo
$$;
CREATE OR REPLACE FUNCTION public.fn_donante_hilo()
RETURNS TABLE (entidad_id uuid, entidad text, mecanismo text, region text, cadena_valor text, indicador_codigo text, denominacion text, tipo_periodo text, numero_periodo smallint, valor numeric, estado text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT e.id, e.nombre, e.mecanismo::text, e.region, e.cadena_valor, c.indicador_codigo, k.denominacion,
         c.tipo_periodo::text, c.numero_periodo, c.valor_numerico, c.estado::text
  FROM contribucion_indicador_programa c
  JOIN entidades e ON e.id = c.entidad_id
  JOIN indicadores_programa_catalogo k ON k.codigo = c.indicador_codigo
  WHERE c.anio = 2026 AND NOT COALESCE(e.is_demo, false)
    AND get_user_perfil()::text <> 'entidad_implementadora'
  ORDER BY e.nombre, c.indicador_codigo, c.tipo_periodo, c.numero_periodo
$$;
REVOKE ALL ON FUNCTION public.fn_donante_indicadores() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_donante_hilo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_donante_indicadores() TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_donante_hilo() TO authenticated;
