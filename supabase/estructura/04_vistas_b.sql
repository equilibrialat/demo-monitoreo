-- demo-monitoreo · estructura SIN DATOS · parte 04_vistas
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

CREATE OR REPLACE VIEW public.v_valorizaciones_cnm WITH (security_invoker=on) AS
 SELECT v.id,
    v.entidad_id,
    v.actividad_id,
    v.periodo,
    v.fecha_inicio,
    v.fecha_fin,
    v.tipo_gasto,
    v.cargo,
    v.descripcion,
    v.socio,
    v.unidad_medida,
    v.costo_unitario_soles,
    v.cantidad,
    v.importe_soles,
    v.desembolso_id,
    v.created_at,
    'CNM'::fuente_tipo AS fuente,
    d.num_remesa,
    d.tipo_cambio AS tc_remesa,
    COALESCE(v.importe_usd, round(v.importe_soles / NULLIF(d.tipo_cambio, 0::numeric), 2)) AS importe_usd,
    v.costo_unitario_usd,
    v.nombre_persona,
    v.nota_regularizacion
   FROM valorizaciones_cnm v
     LEFT JOIN desembolsos d ON d.id = v.desembolso_id;

CREATE OR REPLACE VIEW public.v_avance_trimestral_tecnico WITH (security_invoker=on) AS
 WITH meses AS (
         SELECT v.actividad_id,
            v.n_meta,
            ("substring"(v.periodo, 1, 4) || '-Q'::text) || ((("substring"(v.periodo, 6, 2)::integer - 1) / 3 + 1)::text) AS trimestre,
            v.ejecutado
           FROM v_avance_metas_mes v
        ), claves AS (
         SELECT DISTINCT meses.actividad_id,
            meses.trimestre
           FROM meses
        ), m1 AS (
         SELECT k.actividad_id,
            k.trimestre,
            COALESCE(sum(m.ejecutado) FILTER (WHERE m.trimestre = k.trimestre), 0::numeric) AS ejec_trim,
            COALESCE(sum(m.ejecutado) FILTER (WHERE m.trimestre <= k.trimestre), 0::numeric) AS acumulado
           FROM claves k
             LEFT JOIN meses m ON m.actividad_id = k.actividad_id AND m.n_meta = 1
          GROUP BY k.actividad_id, k.trimestre
        ), ex_meta AS (
         SELECT k.actividad_id,
            k.trimestre,
            x.n_meta,
            LEAST(100::numeric, GREATEST(0::numeric, COALESCE(sum(m.ejecutado) FILTER (WHERE m.trimestre <= k.trimestre), 0::numeric) / x.meta * 100::numeric)) AS pct
           FROM claves k
             JOIN actividad_meta_adicional x ON x.actividad_id = k.actividad_id
             LEFT JOIN meses m ON m.actividad_id = k.actividad_id AND m.n_meta = x.n_meta
          GROUP BY k.actividad_id, k.trimestre, x.n_meta, x.meta
        ), ex AS (
         SELECT ex_meta.actividad_id,
            ex_meta.trimestre,
            count(*) AS n,
            sum(ex_meta.pct) AS suma
           FROM ex_meta
          GROUP BY ex_meta.actividad_id, ex_meta.trimestre
        ), base AS (
         SELECT e.id AS entidad_id,
            e.nombre AS entidad,
            r.codigo AS resultado,
            r.descripcion AS resultado_desc,
            p.id AS producto_id,
            p.codigo AS producto,
            p.descripcion AS producto_desc,
            a.id AS actividad_id,
            a.codigo AS actividad,
            a.descripcion AS actividad_desc,
            k.trimestre AS periodo_trimestre,
            a.meta_total,
            COALESCE(m1.ejec_trim, 0::numeric) AS ejec_trimestre,
            COALESCE(m1.acumulado, 0::numeric) AS acumulado,
            k.actividad_id AS con_dato,
            a.unidad_medida,
                CASE
                    WHEN COALESCE(a.meta_total, 0::numeric) > 0::numeric THEN (LEAST(100::numeric, GREATEST(0::numeric, COALESCE(m1.acumulado, 0::numeric) / a.meta_total * 100::numeric)) + COALESCE(ex.suma, 0::numeric)) / (1 + COALESCE(ex.n, 0::bigint))::numeric
                    ELSE NULL::numeric
                END AS pct_raw
           FROM actividades a
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
             JOIN entidades e ON e.id = r.entidad_id
             LEFT JOIN claves k ON k.actividad_id = a.id
             LEFT JOIN m1 ON m1.actividad_id = k.actividad_id AND m1.trimestre = k.trimestre
             LEFT JOIN ex ON ex.actividad_id = k.actividad_id AND ex.trimestre = k.trimestre
        )
 SELECT entidad_id,
    entidad,
    resultado,
    resultado_desc,
    producto_id,
    producto,
    producto_desc,
    actividad_id,
    actividad,
    actividad_desc,
    periodo_trimestre,
    meta_total,
    ejec_trimestre,
    acumulado,
    round(pct_raw, 2) AS pct_cumplimiento,
        CASE
            WHEN con_dato IS NULL THEN 'sin_dato'::text
            WHEN pct_raw IS NULL THEN 'sin_meta'::text
            WHEN pct_raw > 65::numeric THEN 'verde'::text
            WHEN pct_raw >= 45::numeric THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo_actividad,
    round(avg(pct_raw) OVER (PARTITION BY producto_id, periodo_trimestre), 2) AS pct_producto,
        CASE
            WHEN avg(pct_raw) OVER (PARTITION BY producto_id, periodo_trimestre) IS NULL THEN 'sin_meta'::text
            WHEN avg(pct_raw) OVER (PARTITION BY producto_id, periodo_trimestre) > 65::numeric THEN 'verde'::text
            WHEN avg(pct_raw) OVER (PARTITION BY producto_id, periodo_trimestre) >= 45::numeric THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo_producto,
    unidad_medida
   FROM base;

CREATE OR REPLACE VIEW public.v_saldo_a_rendir WITH (security_invoker=on) AS
 SELECT cq.id AS conciliacion_id,
    cq.entidad_id,
    e.nombre AS entidad,
    cq.fuente,
    cq.periodo,
    cq.fecha_corte,
    cq.saldo_segun_banco,
    cq.saldo_segun_auxiliar,
    COALESCE(p.por_pagar, 0::numeric) AS cuentas_por_pagar,
    COALESCE(p.por_cobrar, 0::numeric) AS cuentas_por_cobrar,
    COALESCE(p.n_pagar, 0::bigint) AS n_por_pagar,
    COALESCE(p.n_cobrar, 0::bigint) AS n_por_cobrar,
    round(cq.saldo_segun_auxiliar - COALESCE(p.por_pagar, 0::numeric) + COALESCE(p.por_cobrar, 0::numeric), 2) AS saldo_a_rendir
   FROM v_conciliacion_cuadre cq
     JOIN entidades e ON e.id = cq.entidad_id
     LEFT JOIN LATERAL ( SELECT sum(x.importe_soles) FILTER (WHERE x.tipo = 'por_pagar'::text) AS por_pagar,
            sum(x.importe_soles) FILTER (WHERE x.tipo = 'por_cobrar'::text) AS por_cobrar,
            count(*) FILTER (WHERE x.tipo = 'por_pagar'::text) AS n_pagar,
            count(*) FILTER (WHERE x.tipo = 'por_cobrar'::text) AS n_cobrar
           FROM auxiliar_bancos_pendiente x
          WHERE x.entidad_id = cq.entidad_id AND x.fuente = cq.fuente AND x.fecha <= cq.fecha_corte AND (x.fecha_subsanacion IS NULL OR x.fecha_subsanacion > cq.fecha_corte)) p ON true;

CREATE OR REPLACE VIEW public.v_estado_reporte_trimestral WITH (security_invoker=off) AS
 WITH per AS (
         SELECT to_char(d.d, 'YYYY"-Q"Q'::text) AS periodo
           FROM generate_series('2026-01-01'::date::timestamp with time zone, date_trunc('quarter'::text, CURRENT_DATE::timestamp with time zone), '3 mons'::interval) d(d)
        ), ent AS (
         SELECT e.id,
            e.nombre,
            e.mecanismo
           FROM entidades e
          WHERE puede_ver_entidad(e.id)
        ), cab AS (
         SELECT reporte_cabecera.entidad_id,
            reporte_cabecera.tipo_reporte::text AS tipo,
            reporte_cabecera.periodo,
            reporte_cabecera.estado::text AS estado
           FROM reporte_cabecera
          WHERE reporte_cabecera.tipo_reporte::text = ANY (ARRAY['trimestral'::text, 'trimestral_financiero'::text, 'mensual'::text])
        ), mens AS (
         SELECT r.entidad_id,
            to_char(to_date(a.periodo || '-01'::text, 'YYYY-MM-DD'::text)::timestamp with time zone, 'YYYY"-Q"Q'::text) AS periodo,
            count(DISTINCT a.periodo) AS meses_con_datos
           FROM avance_operativo a
             JOIN actividades ac ON ac.id = a.actividad_id
             JOIN productos p ON p.id = ac.producto_id
             JOIN resultados r ON r.id = p.resultado_id
          WHERE a.periodo ~ '^\d{4}-\d{2}$'::text
          GROUP BY r.entidad_id, (to_char(to_date(a.periodo || '-01'::text, 'YYYY-MM-DD'::text)::timestamp with time zone, 'YYYY"-Q"Q'::text))
        ), mens_env AS (
         SELECT cab.entidad_id,
            to_char(to_date(cab.periodo || '-01'::text, 'YYYY-MM-DD'::text)::timestamp with time zone, 'YYYY"-Q"Q'::text) AS periodo,
            count(*) FILTER (WHERE cab.estado = ANY (ARRAY['enviado'::text, 'en_revision'::text, 'aprobado'::text])) AS meses_enviados,
            count(*) FILTER (WHERE cab.estado = 'observado'::text) AS meses_observados
           FROM cab
          WHERE cab.tipo = 'mensual'::text AND cab.periodo ~ '^\d{4}-\d{2}$'::text
          GROUP BY cab.entidad_id, (to_char(to_date(cab.periodo || '-01'::text, 'YYYY-MM-DD'::text)::timestamp with time zone, 'YYYY"-Q"Q'::text))
        ), fichas AS (
         SELECT r.entidad_id,
            t.periodo,
            count(*) AS n
           FROM avance_trimestral_producto t
             JOIN productos p ON p.id = t.producto_id
             JOIN resultados r ON r.id = p.resultado_id
          GROUP BY r.entidad_id, t.periodo
        ), comp AS (
         SELECT COALESCE(rr.entidad_id, k.entidad_id) AS entidad_id,
            c.periodo,
            count(*) FILTER (WHERE c.fuente::text = 'SECO'::text) AS n_seco,
            count(*) FILTER (WHERE c.fuente::text = 'CM'::text) AS n_cm
           FROM comprobantes c
             LEFT JOIN actividades a ON a.id = c.actividad_id
             LEFT JOIN productos p ON p.id = a.producto_id
             LEFT JOIN resultados rr ON rr.id = p.resultado_id
             LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
             LEFT JOIN contrato k ON k.id = cp.contrato_id
          GROUP BY (COALESCE(rr.entidad_id, k.entidad_id)), c.periodo
        ), cnm AS (
         SELECT v_descarga_cnm.entidad_id,
            v_descarga_cnm.periodo,
            count(*) AS n_cnm
           FROM v_descarga_cnm
          GROUP BY v_descarga_cnm.entidad_id, v_descarga_cnm.periodo
        ), base AS (
         SELECT e.id AS entidad_id,
            e.nombre AS entidad,
            e.mecanismo,
            pr.periodo,
            ct.estado AS tec_estado_ruta,
            COALESCE(f.n, 0::bigint) AS tec_fichas,
            cf.estado AS fin_estado_ruta,
            COALESCE(cp.n_seco, 0::bigint) AS fin_n_seco,
            COALESCE(cp.n_cm, 0::bigint) AS fin_n_cm,
            COALESCE(cn.n_cnm, 0::bigint) AS fin_n_cnm,
            COALESCE(m.meses_con_datos, 0::bigint) AS mensual_meses_con_datos,
            COALESCE(me.meses_enviados, 0::bigint) AS mensual_meses_enviados,
            COALESCE(me.meses_observados, 0::bigint) AS mensual_meses_observados
           FROM ent e
             CROSS JOIN per pr
             LEFT JOIN cab ct ON ct.entidad_id = e.id AND ct.periodo = pr.periodo AND ct.tipo = 'trimestral'::text
             LEFT JOIN cab cf ON cf.entidad_id = e.id AND cf.periodo = pr.periodo AND cf.tipo = 'trimestral_financiero'::text
             LEFT JOIN fichas f ON f.entidad_id = e.id AND f.periodo = pr.periodo
             LEFT JOIN comp cp ON cp.entidad_id = e.id AND cp.periodo = pr.periodo
             LEFT JOIN cnm cn ON cn.entidad_id = e.id AND cn.periodo = pr.periodo
             LEFT JOIN mens m ON m.entidad_id = e.id AND m.periodo = pr.periodo
             LEFT JOIN mens_env me ON me.entidad_id = e.id AND me.periodo = pr.periodo
        )
 SELECT entidad_id,
    entidad,
    mecanismo,
    periodo,
    tec_estado_ruta,
    tec_fichas,
        CASE
            WHEN tec_estado_ruta = ANY (ARRAY['enviado'::text, 'en_revision'::text, 'observado'::text, 'aprobado'::text]) THEN tec_estado_ruta
            WHEN tec_fichas > 0 THEN 'en_elaboracion'::text
            ELSE 'sin_avance'::text
        END AS tec_estado,
    (tec_estado_ruta = ANY (ARRAY['enviado'::text, 'en_revision'::text, 'observado'::text, 'aprobado'::text])) AND tec_fichas = 0 AS tec_sin_datos,
    fin_estado_ruta,
    fin_n_seco,
    fin_n_cm,
    fin_n_cnm,
    fin_n_seco + fin_n_cm + fin_n_cnm AS fin_registros,
        CASE
            WHEN fin_estado_ruta = ANY (ARRAY['enviado'::text, 'en_revision'::text, 'observado'::text, 'aprobado'::text]) THEN fin_estado_ruta
            WHEN (fin_n_seco + fin_n_cm + fin_n_cnm) > 0 THEN 'en_elaboracion'::text
            ELSE 'sin_avance'::text
        END AS fin_estado,
    (fin_estado_ruta = ANY (ARRAY['enviado'::text, 'en_revision'::text, 'observado'::text, 'aprobado'::text])) AND (fin_n_seco + fin_n_cm + fin_n_cnm) = 0 AS fin_sin_datos,
    mensual_meses_con_datos,
    mensual_meses_enviados,
    mensual_meses_observados
   FROM base;

