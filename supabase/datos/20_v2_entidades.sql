-- demo-monitoreo · 20 · Versión 2: dos entidades ficticias más, con ids fijos.
-- Solo para el proyecto Supabase 'demo-monitoreo' (waybiccwmrrbdvudhlug). Datos ficticios.
--   C · Agencia Regional de Desarrollo Exportador (demo) · Mec A · Piura · va ATRASADA
--   D · Asociación de Caficultores Selva Alta (demo)     · Mec B · San Martín · va ADELANTADA
-- Misma forma que fn_crear_entidades_ficticias (R0 + R1/R2, 4 productos, 8 actividades, indicadores),
-- con montos y avances distintos para que las comparaciones entre entidades tengan contraste.
-- Re-ejecutable: si la entidad ya existe, no hace nada con ella.
DO $$
DECLARE
  v_spec record; v_ent uuid; v_mec mecanismo_tipo;
  v_rid uuid; v_pid uuid; v_aid uuid; v_r0 uuid; v_p0 uuid; v_a0 uuid; v_rec uuid; v_cat_id uuid;
  v_act uuid[]; v_prod uuid[]; v_res uuid[];
  r int; p int; a int; v_line jsonb; v_vig numeric; v_av numeric; v_cat text; v_catadm text;
  v_actdef jsonb := '[
    {"desc":"Fortalecer capacidades de actores de la cadena","um":"participantes","meta":120,"mv":"Lista de asistencia y registro de participantes"},
    {"desc":"Asistencia técnica a unidades productivas","um":"participantes","meta":80,"mv":"Fichas de asistencia técnica firmadas"},
    {"desc":"Elaborar propuesta de norma o lineamiento","um":"norma","meta":1,"mv":"Norma o lineamiento publicado"},
    {"desc":"Implementar proceso de mejora de gestión","um":"proceso","meta":2,"mv":"Acta e informe del proceso implementado"},
    {"desc":"Producir estudios y documentos técnicos","um":"documento","meta":3,"mv":"Documento técnico entregado y aprobado"},
    {"desc":"Realizar eventos de difusión y articulación","um":"evento","meta":4,"mv":"Informe del evento y registro fotográfico"},
    {"desc":"Formar y acompañar a beneficiarios","um":"participantes","meta":150,"mv":"Padrón de beneficiarios y lista de asistencia"},
    {"desc":"Validar modelo o herramienta de gestión","um":"documento","meta":1,"mv":"Documento de validación suscrito"}]'::jsonb;
