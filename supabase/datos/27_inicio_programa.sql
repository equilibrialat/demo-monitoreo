-- DEMO-40 · Inicio de Monitoreo, Administración y Donante (maqueta, fase 3).
-- Una función de solo lectura con los totales por entidad, fuente y trimestre:
-- presupuesto vigente, ejecutado acumulado, meta acumulada, comprometido (último
-- trimestre) y % físico acumulado. Sin DELETE.
-- Proyecto Supabase: waybiccwmrrbdvudhlug (demo-monitoreo).
-- SECURITY DEFINER porque el Donante (usuario_seco) no lee filas crudas: para él
-- solo devuelve la fuente SECO, igual que v_seco_entidad. Los demás perfiles de
-- programa ven las tres fuentes. Una entidad implementadora no recibe nada.
CREATE OR REPLACE FUNCTION public.fn_inicio_programa_trimestre()
RETURNS TABLE (
  entidad_id uuid, entidad text, mecanismo text, region text, cadena_valor text,
  fuente text, periodo_trimestre text, ppto_vigente_usd numeric, ejecutado_acum_usd numeric,
  meta_acum_usd numeric, comprometido_usd numeric, pct_fisico numeric
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH perfil AS (SELECT get_user_perfil()::text AS p),
  fin AS (
    SELECT f.entidad_id, f.fuente, f.periodo_trimestre, f.ppto_vigente_usd, f.ejecutado_acum_usd, f.meta_acum_usd
    FROM v_inicio_financiero_resultado_trimestre f
    WHERE f.resultado = 'TOTAL'
  ),
  comp AS (
    SELECT t.entidad_id, t.fuente, t.periodo_trimestre, t.comprometido_usd
    FROM v_avance_financiero_trimestre t
    WHERE t.es_ultimo AND t.fuente <> 'TOTAL'
  ),
  fis AS (
    SELECT x.entidad_id, x.periodo_trimestre, x.pct_fisico FROM v_avance_fisico_entidad_trimestre x
  )
  SELECT e.id, e.nombre, e.mecanismo::text, e.region, e.cadena_valor,
         fin.fuente, fin.periodo_trimestre, fin.ppto_vigente_usd, fin.ejecutado_acum_usd, fin.meta_acum_usd,
         comp.comprometido_usd, fis.pct_fisico
  FROM fin
  JOIN entidades e ON e.id = fin.entidad_id
  LEFT JOIN comp ON comp.entidad_id = fin.entidad_id AND comp.fuente = fin.fuente AND comp.periodo_trimestre = fin.periodo_trimestre
  LEFT JOIN fis ON fis.entidad_id = fin.entidad_id AND fis.periodo_trimestre = fin.periodo_trimestre
  CROSS JOIN perfil
  WHERE NOT COALESCE(e.is_demo, false)
    AND perfil.p IN ('admin', 'responsable_mel', 'responsable_administracion', 'usuario_seco', 'direccion_general')
    AND (perfil.p <> 'usuario_seco' OR fin.fuente = 'SECO');
$$;
REVOKE ALL ON FUNCTION public.fn_inicio_programa_trimestre() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_inicio_programa_trimestre() TO authenticated;