CREATE OR REPLACE VIEW public.v_informe_estado WITH (security_invoker=on) AS
 WITH ent AS (
         SELECT e.id,
            e.nombre,
            e.mecanismo
           FROM entidades e
          WHERE puede_ver_entidad(e.id) AND NOT COALESCE(e.is_demo, false) AND e.nombre !~~* '%ficticia%'::text
        ), anios AS (
         SELECT generate_series(2026, EXTRACT(year FROM (now() AT TIME ZONE 'America/Lima'::text))::integer) AS anio
        ), per AS (
         SELECT 'mensual'::text AS tipo,
            a.anio,
            m.m AS num,
            (a.anio || '-'::text) || lpad(m.m::text, 2, '0'::text) AS periodo,
            (ARRAY['Ene'::text, 'Feb'::text, 'Mar'::text, 'Abr'::text, 'May'::text, 'Jun'::text, 'Jul'::text, 'Ago'::text, 'Set'::text, 'Oct'::text, 'Nov'::text, 'Dic'::text])[m.m] AS etiqueta,
            make_date(a.anio, m.m, 1) AS inicio
           FROM anios a
             CROSS JOIN generate_series(1, 12) m(m)
        UNION ALL
         SELECT t.tipo,
            a.anio,
            q.q,
            (a.anio || '-Q'::text) || q.q,
            'Q'::text || q.q,
            make_date(a.anio, 3 * q.q - 2, 1) AS make_date
           FROM anios a
             CROSS JOIN generate_series(1, 4) q(q)
             CROSS JOIN ( VALUES ('trimestral'::text), ('trimestral_financiero'::text)) t(tipo)
        UNION ALL
         SELECT 'semestral'::text,
            a.anio,
            s.s,
            (a.anio || '-S'::text) || s.s,
            'S'::text || s.s,
            make_date(a.anio, 6 * s.s - 5, 1) AS make_date
           FROM anios a
             CROSS JOIN generate_series(1, 2) s(s)
        UNION ALL
         SELECT 'anual'::text,
            a.anio,
            NULL::integer AS int4,
            a.anio::text AS anio,
            a.anio::text AS anio,
            make_date(a.anio, 1, 1) AS make_date
           FROM anios a
        ), cab AS (
         SELECT rc.id,
            rc.entidad_id,
            rc.tipo_reporte::text AS tipo,
            rc.periodo,
            rc.estado::text AS estado,
            rc.enviado_at
           FROM reporte_cabecera rc
          WHERE rc.tipo_reporte::text = ANY (ARRAY['mensual'::text, 'trimestral'::text, 'trimestral_financiero'::text, 'semestral'::text, 'anual'::text])
        ), dat AS (
         SELECT 'mensual'::text AS tipo,
            r.entidad_id,
            a.periodo,
            a.updated_at AS ts
           FROM avance_operativo a
             JOIN actividades ac ON ac.id = a.actividad_id
             JOIN productos p ON p.id = ac.producto_id
             JOIN resultados r ON r.id = p.resultado_id
        UNION ALL
         SELECT 'trimestral'::text,
            r.entidad_id,
            t.periodo,
            t.updated_at
           FROM avance_trimestral_producto t
             JOIN productos p ON p.id = t.producto_id
             JOIN resultados r ON r.id = p.resultado_id
          WHERE COALESCE(t.ia_estado, 'sin_iniciar'::text) <> 'sin_iniciar'::text OR COALESCE(NULLIF(btrim(t.logros), ''::text), NULLIF(btrim(t.dificultades), ''::text), NULLIF(btrim(t.medidas_correctivas), ''::text), NULLIF(btrim(t.oportunidades), ''::text), NULLIF(btrim(t.narrativa_ia), ''::text), NULLIF(btrim(t.prox_trimestre), ''::text), NULLIF(btrim(t.preguntas_ia), ''::text)) IS NOT NULL
        UNION ALL
         SELECT 'trimestral'::text,
            c.entidad_id,
            c.periodo_trimestre,
            c.updated_at
           FROM cobertura_trimestral_v2 c
        UNION ALL
         SELECT 'trimestral'::text,
            c.entidad_id,
            c.periodo_trimestre,
            c.updated_at
           FROM cobertura_trimestral c
        UNION ALL
         SELECT 'trimestral'::text,
            i.entidad_id,
            i.periodo_trimestre,
            i.updated_at
           FROM innovacion_trimestral i
        UNION ALL
         SELECT 'trimestral'::text,
            x.entidad_id,
            x.periodo,
            x.updated_at
           FROM avance_trimestral_entidad x
          WHERE NULLIF(btrim(x.resumen_ejecutivo), ''::text) IS NOT NULL
        UNION ALL
         SELECT 'trimestral_financiero'::text,
            COALESCE(rr.entidad_id, k.entidad_id) AS "coalesce",
            c.periodo,
            c.created_at
           FROM comprobantes c
             LEFT JOIN actividades a ON a.id = c.actividad_id
             LEFT JOIN productos p ON p.id = a.producto_id
             LEFT JOIN resultados rr ON rr.id = p.resultado_id
             LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
             LEFT JOIN contrato k ON k.id = cp.contrato_id
          WHERE c.fuente::text = ANY (ARRAY['SECO'::text, 'CM'::text])
        UNION ALL
         SELECT 'trimestral_financiero'::text,
            v.entidad_id,
            v.periodo,
            COALESCE((to_jsonb(v.*) ->> 'updated_at'::text)::timestamp with time zone, (to_jsonb(v.*) ->> 'created_at'::text)::timestamp with time zone) AS "coalesce"
           FROM v_descarga_cnm v
        UNION ALL
         SELECT 'semestral'::text,
            ir.entidad_id,
            ai.periodo,
            ai.updated_at
           FROM avance_indicador ai
             JOIN indicador_resultado ir ON ir.id = ai.indicador_id
          WHERE NULLIF(btrim(ai.avance), ''::text) IS NOT NULL OR NULLIF(btrim(ai.acciones), ''::text) IS NOT NULL OR ai.avance_valor IS NOT NULL
        UNION ALL
         SELECT 'anual'::text,
            ia.entidad_id,
            ia.anio::text AS anio,
            ia.updated_at
           FROM informe_anual ia
          WHERE jsonb_path_exists(COALESCE(ia.secciones, 'null'::jsonb), '$.**?(@.type() == "string" && @ != "")'::jsonpath) OR jsonb_path_exists(COALESCE(ia.proximos_pasos, 'null'::jsonb), '$.**?(@.type() == "string" && @ != "")'::jsonpath)
        ), dat_ag AS (
         SELECT dat.tipo,
            dat.entidad_id,
            dat.periodo,
            count(*) AS n,
            max(dat.ts) AS ult
           FROM dat
          WHERE dat.entidad_id IS NOT NULL
          GROUP BY dat.tipo, dat.entidad_id, dat.periodo
        ), pend AS (
         SELECT DISTINCT ON (rp.cabecera_id) rp.cabecera_id,
            rp.perfil_requerido::text AS perfil
           FROM reporte_paso rp
          WHERE rp.estado::text = 'pendiente'::text
          ORDER BY rp.cabecera_id, rp.orden
        ), ult_ev AS (
         SELECT DISTINCT ON (ev.cabecera_id) ev.cabecera_id,
            ev.accion::text AS accion,
            ev.perfil::text AS perfil,
            ev.comentarios,
            ev.created_at
           FROM reporte_evento ev
          ORDER BY ev.cabecera_id, ev.created_at DESC
        ), base AS (
         SELECT e.id AS entidad_id,
            e.nombre AS entidad,
            e.mecanismo,
            pr.tipo,
            pr.anio,
            pr.periodo,
            pr.num,
            pr.etiqueta,
            pr.inicio <= (now() AT TIME ZONE 'America/Lima'::text)::date AS periodo_iniciado,
            c.id AS cabecera_id,
            c.estado AS estado_ruta,
            c.enviado_at,
            d.n IS NOT NULL AS tiene_datos,
            d.ult AS ult_dato,
            pd.perfil AS perfil_pend,
            ue.accion AS ult_accion,
            ue.perfil AS ult_perfil,
            ue.comentarios AS ult_comentario,
            ue.created_at AS ult_evento,
                CASE
                    WHEN c.estado = 'aprobado'::text THEN 'aprobado'::text
                    WHEN c.estado = ANY (ARRAY['enviado'::text, 'en_revision'::text]) THEN 'enviado'::text
                    WHEN c.estado = 'observado'::text THEN 'observado'::text
                    WHEN d.n IS NOT NULL THEN 'en_elaboracion'::text
                    ELSE 'sin_avance'::text
                END AS estado
           FROM ent e
             CROSS JOIN per pr
             LEFT JOIN cab c ON c.entidad_id = e.id AND c.tipo = pr.tipo AND c.periodo = pr.periodo
             LEFT JOIN dat_ag d ON d.entidad_id = e.id AND d.tipo = pr.tipo AND d.periodo = pr.periodo
             LEFT JOIN pend pd ON pd.cabecera_id = c.id
             LEFT JOIN ult_ev ue ON ue.cabecera_id = c.id
        ), fin AS (
         SELECT b.entidad_id,
            b.entidad,
            b.mecanismo,
            b.tipo,
            b.anio,
            b.periodo,
            b.num,
            b.etiqueta,
            b.periodo_iniciado,
            b.cabecera_id,
            b.estado_ruta,
            b.enviado_at,
            b.tiene_datos,
            b.ult_dato,
            b.perfil_pend,
            b.ult_accion,
            b.ult_perfil,
            b.ult_comentario,
            b.ult_evento,
            b.estado,
                CASE
                    WHEN b.estado = 'enviado'::text THEN b.perfil_pend
                    WHEN b.estado = ANY (ARRAY['observado'::text, 'en_elaboracion'::text]) THEN 'entidad_implementadora'::text
                    ELSE NULL::text
                END AS con_quien_perfil,
                CASE
                    WHEN b.estado = ANY (ARRAY['aprobado'::text, 'enviado'::text, 'observado'::text]) THEN COALESCE(b.ult_evento, b.enviado_at)
                    WHEN b.estado = 'en_elaboracion'::text THEN b.ult_dato
                    ELSE NULL::timestamp with time zone
                END AS fecha_ultimo_estado
           FROM base b
        )
 SELECT entidad_id,
    entidad,
    mecanismo,
    tipo AS tipo_informe,
        CASE tipo
            WHEN 'mensual'::text THEN 'Mensual'::text
            WHEN 'trimestral'::text THEN 'Trimestral técnico'::text
            WHEN 'trimestral_financiero'::text THEN 'Trimestral financiero'::text
            WHEN 'semestral'::text THEN 'Semestral'::text
            ELSE 'Anual'::text
        END AS tipo_etiqueta,
    anio,
    periodo,
    num AS periodo_num,
    etiqueta AS periodo_etiqueta,
    periodo_iniciado,
    cabecera_id,
    estado_ruta,
    estado,
    con_quien_perfil,
        CASE con_quien_perfil
            WHEN 'entidad_implementadora'::text THEN 'EI'::text
            WHEN 'coordinador_regional'::text THEN 'CO'::text
            WHEN 'coordinador_cadenas_valor'::text THEN 'CA'::text
            WHEN 'asesora_politicas_publicas'::text THEN 'AS'::text
            WHEN 'responsable_administracion'::text THEN 'AD'::text
            WHEN 'responsable_mel'::text THEN 'ME'::text
            WHEN 'direccion_general'::text THEN 'DI'::text
            ELSE NULL::text
        END AS con_quien_codigo,
        CASE con_quien_perfil
            WHEN 'entidad_implementadora'::text THEN 'Entidad implementadora'::text
            WHEN 'coordinador_regional'::text THEN 'Coordinador Regional (CORE)'::text
            WHEN 'coordinador_cadenas_valor'::text THEN 'Coordinador de Cadenas de Valor'::text
            WHEN 'asesora_politicas_publicas'::text THEN 'Asesora de Políticas Públicas'::text
            WHEN 'responsable_administracion'::text THEN 'Responsable de Administración'::text
            WHEN 'responsable_mel'::text THEN 'Responsable MEL'::text
            WHEN 'direccion_general'::text THEN 'Dirección General'::text
            ELSE con_quien_perfil
        END AS con_quien_rol,
    fecha_ultimo_estado,
        CASE
            WHEN (estado = ANY (ARRAY['enviado'::text, 'observado'::text])) AND fecha_ultimo_estado IS NOT NULL THEN (now() AT TIME ZONE 'America/Lima'::text)::date - (fecha_ultimo_estado AT TIME ZONE 'America/Lima'::text)::date
            ELSE NULL::integer
        END AS dias,
    enviado_at,
        CASE
            WHEN estado = 'observado'::text AND ult_accion = 'observado'::text THEN ult_comentario
            ELSE NULL::text
        END AS observacion_texto,
        CASE
            WHEN estado = 'observado'::text AND ult_accion = 'observado'::text THEN ult_perfil
            ELSE NULL::text
        END AS observado_por_perfil,
    tiene_datos
   FROM fin f;

