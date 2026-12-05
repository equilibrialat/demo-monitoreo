-- demo-monitoreo · estructura SIN DATOS · parte 04_vistas
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

CREATE OR REPLACE VIEW public.v_auxiliar_bancos_resumen_mes WITH (security_invoker=on) AS
 SELECT ab.entidad_id,
    ab.fuente,
    ab.periodo,
    COALESCE(ap.saldo_apertura, 0::numeric) AS saldo_apertura,
    count(*) AS n_movimientos,
    round(sum(
        CASE
            WHEN ab.tipo_mov = 'ingreso'::tipo_mov_banco THEN ab.monto_soles
            ELSE 0::numeric
        END), 2) AS total_ingresos,
    round(sum(
        CASE
            WHEN ab.tipo_mov = 'egreso'::tipo_mov_banco THEN ab.monto_soles
            ELSE 0::numeric
        END), 2) AS total_salidas,
    round(COALESCE(ap.saldo_apertura, 0::numeric) + sum(
        CASE
            WHEN ab.tipo_mov = 'ingreso'::tipo_mov_banco THEN ab.monto_soles
            ELSE 0::numeric
        END), 2) AS ingreso_total_con_apertura,
    round(COALESCE(ap.saldo_apertura, 0::numeric) + sum(
        CASE
            WHEN ab.tipo_mov = 'ingreso'::tipo_mov_banco THEN ab.monto_soles
            ELSE - ab.monto_soles
        END), 2) AS saldo_cierre
   FROM auxiliar_bancos ab
     LEFT JOIN auxiliar_bancos_apertura ap ON ap.entidad_id = ab.entidad_id AND ap.fuente = ab.fuente AND ap.periodo = ab.periodo
  GROUP BY ab.entidad_id, ab.fuente, ab.periodo, ap.saldo_apertura;

