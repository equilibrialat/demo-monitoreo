-- DEMO-24 · La vista del Donante mostraba montos en 0: el perfil Donante no tiene acceso a las filas
-- de v_linea_saldo (security_invoker) y las vistas v_seco_* salían vacías. Esta función lee los saldos
-- como dueña y solo entrega totales por entidad y fuente. Proyecto: demo-monitoreo (waybiccwmrrbdvudhlug).
-- Sin líneas en blanco a propósito: el editor SQL de Supabase corta ahí.
CREATE OR REPLACE FUNCTION public.fn_seco_linea_saldo()
 RETURNS TABLE(entidad_id uuid, fuente fuente_tipo, ppto_planificado_usd numeric, ppto_vigente_usd numeric, ejecutado_usd numeric, avance_acumulado_usd numeric, saldo_usd numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
  SELECT ls.entidad_id, ls.fuente, sum(ls.ppto_planificado_usd), sum(ls.ppto_vigente_usd), sum(ls.ejecutado_usd), sum(ls.avance_acumulado_usd), sum(ls.saldo_usd)
    FROM public.v_linea_saldo ls
   GROUP BY ls.entidad_id, ls.fuente
$fn$;
REVOKE ALL ON FUNCTION public.fn_seco_linea_saldo() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_seco_linea_saldo() TO authenticated;
CREATE OR REPLACE VIEW public.v_seco_entidad WITH (security_invoker = off) AS
 WITH u AS (
         SELECT ( SELECT ((parametros_seco.valor #>> '{}'::text[]))::numeric FROM parametros_seco WHERE (parametros_seco.clave = 'umbral_verde'::text)) AS uv,
                ( SELECT ((parametros_seco.valor #>> '{}'::text[]))::numeric FROM parametros_seco WHERE (parametros_seco.clave = 'umbral_amarillo'::text)) AS ua
        ), l AS (
         SELECT s.entidad_id, sum(s.ppto_vigente_usd) AS vig, sum(s.ejecutado_usd) AS eje, sum(s.avance_acumulado_usd) AS av, sum(s.saldo_usd) AS sal
           FROM public.fn_seco_linea_saldo() s
          WHERE (s.fuente = 'SECO'::fuente_tipo)
          GROUP BY s.entidad_id
        )
 SELECT e.mecanismo, e.id AS entidad_id, e.nombre AS entidad, ae.nombre AS area_estrategica, e.cadena_valor, e.region,
    e.fecha_inicio_convenio, e.fecha_fin_convenio,
    round(l.vig, 2) AS ppto_seco_usd, round(l.av, 2) AS avance_acum_usd, round(l.sal, 2) AS saldo_usd,
    round(CASE WHEN (l.vig > (0)::numeric) THEN ((l.eje / l.vig) * (100)::numeric) ELSE NULL::numeric END, 2) AS pct_ejecucion,
    CASE
      WHEN (COALESCE(l.vig, (0)::numeric) = (0)::numeric) THEN 'sin_ppto'::text
      WHEN ((l.eje / l.vig) > u.uv) THEN 'verde'::text
      WHEN ((l.eje / l.vig) >= u.ua) THEN 'amarillo'::text
      ELSE 'rojo'::text
    END AS semaforo
   FROM (((entidades e
     LEFT JOIN area_estrategica_catalogo ae ON ((ae.id = e.area_estrategica_id)))
     LEFT JOIN l ON ((l.entidad_id = e.id)))
     CROSS JOIN u)
  WHERE (e.is_demo = false);
CREATE OR REPLACE VIEW public.v_seco_financiero WITH (security_invoker = off) AS
 WITH u AS (
         SELECT ( SELECT ((parametros_seco.valor #>> '{}'::text[]))::numeric FROM parametros_seco WHERE (parametros_seco.clave = 'umbral_verde'::text)) AS uv,
                ( SELECT ((parametros_seco.valor #>> '{}'::text[]))::numeric FROM parametros_seco WHERE (parametros_seco.clave = 'umbral_amarillo'::text)) AS ua
        )
 SELECT e.mecanismo, ls.fuente,
    CASE WHEN (GROUPING(e.mecanismo) = 1) THEN 'total_programa'::text ELSE 'mecanismo'::text END AS nivel,
    round(sum(ls.ppto_planificado_usd), 2) AS ppto_planificado_usd,
    round(sum(ls.ppto_vigente_usd), 2) AS ppto_actualizado_usd,
    round(sum(ls.avance_acumulado_usd), 2) AS avance_acum_usd,
    round(sum(ls.saldo_usd), 2) AS saldo_usd,
    round(CASE WHEN (sum(ls.ppto_vigente_usd) > (0)::numeric) THEN ((sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) * (100)::numeric) ELSE NULL::numeric END, 2) AS pct_ejecucion,
    CASE
      WHEN (COALESCE(sum(ls.ppto_vigente_usd), (0)::numeric) = (0)::numeric) THEN 'sin_ppto'::text
      WHEN ((sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) > max(u.uv)) THEN 'verde'::text
      WHEN ((sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) >= max(u.ua)) THEN 'amarillo'::text
      ELSE 'rojo'::text
    END AS semaforo
   FROM ((public.fn_seco_linea_saldo() ls
     JOIN entidades e ON ((e.id = ls.entidad_id)))
     CROSS JOIN u)
  WHERE (e.is_demo = false)
  GROUP BY ls.fuente, ROLLUP(e.mecanismo);