BEGIN
  FOR v_spec IN SELECT * FROM (VALUES
    ('cccccccc-2026-4c00-8000-00000000000c'::uuid, 'A', 'Agencia Regional de Desarrollo Exportador (demo)',
     'Promoción de exportaciones regionales', NULL::text, 'PIU', 1, 420000::numeric, 40000::numeric,
     DATE '2025-06-01', DATE '2027-12-31',
     ARRAY['Empresas exportadoras regionales mejoran su gestión comercial','Instrumentos públicos de promoción exportadora mejorados'],
     ARRAY['Gremio Exportador del Norte (demo)','Cámara de Comercio Costa Norte (demo)'],
     -- líneas SECO de marco lógico: act, recurso, vigente, % avance (atrasada)
     '[{"act":1,"cat":"honorarios","vig":10000,"pct":15},{"act":2,"cat":"servicios_terceros","vig":9000,"pct":10},
       {"act":3,"cat":"viajes_viaticos","vig":5000,"pct":0},{"act":4,"cat":"materiales","vig":6000,"pct":25},
       {"act":5,"cat":"honorarios","vig":14000,"pct":12},{"act":6,"cat":"servicios_terceros","vig":8000,"pct":0},
       {"act":7,"cat":"viajes_viaticos","vig":4000,"pct":30},{"act":8,"cat":"materiales","vig":6000,"pct":20}]'::jsonb,
     18::numeric),
    ('dddddddd-2026-4d00-8000-00000000000d'::uuid, 'B', 'Asociación de Caficultores Selva Alta (demo)',
     'Café especial', 'San Martín', 'SMA', NULL, 600000::numeric, 120000::numeric,
     DATE '2025-02-01', DATE '2027-07-31',
     ARRAY['Productores de café mejoran productividad y calidad de taza','Organizaciones cafetaleras acceden a mercados diferenciados'],
     ARRAY['Cooperativa de Servicios Selva Alta (demo)','Municipalidad Provincial Alto Huallaga (demo)'],
     '[{"act":1,"cat":"remuneracion_equipo","vig":26000,"pct":72},{"act":2,"cat":"servicios_consultoria","vig":20000,"pct":60},
       {"act":3,"cat":"servicios_terceros","vig":13000,"pct":85},{"act":4,"cat":"gastos_gestion","vig":8000,"pct":75},
       {"act":5,"cat":"bienes_consumo","vig":10000,"pct":90},{"act":6,"cat":"equipos","vig":16000,"pct":65},
       {"act":7,"cat":"servicios_terceros","vig":12000,"pct":80},{"act":8,"cat":"gastos_gestion","vig":9000,"pct":55}]'::jsonb,
     70::numeric)
  ) AS t(id, mec, nombre, cadena, region, reg_cod, area, ppto, contra, f_ini, f_fin, res_desc, socios, lineas, pct_a0)
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM entidades WHERE id = v_spec.id);
    v_mec := v_spec.mec::mecanismo_tipo; v_ent := v_spec.id;

    INSERT INTO entidades (id, nombre, nombre_informe, mecanismo, estado, is_demo, disena_indicadores_producto,
                           cadena_valor, region, area_estrategica_id, ppto_total_seco, contrapartida_comprometida,
                           fecha_inicio_convenio, fecha_fin_convenio)
    VALUES (v_ent, v_spec.nombre, v_spec.nombre, v_mec, 'activo', false, false,
            v_spec.cadena, v_spec.region, v_spec.area, v_spec.ppto, v_spec.contra, v_spec.f_ini, v_spec.f_fin);
    INSERT INTO entidad_region (entidad_id, region_id) SELECT v_ent, id FROM region WHERE codigo = v_spec.reg_cod;
    INSERT INTO socios (entidad_id, nombre, es_entidad, orden, activo)
    VALUES (v_ent, v_spec.socios[1], false, 1, true), (v_ent, v_spec.socios[2], false, 2, true);

    -- marco lógico
    v_res := ARRAY[]::uuid[]; v_prod := ARRAY[]::uuid[]; v_act := ARRAY[]::uuid[];
    FOR r IN 1..2 LOOP
      INSERT INTO resultados (entidad_id, codigo, descripcion, is_demo, es_marco_logico)
      VALUES (v_ent, 'R'||r, v_spec.res_desc[r], false, true) RETURNING id INTO v_rid;
      v_res := array_append(v_res, v_rid);
      FOR p IN 1..2 LOOP
        INSERT INTO productos (resultado_id, codigo, descripcion, is_demo)
        VALUES (v_rid, 'P'||r||p, 'Producto '||r||'.'||p, false) RETURNING id INTO v_pid;
        v_prod := array_append(v_prod, v_pid);
        FOR a IN 1..2 LOOP
          INSERT INTO actividades (producto_id, codigo, descripcion, medio_verificacion, unidad_medida, meta_total,
                                   fecha_inicio, fecha_fin, is_demo, requiere_reporte_tecnico)
          SELECT v_pid, 'A'||r||p||a, d->>'desc', d->>'mv', d->>'um', (d->>'meta')::numeric,
                 DATE '2026-01-01', DATE '2026-12-31', false, true
          FROM (SELECT v_actdef -> coalesce(array_length(v_act,1),0) AS d) x
          RETURNING id INTO v_aid;
          v_act := array_append(v_act, v_aid);
        END LOOP;
      END LOOP;
    END LOOP;

    FOR r IN 1..2 LOOP
      INSERT INTO indicador_resultado (entidad_id, nivel, resultado_id, codigo_indicador, descripcion, unidad_medida, linea_base, meta, medio_verificacion, is_demo)
      VALUES (v_ent, 'intermedio', v_res[r], 'IND-'||v_spec.mec||'2-R'||r, 'Avance del resultado '||r, '%', '0', '100', 'Reporte de avance', false);
    END LOOP;
    INSERT INTO indicador_resultado (entidad_id, nivel, producto_id, codigo_indicador, descripcion, unidad_medida, linea_base, meta, medio_verificacion, is_demo)
    VALUES (v_ent, 'producto', v_prod[1], 'IND-'||v_spec.mec||'2-P11', 'Unidades productivas con plan de mejora', 'unidad', '0', '5', 'Reporte de producto', false);

    -- R0: gastos operativos
    INSERT INTO resultados (entidad_id, codigo, descripcion, is_demo, es_marco_logico)
    VALUES (v_ent, 'R0', 'Gastos operativos y administrativos', false, false) RETURNING id INTO v_r0;
    INSERT INTO productos (resultado_id, codigo, descripcion, is_demo)
    VALUES (v_r0, 'P0', 'Gestión y operación del proyecto', false) RETURNING id INTO v_p0;
    INSERT INTO actividades (producto_id, codigo, descripcion, medio_verificacion, unidad_medida, meta_total, fecha_inicio, fecha_fin, is_demo, requiere_reporte_tecnico)
    VALUES (v_p0, 'A0', 'Dirección, coordinación y administración del proyecto', 'Informe de gestión administrativa y planilla', 'meses', 12,
            DATE '2026-01-01', DATE '2026-12-31', false, false) RETURNING id INTO v_a0;
    FOREACH v_catadm IN ARRAY (CASE WHEN v_spec.mec='A' THEN ARRAY['honorarios','servicios_terceros','materiales']
                                    ELSE ARRAY['remuneracion_equipo','gastos_gestion','bienes_consumo'] END) LOOP
      SELECT id INTO v_cat_id FROM tipo_gasto_catalogo WHERE codigo = v_catadm AND mecanismo = v_mec;
      v_vig := CASE WHEN v_spec.mec='A' THEN 10000 ELSE 15000 END;
      v_av := round(v_vig * v_spec.pct_a0 / 100, 2);
      INSERT INTO recursos_ppto (actividad_id, fuente, tipo_gasto_cat, tipo_gasto_cat_id, recurso, desc_recurso, unidad_medida,
                                 costo_unitario_usd, cantidad, total_ppto_usd, cantidad_total, clasificacion_manual, is_demo)
      VALUES (v_a0, 'SECO', v_catadm::tipo_gasto_categoria, v_cat_id, 'Gasto operativo', 'Dirección / coordinación / administración', 'mes',
              v_vig/12, 12, v_vig, 12, true, false) RETURNING id INTO v_rec;
      INSERT INTO ejecucion (recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd, avance_acumulado_usd, saldo_usd, is_demo)
      VALUES (v_rec, 'SECO', v_vig, v_vig, v_av, v_vig - v_av, false);
    END LOOP;

    -- líneas SECO de marco lógico
    FOR v_line IN SELECT * FROM jsonb_array_elements(v_spec.lineas) LOOP
      v_cat := v_line->>'cat'; v_vig := (v_line->>'vig')::numeric; v_av := round(v_vig * (v_line->>'pct')::numeric / 100, 2);
      SELECT id INTO v_cat_id FROM tipo_gasto_catalogo WHERE codigo = v_cat AND mecanismo = v_mec;
      INSERT INTO recursos_ppto (actividad_id, fuente, tipo_gasto_cat, tipo_gasto_cat_id, recurso, desc_recurso, unidad_medida,
                                 costo_unitario_usd, cantidad, total_ppto_usd, cantidad_total, clasificacion_manual, is_demo)
      VALUES (v_act[(v_line->>'act')::int], 'SECO', v_cat::tipo_gasto_categoria, v_cat_id, 'Recurso del Donante', 'Recurso de cofinanciamiento',
              'servicio', v_vig, 1, v_vig, 1, true, false) RETURNING id INTO v_rec;
      INSERT INTO ejecucion (recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd, avance_acumulado_usd, saldo_usd, is_demo)
      VALUES (v_rec, 'SECO', v_vig, v_vig, v_av, v_vig - v_av, false);
    END LOOP;

    -- contrapartida monetaria y no monetaria, por socio
    FOR v_line IN SELECT * FROM jsonb_array_elements(CASE WHEN v_spec.mec='A' THEN
      '[{"act":1,"f":"CM","s":1,"vig":6000,"pct":10},{"act":3,"f":"CM","s":2,"vig":5000,"pct":0},
        {"act":1,"f":"CNM","s":1,"vig":24000,"pct":15},{"act":6,"f":"CNM","s":2,"vig":10000,"pct":0}]'::jsonb ELSE
      '[{"act":1,"f":"CM","s":1,"vig":15000,"pct":70},{"act":2,"f":"CM","s":1,"vig":9000,"pct":55},
        {"act":5,"f":"CM","s":2,"vig":8000,"pct":80},{"act":1,"f":"CNM","s":1,"vig":45000,"pct":65},
        {"act":4,"f":"CNM","s":2,"vig":25000,"pct":60},{"act":7,"f":"CNM","s":2,"vig":14000,"pct":50}]'::jsonb END) LOOP
      v_vig := (v_line->>'vig')::numeric; v_av := round(v_vig * (v_line->>'pct')::numeric / 100, 2);
      SELECT id INTO v_cat_id FROM tipo_gasto_catalogo WHERE codigo = 'servicios_terceros' AND mecanismo = v_mec;
      INSERT INTO recursos_ppto (actividad_id, fuente, nombre_socio, tipo_gasto_cat, tipo_gasto_cat_id, recurso, desc_recurso, unidad_medida,
                                 costo_unitario_usd, cantidad, total_ppto_usd, cantidad_total, clasificacion_manual, is_demo)
      VALUES (v_act[(v_line->>'act')::int], (v_line->>'f')::fuente_tipo, v_spec.socios[(v_line->>'s')::int], 'servicios_terceros', v_cat_id,
              'Aporte de contrapartida', 'Contrapartida del socio', 'servicio', v_vig, 1, v_vig, 1, true, false) RETURNING id INTO v_rec;
      INSERT INTO ejecucion (recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd, avance_acumulado_usd, saldo_usd, is_demo)
      VALUES (v_rec, (v_line->>'f')::fuente_tipo, v_vig, v_vig, v_av, v_vig - v_av, false);
    END LOOP;

    -- Mec B: el mismo CORE de la demo acompaña a la entidad
    IF v_spec.mec = 'B' THEN
      INSERT INTO core_entidad (usuario_id, entidad_id)
      SELECT id, v_ent FROM usuarios WHERE email = 'core@demo-monitoreo.test';
    END IF;
  END LOOP;

  -- Enlazar los usuarios de entidad si ya existen (se crean aparte en Supabase Auth)
  UPDATE usuarios SET entidad_id = 'cccccccc-2026-4c00-8000-00000000000c', nombre = 'Martín Céspedes (entidad Mec A, demo)'
   WHERE email = 'entidad.c@demo-monitoreo.test';
  UPDATE usuarios SET entidad_id = 'dddddddd-2026-4d00-8000-00000000000d', nombre = 'Lucía Paredes (entidad Mec B, demo)'
   WHERE email = 'entidad.d@demo-monitoreo.test';
END $$;