CREATE OR REPLACE VIEW public.v_producto_estado_f WITH (security_invoker=on) AS
 WITH prm AS (
         SELECT (now() AT TIME ZONE 'America/Lima'::text)::date AS hoy,
            fn_param_num('contratos.producto_por_vencer_dias'::text)::integer AS dias_por_vencer,
            fn_param_num('contratos.tolerancia_saldo_pagado'::text) AS tolerancia
        ), base AS (
         SELECT e.id AS entidad_id,
            e.nombre AS entidad,
            e.mecanismo,
            e.is_demo AS entidad_is_demo,
            c.id AS contrato_id,
            c.num_contrato,
            c.proveedor_nombre,
            c.moneda,
            COALESCE(c.vigencia_fin, c.fecha_fin) AS contrato_vencimiento,
            COALESCE(c.vigencia_fin, c.fecha_fin) - p.hoy AS contrato_dias_restantes,
            cp.id AS contrato_producto_id,
            cp.num_producto,
            cp.nombre AS producto,
            cp.monto_soles,
            COALESCE(cp.monto_usd, round(cp.monto_soles / NULLIF(c.tc_referencia, 0::numeric), 2)) AS monto_usd,
            cp.plazo_limite_entrega,
            cp.plazo_limite_entrega - p.hoy AS dias_restantes,
            cp.ejecutado_pre_corte,
            cp.fecha_recepcion,
            cp.fecha_recepcion IS NOT NULL AS en_revision,
            COALESCE(es.pagado_soles, 0::numeric) AS pagado_soles,
            COALESCE(es.pagado_usd, 0::numeric) AS pagado_usd,
            COALESCE(es.pct_pagado, 0::numeric) AS pct_pagado,
            es.saldo_moneda,
            es.estado_pago,
            fp.fecha_pago,
            COALESCE(cp.monto_soles, 0::numeric) = 0::numeric AND COALESCE(cp.monto_usd, 0::numeric) = 0::numeric AS monto_cero,
            COALESCE(NOT cp.ejecutado_pre_corte AND (es.estado_pago = 'pagado'::text OR es.estado_pago = 'parcial'::text AND es.saldo_moneda <= p.tolerancia), false) AS pagado_f,
            p.hoy,
            p.dias_por_vencer
           FROM contrato_producto cp
             JOIN contrato c ON c.id = cp.contrato_id
             JOIN entidades e ON e.id = c.entidad_id
             CROSS JOIN prm p
             LEFT JOIN v_entregable_saldo es ON es.contrato_producto_id = cp.id
             LEFT JOIN LATERAL ( SELECT max(x.fecha) AS fecha_pago
                   FROM comprobantes x
                  WHERE x.contrato_producto_id = cp.id AND x.is_demo = false) fp ON true
          WHERE c.is_demo = false AND cp.is_demo = false
        ), ctr AS (
         SELECT b.entidad_id,
            b.entidad,
            b.mecanismo,
            b.entidad_is_demo,
            b.contrato_id,
            b.num_contrato,
            b.proveedor_nombre,
            b.moneda,
            b.contrato_vencimiento,
            b.contrato_dias_restantes,
            b.contrato_producto_id,
            b.num_producto,
            b.producto,
            b.monto_soles,
            b.monto_usd,
            b.plazo_limite_entrega,
            b.dias_restantes,
            b.ejecutado_pre_corte,
            b.fecha_recepcion,
            b.en_revision,
            b.pagado_soles,
            b.pagado_usd,
            b.pct_pagado,
            b.saldo_moneda,
            b.estado_pago,
            b.fecha_pago,
            b.monto_cero,
            b.pagado_f,
            b.hoy,
            b.dias_por_vencer,
            bool_and(b.ejecutado_pre_corte OR b.pagado_f OR b.monto_cero) OVER w AS contrato_culminado,
            max(b.fecha_pago) OVER w AS contrato_fecha_ultimo_pago
           FROM base b
          WINDOW w AS (PARTITION BY b.contrato_id)
        )
 SELECT entidad_id,
    entidad,
    mecanismo,
    entidad_is_demo,
    contrato_id,
    num_contrato,
    proveedor_nombre,
    moneda,
    contrato_vencimiento,
    contrato_dias_restantes,
    contrato_culminado,
        CASE
            WHEN contrato_culminado THEN contrato_fecha_ultimo_pago
            ELSE NULL::date
        END AS contrato_fecha_culminado,
    contrato_fecha_ultimo_pago,
    contrato_producto_id,
    num_producto,
    producto,
    monto_soles,
    monto_usd,
    monto_cero,
    plazo_limite_entrega,
    dias_restantes,
    ejecutado_pre_corte,
        CASE
            WHEN ejecutado_pre_corte THEN 'pre_corte'::text
            WHEN pagado_f THEN 'pagado'::text
            WHEN monto_cero AND contrato_culminado THEN 'sin_monto'::text
            WHEN plazo_limite_entrega IS NULL THEN 'sin_fecha'::text
            WHEN plazo_limite_entrega < hoy THEN 'vencido'::text
            WHEN plazo_limite_entrega <= (hoy + dias_por_vencer) THEN 'por_vencer'::text
            ELSE 'en_plazo'::text
        END AS estado_f,
    estado_pago,
    COALESCE(estado_pago = 'parcial'::text AND NOT pagado_f, false) AS es_pago_parcial,
    pct_pagado,
    pagado_soles,
    pagado_usd,
    saldo_moneda,
    fecha_pago,
    en_revision,
    fecha_recepcion
   FROM ctr;

CREATE OR REPLACE VIEW public.v_avance_fisico_entidad_trimestre WITH (security_invoker=on) AS
 WITH meses AS (
         SELECT v.actividad_id,
            v.n_meta,
            ("substring"(v.periodo, 1, 4) || '-Q'::text) || ((("substring"(v.periodo, 6, 2)::integer - 1) / 3 + 1)::text) AS trimestre,
            v.ejecutado
           FROM v_avance_metas_mes v
        ), trims AS (
         SELECT DISTINCT meses.trimestre
           FROM meses
        ), acts AS (
         SELECT a.id AS actividad_id,
            r.entidad_id,
            a.meta_total
           FROM actividades a
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
          WHERE COALESCE(a.meta_total, 0::numeric) > 0::numeric
        ), corte_meta AS (
         SELECT ac.entidad_id,
            ac.actividad_id,
            mt.n_meta,
            mt.meta,
            t.trimestre,
            COALESCE(sum(m.ejecutado), 0::numeric) AS acumulado
           FROM acts ac
             JOIN v_metas_actividad mt ON mt.actividad_id = ac.actividad_id
             CROSS JOIN trims t
             LEFT JOIN meses m ON m.actividad_id = ac.actividad_id AND m.n_meta = mt.n_meta AND m.trimestre <= t.trimestre
          GROUP BY ac.entidad_id, ac.actividad_id, mt.n_meta, mt.meta, t.trimestre
        ), corte AS (
         SELECT corte_meta.entidad_id,
            corte_meta.actividad_id,
            corte_meta.trimestre,
            avg(LEAST(100::numeric, GREATEST(0::numeric, corte_meta.acumulado / corte_meta.meta * 100::numeric))) AS pct,
            sum(corte_meta.acumulado) AS acumulado
           FROM corte_meta
          GROUP BY corte_meta.entidad_id, corte_meta.actividad_id, corte_meta.trimestre
        )
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    e.region,
    e.cadena_valor,
    e.is_demo,
    c.trimestre AS periodo_trimestre,
    round(avg(c.pct), 1) AS pct_fisico,
    count(*) AS n_actividades_con_meta,
    count(*) FILTER (WHERE c.acumulado > 0::numeric) AS n_actividades_con_avance
   FROM corte c
     JOIN entidades e ON e.id = c.entidad_id
  GROUP BY e.id, e.nombre, e.mecanismo, e.region, e.cadena_valor, e.is_demo, c.trimestre;

CREATE OR REPLACE VIEW public.v_avance_fisico_tarjetas WITH (security_invoker=on) AS
 WITH act AS (
         SELECT r.entidad_id,
            r.id AS resultado_id,
            p.id AS producto_id,
            a.id AS actividad_id,
            a.meta_total
           FROM actividades a
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
          WHERE a.meta_total > 0::numeric
        ), met AS (
         SELECT act.entidad_id,
            act.resultado_id,
            act.producto_id,
            act.actividad_id,
            mt.n_meta,
            mt.meta
           FROM act
             JOIN v_metas_actividad mt ON mt.actividad_id = act.actividad_id
        ), ao AS (
         SELECT v.actividad_id,
            v.n_meta,
            ("left"(v.periodo, 4) || '-T'::text) || ceil(substr(v.periodo, 6, 2)::integer::numeric / 3.0)::integer AS trimestre,
            v.ejecutado
           FROM v_avance_metas_mes v
        ), trims AS (
         SELECT DISTINCT act.entidad_id,
            ao.trimestre
           FROM act
             JOIN ao ON ao.actividad_id = act.actividad_id
        ), meta_pct AS (
         SELECT met.entidad_id,
            met.resultado_id,
            met.producto_id,
            met.actividad_id,
            'acumulado'::text AS corte,
            LEAST(100::numeric, GREATEST(0::numeric, COALESCE(sum(ao.ejecutado), 0::numeric) / met.meta * 100::numeric)) AS pct,
            COALESCE(sum(ao.ejecutado), 0::numeric) AS ejec
           FROM met
             LEFT JOIN ao ON ao.actividad_id = met.actividad_id AND ao.n_meta = met.n_meta
          GROUP BY met.entidad_id, met.resultado_id, met.producto_id, met.actividad_id, met.n_meta, met.meta
        UNION ALL
         SELECT met.entidad_id,
            met.resultado_id,
            met.producto_id,
            met.actividad_id,
            t.trimestre,
            LEAST(100::numeric, GREATEST(0::numeric, COALESCE(sum(ao.ejecutado), 0::numeric) / met.meta * 100::numeric)) AS "least",
            COALESCE(sum(ao.ejecutado), 0::numeric) AS "coalesce"
           FROM met
             JOIN trims t ON t.entidad_id = met.entidad_id
             LEFT JOIN ao ON ao.actividad_id = met.actividad_id AND ao.n_meta = met.n_meta AND ao.trimestre = t.trimestre
          GROUP BY met.entidad_id, met.resultado_id, met.producto_id, met.actividad_id, t.trimestre, met.n_meta, met.meta
        ), act_pct AS (
         SELECT meta_pct.entidad_id,
            meta_pct.resultado_id,
            meta_pct.producto_id,
            meta_pct.actividad_id,
            meta_pct.corte,
            avg(meta_pct.pct) AS pct,
            sum(meta_pct.ejec) AS ejec
           FROM meta_pct
          GROUP BY meta_pct.entidad_id, meta_pct.resultado_id, meta_pct.producto_id, meta_pct.actividad_id, meta_pct.corte
        ), prod AS (
         SELECT act_pct.entidad_id,
            act_pct.resultado_id,
            act_pct.producto_id,
            act_pct.corte,
            avg(act_pct.pct) AS pct,
            count(*) AS n_meta,
            count(*) FILTER (WHERE act_pct.ejec > 0::numeric) AS n_avance
           FROM act_pct
          GROUP BY act_pct.entidad_id, act_pct.resultado_id, act_pct.producto_id, act_pct.corte
        ), res AS (
         SELECT act_pct.entidad_id,
            act_pct.resultado_id,
            act_pct.corte,
            avg(act_pct.pct) AS pct,
            count(*) AS n_meta,
            count(*) FILTER (WHERE act_pct.ejec > 0::numeric) AS n_avance,
            count(DISTINCT act_pct.producto_id) AS n_hijos
           FROM act_pct
          GROUP BY act_pct.entidad_id, act_pct.resultado_id, act_pct.corte
        ), ent AS (
         SELECT act_pct.entidad_id,
            act_pct.corte,
            avg(act_pct.pct) AS pct,
            count(*) AS n_meta,
            count(*) FILTER (WHERE act_pct.ejec > 0::numeric) AS n_avance,
            count(DISTINCT act_pct.resultado_id) AS n_hijos
           FROM act_pct
          GROUP BY act_pct.entidad_id, act_pct.corte
        )
 SELECT res.entidad_id,
    'resultado'::text AS nivel,
    res.resultado_id,
    res.corte,
    round(res.pct, 1) AS pct_fisico,
    res.n_meta AS n_act_con_meta,
    res.n_avance AS n_act_con_avance,
    NULL::uuid AS producto_id,
    res.n_hijos
   FROM res
UNION ALL
 SELECT ent.entidad_id,
    'entidad'::text AS nivel,
    NULL::uuid AS resultado_id,
    ent.corte,
    round(ent.pct, 1) AS pct_fisico,
    ent.n_meta AS n_act_con_meta,
    ent.n_avance AS n_act_con_avance,
    NULL::uuid AS producto_id,
    ent.n_hijos
   FROM ent
UNION ALL
 SELECT prod.entidad_id,
    'producto'::text AS nivel,
    prod.resultado_id,
    prod.corte,
    round(prod.pct, 1) AS pct_fisico,
    prod.n_meta AS n_act_con_meta,
    prod.n_avance AS n_act_con_avance,
    prod.producto_id,
    NULL::bigint AS n_hijos
   FROM prod;

CREATE OR REPLACE VIEW public.v_paso_pendiente WITH (security_invoker=on) AS
 SELECT p.id AS paso_id,
    p.orden,
    p.perfil_requerido,
    p.es_paso_final,
    r.id AS reasignacion_id,
    r.num_solicitud,
    r.titulo,
    r.mecanismo,
    e.nombre AS entidad,
    r.solicitante_nombre,
    r.fecha_envio,
    c.nivel,
    c.pct,
    c.monto_movido_usd,
    c.procedimiento,
    r.no_objecion_seco_recibida,
    c.procedimiento = 'no_objecion_seco'::procedimiento_reasignacion AND p.es_paso_final AND r.no_objecion_seco_recibida = false AS bloqueado_por_seco
   FROM reasignacion_paso p
     JOIN reasignaciones r ON r.id = p.reasignacion_id
     JOIN entidades e ON e.id = r.entidad_id
     JOIN v_reasignacion_clasificada c ON c.reasignacion_id = r.id
  WHERE r.estado = 'enviada'::estado_reasignacion AND p.estado = 'pendiente'::estado_paso_reasignacion AND p.orden = (( SELECT min(p2.orden) AS min
           FROM reasignacion_paso p2
          WHERE p2.reasignacion_id = p.reasignacion_id AND p2.estado = 'pendiente'::estado_paso_reasignacion));