CREATE OR REPLACE VIEW public.v_auxiliar_bancos_saldo WITH (security_invoker=on) AS
 SELECT ab.id,
    ab.entidad_id,
    ab.fuente,
    ab.periodo,
    ab.fecha,
    ab.num_operacion,
    ab.razon_social,
    ab.concepto,
        CASE
            WHEN ab.tipo_mov = 'ingreso'::tipo_mov_banco THEN ab.monto_soles
            ELSE 0::numeric
        END AS ingreso,
        CASE
            WHEN ab.tipo_mov = 'egreso'::tipo_mov_banco THEN ab.monto_soles
            ELSE 0::numeric
        END AS salida,
    COALESCE(ap.saldo_apertura, 0::numeric) + sum(
        CASE
            WHEN ab.tipo_mov = 'ingreso'::tipo_mov_banco THEN ab.monto_soles
            ELSE - ab.monto_soles
        END) OVER (PARTITION BY ab.entidad_id, ab.fuente, ab.periodo ORDER BY ab.fecha, ab.orden, ab.created_at, ab.id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS saldo,
    ab.procesado_bancariamente,
    ab.comprobante_id,
    ab.desembolso_id,
    ab.is_demo,
    ab.orden,
    ab.created_at
   FROM auxiliar_bancos ab
     LEFT JOIN auxiliar_bancos_apertura ap ON ap.entidad_id = ab.entidad_id AND ap.fuente = ab.fuente AND ap.periodo = ab.periodo;

CREATE OR REPLACE VIEW public.v_avance_metas_mes WITH (security_invoker=on) AS
 SELECT o.actividad_id,
    1::smallint AS n_meta,
    o.periodo,
    COALESCE(o.ejecutado, 0::numeric) AS ejecutado
   FROM avance_operativo o
  WHERE o.periodo ~ '^\d{4}-\d{2}$'::text
UNION ALL
 SELECT m.actividad_id,
    m.n_meta,
    x.periodo,
    COALESCE(x.ejecutado, 0::numeric) AS ejecutado
   FROM avance_meta_adicional x
     JOIN actividad_meta_adicional m ON m.id = x.actividad_meta_id;

CREATE OR REPLACE VIEW public.v_avisos_contrato WITH (security_invoker=on) AS
 WITH base AS (
         SELECT c.id AS contrato_id,
            c.num_contrato,
            c.entidad_id,
            e.nombre AS entidad,
            c.proveedor_nombre,
            c.created_at,
            c.tdr_id,
            t.numero AS tdr_numero,
            t.tramo_aprobado,
            t.monto_aprobado_soles,
            m.total AS monto_contrato_soles,
            fn_tdr_tramo(m.total, COALESCE(t.es_estrategica, false)) AS tramo_contrato
           FROM contrato c
             JOIN entidades e ON e.id = c.entidad_id
             LEFT JOIN tdr t ON t.id = c.tdr_id
             CROSS JOIN LATERAL ( SELECT COALESCE(c.monto_total_soles, ( SELECT sum(cp.monto_soles) AS sum
                           FROM contrato_producto cp
                          WHERE cp.contrato_id = c.id), 0::numeric) AS total) m
          WHERE c.mecanismo = 'B'::mecanismo_tipo AND c.is_demo = false AND c.created_at >= (now() - make_interval(days => fn_param_num('contratos.aviso_vigencia_dias'::text)::integer))
        ), destinatarios AS (
         SELECT d.tramo,
            d.perfil
           FROM ( VALUES (1,'coordinador_regional'::perfil_usuario), (2,'coordinador_cadenas_valor'::perfil_usuario), (3,'direccion_general'::perfil_usuario)) d(tramo, perfil)
        )
 SELECT 'cruce_tramo'::text AS tipo_aviso,
    b.contrato_id,
    b.num_contrato,
    b.entidad_id,
    b.entidad,
    b.proveedor_nombre,
    b.monto_contrato_soles,
    b.tramo_contrato,
    b.tdr_id,
    b.tdr_numero,
    b.tramo_aprobado,
    b.monto_aprobado_soles,
    d.perfil AS perfil_destinatario,
    b.created_at AS registrado_at
   FROM base b
     JOIN destinatarios d ON b.tdr_id IS NOT NULL AND d.tramo > b.tramo_aprobado AND d.tramo <= b.tramo_contrato
UNION ALL
 SELECT 'contrato_directo'::text AS tipo_aviso,
    b.contrato_id,
    b.num_contrato,
    b.entidad_id,
    b.entidad,
    b.proveedor_nombre,
    b.monto_contrato_soles,
    b.tramo_contrato,
    b.tdr_id,
    b.tdr_numero,
    b.tramo_aprobado,
    b.monto_aprobado_soles,
    d.perfil AS perfil_destinatario,
    b.created_at AS registrado_at
   FROM base b
     JOIN destinatarios d ON b.tdr_id IS NULL AND d.tramo <= b.tramo_contrato;

CREATE OR REPLACE VIEW public.v_avisos_reasignacion WITH (security_invoker=on) AS
 SELECT r.id AS reasignacion_id,
    r.entidad_id,
    e.nombre AS entidad,
    r.mecanismo,
    r.fuente,
    r.anio,
    r.num_solicitud,
    r.titulo,
    r.estado,
    r.procedimiento_final,
    r.monto_movido_usd,
    r.solicitante_nombre,
    r.aprobador_nombre,
    r.fecha_envio,
    r.fecha_decision,
    GREATEST(r.fecha_envio, r.fecha_decision) AS ultimo_movimiento_at,
    ( SELECT p.perfil_requerido
           FROM reasignacion_paso p
          WHERE p.reasignacion_id = r.id AND p.estado = 'pendiente'::estado_paso_reasignacion
          ORDER BY p.orden
         LIMIT 1) AS peldano_pendiente
   FROM reasignaciones r
     JOIN entidades e ON e.id = r.entidad_id
  WHERE r.estado::text <> 'borrador'::text;

CREATE OR REPLACE VIEW public.v_cobertura_resumen WITH (security_invoker=on) AS
 WITH base AS (
         SELECT ac.actividad_id,
            ac.tipo_cobertura_id,
            ac.cantidad,
            ("substring"(ac.periodo, 1, 4) || '-Q'::text) || ((("substring"(ac.periodo, 6, 2)::integer - 1) / 3 + 1)::text) AS periodo_trimestre
           FROM avance_cobertura ac
          WHERE ac.periodo ~ '^\d{4}-\d{2}$'::text
        )
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    r.codigo AS resultado,
    p.codigo AS producto,
    p.descripcion AS producto_desc,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    ct.id AS tipo_cobertura_id,
    ct.nombre AS tipo_cobertura,
    ct.unidad,
    b.periodo_trimestre,
    sum(b.cantidad) AS cantidad_total
   FROM base b
     JOIN actividades a ON a.id = b.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id
     JOIN entidades e ON e.id = r.entidad_id
     JOIN cobertura_tipo ct ON ct.id = b.tipo_cobertura_id
  GROUP BY e.id, e.nombre, r.codigo, p.codigo, p.descripcion, a.codigo, a.descripcion, ct.id, ct.nombre, ct.unidad, b.periodo_trimestre;

CREATE OR REPLACE VIEW public.v_cobertura_trimestral WITH (security_invoker=on) AS
 SELECT cob.id,
    e.id AS entidad_id,
    e.nombre AS entidad,
    cob.periodo_trimestre,
    t.id AS tipo_cobertura_id,
    t.nombre AS tipo_cobertura,
    t.unidad,
    t.captura_unica,
    cob.cantidad,
    cob.detalle
   FROM cobertura_trimestral cob
     JOIN entidades e ON e.id = cob.entidad_id
     JOIN cobertura_tipo t ON t.id = cob.tipo_cobertura_id
  WHERE cob.is_demo = false;

CREATE OR REPLACE VIEW public.v_cobertura_v2_cabecera WITH (security_invoker=on) AS
 SELECT id AS entidad_id,
    nombre AS entidad,
    mecanismo,
    beneficiarios_directos,
    beneficiarios_directos * 4::numeric AS beneficiarios_indirectos,
    beneficiarios_directos_fuente,
        CASE
            WHEN beneficiarios_directos IS NULL THEN 'pendiente_programa'::text
            ELSE 'registrado'::text
        END AS estado_beneficiarios,
    ( SELECT string_agg(r.nombre, ', '::text ORDER BY r.orden) AS string_agg
           FROM entidad_region er
             JOIN region r ON r.id = er.region_id
          WHERE er.entidad_id = e.id) AS regiones,
    ( SELECT count(*) AS count
           FROM entidad_region er
          WHERE er.entidad_id = e.id) AS n_regiones
   FROM entidades e;

CREATE OR REPLACE VIEW public.v_cobertura_v2_totales WITH (security_invoker=on) AS
 SELECT l.entidad_id,
    e.nombre AS entidad,
    l.periodo_trimestre,
    l.bloque,
        CASE
            WHEN GROUPING(c.id) = 0 THEN 'categoria'::text
            WHEN GROUPING(r.id) = 0 THEN 'region'::text
            ELSE 'bloque'::text
        END AS nivel,
    c.id AS categoria_id,
    c.letra AS categoria_letra,
    c.nombre AS categoria,
    c.orden AS categoria_orden,
    r.id AS region_id,
    r.nombre AS region,
    r.orden AS region_orden,
    count(*) AS n_lineas,
    sum(l.hombres) AS hombres,
    sum(l.mujeres) AS mujeres,
    sum(l.hombres_capacitados) AS hombres_capacitados,
    sum(l.mujeres_capacitadas) AS mujeres_capacitadas,
    sum(l.hombres) + sum(l.mujeres) AS personas,
    sum(l.hombres_capacitados) + sum(l.mujeres_capacitadas) AS personas_capacitadas,
    sum(l.cantidad) AS organizaciones,
    sum(l.parcelas) AS parcelas,
    sum(l.hectareas) AS hectareas
   FROM cobertura_trimestral_v2 l
     JOIN entidades e ON e.id = l.entidad_id
     JOIN cobertura_categoria c ON c.id = l.categoria_id
     JOIN region r ON r.id = l.region_id
  WHERE l.is_demo = false
  GROUP BY GROUPING SETS ((l.entidad_id, e.nombre, l.periodo_trimestre, l.bloque, c.id, c.letra, c.nombre, c.orden), (l.entidad_id, e.nombre, l.periodo_trimestre, l.bloque, r.id, r.nombre, r.orden), (l.entidad_id, e.nombre, l.periodo_trimestre, l.bloque));

CREATE OR REPLACE VIEW public.v_conciliacion_cuadre WITH (security_invoker=on) AS
 WITH cierre AS (
         SELECT ab.entidad_id,
            ab.fuente,
            ab.periodo,
            sum(
                CASE
                    WHEN ab.tipo_mov = 'ingreso'::tipo_mov_banco THEN ab.monto_soles
                    ELSE - ab.monto_soles
                END) AS mov_neto
           FROM auxiliar_bancos ab
          GROUP BY ab.entidad_id, ab.fuente, ab.periodo
        ), pend AS (
         SELECT cp.conciliacion_id,
            sum(cp.importe) AS total_pagos_pendientes
           FROM conciliacion_partida cp
          GROUP BY cp.conciliacion_id
        )
 SELECT cb.id,
    cb.entidad_id,
    cb.fuente,
    cb.periodo,
    cb.fecha_corte,
    cb.saldo_segun_banco,
    COALESCE(p.total_pagos_pendientes, 0::numeric) AS total_pagos_pendientes,
    COALESCE(ap.saldo_apertura, 0::numeric) + COALESCE(c.mov_neto, 0::numeric) AS saldo_segun_auxiliar,
    cb.saldo_segun_banco - COALESCE(p.total_pagos_pendientes, 0::numeric) - (COALESCE(ap.saldo_apertura, 0::numeric) + COALESCE(c.mov_neto, 0::numeric)) AS diferencia,
    cb.estado,
    cb.conciliado_por,
    cb.fecha_conciliacion,
    cb.is_demo
   FROM conciliacion_bancaria cb
     LEFT JOIN cierre c ON c.entidad_id = cb.entidad_id AND c.fuente = cb.fuente AND c.periodo = cb.periodo
     LEFT JOIN auxiliar_bancos_apertura ap ON ap.entidad_id = cb.entidad_id AND ap.fuente = cb.fuente AND ap.periodo = cb.periodo
     LEFT JOIN pend p ON p.conciliacion_id = cb.id;

CREATE OR REPLACE VIEW public.v_conciliacion_partida_export WITH (security_invoker=on) AS
 SELECT cp.id,
    cb.entidad_id,
    cb.fuente,
    cb.periodo,
    cb.fecha_corte,
    cp.fecha,
    cp.num_comprobante,
    cp.razon_social,
    cp.concepto,
    cp.categoria,
    cp.importe,
    cp.is_demo
   FROM conciliacion_partida cp
     JOIN conciliacion_bancaria cb ON cb.id = cp.conciliacion_id;

CREATE OR REPLACE VIEW public.v_contribucion_detalle_publico WITH (security_invoker=on) AS
 SELECT c.indicador_codigo,
    c.entidad_id,
    e.nombre AS entidad_nombre,
    e.mecanismo,
    c.tipo_periodo,
    c.anio,
    c.numero_periodo,
    d.tipo_registro,
    d.genero,
    d.region,
    d.campos_json - ARRAY['NUM_DOCUMENTO'::text, 'TIPO_DOCUMENTO'::text, 'APELLIDOS_PARTICIPANTE'::text, 'NOMBRES_PARTICIPANTE'::text, 'APELLIDOS_PERS_EVAL'::text, 'NOMBRES_PERS_EVAL'::text, 'DNI_REPRESENTANTE_LEGAL'::text, 'AP_NOMBRES_REPRE_LEGAL'::text] AS campos_json
   FROM contribucion_indicador_detalle d
     JOIN contribucion_indicador_programa c ON c.id = d.contribucion_id
     JOIN entidades e ON e.id = c.entidad_id
  WHERE c.estado = 'aprobado'::text;

CREATE OR REPLACE VIEW public.v_contribucion_indicador_publico WITH (security_invoker=on) AS
 SELECT c.indicador_codigo,
    c.entidad_id,
    e.nombre AS entidad_nombre,
    e.mecanismo,
    c.tipo_periodo,
    c.anio,
    c.numero_periodo,
    c.valor_numerico,
    c.fecha_validacion
   FROM contribucion_indicador_programa c
     JOIN entidades e ON e.id = c.entidad_id
  WHERE c.estado = 'aprobado'::text;

CREATE OR REPLACE VIEW public.v_core_usuario AS
 SELECT id AS usuario_id,
    nombre
   FROM usuarios u
  WHERE perfil = 'coordinador_regional'::perfil_usuario;

CREATE OR REPLACE VIEW public.v_descarga_cnm WITH (security_invoker=on) AS
 SELECT v.id,
    e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo::text AS mecanismo,
    r.codigo AS resultado,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    v.tipo_gasto,
    'CNM'::text AS fuente,
    v.periodo,
    v.socio,
    v.fecha_inicio,
    v.fecha_fin,
    v.cargo,
    v.descripcion,
    v.unidad_medida,
    v.costo_unitario_soles,
    v.cantidad,
    v.importe_soles AS gasto_neto_soles,
    d.num_remesa,
    d.tipo_cambio AS tc_remesa,
    COALESCE(v.importe_usd, round(v.importe_soles / NULLIF(d.tipo_cambio, 0::numeric), 2)) AS gasto_usd,
    v.created_at,
    v.nombre_persona,
    v.nota_regularizacion,
    v.costo_unitario_usd
   FROM valorizaciones_cnm v
     LEFT JOIN desembolsos d ON d.id = v.desembolso_id
     LEFT JOIN actividades a ON a.id = v.actividad_id
     LEFT JOIN productos p ON p.id = a.producto_id
     LEFT JOIN resultados r ON r.id = p.resultado_id
     LEFT JOIN entidades e ON e.id = v.entidad_id
  ORDER BY v.socio, v.periodo, a.codigo, v.fecha_inicio;

CREATE OR REPLACE VIEW public.v_descarga_comprobantes WITH (security_invoker=on) AS
 SELECT i.id AS imputacion_id,
    c.id AS comprobante_id,
    d.num_remesa,
    c.periodo,
    c.socio,
    c.fecha,
    c.clase_doc,
    c.num_doc,
    c.ruc,
    c.proveedor,
    c.concepto,
    c.url_documento,
    c.plataforma_doc,
    r.codigo AS resultado,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    c.tipo_gasto::text AS tipo_gasto,
    c.moneda::text AS moneda,
    c.valor_venta_soles AS gasto_neto_soles,
    c.igv_soles,
    c.exonerado_igv,
    c.motivo_exoneracion,
    c.importe_soles AS total_documento_soles,
    i.importe_soles_aplicado,
    i.tc_remesa,
    i.tc_pago,
    round(i.importe_soles_aplicado / NULLIF(i.tc_pago, 0::numeric), 2) AS valor_cara_usd,
    round(i.importe_soles_aplicado * (1.0 / NULLIF(i.tc_remesa, 0::numeric) - 1.0 / NULLIF(i.tc_pago, 0::numeric)), 2) AS diferencial_cambiario_usd,
    i.importe_usd AS gasto_neto_usd,
    round(c.igv_soles / NULLIF(i.tc_remesa, 0::numeric), 2) AS igv_usd_informativo,
    c.is_demo,
    c.nota_regularizacion,
    r.entidad_id,
    c.cierra_producto
   FROM comprobante_imputacion i
     JOIN comprobantes c ON c.id = i.comprobante_id
     JOIN desembolsos d ON d.id = i.desembolso_id
     LEFT JOIN actividades a ON a.id = c.actividad_id
     LEFT JOIN productos p ON p.id = a.producto_id
     LEFT JOIN resultados r ON r.id = p.resultado_id
  WHERE c.fuente = 'SECO'::fuente_tipo
  ORDER BY d.num_remesa, c.fecha, c.num_doc;

CREATE OR REPLACE VIEW public.v_descarga_comprobantes_cm WITH (security_invoker=on) AS
 SELECT c.id AS comprobante_id,
    e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo::text AS mecanismo,
    c.clasificacion::text AS clasificacion,
    ct.num_contrato,
    cp.num_producto,
    cp.nombre AS producto,
    r.codigo AS resultado,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    c.tipo_gasto::text AS tipo_gasto,
    c.fuente::text AS fuente,
    c.periodo,
    c.socio,
    c.fecha,
    c.clase_doc,
    c.num_doc,
    c.ruc,
    c.proveedor,
    c.concepto AS glosa,
    c.cuentas,
    c.url_documento,
    c.moneda::text AS moneda,
    c.valor_venta_soles AS gasto_neto_soles,
    c.igv_soles,
    c.importe_soles AS total_documento_soles,
    c.tipo_cambio,
    c.importe_usd AS gasto_usd,
    c.created_at,
    c.is_demo,
    c.nota_regularizacion
   FROM comprobantes c
     LEFT JOIN actividades a ON a.id = c.actividad_id
     LEFT JOIN productos p ON p.id = a.producto_id
     LEFT JOIN resultados r ON r.id = p.resultado_id
     LEFT JOIN entidades e ON e.id = r.entidad_id
     LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
     LEFT JOIN contrato ct ON ct.id = cp.contrato_id
  WHERE c.fuente = 'CM'::fuente_tipo
  ORDER BY c.socio, c.periodo, a.codigo, c.fecha, c.num_doc;

CREATE OR REPLACE VIEW public.v_descarga_comprobantes_mec_a WITH (security_invoker=on) AS
 SELECT c.id AS comprobante_id,
    e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo::text AS mecanismo,
    c.clasificacion::text AS clasificacion,
    ct.num_contrato,
    cp.num_producto,
    cp.nombre AS producto,
    r.codigo AS resultado,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    c.tipo_gasto::text AS tipo_gasto,
    c.fuente::text AS fuente,
    c.periodo,
    c.fecha,
    c.clase_doc,
    c.num_doc,
    c.ruc,
    c.proveedor,
    c.concepto AS glosa,
    c.cuentas,
    c.url_documento,
    c.moneda::text AS moneda,
    c.valor_venta_soles AS gasto_neto_soles,
    c.igv_soles,
    c.importe_soles AS total_documento_soles,
    c.tipo_cambio,
    c.importe_usd AS gasto_usd,
    c.created_at,
    c.is_demo,
    c.nota_regularizacion,
    c.socio
   FROM comprobantes c
     JOIN actividades a ON a.id = c.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id
     JOIN entidades e ON e.id = r.entidad_id
     LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
     LEFT JOIN contrato ct ON ct.id = cp.contrato_id
  WHERE e.mecanismo = 'A'::mecanismo_tipo
  ORDER BY c.periodo, a.codigo, c.fecha, c.num_doc;

CREATE OR REPLACE VIEW public.v_ejecucion_vigente WITH (security_invoker=on) AS
 WITH baseline AS (
         SELECT rp.actividad_id,
            rp.fuente,
            rp.tipo_gasto_cat::text AS tipo_gasto_codigo,
            round(sum(ej.avance_acumulado_usd), 2) AS avance_migrado_usd,
            round(sum(ej.ppto_actualizado_usd), 2) AS ppto_actualizado_usd
           FROM recursos_ppto rp
             JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
          GROUP BY rp.actividad_id, rp.fuente, rp.tipo_gasto_cat
        ), imp AS (
         SELECT comprobante_imputacion.comprobante_id,
            sum(comprobante_imputacion.importe_usd) AS usd
           FROM comprobante_imputacion
          GROUP BY comprobante_imputacion.comprobante_id
        ), comp AS (
         SELECT c.actividad_id,
            c.fuente,
            c.tipo_gasto::text AS tipo_gasto_codigo,
            round(sum(
                CASE
                    WHEN ent.mecanismo = 'A'::mecanismo_tipo THEN c.importe_usd
                    ELSE COALESCE(imp.usd, 0::numeric)
                END), 2) AS avance_comprobante_usd
           FROM comprobantes c
             JOIN actividades a ON a.id = c.actividad_id
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados r ON r.id = p.resultado_id
             JOIN entidades ent ON ent.id = r.entidad_id
             LEFT JOIN imp ON imp.comprobante_id = c.id
          WHERE COALESCE(c.is_demo, false) = false AND c.actividad_id IS NOT NULL AND c.periodo > '2026-Q1'::text
          GROUP BY c.actividad_id, c.fuente, (c.tipo_gasto::text)
        )
 SELECT COALESCE(b.actividad_id, cm.actividad_id) AS actividad_id,
    COALESCE(b.fuente, cm.fuente) AS fuente,
    COALESCE(b.tipo_gasto_codigo, cm.tipo_gasto_codigo) AS tipo_gasto_codigo,
    b.ppto_actualizado_usd,
    COALESCE(b.avance_migrado_usd, 0::numeric) AS avance_migrado_usd,
    COALESCE(cm.avance_comprobante_usd, 0::numeric) AS avance_comprobante_usd,
    round(COALESCE(b.avance_migrado_usd, 0::numeric) + COALESCE(cm.avance_comprobante_usd, 0::numeric), 2) AS avance_vigente_usd,
        CASE
            WHEN b.ppto_actualizado_usd IS NULL THEN NULL::numeric
            ELSE round(b.ppto_actualizado_usd - (COALESCE(b.avance_migrado_usd, 0::numeric) + COALESCE(cm.avance_comprobante_usd, 0::numeric)), 2)
        END AS saldo_vigente_usd,
    b.actividad_id IS NULL AS sin_baseline
   FROM baseline b
     FULL JOIN comp cm ON b.actividad_id = cm.actividad_id AND b.fuente = cm.fuente AND b.tipo_gasto_codigo = cm.tipo_gasto_codigo;

CREATE OR REPLACE VIEW public.v_entregable_saldo WITH (security_invoker=on) AS
 SELECT cp.id AS contrato_producto_id,
    cp.contrato_id,
    c.num_contrato,
    cp.num_producto,
    cp.nombre,
    c.entidad_id,
    c.mecanismo,
    cp.actividad_id,
    cp.fuente,
    cp.tipo_gasto_cat_id,
    cp.monto_soles,
    pg.pagado_soles,
        CASE
            WHEN pg.cerrado AND cp.monto_soles IS NOT NULL THEN 0::numeric
            ELSE cp.monto_soles - pg.pagado_soles
        END AS saldo_soles,
    round(
        CASE
            WHEN c.moneda = 'USD'::text THEN
            CASE
                WHEN cp.monto_usd > 0::numeric THEN pg.pagado_usd / cp.monto_usd * 100::numeric
                ELSE 0::numeric
            END
            ELSE
            CASE
                WHEN cp.monto_soles > 0::numeric THEN pg.pagado_soles / cp.monto_soles * 100::numeric
                ELSE 0::numeric
            END
        END, 1) AS pct_pagado,
        CASE
            WHEN pg.cerrado THEN 'pagado'::text
            WHEN c.moneda = 'USD'::text THEN
            CASE
                WHEN pg.pagado_usd = 0::numeric THEN 'pendiente'::text
                WHEN pg.pagado_usd >= cp.monto_usd THEN 'pagado'::text
                ELSE 'parcial'::text
            END
            ELSE
            CASE
                WHEN pg.pagado_soles = 0::numeric THEN 'pendiente'::text
                WHEN pg.pagado_soles >= cp.monto_soles THEN 'pagado'::text
                ELSE 'parcial'::text
            END
        END AS estado_pago,
    cp.monto_usd,
    pg.pagado_usd,
        CASE
            WHEN pg.cerrado AND cp.monto_usd IS NOT NULL THEN 0::numeric
            ELSE cp.monto_usd - pg.pagado_usd
        END AS saldo_usd,
    c.moneda,
        CASE
            WHEN pg.cerrado THEN 0::numeric
            WHEN c.moneda = 'USD'::text THEN cp.monto_usd - pg.pagado_usd
            ELSE cp.monto_soles - pg.pagado_soles
        END AS saldo_moneda,
    pg.cerrado AS producto_cerrado
   FROM contrato_producto cp
     JOIN contrato c ON c.id = cp.contrato_id
     CROSS JOIN LATERAL ( SELECT COALESCE(sum(cmp.importe_soles), 0::numeric) AS pagado_soles,
            COALESCE(sum(cmp.importe_usd), 0::numeric) AS pagado_usd,
            COALESCE(bool_or(cmp.cierra_producto), false) AS cerrado
           FROM comprobantes cmp
          WHERE cmp.contrato_producto_id = cp.id) pg
  WHERE cp.ejecutado_pre_corte = false;

CREATE OR REPLACE VIEW public.v_estado_reporte_mensual WITH (security_invoker=on) AS
 WITH per AS (
         SELECT to_char(d.d, 'YYYY-MM'::text) AS periodo
           FROM generate_series('2026-01-01'::date::timestamp with time zone, date_trunc('month'::text, (now() AT TIME ZONE 'America/Lima'::text))::date::timestamp with time zone, '1 mon'::interval) d(d)
        ), ent AS (
         SELECT e_1.id,
            e_1.nombre,
            e_1.mecanismo,
            e_1.region,
            e_1.is_demo
           FROM entidades e_1
          WHERE puede_ver_entidad(e_1.id)
        ), cab AS (
         SELECT rc.entidad_id,
            rc.periodo,
            rc.estado::text AS estado,
            rc.enviado_at
           FROM reporte_cabecera rc
          WHERE rc.tipo_reporte::text = 'mensual'::text
        ), mens AS (
         SELECT r.entidad_id,
            a.periodo,
            count(*) AS filas
           FROM avance_operativo a
             JOIN actividades ac ON ac.id = a.actividad_id
             JOIN productos p ON p.id = ac.producto_id
             JOIN resultados r ON r.id = p.resultado_id
          WHERE a.periodo ~ '^\d{4}-\d{2}$'::text
          GROUP BY r.entidad_id, a.periodo
        )
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    e.region,
    e.is_demo,
    pr.periodo,
    c.estado AS estado_ruta,
    c.enviado_at,
    COALESCE(m.filas, 0::bigint) AS filas_mensual,
        CASE
            WHEN c.estado = ANY (ARRAY['enviado'::text, 'en_revision'::text, 'observado'::text, 'aprobado'::text]) THEN c.estado
            WHEN COALESCE(m.filas, 0::bigint) > 0 THEN 'en_elaboracion'::text
            ELSE 'sin_avance'::text
        END AS estado,
    (c.estado = ANY (ARRAY['enviado'::text, 'en_revision'::text, 'observado'::text, 'aprobado'::text])) AND COALESCE(m.filas, 0::bigint) = 0 AS sin_datos
   FROM ent e
     CROSS JOIN per pr
     LEFT JOIN cab c ON c.entidad_id = e.id AND c.periodo = pr.periodo
     LEFT JOIN mens m ON m.entidad_id = e.id AND m.periodo = pr.periodo;

CREATE OR REPLACE VIEW public.v_fechas_marco_logico WITH (security_invoker=on) AS
 SELECT 'producto'::text AS nivel,
    p.id,
    min(a.fecha_inicio) AS fecha_inicio,
    max(a.fecha_fin) AS fecha_fin
   FROM productos p
     JOIN actividades a ON a.producto_id = p.id
  GROUP BY p.id
UNION ALL
 SELECT 'resultado'::text AS nivel,
    r.id,
    min(a.fecha_inicio) AS fecha_inicio,
    max(a.fecha_fin) AS fecha_fin
   FROM resultados r
     JOIN productos p ON p.resultado_id = r.id
     JOIN actividades a ON a.producto_id = p.id
  GROUP BY r.id;

CREATE OR REPLACE VIEW public.v_financiero_trimestral_estado WITH (security_invoker=on) AS
 SELECT c.id AS cabecera_id,
    c.entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    c.periodo,
    c.estado,
    c.estado = 'aprobado'::estado_reporte_avance AS validado,
    c.enviado_at,
        CASE
            WHEN c.estado = 'aprobado'::estado_reporte_avance THEN c.fecha_decision
            ELSE NULL::timestamp with time zone
        END AS validado_at,
        CASE
            WHEN c.estado = 'aprobado'::estado_reporte_avance THEN c.aprobador_nombre
            ELSE NULL::text
        END AS validado_por,
    c.comentarios_decision,
    c.pdf_firmado_url,
    c.pdf_firmado_at,
    ( SELECT string_agg(u.nombre, ', '::text ORDER BY u.nombre) AS string_agg
           FROM core_entidad ce
             JOIN usuarios u ON u.id = ce.usuario_id
          WHERE ce.entidad_id = c.entidad_id) AS core
   FROM reporte_cabecera c
     JOIN entidades e ON e.id = c.entidad_id
  WHERE c.tipo_reporte = 'trimestral_financiero'::tipo_reporte_noobjecion;

CREATE OR REPLACE VIEW public.v_indicadores_proyecto_publico WITH (security_invoker=on) AS
 SELECT e.id AS entidad_id,
    e.nombre AS entidad_nombre,
    e.mecanismo,
    e.cadena_valor,
    ir.id AS indicador_id,
    ir.codigo_indicador,
    ir.descripcion,
    ir.nivel,
    ir.resultado_desc,
    ir.unidad_medida,
    ir.linea_base,
    ir.meta,
    av.avance_valor AS valor_actual,
    av.anio AS anio_avance,
    av.tipo_periodo AS tipo_periodo_avance,
    av.numero_periodo AS numero_periodo_avance
   FROM indicador_resultado ir
     JOIN entidades e ON e.id = ir.entidad_id
     LEFT JOIN LATERAL ( SELECT a.avance_valor,
            a.anio,
            a.tipo_periodo,
            a.numero_periodo
           FROM avance_indicador a
          WHERE a.indicador_id = ir.id AND a.estado = 'aprobado'::estado_reporte_avance
          ORDER BY a.anio DESC, a.numero_periodo DESC NULLS LAST, a.updated_at DESC
         LIMIT 1) av ON true
  WHERE COALESCE(ir.is_demo, false) = false;

CREATE OR REPLACE VIEW public.v_informe_historial WITH (security_invoker=on) AS
 WITH cab AS (
         SELECT rc.id,
            rc.entidad_id,
            e.nombre AS entidad,
            e.mecanismo,
            rc.tipo_reporte::text AS tipo,
            rc.periodo,
            rc.estado::text AS estado
           FROM reporte_cabecera rc
             JOIN entidades e ON e.id = rc.entidad_id
          WHERE puede_ver_entidad(e.id) AND NOT COALESCE(e.is_demo, false) AND e.nombre !~~* '%ficticia%'::text AND (rc.tipo_reporte::text = ANY (ARRAY['mensual'::text, 'trimestral'::text, 'trimestral_financiero'::text, 'semestral'::text, 'anual'::text])) AND "left"(rc.periodo, 4) >= '2026'::text
        ), ev AS (
         SELECT ev.id,
            ev.cabecera_id,
            ev.orden_paso::integer AS orden_paso,
            COALESCE(ev.perfil::text,
                CASE
                    WHEN ev.accion::text = 'enviado'::text THEN 'entidad_implementadora'::text
                    ELSE NULL::text
                END) AS perfil,
            ev.accion::text AS accion,
            ev.actor_nombre,
            ev.comentarios,
            ev.created_at,
            count(*) FILTER (WHERE ev.accion::text = 'enviado'::text) OVER (PARTITION BY ev.cabecera_id ORDER BY ev.created_at, ev.id ROWS UNBOUNDED PRECEDING) AS version
           FROM reporte_evento ev
             JOIN cab c_1 ON c_1.id = ev.cabecera_id
        ), ult AS (
         SELECT ev.cabecera_id,
            max(ev.created_at) AS ult,
            max(ev.version) AS version
           FROM ev
          GROUP BY ev.cabecera_id
        ), pend AS (
         SELECT p.cabecera_id,
            p.orden::integer AS orden,
            p.perfil_requerido::text AS perfil,
            p.es_paso_final,
            row_number() OVER (PARTITION BY p.cabecera_id ORDER BY p.orden) AS rn
           FROM reporte_paso p
             JOIN cab c_1 ON c_1.id = p.cabecera_id
          WHERE (c_1.estado = ANY (ARRAY['enviado'::text, 'en_revision'::text])) AND p.estado::text = 'pendiente'::text
        ), nodos AS (
         SELECT e.cabecera_id,
            'evento'::text AS tipo_nodo,
            e.version,
            e.orden_paso,
            e.perfil,
            e.accion,
            e.accion = 'aprobado'::text AS es_final_aprox,
            e.actor_nombre,
            e.comentarios,
            e.created_at AS fecha,
            e.created_at AS orden_fecha,
            e.id::text AS desempate
           FROM ev e
        UNION ALL
         SELECT p.cabecera_id,
                CASE
                    WHEN p.rn = 1 THEN 'lo_tiene'::text
                    ELSE 'por_llegar'::text
                END AS "case",
            COALESCE(u.version, 1::bigint) AS "coalesce",
            p.orden,
            p.perfil,
            NULL::text,
            p.es_paso_final,
            NULL::text,
            NULL::text,
                CASE
                    WHEN p.rn = 1 THEN u.ult
                    ELSE NULL::timestamp with time zone
                END AS "case",
            NULL::timestamp with time zone AS timestamptz,
            lpad(p.orden::text, 4, '0'::text) AS lpad
           FROM pend p
             LEFT JOIN ult u ON u.cabecera_id = p.cabecera_id
        )
 SELECT n.cabecera_id,
    c.entidad_id,
    c.entidad,
    c.mecanismo,
    c.tipo AS tipo_informe,
    c.periodo,
    c.estado AS estado_ruta,
    row_number() OVER (PARTITION BY n.cabecera_id ORDER BY (n.tipo_nodo <> 'evento'::text), n.orden_fecha, n.orden_paso, n.desempate) AS secuencia,
    n.tipo_nodo,
    n.version,
    n.orden_paso,
    n.perfil,
        CASE n.perfil
            WHEN 'entidad_implementadora'::text THEN 'Entidad implementadora'::text
            WHEN 'coordinador_regional'::text THEN 'Coordinador Regional (CORE)'::text
            WHEN 'coordinador_cadenas_valor'::text THEN 'Coordinador de Cadenas de Valor'::text
            WHEN 'asesora_politicas_publicas'::text THEN 'Asesora de Políticas Públicas'::text
            WHEN 'responsable_administracion'::text THEN 'Responsable de Administración'::text
            WHEN 'responsable_mel'::text THEN 'Responsable MEL'::text
            WHEN 'direccion_general'::text THEN 'Dirección General'::text
            ELSE n.perfil
        END AS rol,
        CASE n.perfil
            WHEN 'entidad_implementadora'::text THEN 'EI'::text
            WHEN 'coordinador_regional'::text THEN 'CO'::text
            WHEN 'coordinador_cadenas_valor'::text THEN 'CA'::text
            WHEN 'asesora_politicas_publicas'::text THEN 'AS'::text
            WHEN 'responsable_administracion'::text THEN 'AD'::text
            WHEN 'responsable_mel'::text THEN 'ME'::text
            WHEN 'direccion_general'::text THEN 'DI'::text
            ELSE NULL::text
        END AS codigo,
    n.accion,
        CASE
            WHEN n.tipo_nodo = 'lo_tiene'::text THEN 'En revisión'::text
            WHEN n.tipo_nodo = 'por_llegar'::text THEN 'Pendiente'::text
            WHEN n.accion = 'enviado'::text THEN 'Enviado'::text
            WHEN n.accion = 'observado'::text THEN 'Observado'::text
            WHEN n.accion = ANY (ARRAY['visado'::text, 'aprobado'::text]) THEN
            CASE n.perfil
                WHEN 'responsable_mel'::text THEN 'Validado'::text
                WHEN 'responsable_administracion'::text THEN 'Validado'::text
                WHEN 'direccion_general'::text THEN 'Aprobación final'::text
                WHEN 'coordinador_cadenas_valor'::text THEN
                CASE
                    WHEN n.accion = 'aprobado'::text THEN 'Aprobación final'::text
                    ELSE 'Aprobado'::text
                END
                ELSE 'Aprobado'::text
            END
            ELSE n.accion
        END AS etiqueta_estado,
        CASE
            WHEN n.perfil = 'entidad_implementadora'::text THEN NULL::text
            WHEN n.perfil = ANY (ARRAY['responsable_mel'::text, 'responsable_administracion'::text]) THEN 'Validación'::text
            WHEN n.perfil = 'direccion_general'::text THEN 'Aprobación final'::text
            WHEN n.perfil = 'coordinador_cadenas_valor'::text AND n.es_final_aprox THEN 'Aprobación final'::text
            ELSE 'Aprobación'::text
        END AS funcion,
    n.actor_nombre,
    n.comentarios,
    n.fecha,
        CASE
            WHEN n.tipo_nodo = 'lo_tiene'::text AND n.fecha IS NOT NULL THEN (now() AT TIME ZONE 'America/Lima'::text)::date - (n.fecha AT TIME ZONE 'America/Lima'::text)::date
            ELSE NULL::integer
        END AS dias
   FROM nodos n
     JOIN cab c ON c.id = n.cabecera_id;

CREATE OR REPLACE VIEW public.v_innovacion_trimestral WITH (security_invoker=on) AS
 SELECT inv.id,
    e.id AS entidad_id,
    e.nombre AS entidad,
    inv.periodo_trimestre,
    t.id AS tipo_innovacion_id,
    t.nombre AS tipo_innovacion,
    t.unidad,
    inv.cantidad,
    inv.estado,
    inv.detalle,
    t.grupo,
    t.letra,
    t.orden,
    t.pide_especificar,
    t.activo AS tipo_activo,
    inv.otro_especificar
   FROM innovacion_trimestral inv
     JOIN entidades e ON e.id = inv.entidad_id
     JOIN innovacion_tipo t ON t.id = inv.tipo_innovacion_id
  WHERE inv.is_demo = false;

CREATE OR REPLACE VIEW public.v_matriz_indicadores WITH (security_invoker=on) AS
 SELECT ir.id AS indicador_id,
    ir.entidad_id,
    ir.nivel,
        CASE ir.nivel
            WHEN 'impacto'::nivel_indicador THEN 1
            WHEN 'final'::nivel_indicador THEN 2
            WHEN 'intermedio'::nivel_indicador THEN 3
            WHEN 'producto'::nivel_indicador THEN 4
            ELSE NULL::integer
        END AS nivel_orden,
    ir.resultado_id,
    ir.producto_id,
    COALESCE(r.codigo, p.codigo) AS nivel_codigo,
    COALESCE(ir.resultado_desc, r.descripcion, p.descripcion) AS nivel_desc,
    ir.codigo_indicador,
    ir.descripcion,
    ir.unidad_medida,
    ir.linea_base,
    ir.meta,
    ir.medio_verificacion,
    ir.supuesto,
    ir.is_demo
   FROM indicador_resultado ir
     LEFT JOIN resultados r ON r.id = ir.resultado_id
     LEFT JOIN productos p ON p.id = ir.producto_id
  ORDER BY ir.entidad_id, (
        CASE ir.nivel
            WHEN 'impacto'::nivel_indicador THEN 1
            WHEN 'final'::nivel_indicador THEN 2
            WHEN 'intermedio'::nivel_indicador THEN 3
            WHEN 'producto'::nivel_indicador THEN 4
            ELSE NULL::integer
        END), (COALESCE(r.codigo, p.codigo)), ir.codigo_indicador;

CREATE OR REPLACE VIEW public.v_meta_trimestral_cumplimiento WITH (security_invoker=on) AS
 WITH comp AS (
         SELECT c.actividad_id,
            c.fuente,
            c.periodo,
            COALESCE(( SELECT sum(ci.importe_usd) AS sum
                   FROM comprobante_imputacion ci
                  WHERE ci.comprobante_id = c.id), c.importe_usd, 0::numeric) AS usd,
            NULLIF(btrim(COALESCE(c.nota_regularizacion, ''::text)), ''::text) IS NOT NULL AS es_regularizacion
           FROM comprobantes c
          WHERE NOT COALESCE(c.is_demo, false) AND COALESCE(c.clase_doc, ''::text) <> 'RESUMEN_MENSUAL'::text AND c.actividad_id IS NOT NULL AND (c.fuente = ANY (ARRAY['SECO'::fuente_tipo, 'CM'::fuente_tipo])) AND c.periodo >= '2026-Q3'::text
        ), cnm AS (
         SELECT v.actividad_id,
            'CNM'::fuente_tipo AS fuente,
            v.periodo,
            COALESCE(v.importe_usd, round(v.importe_soles / NULLIF(d.tipo_cambio, 0::numeric), 2), 0::numeric) AS usd,
            NULLIF(btrim(COALESCE(v.nota_regularizacion, ''::text)), ''::text) IS NOT NULL AS es_regularizacion
           FROM valorizaciones_cnm v
             LEFT JOIN desembolsos d ON d.id = v.desembolso_id
          WHERE v.periodo >= '2026-Q3'::text
        ), ejec AS (
         SELECT x_1.actividad_id,
            x_1.fuente,
            x_1.periodo,
            sum(x_1.usd) FILTER (WHERE NOT x_1.es_regularizacion) AS ejecutado_usd,
            sum(x_1.usd) FILTER (WHERE x_1.es_regularizacion) AS regularizado_usd,
            count(*) FILTER (WHERE NOT x_1.es_regularizacion) AS n_registros,
            count(*) FILTER (WHERE x_1.es_regularizacion) AS n_regularizaciones
           FROM ( SELECT comp.actividad_id,
                    comp.fuente,
                    comp.periodo,
                    comp.usd,
                    comp.es_regularizacion
                   FROM comp
                UNION ALL
                 SELECT cnm.actividad_id,
                    cnm.fuente,
                    cnm.periodo,
                    cnm.usd,
                    cnm.es_regularizacion
                   FROM cnm) x_1
          GROUP BY x_1.actividad_id, x_1.fuente, x_1.periodo
        ), llaves AS (
         SELECT meta_trimestral.actividad_id,
            meta_trimestral.fuente,
            meta_trimestral.periodo
           FROM meta_trimestral
          WHERE meta_trimestral.periodo >= '2026-Q3'::text
        UNION
         SELECT ejec.actividad_id,
            ejec.fuente,
            ejec.periodo
           FROM ejec
        )
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    rr.codigo AS resultado,
    a.producto_id,
    a.id AS actividad_id,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    k.fuente,
    k.periodo,
    COALESCE(m.meta_usd, 0::numeric) AS meta_usd,
    round(COALESCE(x.ejecutado_usd, 0::numeric), 2) AS ejecutado_usd,
    round(COALESCE(x.regularizado_usd, 0::numeric), 2) AS regularizado_usd,
    COALESCE(x.n_registros, 0::bigint) AS n_registros,
    COALESCE(x.n_regularizaciones, 0::bigint) AS n_regularizaciones,
        CASE
            WHEN COALESCE(m.meta_usd, 0::numeric) > 0::numeric THEN round(COALESCE(x.ejecutado_usd, 0::numeric) / m.meta_usd * 100::numeric, 1)
            ELSE NULL::numeric
        END AS pct_cumplimiento,
    COALESCE(m.meta_usd, 0::numeric) = 0::numeric AND COALESCE(x.ejecutado_usd, 0::numeric) > 0::numeric AS sin_meta,
    e.mecanismo::text AS mecanismo
   FROM llaves k
     JOIN actividades a ON a.id = k.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados rr ON rr.id = p.resultado_id
     JOIN entidades e ON e.id = rr.entidad_id
     LEFT JOIN meta_trimestral m ON m.actividad_id = k.actividad_id AND m.fuente = k.fuente AND m.periodo = k.periodo
     LEFT JOIN ejec x ON x.actividad_id = k.actividad_id AND x.fuente = k.fuente AND x.periodo = k.periodo;

CREATE OR REPLACE VIEW public.v_meta_trimestral_recurso_cumplimiento WITH (security_invoker=on) AS
 WITH ent AS (
         SELECT DISTINCT r.entidad_id
           FROM meta_trimestral_recurso x_1
             JOIN actividades a_1 ON a_1.id = x_1.actividad_id
             JOIN productos p_1 ON p_1.id = a_1.producto_id
             JOIN resultados r ON r.id = p_1.resultado_id
        ), comp AS (
         SELECT c.actividad_id,
            c.fuente,
            COALESCE(NULLIF(c.tipo_gasto::text, ''::text), 'sin_tipo'::text) AS tipo_gasto,
            c.periodo,
            COALESCE(( SELECT sum(ci.importe_usd) AS sum
                   FROM comprobante_imputacion ci
                  WHERE ci.comprobante_id = c.id), c.importe_usd, 0::numeric) AS usd,
            NULLIF(btrim(COALESCE(c.nota_regularizacion, ''::text)), ''::text) IS NOT NULL AS es_regularizacion
           FROM comprobantes c
          WHERE NOT COALESCE(c.is_demo, false) AND COALESCE(c.clase_doc, ''::text) <> 'RESUMEN_MENSUAL'::text AND c.actividad_id IS NOT NULL AND (c.fuente = ANY (ARRAY['SECO'::fuente_tipo, 'CM'::fuente_tipo])) AND c.periodo >= '2026-Q3'::text
        ), cnm AS (
         SELECT v.actividad_id,
            'CNM'::fuente_tipo AS fuente,
            COALESCE(NULLIF(v.tipo_gasto, ''::text), 'sin_tipo'::text) AS tipo_gasto,
            v.periodo,
            COALESCE(v.importe_usd, round(v.importe_soles / NULLIF(d.tipo_cambio, 0::numeric), 2), 0::numeric) AS usd,
            NULLIF(btrim(COALESCE(v.nota_regularizacion, ''::text)), ''::text) IS NOT NULL AS es_regularizacion
           FROM valorizaciones_cnm v
             LEFT JOIN desembolsos d ON d.id = v.desembolso_id
          WHERE v.periodo >= '2026-Q3'::text
        ), ejec AS (
         SELECT u.actividad_id,
            u.fuente,
            u.tipo_gasto,
            u.periodo,
            sum(u.usd) FILTER (WHERE NOT u.es_regularizacion) AS ejecutado_usd,
            sum(u.usd) FILTER (WHERE u.es_regularizacion) AS regularizado_usd,
            count(*) FILTER (WHERE NOT u.es_regularizacion) AS n_registros,
            count(*) FILTER (WHERE u.es_regularizacion) AS n_regularizaciones
           FROM ( SELECT comp.actividad_id,
                    comp.fuente,
                    comp.tipo_gasto,
                    comp.periodo,
                    comp.usd,
                    comp.es_regularizacion
                   FROM comp
                UNION ALL
                 SELECT cnm.actividad_id,
                    cnm.fuente,
                    cnm.tipo_gasto,
                    cnm.periodo,
                    cnm.usd,
                    cnm.es_regularizacion
                   FROM cnm) u
          GROUP BY u.actividad_id, u.fuente, u.tipo_gasto, u.periodo
        ), llaves AS (
         SELECT meta_trimestral_recurso.actividad_id,
            meta_trimestral_recurso.fuente,
            meta_trimestral_recurso.tipo_gasto_cat::text AS tipo_gasto,
            meta_trimestral_recurso.periodo
           FROM meta_trimestral_recurso
          WHERE meta_trimestral_recurso.periodo >= '2026-Q3'::text
        UNION
         SELECT ejec.actividad_id,
            ejec.fuente,
            ejec.tipo_gasto,
            ejec.periodo
           FROM ejec
        )
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    rr.codigo AS resultado,
    a.producto_id,
    a.id AS actividad_id,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    k.fuente,
    k.tipo_gasto,
    k.periodo,
    COALESCE(m.meta_usd, 0::numeric) AS meta_usd,
    round(COALESCE(x.ejecutado_usd, 0::numeric), 2) AS ejecutado_usd,
    round(COALESCE(x.regularizado_usd, 0::numeric), 2) AS regularizado_usd,
    COALESCE(x.n_registros, 0::bigint) AS n_registros,
    COALESCE(x.n_regularizaciones, 0::bigint) AS n_regularizaciones,
        CASE
            WHEN COALESCE(m.meta_usd, 0::numeric) > 0::numeric THEN round(COALESCE(x.ejecutado_usd, 0::numeric) / m.meta_usd * 100::numeric, 1)
            ELSE NULL::numeric
        END AS pct_cumplimiento,
    COALESCE(m.meta_usd, 0::numeric) = 0::numeric AND COALESCE(x.ejecutado_usd, 0::numeric) > 0::numeric AS sin_meta
   FROM llaves k
     JOIN actividades a ON a.id = k.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados rr ON rr.id = p.resultado_id
     JOIN entidades e ON e.id = rr.entidad_id
     JOIN ent ON ent.entidad_id = e.id
     LEFT JOIN meta_trimestral_recurso m ON m.actividad_id = k.actividad_id AND m.fuente = k.fuente AND m.tipo_gasto_cat::text = k.tipo_gasto AND m.periodo = k.periodo
     LEFT JOIN ejec x ON x.actividad_id = k.actividad_id AND x.fuente = k.fuente AND x.tipo_gasto = k.tipo_gasto AND x.periodo = k.periodo;

CREATE OR REPLACE VIEW public.v_metas_actividad WITH (security_invoker=on) AS
 SELECT a.id AS actividad_id,
    1::smallint AS n_meta,
    a.unidad_medida,
    a.meta_total AS meta,
    a.medio_verificacion
   FROM actividades a
  WHERE COALESCE(a.meta_total, 0::numeric) > 0::numeric
UNION ALL
 SELECT m.actividad_id,
    m.n_meta,
    m.unidad_medida,
    m.meta,
    m.medio_verificacion
   FROM actividad_meta_adicional m;

CREATE OR REPLACE VIEW public.v_planificacion_carga_fecha WITH (security_invoker=on) AS
 WITH en_reasig AS (
         SELECT DISTINCT reasignacion_movimiento.recurso_ppto_id AS recurso_id
           FROM reasignacion_movimiento
          WHERE reasignacion_movimiento.recurso_ppto_id IS NOT NULL
        )
 SELECT r.entidad_id,
    max(rp.created_at) FILTER (WHERE NOT (COALESCE(rp.total_ppto_usd, 0::numeric) = 0::numeric AND (rp.id IN ( SELECT en_reasig.recurso_id
           FROM en_reasig)))) AS fecha_carga,
    count(rp.id) AS n_recursos,
    round(sum(rp.total_ppto_usd), 2) AS planificado_usd
   FROM recursos_ppto rp
     JOIN actividades a ON a.id = rp.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id
  GROUP BY r.entidad_id;

CREATE OR REPLACE VIEW public.v_reasignacion_clasificada WITH (security_invoker=on) AS
 WITH mov AS (
         SELECT m.reasignacion_id,
            m.recurso_ppto_id,
            m.monto_usd,
            a.id AS actividad_id,
            a.producto_id,
            p.resultado_id
           FROM reasignacion_movimiento m
             JOIN recursos_ppto rp ON rp.id = m.recurso_ppto_id
             JOIN actividades a ON a.id = rp.actividad_id
             JOIN productos p ON p.id = a.producto_id
        ), nivel AS (
         SELECT mov.reasignacion_id,
                CASE
                    WHEN count(DISTINCT mov.resultado_id) > 1 THEN 'entre_resultados'::nivel_reasignacion
                    WHEN count(DISTINCT mov.producto_id) > 1 THEN 'entre_productos'::nivel_reasignacion
                    ELSE 'recomposicion_interna'::nivel_reasignacion
                END AS nivel,
            COALESCE(sum(mov.monto_usd) FILTER (WHERE mov.monto_usd > 0::numeric), 0::numeric) AS monto_movido_usd
           FROM mov
          GROUP BY mov.reasignacion_id
        ), net_res AS (
         SELECT mov.reasignacion_id,
            mov.resultado_id,
            sum(mov.monto_usd) AS net
           FROM mov
          GROUP BY mov.reasignacion_id, mov.resultado_id
        ), net_prod AS (
         SELECT mov.reasignacion_id,
            mov.producto_id,
            sum(mov.monto_usd) AS net
           FROM mov
          GROUP BY mov.reasignacion_id, mov.producto_id
        ), net_line AS (
         SELECT reasignacion_movimiento.reasignacion_id,
            reasignacion_movimiento.recurso_ppto_id,
            sum(reasignacion_movimiento.monto_usd) AS net
           FROM reasignacion_movimiento
          GROUP BY reasignacion_movimiento.reasignacion_id, reasignacion_movimiento.recurso_ppto_id
        ), bud_res AS (
         SELECT p.resultado_id,
            rp.fuente,
            sum(ej.ppto_actualizado_usd) AS budget
           FROM recursos_ppto rp
             JOIN actividades a ON a.id = rp.actividad_id
             JOIN productos p ON p.id = a.producto_id
             JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
          WHERE (p.resultado_id IN ( SELECT DISTINCT mov.resultado_id
                   FROM mov))
          GROUP BY p.resultado_id, rp.fuente
        ), bud_prod AS (
         SELECT a.producto_id,
            rp.fuente,
            sum(ej.ppto_actualizado_usd) AS budget
           FROM recursos_ppto rp
             JOIN actividades a ON a.id = rp.actividad_id
             JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
          WHERE (a.producto_id IN ( SELECT DISTINCT mov.producto_id
                   FROM mov))
          GROUP BY a.producto_id, rp.fuente
        ), bud_line AS (
         SELECT rp.id AS recurso_ppto_id,
            rp.fuente,
            ej.ppto_actualizado_usd AS budget
           FROM recursos_ppto rp
             JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
          WHERE (rp.id IN ( SELECT DISTINCT rm.recurso_ppto_id
                   FROM reasignacion_movimiento rm))
        ), pct_res AS (
         SELECT DISTINCT ON (nr.reasignacion_id) nr.reasignacion_id,
            (- nr.net) / NULLIF(br.budget, 0::numeric) AS pct_frac,
            br.budget AS denominador
           FROM net_res nr
             JOIN reasignaciones r_1 ON r_1.id = nr.reasignacion_id
             JOIN bud_res br ON br.resultado_id = nr.resultado_id AND br.fuente = r_1.fuente
          WHERE nr.net < 0::numeric
          ORDER BY nr.reasignacion_id, ((- nr.net) / NULLIF(br.budget, 0::numeric)) DESC NULLS LAST
        ), pct_prod AS (
         SELECT DISTINCT ON (np.reasignacion_id) np.reasignacion_id,
            (- np.net) / NULLIF(bp.budget, 0::numeric) AS pct_frac,
            bp.budget AS denominador
           FROM net_prod np
             JOIN reasignaciones r_1 ON r_1.id = np.reasignacion_id
             JOIN bud_prod bp ON bp.producto_id = np.producto_id AND bp.fuente = r_1.fuente
          WHERE np.net < 0::numeric
          ORDER BY np.reasignacion_id, ((- np.net) / NULLIF(bp.budget, 0::numeric)) DESC NULLS LAST
        ), pct_line AS (
         SELECT DISTINCT ON (nl.reasignacion_id) nl.reasignacion_id,
            (- nl.net) / NULLIF(bl.budget, 0::numeric) AS pct_frac,
            bl.budget AS denominador
           FROM net_line nl
             JOIN bud_line bl ON bl.recurso_ppto_id = nl.recurso_ppto_id
          WHERE nl.net < 0::numeric
          ORDER BY nl.reasignacion_id, ((- nl.net) / NULLIF(bl.budget, 0::numeric)) DESC NULLS LAST
        ), pick AS (
         SELECT n.reasignacion_id,
            n.nivel,
            n.monto_movido_usd,
                CASE n.nivel
                    WHEN 'entre_resultados'::nivel_reasignacion THEN pr.pct_frac
                    WHEN 'entre_productos'::nivel_reasignacion THEN pp.pct_frac
                    ELSE pl.pct_frac
                END AS pct_frac,
                CASE n.nivel
                    WHEN 'entre_resultados'::nivel_reasignacion THEN pr.denominador
                    WHEN 'entre_productos'::nivel_reasignacion THEN pp.denominador
                    ELSE pl.denominador
                END AS denominador
           FROM nivel n
             LEFT JOIN pct_res pr ON pr.reasignacion_id = n.reasignacion_id
             LEFT JOIN pct_prod pp ON pp.reasignacion_id = n.reasignacion_id
             LEFT JOIN pct_line pl ON pl.reasignacion_id = n.reasignacion_id
        )
 SELECT r.id AS reasignacion_id,
    r.entidad_id,
    r.mecanismo,
    r.fuente,
    r.anio,
    r.estado,
    pk.nivel,
    pk.monto_movido_usd,
    round(pk.pct_frac * 100::numeric, 3) AS pct,
    pk.denominador AS denominador_monto_usd,
    'origen'::text AS denominador_base,
        CASE
            WHEN r.fuente::text = 'CNM'::text THEN 'monitoreo'::procedimiento_reasignacion
            ELSE rg.procedimiento
        END AS procedimiento,
    rg.aprobable_en_plataforma,
    rg.modo_remision,
    rg.tope_anual_solicitudes,
    rg.requiere_justificacion,
    rg.requiere_matriz
   FROM reasignaciones r
     JOIN pick pk ON pk.reasignacion_id = r.id
     LEFT JOIN reglas_reasignacion rg ON rg.mecanismo = r.mecanismo AND rg.nivel = pk.nivel AND (pk.pct_frac * 100::numeric) >= rg.umbral_min_pct AND ((pk.pct_frac * 100::numeric) < rg.umbral_max_pct OR rg.umbral_max_pct IS NULL);

CREATE OR REPLACE VIEW public.v_reasignacion_historial WITH (security_invoker=on) AS
 SELECT r.id AS reasignacion_id,
    r.entidad_id,
    ent.nombre AS entidad_nombre,
    r.mecanismo,
    r.fuente,
    r.anio,
    r.num_solicitud,
    r.titulo,
    r.justificacion,
    r.estado,
    r.nivel_final,
    r.pct_final,
    r.procedimiento_final,
    r.monto_movido_usd,
    r.denominador_monto_usd,
    r.solicitante_nombre,
    r.aprobador_nombre,
    r.fecha_envio,
    r.fecha_decision,
    r.comentarios_decision,
    (EXISTS ( SELECT 1
           FROM reasignacion_snapshot s
          WHERE s.reasignacion_id = r.id)) AS tiene_foto,
    ( SELECT jsonb_agg(jsonb_build_object('recurso_ppto_id', mov.recurso_ppto_id, 'actividad_codigo', a.codigo, 'actividad_descripcion', a.descripcion, 'resultado_codigo', res.codigo, 'monto_usd', mov.monto_usd, 'sentido',
                CASE
                    WHEN mov.monto_usd < 0::numeric THEN 'sale'::text
                    ELSE 'entra'::text
                END, 'justificacion', mov.justificacion) ORDER BY mov.monto_usd) AS jsonb_agg
           FROM reasignacion_movimiento mov
             JOIN recursos_ppto rp ON rp.id = mov.recurso_ppto_id
             JOIN actividades a ON a.id = rp.actividad_id
             JOIN productos p ON p.id = a.producto_id
             JOIN resultados res ON res.id = p.resultado_id
          WHERE mov.reasignacion_id = r.id) AS movimientos
   FROM reasignaciones r
     JOIN entidades ent ON ent.id = r.entidad_id
  ORDER BY r.entidad_id, r.fecha_decision, r.num_solicitud;

CREATE OR REPLACE VIEW public.v_reporte_paso_pendiente WITH (security_invoker=on) AS
 SELECT p.id AS paso_id,
    c.id AS cabecera_id,
    c.tipo_reporte,
    c.periodo,
    p.orden,
    p.perfil_requerido,
    p.es_paso_final,
    c.entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    c.estado,
    c.enviado_at,
    c.autor_nombre
   FROM reporte_paso p
     JOIN reporte_cabecera c ON c.id = p.cabecera_id
     JOIN entidades e ON e.id = c.entidad_id
  WHERE (c.estado = ANY (ARRAY['enviado'::estado_reporte_avance, 'en_revision'::estado_reporte_avance])) AND p.estado = 'pendiente'::estado_paso_noobjecion AND p.orden = (( SELECT min(p2.orden) AS min
           FROM reporte_paso p2
          WHERE p2.cabecera_id = p.cabecera_id AND p2.estado = 'pendiente'::estado_paso_noobjecion));

CREATE OR REPLACE VIEW public.v_reporte_traza WITH (security_invoker=on) AS
 SELECT ev.id,
    ev.cabecera_id,
    c.entidad_id,
    e.nombre AS entidad,
    c.tipo_reporte,
    c.periodo,
    ev.orden_paso,
    ev.perfil,
    ev.accion,
    ev.seccion,
    ev.actor_id,
    ev.actor_nombre,
    ev.comentarios,
    ev.created_at
   FROM reporte_evento ev
     JOIN reporte_cabecera c ON c.id = ev.cabecera_id
     JOIN entidades e ON e.id = c.entidad_id;

CREATE OR REPLACE VIEW public.v_reporte_trimestral WITH (security_invoker=on) AS
 SELECT rp.fuente,
    e.id AS entidad_id,
    e.nombre AS entidad,
    r.codigo AS resultado,
    r.descripcion AS resultado_desc,
    p.codigo AS producto,
    p.descripcion AS producto_desc,
    a.codigo AS actividad,
    a.descripcion AS actividad_desc,
    rp.nombre_socio,
    rp.tipo_gasto_cat,
    pt.periodo,
    round(sum(pt.ppto_usd), 2) AS meta_usd,
    round(sum(COALESCE(et.ejec_periodo, 0::numeric)), 2) AS ejec_usd,
    round(sum(pt.ppto_usd) - sum(COALESCE(et.ejec_periodo, 0::numeric)), 2) AS saldo_usd,
    round(
        CASE
            WHEN sum(pt.ppto_usd) > 0::numeric THEN sum(COALESCE(et.ejec_periodo, 0::numeric)) / sum(pt.ppto_usd) * 100::numeric
            ELSE NULL::numeric
        END, 2) AS pct_ejecucion,
        CASE
            WHEN COALESCE(sum(pt.ppto_usd), 0::numeric) = 0::numeric THEN 'sin_meta'::text
            WHEN (ROW(split_part(pt.periodo, '-'::text, 1)::integer, "right"(pt.periodo, 1)::integer) > ROW(EXTRACT(year FROM now())::integer, EXTRACT(quarter FROM now())::integer)) THEN 'futuro'::text
            WHEN (sum(COALESCE(et.ejec_periodo, 0::numeric)) / sum(pt.ppto_usd)) > 0.65 THEN 'verde'::text
            WHEN (sum(COALESCE(et.ejec_periodo, 0::numeric)) / sum(pt.ppto_usd)) >= 0.45 THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo
   FROM ppto_trimestral pt
     JOIN recursos_ppto rp ON rp.id = pt.recurso_ppto_id
     JOIN actividades a ON a.id = rp.actividad_id
     JOIN productos p ON p.id = a.producto_id
     JOIN resultados r ON r.id = p.resultado_id
     JOIN entidades e ON e.id = r.entidad_id
     LEFT JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
     LEFT JOIN ejec_trimestral et ON et.ejecucion_id = ej.id AND et.fuente = rp.fuente AND et.periodo = pt.periodo
  GROUP BY rp.fuente, e.id, e.nombre, r.codigo, r.descripcion, p.codigo, p.descripcion, a.codigo, a.descripcion, rp.nombre_socio, rp.tipo_gasto_cat, pt.periodo
  ORDER BY rp.fuente, e.nombre, r.codigo, p.codigo, a.codigo, rp.nombre_socio, rp.tipo_gasto_cat, pt.periodo;

CREATE OR REPLACE VIEW public.v_repositorio_entregables WITH (security_invoker=on) AS
 SELECT c.entidad_id,
    e.nombre AS entidad,
    c.mecanismo,
    c.id AS contrato_id,
    c.num_contrato,
    cp.id AS contrato_producto_id,
    cp.num_producto,
    cp.nombre AS producto,
    cp.url_entregable,
    cp.url_entregable IS NOT NULL AS remitido,
    cp.is_demo
   FROM contrato_producto cp
     JOIN contrato c ON c.id = cp.contrato_id
     JOIN entidades e ON e.id = c.entidad_id
  ORDER BY e.nombre, c.num_contrato, cp.num_producto;

CREATE OR REPLACE VIEW public.v_resumen_validacion WITH (security_invoker=on) AS
 SELECT e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    r.codigo AS resultado,
    rp.fuente,
    count(DISTINCT rp.id) AS num_recursos,
    round(sum(rp.total_ppto_usd), 2) AS total_ppto_usd,
    round(sum(ej.avance_acumulado_usd), 2) AS ejec_acum_usd,
    round(
        CASE
            WHEN sum(rp.total_ppto_usd) > 0::numeric THEN sum(ej.avance_acumulado_usd) / sum(rp.total_ppto_usd) * 100::numeric
            ELSE 0::numeric
        END, 2) AS pct_ejecucion,
        CASE
            WHEN sum(rp.total_ppto_usd) IS NULL THEN 'sin_dato'::text
            WHEN (sum(ej.avance_acumulado_usd) / NULLIF(sum(rp.total_ppto_usd), 0::numeric)) > 0.65 THEN 'verde'::text
            WHEN (sum(ej.avance_acumulado_usd) / NULLIF(sum(rp.total_ppto_usd), 0::numeric)) >= 0.45 THEN 'amarillo'::text
            ELSE 'rojo'::text
        END AS semaforo
   FROM entidades e
     JOIN resultados r ON r.entidad_id = e.id
     JOIN productos p ON p.resultado_id = r.id
     JOIN actividades a ON a.producto_id = p.id
     JOIN recursos_ppto rp ON rp.actividad_id = a.id
     LEFT JOIN ejecucion ej ON ej.recurso_ppto_id = rp.id AND ej.fuente = rp.fuente
  GROUP BY e.id, e.nombre, e.mecanismo, r.codigo, rp.fuente;

CREATE OR REPLACE VIEW public.v_saldo_remesa WITH (security_invoker=on) AS
 SELECT d.id AS desembolso_id,
    d.entidad_id,
    d.num_remesa,
    d.fecha,
    d.requisito,
    d.is_demo,
    d.tipo_cambio AS tc_remesa,
    d.monto_soles,
    d.monto_usd,
    count(ci.id) AS n_comprobantes,
    round(COALESCE(sum(ci.importe_soles_aplicado), 0::numeric), 2) AS soles_liquidado,
    round(COALESCE(sum(ci.importe_usd), 0::numeric), 2) AS usd_liquidado,
    round(COALESCE(sum(c.igv_soles), 0::numeric), 2) AS igv_soles_informativo,
    round(COALESCE(sum(c.igv_soles), 0::numeric) / d.tipo_cambio, 2) AS igv_usd_informativo,
    round(COALESCE(sum(ci.importe_soles_aplicado + c.igv_soles), 0::numeric), 2) AS total_pagado_soles,
    round(COALESCE(sum(ci.diferencial_cambiario_usd), 0::numeric), 2) AS diferencial_usd,
    round(d.monto_usd - COALESCE(sum(ci.importe_usd), 0::numeric), 2) AS saldo_usd,
    round((d.monto_usd - COALESCE(sum(ci.importe_usd), 0::numeric)) * d.tipo_cambio, 2) AS saldo_soles_equiv
   FROM desembolsos d
     LEFT JOIN comprobante_imputacion ci ON ci.desembolso_id = d.id
     LEFT JOIN comprobantes c ON c.id = ci.comprobante_id
  GROUP BY d.id, d.entidad_id, d.num_remesa, d.fecha, d.requisito, d.is_demo, d.tipo_cambio, d.monto_soles, d.monto_usd;

CREATE OR REPLACE VIEW public.v_seco_contenido WITH (security_invoker=off) AS
 SELECT periodo,
    seccion,
    publicado AS contenido,
    publicado_at,
    clave
   FROM contenido_seco
  WHERE publicado IS NOT NULL;

CREATE OR REPLACE VIEW public.v_seco_parametros WITH (security_invoker=off) AS
 SELECT clave,
    valor
   FROM parametros_seco;

CREATE OR REPLACE VIEW public.v_seco_widgets WITH (security_invoker=off) AS
 SELECT periodo,
    widget,
    visible
   FROM visibilidad_widgets_seco;

CREATE OR REPLACE VIEW public.v_tc_ultima_remesa WITH (security_invoker=on) AS
 SELECT DISTINCT ON (entidad_id) entidad_id,
    tipo_cambio AS tc_ultima_remesa,
    fecha AS fecha_remesa,
    num_remesa
   FROM desembolsos
  WHERE tipo_cambio IS NOT NULL
  ORDER BY entidad_id, fecha DESC, created_at DESC;

CREATE OR REPLACE VIEW public.v_tdr_paso_pendiente WITH (security_invoker=on) AS
 SELECT p.id AS paso_id,
    t.id AS cabecera_id,
    'tdr'::text AS tipo_reporte,
    'TDR '::text || t.numero AS periodo,
    p.orden,
    p.perfil_requerido,
    p.es_paso_final,
    t.entidad_id,
    e.nombre AS entidad,
    e.mecanismo,
    t.estado::text AS estado,
    t.enviado_at,
    t.autor_nombre,
    t.id AS tdr_id,
    t.numero,
    t.monto_total_soles,
    t.es_estrategica,
    fn_tdr_tramo(t.monto_total_soles, t.es_estrategica) AS tramo,
    t.url_documento
   FROM tdr_paso p
     JOIN tdr t ON t.id = p.tdr_id
     JOIN entidades e ON e.id = t.entidad_id
  WHERE t.estado = 'en_aprobacion'::estado_tdr AND t.is_demo = false AND p.estado = 'pendiente'::estado_paso_tdr AND p.orden = (( SELECT min(p2.orden) AS min
           FROM tdr_paso p2
          WHERE p2.tdr_id = p.tdr_id AND p2.estado = 'pendiente'::estado_paso_tdr));

CREATE OR REPLACE VIEW public.v_trimestral_insumo_producto WITH (security_invoker=on) AS
 WITH mens AS (
         SELECT a.producto_id,
            ao.actividad_id,
            ao.periodo AS mes,
            (substr(ao.periodo, 1, 4) || '-Q'::text) || ((substr(ao.periodo, 6, 2)::integer - 1) / 3 + 1) AS periodo_trimestre
           FROM avance_operativo ao
             JOIN actividades a ON a.id = ao.actividad_id
             JOIN productos p_1 ON p_1.id = a.producto_id
             JOIN resultados r_1 ON r_1.id = p_1.resultado_id
             JOIN reporte_cabecera rc ON rc.entidad_id = r_1.entidad_id AND rc.tipo_reporte = 'mensual'::tipo_reporte_noobjecion AND rc.periodo = ao.periodo AND (rc.estado = ANY (ARRAY['enviado'::estado_reporte_avance, 'en_revision'::estado_reporte_avance, 'aprobado'::estado_reporte_avance]))
          WHERE ao.periodo ~ '^\d{4}-\d{2}$'::text AND (ao.ejecutado IS NOT NULL OR COALESCE(TRIM(BOTH FROM ao.descripcion_avance), ''::text) <> ''::text)
        ), por_prod AS (
         SELECT mens.producto_id,
            mens.periodo_trimestre,
            count(DISTINCT mens.actividad_id) AS n_actividades,
            count(DISTINCT mens.mes) AS n_meses
           FROM mens
          GROUP BY mens.producto_id, mens.periodo_trimestre
        ), con_texto AS (
         SELECT avance_trimestral_producto.producto_id,
            avance_trimestral_producto.periodo AS periodo_trimestre
           FROM avance_trimestral_producto
          WHERE ((((COALESCE(TRIM(BOTH FROM avance_trimestral_producto.logros), ''::text) || COALESCE(TRIM(BOTH FROM avance_trimestral_producto.oportunidades), ''::text)) || COALESCE(TRIM(BOTH FROM avance_trimestral_producto.dificultades), ''::text)) || COALESCE(TRIM(BOTH FROM avance_trimestral_producto.medidas_correctivas), ''::text)) || COALESCE(TRIM(BOTH FROM avance_trimestral_producto.prox_trimestre), ''::text)) <> ''::text
        ), rango AS (
         SELECT a.producto_id,
            COALESCE(to_char(a.fecha_inicio::timestamp with time zone, 'YYYY-MM'::text), cr.ini) AS a_ini,
            COALESCE(to_char(a.fecha_fin::timestamp with time zone, 'YYYY-MM'::text), cr.fin) AS a_fin
           FROM actividades a
             LEFT JOIN LATERAL ( SELECT min(c.periodo) AS ini,
                    max(c.periodo) AS fin
                   FROM cronograma c
                  WHERE c.actividad_id = a.id AND c.periodo ~ '^\d{4}-\d{2}$'::text) cr ON true
             JOIN productos pa ON pa.id = a.producto_id
             JOIN resultados ra ON ra.id = pa.resultado_id
          WHERE a.requiere_reporte_tecnico AND (ra.codigo <> ALL (ARRAY['R0'::text, 'R00'::text])) AND a.codigo !~* '^(GA|A0)'::text
        ), programados AS (
         SELECT DISTINCT r_1.producto_id,
            (to_char(m.m, 'YYYY'::text) || '-Q'::text) || ((EXTRACT(month FROM m.m)::integer - 1) / 3 + 1) AS periodo_trimestre
           FROM rango r_1
             CROSS JOIN LATERAL generate_series(to_date(r_1.a_ini, 'YYYY-MM'::text)::timestamp without time zone, to_date(r_1.a_fin, 'YYYY-MM'::text)::timestamp without time zone, '1 mon'::interval) m(m)
          WHERE r_1.a_ini IS NOT NULL AND r_1.a_fin IS NOT NULL AND r_1.a_ini <= r_1.a_fin
        ), prog AS (
         SELECT programados.producto_id,
            programados.periodo_trimestre
           FROM programados
          WHERE programados.periodo_trimestre >= '2026-Q4'::text
        ), llaves AS (
         SELECT por_prod.producto_id,
            por_prod.periodo_trimestre
           FROM por_prod
        UNION
         SELECT con_texto.producto_id,
            con_texto.periodo_trimestre
           FROM con_texto
        UNION
         SELECT prog.producto_id,
            prog.periodo_trimestre
           FROM prog
        )
 SELECT r.entidad_id,
    p.resultado_id,
    p.id AS producto_id,
    p.codigo AS producto,
    k.periodo_trimestre,
        CASE
            WHEN pp.producto_id IS NOT NULL THEN 'mensual'::text
            WHEN pg.producto_id IS NOT NULL THEN 'programado'::text
            ELSE 'ficha_manual'::text
        END AS origen,
    COALESCE(pp.n_actividades, 0::bigint) AS n_actividades,
    COALESCE(pp.n_meses, 0::bigint) AS n_meses
   FROM llaves k
     JOIN productos p ON p.id = k.producto_id
     JOIN resultados r ON r.id = p.resultado_id
     LEFT JOIN por_prod pp ON pp.producto_id = k.producto_id AND pp.periodo_trimestre = k.periodo_trimestre
     LEFT JOIN prog pg ON pg.producto_id = k.producto_id AND pg.periodo_trimestre = k.periodo_trimestre;

CREATE OR REPLACE VIEW public.v_uso_evento WITH (security_invoker=on) AS
 SELECT t.id AS evento_id,
    (t.created_at AT TIME ZONE 'America/Lima'::text) AS fecha_hora,
    (t.created_at AT TIME ZONE 'America/Lima'::text)::date AS fecha,
    u.id AS usuario_id,
    u.nombre AS usuario,
    u.email,
    u.perfil::text AS perfil,
    e.id AS entidad_id,
    e.nombre AS entidad,
    e.mecanismo::text AS mecanismo,
    t.tabla,
    t.accion,
        CASE
            WHEN t.tabla = ANY (ARRAY['avance_operativo'::text, 'avance_cabecera'::text, 'avance_evidencia'::text, 'producto_conocimiento'::text]) THEN 'Mensual'::text
            WHEN t.tabla = ANY (ARRAY['avance_trimestral_producto'::text, 'cobertura_trimestral'::text, 'innovacion_trimestral'::text, 'avance_indicador'::text, 'avance_cobertura'::text, 'informe_anual'::text]) THEN 'Trimestral técnico'::text
            WHEN t.tabla = ANY (ARRAY['comprobantes'::text, 'comprobante_imputacion'::text, 'valorizaciones_cnm'::text]) THEN 'Financiero'::text
            WHEN t.tabla = ANY (ARRAY['contrato'::text, 'contrato_producto'::text, 'tdr'::text, 'tdr_producto'::text]) THEN 'Contratos'::text
            WHEN t.tabla = ANY (ARRAY['reasignaciones'::text, 'reasignacion_movimiento'::text]) THEN 'Reasignaciones'::text
            WHEN t.tabla = ANY (ARRAY['desembolsos'::text, 'auxiliar_bancos'::text, 'auxiliar_bancos_apertura'::text, 'conciliacion_bancaria'::text, 'conciliacion_partida'::text]) THEN 'Remesas y bancos'::text
            WHEN t.accion = 'INGRESO'::text OR t.tabla = 'alertas'::text THEN 'Ingreso'::text
            ELSE 'Otros'::text
        END AS bloque
   FROM trazabilidad_actividad t
     JOIN usuarios u ON u.id = t.usuario_id
     LEFT JOIN entidades e ON e.id = u.entidad_id
  WHERE (t.accion = ANY (ARRAY['INSERT'::text, 'UPDATE'::text, 'UPSERT'::text, 'DELETE'::text, 'INGRESO'::text])) AND COALESCE(t.detalles ->> 'success'::text, 'true'::text) <> 'false'::text AND (u.email ~~* '%@secompetitivo.app'::text OR u.entidad_id IS NOT NULL) AND (e.id IS NULL OR e.nombre !~~* 'FICTICIA%'::text) AND COALESCE(t.detalles::text, ''::text) !~~* '%"is_demo": true%'::text AND NOT (EXISTS ( SELECT 1
           FROM jsonb_path_query(COALESCE(t.detalles, '{}'::jsonb), 'strict $.**'::jsonpath) v(val)
          WHERE jsonb_typeof(v.val) = 'string'::text AND length(v.val #>> '{}'::text[]) <= 80 AND (v.val #>> '{}'::text[]) ~* '(^|[^[:alpha:]])prueba|luis\s+va+rgas'::text)) AND NOT (EXISTS ( SELECT 1
           FROM impersonation_log il
          WHERE il.target_user_id = t.usuario_id AND t.created_at >= il.started_at AND t.created_at <= COALESCE(il.ended_at, il.started_at + '08:00:00'::interval)));
