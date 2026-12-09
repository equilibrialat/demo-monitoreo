-- DEMO-47 · Datos para el rediseño de la vista del Donante.
-- Proyecto Supabase: waybiccwmrrbdvudhlug (demo-monitoreo). Sin DELETE.
-- 1) La Modalidad Institucional tenía 0 reportes validados: Monitoreo da no objeción
--    a tres reportes del Instituto y la Agencia pasa un borrador a enviado.
-- 2) Consolidado anual 2026 visible para el Donante de los indicadores del Resultado 1.
-- 3) El riesgo 1 decía que el Resultado 1 no tenía nada validado: se actualiza.
-- 4) fn_donante_actividades(): metas de actividades por entidad (avance físico), de solo
--    lectura (SECURITY DEFINER, misma regla que fn_donante_hilo).
UPDATE contribucion_indicador_programa SET estado = 'aprobado', validado_por = '331684e4-20ae-4810-a393-8323952ebb90', fecha_validacion = now() WHERE id IN ('736ca6e4-8316-4a90-88b2-8c05872b4ff5', 'd3eb9852-a795-4b57-badd-927732866f7b', '804a2fb5-fe3f-4af8-ae34-3ab2f10d76b0') AND estado IN ('enviado', 'en_revision');
UPDATE contribucion_indicador_programa SET estado = 'enviado', fecha_envio = now() WHERE id = 'b6522114-8955-4eb8-87f6-23c76f0b386c' AND estado = 'borrador';
INSERT INTO consolidado_mel (indicador_codigo, tipo_periodo, anio, numero_periodo, valor_consolidado, analisis_cualitativo, es_indicador_seco, validado_mel, fecha_validacion, visible_seco)
SELECT c.indicador_codigo, 'anual', 2026, NULL, SUM(c.valor_numerico),
  CASE c.indicador_codigo
    WHEN 'R1.I2' THEN 'Productores que obtuvieron su primer crédito formal con el acompañamiento del Instituto. La Agencia corrige el sustento de 4 casos más.'
    WHEN 'R1.P1.I1' THEN 'Ordenanza regional que simplifica el registro sanitario de pequeños productores. La Agencia propuso una segunda, por revisar.'
    WHEN 'R1.P4.I1' THEN 'Programa técnico en poscosecha actualizado con dos empresas exportadoras.'
  END,
  COALESCE(bool_or(k.vinculo_seco IS NOT NULL), false), true, now(), true
FROM contribucion_indicador_programa c
JOIN indicadores_programa_catalogo k ON k.codigo = c.indicador_codigo
JOIN entidades e ON e.id = c.entidad_id
WHERE c.estado = 'aprobado' AND c.anio = 2026 AND c.indicador_codigo LIKE 'R1.%' AND NOT COALESCE(e.is_demo, false)
  AND NOT EXISTS (SELECT 1 FROM consolidado_mel x WHERE x.indicador_codigo = c.indicador_codigo AND x.tipo_periodo = 'anual' AND x.anio = 2026 AND x.numero_periodo IS NULL)
GROUP BY c.indicador_codigo;
UPDATE contenido_seco SET publicado = '{"nivel":"alto","riesgo":"La Agencia Regional de Desarrollo Exportador no tiene reportes validados","medida":"Monitoreo revisa con la Agencia el sustento observado; las listas de participantes se completan antes del 15 de enero."}', updated_at = now() WHERE periodo = '2026-T3' AND seccion = 'riesgo:1';
CREATE OR REPLACE FUNCTION public.fn_donante_actividades()
RETURNS TABLE (entidad_id uuid, resultado text, producto text, actividad text, descripcion text, unidad_medida text, meta numeric, acumulado numeric, pct numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT v.entidad_id, v.resultado::text, v.producto::text, v.actividad::text, v.actividad_desc::text, v.unidad_medida::text,
         v.meta_total::numeric, v.acumulado::numeric, LEAST(v.pct_cumplimiento, 100)::numeric
  FROM v_avance_fisico_acum v
  JOIN entidades e ON e.id = v.entidad_id
  WHERE NOT COALESCE(e.is_demo, false)
    AND get_user_perfil()::text <> 'entidad_implementadora'
  ORDER BY v.entidad_id, v.actividad
$$;
REVOKE ALL ON FUNCTION public.fn_donante_actividades() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_donante_actividades() TO authenticated;