CREATE OR REPLACE VIEW public.v_reporte_trimestral_producto WITH (security_invoker=on) AS
 WITH base AS (
         SELECT v_reporte_trimestral.entidad_id,
            v_reporte_trimestral.entidad,
            v_reporte_trimestral.resultado,
            v_reporte_trimestral.producto,
            v_reporte_trimestral.producto_desc,
            v_reporte_trimestral.periodo,
            round(sum(v_reporte_trimestral.meta_usd), 2) AS meta_usd,
            round(sum(v_reporte_trimestral.ejec_usd), 2) AS ejec_usd,
            round(sum(v_reporte_trimestral.meta_usd) - sum(v_reporte_trimestral.ejec_usd), 2) AS saldo_usd,
            round(
                CASE
                    WHEN sum(v_reporte_trimestral.meta_usd) > 0::numeric THEN sum(v_reporte_trimestral.ejec_usd) / sum(v_reporte_trimestral.meta_usd) * 100::numeric
                    ELSE NULL::numeric
                END, 2) AS pct_ejecucion,
                CASE
                    WHEN COALESCE(sum(v_reporte_trimestral.meta_usd), 0::numeric) = 0::numeric THEN 'sin_meta'::text
                    WHEN (ROW(split_part(v_reporte_trimestral.periodo, '-'::text, 1)::integer, "right"(v_reporte_trimestral.periodo, 1)::integer) > ROW(EXTRACT(year FROM now())::integer, EXTRACT(quarter FROM now())::integer)) THEN 'futuro'::text
                    WHEN (sum(v_reporte_trimestral.ejec_usd) / sum(v_reporte_trimestral.meta_usd)) > 0.65 THEN 'verde'::text
                    WHEN (sum(v_reporte_trimestral.ejec_usd) / sum(v_reporte_trimestral.meta_usd)) >= 0.45 THEN 'amarillo'::text
                    ELSE 'rojo'::text
                END AS semaforo_financiero
           FROM v_reporte_trimestral
          GROUP BY v_reporte_trimestral.entidad_id, v_reporte_trimestral.entidad, v_reporte_trimestral.resultado, v_reporte_trimestral.producto, v_reporte_trimestral.producto_desc, v_reporte_trimestral.periodo
        )
 SELECT entidad_id,
    entidad,
    resultado,
    producto,
    producto_desc,
    periodo,
    meta_usd,
    ejec_usd,
    saldo_usd,
    pct_ejecucion,
    semaforo_financiero,
    sum(ejec_usd) OVER w AS ejec_acum_usd,
    sum(meta_usd) OVER w AS plan_acum_usd,
    round(
        CASE
            WHEN sum(meta_usd) OVER w > 0::numeric THEN sum(ejec_usd) OVER w / sum(meta_usd) OVER w * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_acumulado
   FROM base
  WINDOW w AS (PARTITION BY entidad_id, entidad, resultado, producto, producto_desc ORDER BY (split_part(periodo, '-'::text, 1)::integer), ("right"(periodo, 1)::integer) ROWS UNBOUNDED PRECEDING);

CREATE OR REPLACE VIEW public.v_contrato_tc_aviso WITH (security_invoker=on) AS
 WITH pend AS (
         SELECT es.contrato_id,
            count(*) AS n,
            sum(es.saldo_soles) AS soles
           FROM v_entregable_saldo es
          WHERE es.saldo_moneda > 0::numeric AND es.mecanismo = 'B'::mecanismo_tipo
          GROUP BY es.contrato_id
        )
 SELECT c.id AS contrato_id,
    c.entidad_id,
    c.num_contrato,
    c.tc_referencia,
    c.tc_origen,
    c.tc_nota,
    c.tc_remesa_id,
    sr.num_remesa AS remesa_contrato,
    round(sr.saldo_usd, 2) AS saldo_remesa_contrato_usd,
    u.desembolso_id AS remesa_en_uso_id,
    u.num_remesa AS remesa_en_uso,
    u.tc AS tc_en_uso,
    u.es_respaldo AS en_uso_es_respaldo,
    p.n AS productos_pendientes,
    round(p.soles, 2) AS pendiente_soles,
    round(p.soles / NULLIF(c.tc_referencia, 0::numeric), 2) AS reservado_usd,
    round(p.soles / NULLIF(u.tc, 0::numeric), 2) AS usd_al_tc_en_uso,
    round(p.soles / NULLIF(u.tc, 0::numeric) - p.soles / NULLIF(c.tc_referencia, 0::numeric), 2) AS dif_usd,
    c.tc_origen = 'remesa'::text AND (c.tc_remesa_id IS NULL OR COALESCE(sr.saldo_usd, 0::numeric) <= 0::numeric) AND u.desembolso_id IS DISTINCT FROM c.tc_remesa_id AND u.tc IS DISTINCT FROM c.tc_referencia AS aviso_remesa_agotada
   FROM contrato c
     JOIN pend p ON p.contrato_id = c.id
     LEFT JOIN v_saldo_remesa sr ON sr.desembolso_id = c.tc_remesa_id
     LEFT JOIN LATERAL fn_tc_remesa_en_uso(c.entidad_id) u(desembolso_id, num_remesa, tc, saldo_usd, es_respaldo) ON true
  WHERE c.mecanismo = 'B'::mecanismo_tipo AND c.moneda = 'PEN'::text AND NOT c.is_demo;

CREATE OR REPLACE VIEW public.v_saldo_global WITH (security_invoker=on) AS
 SELECT entidad_id,
    round(sum(monto_usd), 2) AS remesas_usd,
    round(sum(usd_liquidado), 2) AS liquidado_neto_usd,
    round(sum(igv_usd_informativo), 2) AS igv_informativo_usd,
    round(sum(saldo_usd), 2) AS saldo_global_usd
   FROM v_saldo_remesa
  WHERE is_demo = false
  GROUP BY entidad_id;

CREATE OR REPLACE VIEW public.v_comprometido_grano WITH (security_invoker=on) AS
 SELECT es.actividad_id,
    es.fuente,
    cat.codigo AS tipo_gasto_codigo,
    es.entidad_id,
    sum(es.saldo_soles) AS comprometido_soles,
    tc.tc_ultima_remesa,
        CASE
            WHEN es.mecanismo = 'A'::mecanismo_tipo THEN round(sum(es.saldo_usd), 2)
            ELSE round(sum(es.saldo_soles / NULLIF(COALESCE(c.tc_referencia, tc.tc_ultima_remesa), 0::numeric)), 2)
        END AS comprometido_usd
   FROM v_entregable_saldo es
     JOIN contrato c ON c.id = es.contrato_id
     JOIN tipo_gasto_catalogo cat ON cat.id = es.tipo_gasto_cat_id
     LEFT JOIN v_tc_ultima_remesa tc ON tc.entidad_id = es.entidad_id
  WHERE es.saldo_moneda > 0::numeric
  GROUP BY es.actividad_id, es.fuente, cat.codigo, es.entidad_id, es.mecanismo, tc.tc_ultima_remesa;

CREATE OR REPLACE VIEW public.v_comprometido_linea WITH (security_invoker=on) AS
 SELECT es.entidad_id,
    es.actividad_id,
    es.fuente,
    cat.codigo AS tipo_gasto_codigo,
    cp.nombre_socio,
        CASE
            WHEN es.mecanismo = 'A'::mecanismo_tipo THEN round(sum(es.saldo_usd), 2)
            ELSE round(sum(es.saldo_soles / NULLIF(COALESCE(c.tc_referencia, tc.tc_ultima_remesa), 0::numeric)), 2)
        END AS comprometido_usd
   FROM v_entregable_saldo es
     JOIN contrato_producto cp ON cp.id = es.contrato_producto_id
     JOIN contrato c ON c.id = es.contrato_id
     JOIN tipo_gasto_catalogo cat ON cat.id = es.tipo_gasto_cat_id
     LEFT JOIN v_tc_ultima_remesa tc ON tc.entidad_id = es.entidad_id
  WHERE es.saldo_moneda > 0::numeric
  GROUP BY es.entidad_id, es.actividad_id, es.fuente, cat.codigo, cp.nombre_socio, es.mecanismo;

CREATE OR REPLACE VIEW public.v_avance_fisico_acum WITH (security_invoker=on) AS
 SELECT DISTINCT ON (entidad_id, producto_id, actividad_id) entidad_id,
    entidad,
    resultado,
    resultado_desc,
    producto_id,
    producto,
    producto_desc,
    actividad_id,
    actividad,
    actividad_desc,
    periodo_trimestre AS ultimo_trimestre,
    meta_total,
    acumulado,
    pct_cumplimiento,
    semaforo_actividad,
    pct_producto,
    semaforo_producto,
    unidad_medida
   FROM v_avance_trimestral_tecnico vt
  ORDER BY entidad_id, producto_id, actividad_id, periodo_trimestre DESC;

CREATE OR REPLACE VIEW public.v_informe_bandeja WITH (security_invoker=on) AS
 WITH yo AS (
         SELECT get_user_perfil()::text AS perfil
        ), est AS (
         SELECT v_informe_estado.entidad_id,
            v_informe_estado.entidad,
            v_informe_estado.mecanismo,
            v_informe_estado.tipo_informe,
            v_informe_estado.tipo_etiqueta,
            v_informe_estado.anio,
            v_informe_estado.periodo,
            v_informe_estado.periodo_num,
            v_informe_estado.periodo_etiqueta,
            v_informe_estado.periodo_iniciado,
            v_informe_estado.cabecera_id,
            v_informe_estado.estado_ruta,
            v_informe_estado.estado,
            v_informe_estado.con_quien_perfil,
            v_informe_estado.con_quien_codigo,
            v_informe_estado.con_quien_rol,
            v_informe_estado.fecha_ultimo_estado,
            v_informe_estado.dias,
            v_informe_estado.enviado_at,
            v_informe_estado.observacion_texto,
            v_informe_estado.observado_por_perfil,
            v_informe_estado.tiene_datos
           FROM v_informe_estado
          WHERE v_informe_estado.cabecera_id IS NOT NULL
        ), pasos AS (
         SELECT p.cabecera_id,
            p.orden,
            p.perfil_requerido::text AS perfil,
            p.estado::text AS estado,
            p.es_paso_final
           FROM reporte_paso p
             JOIN est ON est.cabecera_id = p.cabecera_id
        ), pend_min AS (
         SELECT pasos.cabecera_id,
            min(pasos.orden) AS orden
           FROM pasos
          WHERE pasos.estado = 'pendiente'::text
          GROUP BY pasos.cabecera_id
        ), mi_paso AS (
         SELECT DISTINCT ON (ps.cabecera_id) ps.cabecera_id,
            ps.orden,
            ps.es_paso_final
           FROM pasos ps,
            yo
          WHERE ps.perfil = yo.perfil AND ps.estado = 'pendiente'::text
          ORDER BY ps.cabecera_id, ps.orden
        ), ev AS (
         SELECT ev.cabecera_id,
            ev.accion::text AS accion,
            COALESCE(ev.perfil::text,
                CASE
                    WHEN ev.accion::text = 'enviado'::text THEN 'entidad_implementadora'::text
                    ELSE NULL::text
                END) AS perfil,
            ev.actor_nombre,
            ev.comentarios,
            ev.created_at,
            ev.id
           FROM reporte_evento ev
             JOIN est ON est.cabecera_id = ev.cabecera_id
        ), previo AS (
         SELECT DISTINCT ON (ev.cabecera_id) ev.cabecera_id,
            ev.accion,
            ev.perfil,
            ev.created_at
           FROM ev
          ORDER BY ev.cabecera_id, ev.created_at DESC, ev.id DESC
        ), mi_obs AS (
         SELECT DISTINCT ev.cabecera_id
           FROM ev,
            yo
          WHERE ev.perfil = yo.perfil AND ev.accion = 'observado'::text
        ), mi_ult AS (
         SELECT DISTINCT ON (ev.cabecera_id) ev.cabecera_id,
            ev.accion,
            ev.actor_nombre,
            ev.comentarios,
            ev.created_at
           FROM ev,
            yo
          WHERE ev.perfil = yo.perfil AND (ev.accion = ANY (ARRAY['visado'::text, 'aprobado'::text, 'observado'::text]))
          ORDER BY ev.cabecera_id, ev.created_at DESC, ev.id DESC
        ), filas AS (
         SELECT 'espera'::text AS bandeja,
            e_1.cabecera_id,
            mp.orden AS mi_orden,
            mp.es_paso_final AS mi_final
           FROM est e_1
             JOIN mi_paso mp ON mp.cabecera_id = e_1.cabecera_id
             JOIN pend_min pm ON pm.cabecera_id = e_1.cabecera_id AND pm.orden = mp.orden
          WHERE e_1.estado = 'enviado'::text
        UNION ALL
         SELECT 'en_cadena'::text,
            e_1.cabecera_id,
            mp.orden,
            mp.es_paso_final
           FROM est e_1
             JOIN mi_paso mp ON mp.cabecera_id = e_1.cabecera_id
             JOIN pend_min pm ON pm.cabecera_id = e_1.cabecera_id AND mp.orden > pm.orden
          WHERE e_1.estado = 'enviado'::text
        UNION ALL
         SELECT 'resuelto'::text,
            mu_1.cabecera_id,
            NULL::smallint AS int2,
            mu_1.accion = 'aprobado'::text
           FROM mi_ult mu_1
        )
 SELECT f.bandeja,
    e.cabecera_id,
    e.entidad_id,
    e.entidad,
    e.mecanismo,
    e.tipo_informe,
    e.tipo_etiqueta,
    e.anio,
    e.periodo,
    e.periodo_etiqueta,
    e.estado,
    e.con_quien_perfil,
    e.con_quien_codigo,
    e.con_quien_rol,
    e.fecha_ultimo_estado,
        CASE
            WHEN f.bandeja = ANY (ARRAY['espera'::text, 'en_cadena'::text]) THEN e.dias
            ELSE NULL::integer
        END AS dias,
        CASE
            WHEN y.perfil = ANY (ARRAY['responsable_mel'::text, 'responsable_administracion'::text]) THEN 'Validación'::text
            WHEN y.perfil = 'direccion_general'::text THEN 'Aprobación final'::text
            WHEN y.perfil = 'coordinador_cadenas_valor'::text AND f.mi_final THEN 'Aprobación final'::text
            ELSE 'Aprobación'::text
        END AS mi_funcion,
    pv.accion AS previo_accion,
    pv.perfil AS previo_perfil,
        CASE pv.perfil
            WHEN 'entidad_implementadora'::text THEN 'Entidad implementadora'::text
            WHEN 'coordinador_regional'::text THEN 'Coordinador Regional (CORE)'::text
            WHEN 'coordinador_cadenas_valor'::text THEN 'Coordinador de Cadenas de Valor'::text
            WHEN 'asesora_politicas_publicas'::text THEN 'Asesora de Políticas Públicas'::text
            WHEN 'responsable_administracion'::text THEN 'Responsable de Administración'::text
            WHEN 'responsable_mel'::text THEN 'Responsable MEL'::text
            WHEN 'direccion_general'::text THEN 'Dirección General'::text
            ELSE pv.perfil
        END AS previo_rol,
    pv.created_at AS previo_fecha,
    f.bandeja = 'espera'::text AND pv.accion = 'enviado'::text AND mo.cabecera_id IS NOT NULL AS reenviado_tras_mi_observacion,
        CASE
            WHEN f.bandeja = 'resuelto'::text THEN mu.accion
            ELSE NULL::text
        END AS mi_accion,
        CASE
            WHEN f.bandeja = 'resuelto'::text THEN mu.created_at
            ELSE NULL::timestamp with time zone
        END AS mi_fecha,
        CASE
            WHEN f.bandeja = 'resuelto'::text THEN mu.actor_nombre
            ELSE NULL::text
        END AS mi_actor_nombre,
        CASE
            WHEN f.bandeja = 'resuelto'::text THEN mu.comentarios
            ELSE NULL::text
        END AS mi_comentario
   FROM filas f
     CROSS JOIN yo y
     JOIN est e ON e.cabecera_id = f.cabecera_id
     LEFT JOIN previo pv ON pv.cabecera_id = f.cabecera_id
     LEFT JOIN mi_obs mo ON mo.cabecera_id = f.cabecera_id
     LEFT JOIN mi_ult mu ON mu.cabecera_id = f.cabecera_id;

CREATE OR REPLACE VIEW public.v_alertas_contrato_inicio WITH (security_invoker=on) AS
 SELECT c.entidad_id,
    c.num_contrato,
    c.proveedor_nombre,
    COALESCE(c.vigencia_fin, c.fecha_fin) AS fecha_vencimiento,
        CASE
            WHEN COALESCE(c.vigencia_fin, c.fecha_fin) < p.hoy THEN 'vencido'::text
            WHEN COALESCE(c.vigencia_fin, c.fecha_fin) < (p.hoy + p.dias_por_vencer) THEN 'por_vencer'::text
            ELSE NULL::text
        END AS estado_alerta,
    COALESCE(c.vigencia_fin, c.fecha_fin) - p.hoy AS dias_restantes
   FROM contrato c
     CROSS JOIN ( SELECT (now() AT TIME ZONE 'America/Lima'::text)::date AS hoy,
            fn_param_num('contratos.contrato_por_vencer_dias'::text)::integer AS dias_por_vencer) p
     LEFT JOIN ( SELECT f.contrato_id,
            bool_and(f.contrato_culminado) AS culminado
           FROM v_producto_estado_f f
          GROUP BY f.contrato_id) k ON k.contrato_id = c.id
  WHERE c.is_demo = false AND COALESCE(c.vigencia_fin, c.fecha_fin) IS NOT NULL AND COALESCE(c.vigencia_fin, c.fecha_fin) < (p.hoy + p.dias_por_vencer) AND NOT COALESCE(k.culminado, false);

CREATE OR REPLACE VIEW public.v_kanban_productos WITH (security_invoker=on) AS
 SELECT cp.id AS contrato_producto_id,
    cp.contrato_id,
    c.num_contrato,
    c.clase,
    c.mecanismo,
    c.entidad_id,
    e.nombre AS entidad,
    c.proveedor_nombre,
    cp.num_producto,
    cp.nombre AS producto,
    cp.fuente,
    cp.monto_soles,
    cp.monto_usd,
    cp.plazo_limite_entrega,
    cp.estado_producto AS etapa,
        CASE cp.estado_producto
            WHEN 'planificado'::text THEN 1
            WHEN 'en_ejecucion'::text THEN 2
            WHEN 'en_revision_entidad'::text THEN 3
            WHEN 'espera_no_objecion'::text THEN 4
            WHEN 'conforme'::text THEN 5
            WHEN 'reportado'::text THEN 6
            ELSE NULL::integer
        END AS etapa_orden,
    cp.ejecutado_pre_corte,
        CASE
            WHEN cp.ejecutado_pre_corte THEN 'cerrado_pre_corte'::text
            ELSE cp.estado_producto
        END AS columna_kanban,
    (c.mecanismo = 'B'::mecanismo_tipo OR c.mecanismo = 'A'::mecanismo_tipo AND fn_param_bool('contratos.no_objecion_producto_mec_a'::text)) AND COALESCE(c.monto_total_soles, 0::numeric) >= p.no_objecion_desde AS requiere_no_objecion,
    cp.plazo_limite_entrega - p.hoy AS dias_restantes,
    a.alerta,
        CASE
            WHEN cp.ejecutado_pre_corte THEN 'pre_corte'::text
            WHEN a.alerta = 'vencido'::text THEN 'vencido'::text
            WHEN a.alerta = 'por_vencer'::text THEN 'por_vencer'::text
            WHEN cp.estado_producto = 'planificado'::text THEN 'planificado'::text
            WHEN cp.estado_producto = ANY (ARRAY['en_ejecucion'::text, 'en_revision_entidad'::text]) THEN 'en_ejecucion'::text
            ELSE 'entregado'::text
        END AS grupo_resumen,
    cp.url_entregable,
    cp.fecha_presentacion,
    cp.fecha_no_objecion,
    cp.medidas_correctivas,
    COALESCE(es.pagado_soles, 0::numeric) AS pagado_soles,
    COALESCE(es.pct_pagado, 0::numeric) AS pct_pagado,
    h.created_at AS ultimo_movimiento_at,
    h.actor_nombre AS ultimo_movimiento_actor,
    p.dias_por_vencer,
    cp.fecha_recepcion,
        CASE
            WHEN cp.fecha_recepcion IS NOT NULL AND cp.plazo_limite_entrega IS NOT NULL AND cp.fecha_recepcion > cp.plazo_limite_entrega THEN cp.fecha_recepcion - cp.plazo_limite_entrega
            ELSE 0
        END AS dias_atraso_recepcion,
    cp.fecha_recepcion IS NOT NULL AND NOT cp.ejecutado_pre_corte AND cp.estado_producto <> 'reportado'::text AND (date_trunc('quarter'::text, cp.fecha_recepcion::timestamp without time zone) + '3 mons'::interval)::date <= p.hoy AS recibido_sin_registro
   FROM contrato_producto cp
     JOIN contrato c ON c.id = cp.contrato_id
     JOIN entidades e ON e.id = c.entidad_id
     CROSS JOIN ( SELECT (now() AT TIME ZONE 'America/Lima'::text)::date AS hoy,
            fn_param_num('contratos.producto_por_vencer_dias'::text)::integer AS dias_por_vencer,
            fn_param_num('contratos.no_objecion_producto_desde_soles'::text) AS no_objecion_desde) p
     LEFT JOIN v_producto_estado_f f ON f.contrato_producto_id = cp.id
     CROSS JOIN LATERAL ( SELECT
                CASE f.estado_f
                    WHEN 'pre_corte'::text THEN 'sin_alerta'::text
                    WHEN 'pagado'::text THEN 'sin_alerta'::text
                    WHEN 'sin_monto'::text THEN 'sin_alerta'::text
                    ELSE f.estado_f
                END AS alerta) a
     LEFT JOIN v_entregable_saldo es ON es.contrato_producto_id = cp.id
     LEFT JOIN LATERAL ( SELECT hh.created_at,
            hh.actor_nombre
           FROM contrato_producto_historial hh
          WHERE hh.contrato_producto_id = cp.id
          ORDER BY hh.created_at DESC
         LIMIT 1) h ON true
  WHERE c.is_demo = false AND cp.is_demo = false;

CREATE OR REPLACE VIEW public.v_tablero_productos WITH (security_invoker=on) AS
 SELECT b.entidad_id,
    b.entidad,
    b.mecanismo,
    b.contrato_id,
    b.num_contrato,
    b.proveedor_nombre,
    b.moneda,
    b.contrato_vencimiento,
    b.contrato_dias_restantes,
    b.contrato_culminado,
    b.contrato_fecha_culminado,
    b.contrato_fecha_ultimo_pago,
    b.contrato_producto_id,
    b.num_producto,
    b.producto,
    b.monto_soles,
    b.monto_usd,
    b.monto_cero,
    b.plazo_limite_entrega,
    b.dias_restantes,
    b.ejecutado_pre_corte,
    b.estado_f,
    b.estado_pago,
    b.es_pago_parcial,
    b.pct_pagado,
    b.pagado_soles,
    b.pagado_usd,
    b.saldo_moneda,
    b.fecha_pago,
    b.en_revision,
    b.fecha_recepcion
   FROM v_producto_estado_f b
     CROSS JOIN ( SELECT get_user_perfil()::text AS perfil) u
  WHERE b.entidad_is_demo = false AND
        CASE u.perfil
            WHEN 'coordinador_cadenas_valor'::text THEN b.mecanismo = 'B'::mecanismo_tipo
            WHEN 'asesora_politicas_publicas'::text THEN b.mecanismo = 'A'::mecanismo_tipo
            WHEN 'gestor_mecanismo_a'::text THEN b.mecanismo = 'A'::mecanismo_tipo
            ELSE true
        END;

CREATE OR REPLACE VIEW public.v_avance_fisico_entidad WITH (security_invoker=on) AS
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    e.region,
    e.cadena_valor,
    e.is_demo,
    t.pct_fisico,
    t.n_act_con_meta AS n_actividades_con_meta,
    t.n_act_con_avance AS n_actividades_con_avance
   FROM v_avance_fisico_tarjetas t
     JOIN entidades e ON e.id = t.entidad_id
  WHERE t.nivel = 'entidad'::text AND t.corte = 'acumulado'::text;

CREATE OR REPLACE VIEW public.v_linea_saldo WITH (security_invoker=on) AS
 WITH base AS (
         SELECT rp.id AS recurso_ppto_id,
            r.entidad_id,
            e.mecanismo,
            p.resultado_id,
            a.producto_id,
            rp.actividad_id,
            rp.fuente,
            rp.nombre_socio,
            rp.tipo_gasto_cat,
            rp.total_ppto_usd AS ppto_planificado_usd,
            COALESCE(ej.ppto_actualizado_usd, 0::numeric) AS ppto_vigente_usd,
            COALESCE(ej.avance_acumulado_usd, 0::numeric) AS capa1_usd,
                CASE
                    WHEN rp.fuente = 'SECO'::fuente_tipo THEN ''::text
                    ELSE COALESCE(rp.nombre_socio, ''::text)
                END AS socio_llave
           FROM recursos_ppto rp
             JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
             JOIN actividades a ON a.id = rp.actividad_id
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
             JOIN entidades e ON e.id = r.entidad_id
        ), cnm AS (
         SELECT v.actividad_id,
            v.tipo_gasto AS tg,
            COALESCE(v.socio, ''::text) AS socio_llave,
            sum(COALESCE(v.importe_usd, round(v.importe_soles / NULLIF(d.tipo_cambio, 0::numeric), 2), 0::numeric)) AS usd
           FROM valorizaciones_cnm v
             LEFT JOIN desembolsos d ON d.id = v.desembolso_id
          GROUP BY v.actividad_id, v.tipo_gasto, (COALESCE(v.socio, ''::text))
        ), compro AS (
         SELECT v_comprometido_linea.actividad_id,
            v_comprometido_linea.fuente,
            v_comprometido_linea.tipo_gasto_codigo AS tg,
                CASE
                    WHEN v_comprometido_linea.fuente = 'SECO'::fuente_tipo THEN ''::text
                    ELSE COALESCE(v_comprometido_linea.nombre_socio, ''::text)
                END AS socio_llave,
            sum(v_comprometido_linea.comprometido_usd) AS usd
           FROM v_comprometido_linea
          GROUP BY v_comprometido_linea.actividad_id, v_comprometido_linea.fuente, v_comprometido_linea.tipo_gasto_codigo, (
                CASE
                    WHEN v_comprometido_linea.fuente = 'SECO'::fuente_tipo THEN ''::text
                    ELSE COALESCE(v_comprometido_linea.nombre_socio, ''::text)
                END)
        )
 SELECT b.recurso_ppto_id,
    b.entidad_id,
    b.mecanismo,
    b.resultado_id,
    b.producto_id,
    b.actividad_id,
    b.fuente,
    b.nombre_socio,
    b.tipo_gasto_cat,
    b.ppto_planificado_usd,
    b.ppto_vigente_usd,
    b.capa1_usd,
    COALESCE(cp.usd, 0::numeric) AS capa2_comprobantes_usd,
    COALESCE(cn.usd, 0::numeric) AS capa2_cnm_usd,
    b.capa1_usd + COALESCE(cp.usd, 0::numeric) + COALESCE(cn.usd, 0::numeric) AS ejecutado_usd,
    COALESCE(co.usd, 0::numeric) AS comprometido_usd,
    b.capa1_usd + COALESCE(cp.usd, 0::numeric) + COALESCE(cn.usd, 0::numeric) + COALESCE(co.usd, 0::numeric) AS avance_acumulado_usd,
    b.ppto_vigente_usd - (b.capa1_usd + COALESCE(cp.usd, 0::numeric) + COALESCE(cn.usd, 0::numeric) + COALESCE(co.usd, 0::numeric)) AS saldo_usd
   FROM base b
     LEFT JOIN LATERAL ( SELECT sum(
                CASE
                    WHEN c.clase_doc = 'RESUMEN_MENSUAL'::text OR b.mecanismo = 'A'::mecanismo_tipo THEN COALESCE(c.importe_usd, 0::numeric)
                    ELSE COALESCE(( SELECT sum(ci.importe_usd) AS sum
                       FROM comprobante_imputacion ci
                      WHERE ci.comprobante_id = c.id), c.importe_usd, 0::numeric)
                END) AS usd
           FROM comprobantes c
          WHERE c.actividad_id = b.actividad_id AND c.fuente = b.fuente AND c.tipo_gasto::text = b.tipo_gasto_cat::text AND
                CASE
                    WHEN c.fuente = 'SECO'::fuente_tipo THEN ''::text
                    ELSE COALESCE(c.socio, ''::text)
                END = b.socio_llave AND NOT COALESCE(c.is_demo, false)) cp ON true
     LEFT JOIN cnm cn ON b.fuente = 'CNM'::fuente_tipo AND cn.actividad_id = b.actividad_id AND cn.tg = b.tipo_gasto_cat::text AND cn.socio_llave = b.socio_llave
     LEFT JOIN compro co ON co.actividad_id = b.actividad_id AND co.fuente = b.fuente AND co.tg = b.tipo_gasto_cat::text AND co.socio_llave = b.socio_llave;

CREATE OR REPLACE VIEW public.v_alertas_producto_inicio WITH (security_invoker=on) AS
 WITH base AS (
         SELECT k.contrato_producto_id,
            k.contrato_id,
            k.num_contrato,
            k.clase,
            k.mecanismo,
            k.entidad_id,
            k.entidad,
            k.proveedor_nombre,
            k.num_producto,
            k.producto,
            k.fuente,
            k.monto_soles,
            k.monto_usd,
            k.plazo_limite_entrega,
            k.etapa,
            k.etapa_orden,
            k.ejecutado_pre_corte,
            k.columna_kanban,
            k.requiere_no_objecion,
            k.dias_restantes,
            k.alerta,
            k.grupo_resumen,
            k.url_entregable,
            k.fecha_presentacion,
            k.fecha_no_objecion,
            k.medidas_correctivas,
            k.pagado_soles,
            k.pct_pagado,
            k.ultimo_movimiento_at,
            k.ultimo_movimiento_actor,
            k.dias_por_vencer,
            k.fecha_recepcion,
            k.recibido_sin_registro,
            (now() AT TIME ZONE 'America/Lima'::text)::date AS hoy,
            fn_param_num('contratos.alerta_helvetas_dias_habiles'::text)::integer AS dias_habiles_limite
           FROM v_kanban_productos k
          WHERE (k.alerta = ANY (ARRAY['por_vencer'::text, 'vencido'::text])) OR k.recibido_sin_registro
        )
 SELECT b.entidad_id,
    b.entidad,
    b.mecanismo,
    b.contrato_producto_id,
    b.contrato_id,
    b.num_contrato,
    b.num_producto,
    b.producto,
    b.proveedor_nombre,
    b.monto_soles,
    b.etapa,
    b.plazo_limite_entrega AS fecha_vencimiento,
    b.alerta AS estado_alerta,
    b.dias_restantes,
    0 AS dias_habiles_vencido,
    'entidad'::text AS destinatario
   FROM base b
  WHERE b.alerta = ANY (ARRAY['por_vencer'::text, 'vencido'::text])
UNION ALL
 SELECT b.entidad_id,
    b.entidad,
    b.mecanismo,
    b.contrato_producto_id,
    b.contrato_id,
    b.num_contrato,
    b.num_producto,
    b.producto,
    b.proveedor_nombre,
    b.monto_soles,
    b.etapa,
    b.plazo_limite_entrega AS fecha_vencimiento,
    'vencido_sin_entrega'::text AS estado_alerta,
    b.dias_restantes,
    fn_dias_habiles(b.plazo_limite_entrega, b.hoy) AS dias_habiles_vencido,
    'helvetas'::text AS destinatario
   FROM base b
  WHERE b.alerta = 'vencido'::text AND fn_dias_habiles(b.plazo_limite_entrega, b.hoy) >= b.dias_habiles_limite
UNION ALL
 SELECT b.entidad_id,
    b.entidad,
    b.mecanismo,
    b.contrato_producto_id,
    b.contrato_id,
    b.num_contrato,
    b.num_producto,
    b.producto,
    b.proveedor_nombre,
    b.monto_soles,
    b.etapa,
    b.fecha_recepcion AS fecha_vencimiento,
    'recibido_sin_registro'::text AS estado_alerta,
    b.dias_restantes,
    0 AS dias_habiles_vencido,
    'entidad'::text AS destinatario
   FROM base b
  WHERE b.recibido_sin_registro;

CREATE OR REPLACE VIEW public.v_kanban_resumen WITH (security_invoker=on) AS
 SELECT mecanismo,
    entidad_id,
    entidad,
    grupo_resumen,
    count(*) AS productos,
    sum(monto_soles) AS monto_soles
   FROM v_kanban_productos k
  GROUP BY mecanismo, entidad_id, entidad, grupo_resumen;

CREATE OR REPLACE VIEW public.v_productos_vencidos WITH (security_invoker=on) AS
 WITH b AS (
         SELECT k.entidad_id,
            k.entidad,
            k.mecanismo,
            k.contrato_id,
            k.num_contrato,
            k.clase,
            k.contrato_producto_id,
            k.num_producto,
            k.producto,
            k.proveedor_nombre,
            k.fuente,
            k.etapa,
            k.plazo_limite_entrega AS fecha_vencimiento,
            (now() AT TIME ZONE 'America/Lima'::text)::date - k.plazo_limite_entrega AS dias_vencido,
            k.monto_soles,
            k.monto_usd,
            c.moneda AS moneda_contrato,
            c.tc_referencia,
            c.tc_origen,
            COALESCE(c.moneda, ''::text) ~~* 'USD%'::text OR COALESCE(c.moneda, ''::text) ~~* 'D%LAR%'::text OR COALESCE(k.monto_soles, 0::numeric) = 0::numeric AND COALESCE(k.monto_usd, 0::numeric) > 0::numeric AS en_dolares
           FROM v_kanban_productos k
             JOIN contrato c ON c.id = k.contrato_id
          WHERE k.alerta = 'vencido'::text
        )
 SELECT entidad_id,
    entidad,
    mecanismo,
    contrato_id,
    num_contrato,
    clase,
    contrato_producto_id,
    num_producto,
    producto,
    proveedor_nombre,
    fuente,
    etapa,
    fecha_vencimiento,
    dias_vencido,
    monto_soles,
    round(COALESCE(monto_usd, monto_soles / NULLIF(tc_referencia, 0::numeric)), 2) AS monto_usd,
    moneda_contrato,
        CASE
            WHEN tc_referencia IS NOT NULL THEN tc_referencia
            WHEN en_dolares THEN NULL::numeric
            WHEN COALESCE(monto_usd, 0::numeric) > 0::numeric AND COALESCE(monto_soles, 0::numeric) > 0::numeric THEN round(monto_soles / monto_usd, 3)
            ELSE NULL::numeric
        END AS tc,
        CASE
            WHEN tc_referencia IS NOT NULL THEN 'contrato'::text
            WHEN en_dolares THEN 'contrato_usd'::text
            WHEN COALESCE(monto_usd, 0::numeric) > 0::numeric AND COALESCE(monto_soles, 0::numeric) > 0::numeric THEN 'calculado'::text
            ELSE 'sin_tc'::text
        END AS tc_tipo,
    tc_origen,
    row_number() OVER (PARTITION BY mecanismo ORDER BY (COALESCE(monto_usd, monto_soles / NULLIF(tc_referencia, 0::numeric), 0::numeric)) DESC, fecha_vencimiento) AS ranking_mecanismo
   FROM b;

CREATE OR REPLACE VIEW public.v_avance_consolidado_91 WITH (security_invoker=on) AS
 SELECT ls.fuente,
    e.id AS entidad_id,
    e.nombre AS entidad,
    r.codigo AS resultado,
    r.descripcion AS resultado_desc,
    p.codigo AS producto,
    p.descripcion AS producto_desc,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    ls.tipo_gasto_cat,
        CASE
            WHEN GROUPING(e.id) = 1 THEN 'total_fuente'::text
            WHEN GROUPING(r.codigo) = 1 THEN 'entidad'::text
            WHEN GROUPING(p.codigo) = 1 THEN 'resultado'::text
            WHEN GROUPING(a.codigo) = 1 THEN 'producto'::text
            WHEN GROUPING(ls.tipo_gasto_cat) = 1 THEN 'actividad'::text
            ELSE 'detalle'::text
        END AS nivel,
    round(sum(ls.ppto_planificado_usd), 2) AS ppto_planificado_usd,
    round(sum(ls.ppto_vigente_usd), 2) AS ppto_vigente_usd,
    round(sum(ls.ejecutado_usd), 2) AS ejecutado_usd,
    round(sum(ls.comprometido_usd), 2) AS comprometido_usd,
    round(sum(ls.avance_acumulado_usd), 2) AS avance_acumulado_usd,
    round(sum(ls.saldo_usd), 2) AS saldo_usd,
    round(
        CASE
            WHEN sum(ls.ppto_vigente_usd) > 0::numeric THEN sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
    round(
        CASE
            WHEN sum(ls.ppto_vigente_usd) > 0::numeric THEN sum(ls.avance_acumulado_usd) / sum(ls.ppto_vigente_usd) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_avance,
        CASE
            WHEN COALESCE(sum(ls.ppto_vigente_usd), 0::numeric) = 0::numeric THEN 'sin_ppto'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) > 0.65 THEN 'verde'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) >= 0.45 THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo
   FROM v_linea_saldo ls
     JOIN actividades a ON a.id = ls.actividad_id
     JOIN productos p ON p.id = ls.producto_id
     JOIN resultados r ON r.id = ls.resultado_id
     JOIN entidades e ON e.id = ls.entidad_id
  GROUP BY ls.fuente, ROLLUP((e.id, e.nombre), (r.codigo, r.descripcion), (p.codigo, p.descripcion), (a.codigo, a.descripcion), ls.tipo_gasto_cat);

CREATE OR REPLACE VIEW public.v_avance_financiero WITH (security_invoker=on) AS
 SELECT a.id AS actividad_id,
    a.codigo AS actividad_codigo,
    e.nombre AS entidad,
    rp.fuente,
    rp.nombre_socio,
    rp.tipo_gasto,
    rp.recurso,
    rp.total_ppto_usd AS ppto_planificado_usd,
    ls.ppto_vigente_usd::numeric(14,2) AS ppto_actualizado_usd,
    ls.ejecutado_usd::numeric(14,2) AS ejec_acum_usd,
    ls.saldo_usd::numeric(14,2) AS saldo_usd,
    ls.comprometido_usd::numeric(14,2) AS saldo_comprometido,
    round(
        CASE
            WHEN ls.ppto_vigente_usd > 0::numeric THEN ls.ejecutado_usd / ls.ppto_vigente_usd * 100::numeric
            ELSE 0::numeric
        END, 2) AS pct_ejecucion,
        CASE
            WHEN ls.ppto_vigente_usd IS NULL OR ls.ppto_vigente_usd = 0::numeric THEN 'sin_ppto'::text
            WHEN (ls.ejecutado_usd / ls.ppto_vigente_usd) > 0.65 THEN 'verde'::text
            WHEN (ls.ejecutado_usd / ls.ppto_vigente_usd) >= 0.45 THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo_financiero,
    ls.saldo_usd AS saldo_disponible_usd,
    ls.saldo_usd < 0::numeric AS alerta_sobrecompromiso
   FROM v_linea_saldo ls
     JOIN recursos_ppto rp ON rp.id = ls.recurso_ppto_id
     JOIN actividades a ON a.id = ls.actividad_id
     JOIN entidades e ON e.id = ls.entidad_id;

CREATE OR REPLACE VIEW public.v_avance_financiero_trimestre WITH (security_invoker=on) AS
 WITH base AS (
         SELECT rp.id AS recurso_ppto_id,
            r.entidad_id,
            e_1.mecanismo,
            rp.actividad_id,
            rp.fuente,
            rp.tipo_gasto_cat,
                CASE
                    WHEN rp.fuente = 'SECO'::fuente_tipo THEN ''::text
                    ELSE COALESCE(rp.nombre_socio, ''::text)
                END AS socio_llave,
            COALESCE(ej.ppto_actualizado_usd, 0::numeric) AS vigente,
            COALESCE(ej.avance_acumulado_usd, 0::numeric) AS capa1
           FROM recursos_ppto rp
             JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
             JOIN actividades a ON a.id = rp.actividad_id
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
             JOIN entidades e_1 ON e_1.id = r.entidad_id
          WHERE NOT COALESCE(e_1.is_demo, false)
        ), mov AS (
         SELECT b.entidad_id,
            b.fuente,
            NULL::text AS periodo,
            b.capa1 AS usd
           FROM base b
        UNION ALL
         SELECT b.entidad_id,
            b.fuente,
            c.periodo,
                CASE
                    WHEN c.clase_doc = 'RESUMEN_MENSUAL'::text OR b.mecanismo = 'A'::mecanismo_tipo THEN COALESCE(c.importe_usd, 0::numeric)
                    ELSE COALESCE(( SELECT sum(ci.importe_usd) AS sum
                       FROM comprobante_imputacion ci
                      WHERE ci.comprobante_id = c.id), c.importe_usd, 0::numeric)
                END AS "coalesce"
           FROM base b
             JOIN comprobantes c ON c.actividad_id = b.actividad_id AND c.fuente = b.fuente AND c.tipo_gasto::text = b.tipo_gasto_cat::text AND
                CASE
                    WHEN c.fuente = 'SECO'::fuente_tipo THEN ''::text
                    ELSE COALESCE(c.socio, ''::text)
                END = b.socio_llave AND NOT COALESCE(c.is_demo, false)
        UNION ALL
         SELECT b.entidad_id,
            b.fuente,
            v.periodo,
            COALESCE(v.importe_usd, round(v.importe_soles / NULLIF(d.tipo_cambio, 0::numeric), 2), 0::numeric) AS "coalesce"
           FROM base b
             JOIN valorizaciones_cnm v ON b.fuente = 'CNM'::fuente_tipo AND v.actividad_id = b.actividad_id AND v.tipo_gasto = b.tipo_gasto_cat::text AND COALESCE(v.socio, ''::text) = b.socio_llave
             LEFT JOIN desembolsos d ON d.id = v.desembolso_id
        ), per AS (
         SELECT to_char(d.d, 'YYYY"-Q"Q'::text) AS periodo
           FROM generate_series('2026-01-01'::date::timestamp with time zone, date_trunc('quarter'::text, (now() AT TIME ZONE 'America/Lima'::text))::date::timestamp with time zone, '3 mons'::interval) d(d)
        ), mov_n AS (
         SELECT mov.entidad_id,
            mov.fuente::text AS fuente,
                CASE
                    WHEN mov.periodo IS NULL OR mov.periodo !~ '^\d{4}-Q[1-4]$'::text OR mov.periodo < '2026-Q1'::text THEN '2026-Q1'::text
                    ELSE mov.periodo
                END AS periodo,
            sum(mov.usd) AS usd
           FROM mov
          GROUP BY mov.entidad_id, (mov.fuente::text), (
                CASE
                    WHEN mov.periodo IS NULL OR mov.periodo !~ '^\d{4}-Q[1-4]$'::text OR mov.periodo < '2026-Q1'::text THEN '2026-Q1'::text
                    ELSE mov.periodo
                END)
        ), vig AS (
         SELECT base.entidad_id,
            base.fuente::text AS fuente,
            sum(base.vigente) AS vigente
           FROM base
          GROUP BY base.entidad_id, (base.fuente::text)
        ), grid AS (
         SELECT v.entidad_id,
            v.fuente,
            v.vigente,
            p.periodo,
            COALESCE(m.usd, 0::numeric) AS trim_usd
           FROM vig v
             CROSS JOIN per p
             LEFT JOIN mov_n m ON m.entidad_id = v.entidad_id AND m.fuente = v.fuente AND m.periodo = p.periodo
        ), por_fuente AS (
         SELECT grid.entidad_id,
            grid.fuente,
            grid.periodo,
            grid.vigente,
            grid.trim_usd,
            sum(grid.trim_usd) OVER (PARTITION BY grid.entidad_id, grid.fuente ORDER BY grid.periodo) AS acum_usd
           FROM grid
        ), todo AS (
         SELECT por_fuente.entidad_id,
            por_fuente.fuente,
            por_fuente.periodo,
            por_fuente.vigente,
            por_fuente.trim_usd,
            por_fuente.acum_usd
           FROM por_fuente
        UNION ALL
         SELECT por_fuente.entidad_id,
            'TOTAL'::text,
            por_fuente.periodo,
            sum(por_fuente.vigente) AS sum,
            sum(por_fuente.trim_usd) AS sum,
            sum(por_fuente.acum_usd) AS sum
           FROM por_fuente
          GROUP BY por_fuente.entidad_id, por_fuente.periodo
        ), compro AS (
         SELECT l.entidad_id,
            l.fuente::text AS fuente,
            sum(l.comprometido_usd) AS usd
           FROM v_linea_saldo l
          GROUP BY l.entidad_id, (l.fuente::text)
        UNION ALL
         SELECT l.entidad_id,
            'TOTAL'::text,
            sum(l.comprometido_usd) AS sum
           FROM v_linea_saldo l
          GROUP BY l.entidad_id
        ), fin AS (
         SELECT t_1.entidad_id,
            t_1.fuente,
            t_1.periodo,
            t_1.vigente,
            t_1.trim_usd,
            t_1.acum_usd,
            t_1.periodo = (( SELECT max(per.periodo) AS max
                   FROM per)) AS es_ultimo,
                CASE
                    WHEN t_1.periodo = (( SELECT max(per.periodo) AS max
                       FROM per)) THEN COALESCE(c.usd, 0::numeric)
                    ELSE NULL::numeric
                END AS compro_usd
           FROM todo t_1
             LEFT JOIN compro c ON c.entidad_id = t_1.entidad_id AND c.fuente = t_1.fuente
        )
 SELECT t.entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    e.region,
    t.fuente,
    t.periodo AS periodo_trimestre,
    t.es_ultimo,
    round(t.vigente, 2) AS ppto_vigente_usd,
    round(t.trim_usd, 2) AS ejecutado_trimestre_usd,
    round(t.acum_usd, 2) AS ejecutado_acum_usd,
        CASE
            WHEN t.vigente > 0::numeric THEN LEAST(100::numeric, round(t.acum_usd / t.vigente * 100::numeric, 1))
            ELSE NULL::numeric
        END AS pct_ejecutado_acum,
        CASE
            WHEN t.vigente IS NULL OR t.vigente <= 0::numeric THEN 'gris'::text
            WHEN (t.acum_usd / t.vigente * 100::numeric) < 45::numeric THEN 'rojo'::text
            WHEN (t.acum_usd / t.vigente * 100::numeric) <= 65::numeric THEN 'amarillo'::text
            ELSE 'verde'::text
        END AS semaforo_financiero,
    round(t.compro_usd, 2) AS comprometido_usd,
    round(t.acum_usd + t.compro_usd, 2) AS avance_acum_usd,
        CASE
            WHEN t.es_ultimo AND t.vigente > 0::numeric THEN LEAST(100::numeric, round((t.acum_usd + t.compro_usd) / t.vigente * 100::numeric, 1))
            ELSE NULL::numeric
        END AS pct_avance_acum,
        CASE
            WHEN NOT t.es_ultimo THEN NULL::text
            WHEN t.vigente IS NULL OR t.vigente <= 0::numeric THEN 'gris'::text
            WHEN ((t.acum_usd + t.compro_usd) / t.vigente * 100::numeric) < 45::numeric THEN 'rojo'::text
            WHEN ((t.acum_usd + t.compro_usd) / t.vigente * 100::numeric) <= 65::numeric THEN 'amarillo'::text
            ELSE 'verde'::text
        END AS semaforo_avance_acum
   FROM fin t
     JOIN entidades e ON e.id = t.entidad_id;

CREATE OR REPLACE VIEW public.v_avance_general WITH (security_invoker=on) AS
 SELECT ls.fuente,
    e.id AS entidad_id,
    e.nombre AS entidad,
    r.codigo AS resultado,
    r.descripcion AS resultado_desc,
    p.codigo AS producto,
    p.descripcion AS producto_desc,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    ls.tipo_gasto_cat,
        CASE
            WHEN GROUPING(e.id) = 1 THEN 'total_fuente'::text
            WHEN GROUPING(r.codigo) = 1 THEN 'entidad'::text
            WHEN GROUPING(p.codigo) = 1 THEN 'resultado'::text
            WHEN GROUPING(a.codigo) = 1 THEN 'producto'::text
            WHEN GROUPING(ls.tipo_gasto_cat) = 1 THEN 'actividad'::text
            ELSE 'detalle'::text
        END AS nivel,
    round(sum(ls.ppto_planificado_usd), 2) AS ppto_planificado_usd,
    round(sum(ls.ppto_vigente_usd), 2) AS ppto_actualizado_usd,
    round(sum(ls.ejecutado_usd), 2) AS ejec_acum_usd,
    round(sum(ls.saldo_usd), 2) AS saldo_usd,
    round(
        CASE
            WHEN sum(ls.ppto_vigente_usd) > 0::numeric THEN sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
        CASE
            WHEN COALESCE(sum(ls.ppto_vigente_usd), 0::numeric) = 0::numeric THEN 'sin_ppto'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) > 0.65 THEN 'verde'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) >= 0.45 THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo
   FROM v_linea_saldo ls
     JOIN actividades a ON a.id = ls.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id
     JOIN entidades e ON e.id = r.entidad_id
  GROUP BY ls.fuente, ROLLUP((e.id, e.nombre), (r.codigo, r.descripcion), (p.codigo, p.descripcion), (a.codigo, a.descripcion), ls.tipo_gasto_cat)
  ORDER BY ls.fuente, e.nombre, r.codigo, p.codigo, a.codigo, ls.tipo_gasto_cat;

CREATE OR REPLACE VIEW public.v_avance_socio WITH (security_invoker=on) AS
 SELECT ls.fuente,
    e.id AS entidad_id,
    e.nombre AS entidad,
    r.codigo AS resultado,
    r.descripcion AS resultado_desc,
    p.codigo AS producto,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    ls.nombre_socio,
    round(sum(ls.ppto_planificado_usd), 2) AS ppto_planificado_usd,
    round(sum(ls.ppto_vigente_usd), 2) AS ppto_actualizado_usd,
    round(sum(ls.ejecutado_usd), 2) AS ejec_acum_usd,
    round(sum(ls.saldo_usd), 2) AS saldo_usd,
    round(
        CASE
            WHEN sum(ls.ppto_vigente_usd) > 0::numeric THEN sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
        CASE
            WHEN COALESCE(sum(ls.ppto_vigente_usd), 0::numeric) = 0::numeric THEN 'sin_ppto'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) > 0.65 THEN 'verde'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) >= 0.45 THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo
   FROM v_linea_saldo ls
     JOIN actividades a ON a.id = ls.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id
     JOIN entidades e ON e.id = r.entidad_id
  GROUP BY ls.fuente, e.id, e.nombre, r.codigo, r.descripcion, p.codigo, a.codigo, a.descripcion, ls.nombre_socio
  ORDER BY ls.fuente, e.nombre, r.codigo, p.codigo, a.codigo, ls.nombre_socio;

CREATE OR REPLACE VIEW public.v_consolidado_contrapartida WITH (security_invoker=on) AS
 WITH base AS (
         SELECT ls.fuente::text AS fuente,
            e.id AS entidad_id,
            e.nombre AS entidad,
            r.codigo AS resultado,
            r.descripcion AS resultado_desc,
            p.codigo AS producto,
            p.descripcion AS producto_desc,
            a.codigo AS actividad,
            a.descripcion AS actividad_desc,
            ls.ppto_planificado_usd AS planificado,
            ls.ppto_vigente_usd AS vigente,
            ls.ejecutado_usd AS ejecutado,
            ls.comprometido_usd AS comprometido
           FROM v_linea_saldo ls
             JOIN actividades a ON a.id = ls.actividad_id
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
             JOIN entidades e ON e.id = r.entidad_id
          WHERE ls.fuente = ANY (ARRAY['CM'::fuente_tipo, 'CNM'::fuente_tipo])
        )
 SELECT fuente,
    entidad_id,
    entidad,
    resultado,
    resultado_desc,
    producto,
    producto_desc,
    actividad,
    actividad_desc,
        CASE
            WHEN GROUPING(entidad_id) = 1 THEN 'total_fuente'::text
            WHEN GROUPING(resultado) = 1 THEN 'entidad'::text
            WHEN GROUPING(producto) = 1 THEN 'resultado'::text
            WHEN GROUPING(actividad) = 1 THEN 'producto'::text
            ELSE 'actividad'::text
        END AS nivel,
    round(sum(planificado), 2) AS ppto_planificado_usd,
    round(sum(vigente), 2) AS ppto_vigente_usd,
    round(sum(ejecutado), 2) AS ejecutado_usd,
    round(sum(comprometido), 2) AS comprometido_usd,
    round(sum(ejecutado) + sum(comprometido), 2) AS avance_acumulado_usd,
    round(sum(vigente) - (sum(ejecutado) + sum(comprometido)), 2) AS saldo_usd,
    round(
        CASE
            WHEN sum(vigente) > 0::numeric THEN sum(ejecutado) / sum(vigente) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
    round(
        CASE
            WHEN sum(vigente) > 0::numeric THEN (sum(ejecutado) + sum(comprometido)) / sum(vigente) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_avance
   FROM base
  GROUP BY fuente, ROLLUP((entidad_id, entidad), (resultado, resultado_desc), (producto, producto_desc), (actividad, actividad_desc));

CREATE OR REPLACE VIEW public.v_contrapartida_socio_actividad WITH (security_invoker=on) AS
 SELECT ent.id AS entidad_id,
    ent.nombre AS entidad,
    r.codigo AS resultado,
    r.descripcion AS resultado_desc,
    pr.codigo AS producto,
    pr.descripcion AS producto_desc,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    ls.fuente::text AS fuente,
    ls.nombre_socio AS socio,
    round(sum(ls.ppto_planificado_usd), 2) AS ppto_planificado_usd,
    round(sum(ls.ppto_vigente_usd), 2) AS ppto_vigente_usd,
    round(sum(ls.ejecutado_usd), 2) AS ejecutado_usd,
    round(sum(ls.saldo_usd), 2) AS saldo_usd,
    round(
        CASE
            WHEN sum(ls.ppto_vigente_usd) > 0::numeric THEN sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
    ls.tipo_gasto_cat
   FROM v_linea_saldo ls
     JOIN actividades a ON a.id = ls.actividad_id
     JOIN productos pr ON pr.id = ls.producto_id
     JOIN resultados r ON r.id = ls.resultado_id
     JOIN entidades ent ON ent.id = ls.entidad_id
  WHERE ls.fuente = ANY (ARRAY['CM'::fuente_tipo, 'CNM'::fuente_tipo])
  GROUP BY ent.id, ent.nombre, r.codigo, r.descripcion, pr.codigo, pr.descripcion, a.codigo, a.descripcion, ls.fuente, ls.nombre_socio, ls.tipo_gasto_cat
  ORDER BY ent.nombre, r.codigo, pr.codigo, a.codigo, (ls.fuente::text), ls.nombre_socio, ls.tipo_gasto_cat;

CREATE OR REPLACE VIEW public.v_linea_reasignacion WITH (security_invoker=on) AS
 SELECT rp.id AS recurso_ppto_id,
    r.entidad_id,
    r.id AS resultado_id,
    r.codigo AS resultado_codigo,
    r.descripcion AS resultado_desc,
    p.id AS producto_id,
    p.codigo AS producto_codigo,
    p.descripcion AS producto_desc,
    a.id AS actividad_id,
    a.codigo AS actividad_codigo,
    a.descripcion AS actividad_desc,
    rp.fuente,
    rp.tipo_gasto,
    rp.tipo_gasto_cat,
    rp.recurso,
    rp.desc_recurso,
    rp.nombre_socio,
    rp.total_ppto_usd AS ppto_planificado_usd,
    ej.ppto_actualizado_usd,
    ls.ejecutado_usd::numeric(14,2) AS ejec_acum_usd,
    (ls.ppto_vigente_usd - ls.ejecutado_usd)::numeric(14,2) AS saldo_usd,
    ls.comprometido_usd::numeric(14,2) AS saldo_comprometido,
    ls.saldo_usd AS saldo_disponible_usd
   FROM recursos_ppto rp
     JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
     JOIN v_linea_saldo ls ON ls.recurso_ppto_id = rp.id
     JOIN actividades a ON a.id = rp.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id;

CREATE OR REPLACE VIEW public.v_resumen_contrapartida WITH (security_invoker=on) AS
 SELECT fuente::text AS fuente,
    nombre_socio AS socio,
    round(sum(ppto_vigente_usd), 2) AS vigente_usd,
    round(sum(ejecutado_usd), 2) AS ejecutado_usd,
    round(sum(comprometido_usd), 2) AS comprometido_usd,
    round(sum(saldo_usd), 2) AS saldo_usd,
    entidad_id
   FROM v_linea_saldo ls
  WHERE fuente = ANY (ARRAY['CM'::fuente_tipo, 'CNM'::fuente_tipo])
  GROUP BY entidad_id, fuente, nombre_socio
  ORDER BY entidad_id, (fuente::text), nombre_socio;

CREATE OR REPLACE VIEW public.v_seco_entidad WITH (security_invoker=off) AS
 WITH u AS (
         SELECT ( SELECT (parametros_seco.valor #>> '{}'::text[])::numeric AS "numeric"
                   FROM parametros_seco
                  WHERE parametros_seco.clave = 'umbral_verde'::text) AS uv,
            ( SELECT (parametros_seco.valor #>> '{}'::text[])::numeric AS "numeric"
                   FROM parametros_seco
                  WHERE parametros_seco.clave = 'umbral_amarillo'::text) AS ua
        ), l AS (
         SELECT v_linea_saldo.entidad_id,
            sum(v_linea_saldo.ppto_vigente_usd) AS vig,
            sum(v_linea_saldo.ejecutado_usd) AS eje,
            sum(v_linea_saldo.avance_acumulado_usd) AS av,
            sum(v_linea_saldo.saldo_usd) AS sal
           FROM v_linea_saldo
          WHERE v_linea_saldo.fuente = 'SECO'::fuente_tipo
          GROUP BY v_linea_saldo.entidad_id
        )
 SELECT e.mecanismo,
    e.id AS entidad_id,
    e.nombre AS entidad,
    ae.nombre AS area_estrategica,
    e.cadena_valor,
    e.region,
    e.fecha_inicio_convenio,
    e.fecha_fin_convenio,
    round(l.vig, 2) AS ppto_seco_usd,
    round(l.av, 2) AS avance_acum_usd,
    round(l.sal, 2) AS saldo_usd,
    round(
        CASE
            WHEN l.vig > 0::numeric THEN l.eje / l.vig * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
        CASE
            WHEN COALESCE(l.vig, 0::numeric) = 0::numeric THEN 'sin_ppto'::text
            WHEN (l.eje / l.vig) > u.uv THEN 'verde'::text
            WHEN (l.eje / l.vig) >= u.ua THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo
   FROM entidades e
     LEFT JOIN area_estrategica_catalogo ae ON ae.id = e.area_estrategica_id
     LEFT JOIN l ON l.entidad_id = e.id
     CROSS JOIN u
  WHERE e.is_demo = false;

CREATE OR REPLACE VIEW public.v_seco_financiero WITH (security_invoker=off) AS
 WITH u AS (
         SELECT ( SELECT (parametros_seco.valor #>> '{}'::text[])::numeric AS "numeric"
                   FROM parametros_seco
                  WHERE parametros_seco.clave = 'umbral_verde'::text) AS uv,
            ( SELECT (parametros_seco.valor #>> '{}'::text[])::numeric AS "numeric"
                   FROM parametros_seco
                  WHERE parametros_seco.clave = 'umbral_amarillo'::text) AS ua
        )
 SELECT e.mecanismo,
    ls.fuente,
        CASE
            WHEN GROUPING(e.mecanismo) = 1 THEN 'total_programa'::text
            ELSE 'mecanismo'::text
        END AS nivel,
    round(sum(ls.ppto_planificado_usd), 2) AS ppto_planificado_usd,
    round(sum(ls.ppto_vigente_usd), 2) AS ppto_actualizado_usd,
    round(sum(ls.avance_acumulado_usd), 2) AS avance_acum_usd,
    round(sum(ls.saldo_usd), 2) AS saldo_usd,
    round(
        CASE
            WHEN sum(ls.ppto_vigente_usd) > 0::numeric THEN sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
        CASE
            WHEN COALESCE(sum(ls.ppto_vigente_usd), 0::numeric) = 0::numeric THEN 'sin_ppto'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) > max(u.uv) THEN 'verde'::text
            WHEN (sum(ls.ejecutado_usd) / sum(ls.ppto_vigente_usd)) >= max(u.ua) THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo
   FROM v_linea_saldo ls
     JOIN entidades e ON e.id = ls.entidad_id
     CROSS JOIN u
  WHERE e.is_demo = false
  GROUP BY ls.fuente, ROLLUP(e.mecanismo);

CREATE OR REPLACE VIEW public.v_socios_entidad WITH (security_invoker=off) AS
 SELECT r.entidad_id,
    rp.fuente,
    rp.nombre_socio AS socio,
    count(*) AS lineas,
    round(sum(ls.ppto_vigente_usd), 2) AS vigente_usd
   FROM recursos_ppto rp
     JOIN actividades a ON a.id = rp.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id
     LEFT JOIN v_linea_saldo ls ON ls.recurso_ppto_id = rp.id
  WHERE (rp.fuente = ANY (ARRAY['CM'::fuente_tipo, 'CNM'::fuente_tipo])) AND rp.nombre_socio IS NOT NULL
  GROUP BY r.entidad_id, rp.fuente, rp.nombre_socio
 HAVING (SESSION_USER <> ALL (ARRAY['authenticator'::name, 'anon'::name, 'authenticated'::name])) OR puede_ver_entidad(r.entidad_id);

CREATE OR REPLACE VIEW public.v_trimestral_financiero_producto WITH (security_invoker=on) AS
 SELECT entidad_id,
    mecanismo,
    resultado_id,
    producto_id,
    fuente,
    sum(ppto_vigente_usd) AS vigente_usd,
    sum(ejecutado_usd) AS ejecutado_usd,
    sum(comprometido_usd) AS comprometido_usd,
    sum(avance_acumulado_usd) AS avance_acumulado_usd,
    sum(saldo_usd) AS saldo_usd,
    round(100::numeric * sum(ejecutado_usd) / NULLIF(sum(ppto_vigente_usd), 0::numeric), 1) AS pct_ejecucion
   FROM v_linea_saldo ls
  WHERE producto_id IS NOT NULL
  GROUP BY entidad_id, mecanismo, resultado_id, producto_id, fuente;

CREATE OR REPLACE VIEW public.v_avance_mecanismo WITH (security_invoker=on) AS
 WITH act AS (
         SELECT e.mecanismo,
            r.entidad_id,
            a.id AS actividad_id,
            a.meta_total
           FROM actividades a
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
             JOIN entidades e ON e.id = r.entidad_id
          WHERE a.meta_total > 0::numeric AND NOT COALESCE(e.is_demo, false)
        ), ej AS (
         SELECT v.actividad_id,
            v.n_meta,
            sum(v.ejecutado) AS ejec
           FROM v_avance_metas_mes v
          GROUP BY v.actividad_id, v.n_meta
        ), act_pct AS (
         SELECT act.mecanismo,
            act.entidad_id,
            act.actividad_id,
            avg(LEAST(100::numeric, GREATEST(0::numeric, COALESCE(ej.ejec, 0::numeric) / mt.meta * 100::numeric))) AS pct,
            sum(COALESCE(ej.ejec, 0::numeric)) AS ejec
           FROM act
             JOIN v_metas_actividad mt ON mt.actividad_id = act.actividad_id
             LEFT JOIN ej ON ej.actividad_id = act.actividad_id AND ej.n_meta = mt.n_meta
          GROUP BY act.mecanismo, act.entidad_id, act.actividad_id
        ), fis AS (
         SELECT act_pct.mecanismo,
            round(avg(act_pct.pct), 1) AS pct_fisico,
            count(*) AS n_act_con_meta,
            count(*) FILTER (WHERE act_pct.ejec > 0::numeric) AS n_act_con_avance,
            count(DISTINCT act_pct.entidad_id) AS n_iniciativas
           FROM act_pct
          GROUP BY act_pct.mecanismo
        ), fin AS (
         SELECT v_avance_financiero_trimestre.mecanismo,
            v_avance_financiero_trimestre.fuente,
            sum(v_avance_financiero_trimestre.ppto_vigente_usd) AS vigente,
            sum(v_avance_financiero_trimestre.ejecutado_acum_usd) AS ejecutado,
            sum(v_avance_financiero_trimestre.comprometido_usd) AS comprometido,
            sum(v_avance_financiero_trimestre.avance_acum_usd) AS avance_acum
           FROM v_avance_financiero_trimestre
          WHERE v_avance_financiero_trimestre.es_ultimo
          GROUP BY v_avance_financiero_trimestre.mecanismo, v_avance_financiero_trimestre.fuente
        )
 SELECT f.mecanismo,
    f.fuente,
    round(f.vigente, 2) AS ppto_vigente_usd,
    round(f.ejecutado, 2) AS ejecutado_usd,
        CASE
            WHEN f.vigente > 0::numeric THEN LEAST(100::numeric, round(f.ejecutado / f.vigente * 100::numeric, 1))
            ELSE NULL::numeric
        END AS pct_ejecutado,
        CASE
            WHEN f.vigente IS NULL OR f.vigente <= 0::numeric THEN 'gris'::text
            WHEN (f.ejecutado / f.vigente * 100::numeric) < 45::numeric THEN 'rojo'::text
            WHEN (f.ejecutado / f.vigente * 100::numeric) <= 65::numeric THEN 'amarillo'::text
            ELSE 'verde'::text
        END AS semaforo_financiero,
    round(f.comprometido, 2) AS comprometido_usd,
    round(f.avance_acum, 2) AS avance_acum_usd,
        CASE
            WHEN f.vigente > 0::numeric THEN LEAST(100::numeric, round(f.avance_acum / f.vigente * 100::numeric, 1))
            ELSE NULL::numeric
        END AS pct_avance_acum,
        CASE
            WHEN f.vigente IS NULL OR f.vigente <= 0::numeric THEN 'gris'::text
            WHEN (f.avance_acum / f.vigente * 100::numeric) < 45::numeric THEN 'rojo'::text
            WHEN (f.avance_acum / f.vigente * 100::numeric) <= 65::numeric THEN 'amarillo'::text
            ELSE 'verde'::text
        END AS semaforo_avance_acum,
    x.pct_fisico,
        CASE
            WHEN x.pct_fisico IS NULL THEN 'gris'::text
            WHEN x.pct_fisico < 45::numeric THEN 'rojo'::text
            WHEN x.pct_fisico <= 65::numeric THEN 'amarillo'::text
            ELSE 'verde'::text
        END AS semaforo_fisico,
    x.n_act_con_meta,
    x.n_act_con_avance,
    x.n_iniciativas
   FROM fin f
     LEFT JOIN fis x ON x.mecanismo = f.mecanismo;

CREATE OR REPLACE VIEW public.v_avance_ejecucion_calc WITH (security_invoker=on) AS
 WITH fin AS (
         SELECT v_avance_consolidado_91.fuente::text AS fuente,
            v_avance_consolidado_91.entidad_id,
            v_avance_consolidado_91.entidad,
            v_avance_consolidado_91.resultado,
            v_avance_consolidado_91.resultado_desc,
            v_avance_consolidado_91.producto,
            v_avance_consolidado_91.producto_desc,
            v_avance_consolidado_91.actividad,
            v_avance_consolidado_91.actividad_desc,
            v_avance_consolidado_91.nivel,
            v_avance_consolidado_91.ppto_vigente_usd,
            v_avance_consolidado_91.ppto_planificado_usd,
            v_avance_consolidado_91.ejecutado_usd,
            v_avance_consolidado_91.comprometido_usd,
            v_avance_consolidado_91.avance_acumulado_usd,
            v_avance_consolidado_91.saldo_usd,
            v_avance_consolidado_91.pct_ejecucion,
            v_avance_consolidado_91.pct_avance,
            v_avance_consolidado_91.semaforo AS semaforo_financiero
           FROM v_avance_consolidado_91
          WHERE (v_avance_consolidado_91.nivel = ANY (ARRAY['actividad'::text, 'producto'::text, 'resultado'::text])) AND (v_avance_consolidado_91.fuente::text <> ALL (ARRAY['CM'::text, 'CNM'::text]))
        UNION ALL
         SELECT v_consolidado_contrapartida.fuente,
            v_consolidado_contrapartida.entidad_id,
            v_consolidado_contrapartida.entidad,
            v_consolidado_contrapartida.resultado,
            v_consolidado_contrapartida.resultado_desc,
            v_consolidado_contrapartida.producto,
            v_consolidado_contrapartida.producto_desc,
            v_consolidado_contrapartida.actividad,
            v_consolidado_contrapartida.actividad_desc,
            v_consolidado_contrapartida.nivel,
            v_consolidado_contrapartida.ppto_vigente_usd,
            v_consolidado_contrapartida.ppto_planificado_usd,
            v_consolidado_contrapartida.ejecutado_usd,
            v_consolidado_contrapartida.comprometido_usd,
            v_consolidado_contrapartida.avance_acumulado_usd,
            v_consolidado_contrapartida.saldo_usd,
            v_consolidado_contrapartida.pct_ejecucion,
            v_consolidado_contrapartida.pct_avance,
                CASE
                    WHEN COALESCE(v_consolidado_contrapartida.ppto_vigente_usd, 0::numeric) = 0::numeric THEN 'sin_ppto'::text
                    WHEN (v_consolidado_contrapartida.ejecutado_usd / v_consolidado_contrapartida.ppto_vigente_usd) > 0.65 THEN 'verde'::text
                    WHEN (v_consolidado_contrapartida.ejecutado_usd / v_consolidado_contrapartida.ppto_vigente_usd) >= 0.45 THEN 'amarillo'::text
                    ELSE 'rojo'::text
                END AS "case"
           FROM v_consolidado_contrapartida
          WHERE v_consolidado_contrapartida.nivel = ANY (ARRAY['actividad'::text, 'producto'::text, 'resultado'::text])
        ), fis_prod AS (
         SELECT DISTINCT ON (v_avance_trimestral_tecnico.entidad_id, v_avance_trimestral_tecnico.resultado, v_avance_trimestral_tecnico.producto) v_avance_trimestral_tecnico.entidad_id,
            v_avance_trimestral_tecnico.resultado,
            v_avance_trimestral_tecnico.producto,
            v_avance_trimestral_tecnico.pct_producto,
            v_avance_trimestral_tecnico.semaforo_producto
           FROM v_avance_trimestral_tecnico
          ORDER BY v_avance_trimestral_tecnico.entidad_id, v_avance_trimestral_tecnico.resultado, v_avance_trimestral_tecnico.producto, v_avance_trimestral_tecnico.periodo_trimestre DESC
        )
 SELECT f.fuente,
    f.entidad_id,
    f.entidad,
    f.resultado,
    f.resultado_desc,
    f.producto,
    f.producto_desc,
    f.actividad,
    f.actividad_desc,
    f.nivel,
    f.ppto_vigente_usd,
    f.ejecutado_usd,
    f.comprometido_usd,
    f.avance_acumulado_usd,
    f.saldo_usd,
    f.pct_ejecucion,
    f.pct_avance,
    f.semaforo_financiero,
    fa.meta_total AS meta_fisica,
    fa.acumulado AS ejecutado_fisico,
        CASE
            WHEN f.nivel = 'actividad'::text THEN fa.pct_cumplimiento
            WHEN f.nivel = 'producto'::text THEN fp.pct_producto
            ELSE NULL::numeric
        END AS pct_fisico,
        CASE
            WHEN f.nivel = 'actividad'::text THEN fa.semaforo_actividad
            WHEN f.nivel = 'producto'::text THEN fp.semaforo_producto
            ELSE NULL::text
        END AS semaforo_fisico,
    fa.unidad_medida AS unidad_fisica,
    f.ppto_planificado_usd
   FROM fin f
     LEFT JOIN v_avance_fisico_acum fa ON f.nivel = 'actividad'::text AND fa.entidad_id = f.entidad_id AND fa.resultado = f.resultado AND fa.producto = f.producto AND fa.actividad = f.actividad
     LEFT JOIN fis_prod fp ON f.nivel = 'producto'::text AND fp.entidad_id = f.entidad_id AND fp.resultado = f.resultado AND fp.producto = f.producto;

CREATE OR REPLACE VIEW public.v_seco_fisico WITH (security_invoker=off) AS
 WITH u AS (
         SELECT (( SELECT (parametros_seco.valor #>> '{}'::text[])::numeric AS "numeric"
                   FROM parametros_seco
                  WHERE parametros_seco.clave = 'umbral_verde'::text)) * 100::numeric AS uv_pct,
            (( SELECT (parametros_seco.valor #>> '{}'::text[])::numeric AS "numeric"
                   FROM parametros_seco
                  WHERE parametros_seco.clave = 'umbral_amarillo'::text)) * 100::numeric AS ua_pct
        )
 SELECT se.entidad_id,
    se.entidad,
    r.pct_fisico_entidad,
    COALESCE(r.n_actividades_con_meta, 0::bigint) AS n_actividades_con_meta,
        CASE
            WHEN r.pct_fisico_entidad IS NULL THEN 'sin_dato'::text
            WHEN r.pct_fisico_entidad > u.uv_pct THEN 'verde'::text
            WHEN r.pct_fisico_entidad >= u.ua_pct THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo_fisico
   FROM v_seco_entidad se
     LEFT JOIN fn_seco_fisico_rollup() r(entidad_id, pct_fisico_entidad, n_actividades_con_meta) ON r.entidad_id = se.entidad_id
     CROSS JOIN u;

CREATE OR REPLACE VIEW public.v_avance_ejecucion WITH (security_invoker=on) AS
 SELECT fuente,
    entidad_id,
    entidad,
    resultado,
    resultado_desc,
    producto,
    producto_desc,
    actividad,
    actividad_desc,
    nivel,
    ppto_vigente_usd,
    ejecutado_usd,
    comprometido_usd,
    avance_acumulado_usd,
    saldo_usd,
    pct_ejecucion,
    pct_avance,
    semaforo_financiero,
    meta_fisica,
    ejecutado_fisico,
    pct_fisico,
    semaforo_fisico,
    unidad_fisica,
    ppto_planificado_usd
   FROM v_avance_ejecucion_calc;

CREATE OR REPLACE VIEW public.v_avance_fisico_financiero_publico WITH (security_invoker=on) AS
 SELECT v.entidad_id,
    v.entidad,
    e.mecanismo,
    v.fuente,
    v.nivel,
    v.resultado,
    v.resultado_desc,
    v.producto,
    v.producto_desc,
    v.actividad,
    v.actividad_desc,
    v.ppto_planificado_usd,
    v.ppto_vigente_usd,
    v.ejecutado_usd,
    v.comprometido_usd,
    v.avance_acumulado_usd,
    v.saldo_usd,
    v.pct_ejecucion,
    v.pct_avance,
    v.meta_fisica,
    v.ejecutado_fisico,
    v.pct_fisico,
    v.unidad_fisica
   FROM v_avance_ejecucion v
     JOIN entidades e ON e.id = v.entidad_id
  WHERE e.is_demo = false;

CREATE OR REPLACE VIEW public.v_desglose_inicio WITH (security_invoker=on) AS
 SELECT entidad_id,
    nivel,
    resultado,
    resultado_desc,
    producto,
    producto_desc,
    round(sum(ppto_vigente_usd), 2) AS planificado_vigente_usd,
    round(sum(ejecutado_usd), 2) AS ejecutado_usd,
    round(sum(comprometido_usd), 2) AS comprometido_usd,
    round(sum(saldo_usd), 2) AS saldo_usd
   FROM v_avance_ejecucion
  WHERE nivel = ANY (ARRAY['resultado'::text, 'producto'::text])
  GROUP BY entidad_id, nivel, resultado, resultado_desc, producto, producto_desc;

CREATE OR REPLACE VIEW public.v_fichas_inicio WITH (security_invoker=on) AS
 WITH um AS (
         SELECT r.entidad_id,
            max((ej.updated_at AT TIME ZONE 'America/Lima'::text))::date AS ultimo_movimiento
           FROM ejecucion ej
             JOIN recursos_ppto rp ON rp.id = ej.recurso_ppto_id
             JOIN actividades a ON a.id = rp.actividad_id
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
          GROUP BY r.entidad_id
        )
 SELECT v.entidad_id,
    v.entidad,
    round(sum(v.ppto_vigente_usd), 2) AS planificado_vigente_usd,
    round(sum(v.ejecutado_usd), 2) AS ejecutado_usd,
    round(sum(v.comprometido_usd), 2) AS comprometido_usd,
    round(sum(v.saldo_usd), 2) AS saldo_usd,
    um.ultimo_movimiento
   FROM v_avance_ejecucion v
     LEFT JOIN um ON um.entidad_id = v.entidad_id
  WHERE v.nivel = 'resultado'::text
  GROUP BY v.entidad_id, v.entidad, um.ultimo_movimiento;

CREATE OR REPLACE VIEW public.v_fichas_inicio_fuente WITH (security_invoker=on) AS
 SELECT entidad_id,
    fuente,
    sum(ppto_vigente_usd) AS planificado_vigente_usd,
    sum(ejecutado_usd) AS ejecutado_usd,
    sum(comprometido_usd) AS comprometido_usd,
    sum(saldo_usd) AS saldo_usd
   FROM v_avance_ejecucion
  WHERE nivel = 'resultado'::text
  GROUP BY entidad_id, fuente;

CREATE OR REPLACE VIEW public.v_panorama_direccion WITH (security_invoker=on) AS
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    e.is_demo,
    f.fuente,
    f.planificado_vigente_usd AS ppto_vigente_usd,
    f.ejecutado_usd,
    f.comprometido_usd,
    f.saldo_usd,
        CASE
            WHEN f.planificado_vigente_usd > 0::numeric THEN round(f.ejecutado_usd / f.planificado_vigente_usd * 100::numeric, 1)
            ELSE 0::numeric
        END AS pct_ejecucion
   FROM v_fichas_inicio_fuente f
     JOIN entidades e ON e.id = f.entidad_id;

