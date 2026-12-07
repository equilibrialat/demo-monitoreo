-- DEMO-23 · Cuatro perfiles (Socio implementador, Monitoreo, Administración, Donante)
-- y anonimización de la base de la demo.
-- Proyecto Supabase: demo-monitoreo (waybiccwmrrbdvudhlug). Solo datos ficticios.
--
-- Qué hace:
--  1. Cadenas de visado: un solo paso técnico (Monitoreo = responsable_mel) en
--     informes, TDR, reasignaciones y no objeción de productos. El financiero
--     sigue en Administración.
--  2. Colapsa los pasos ya creados al paso que decide (borra solo los pasos y
--     eventos intermedios de los informes, TDR y reasignaciones ficticios).
--  3. Usuarios con nombre de rol; correos monitoreo@ y donante@; bloquea las
--     cuentas core, cadenas, asesora, gestor y direccion (admin queda oculta).
--  4. Regiones neutras, marco lógico e indicadores ficticios, textos de reglas
--     y configuración sin referencias al programa real.
-- Se puede volver a correr: cada paso es idempotente.

BEGIN;

-- ── 0. Ids fijos ──────────────────────────────────────────────────────────
-- Cuentas retiradas: core, cadenas, asesora, gestor, direccion (ids en línea, sin tabla temporal) -- direccion
-- Monitoreo: 331684e4-20ae-4810-a393-8323952ebb90

-- ── 1. Usuarios ───────────────────────────────────────────────────────────
UPDATE usuarios SET nombre = v.nombre FROM (VALUES
  ('96b2f61c-6fe1-4312-bc22-1baf65cee657'::uuid, 'Entidad A'),
  ('3d7f1cad-4429-4d69-9f5e-19fa2f8cd434'::uuid, 'Entidad B'),
  ('72fa8f75-6b1e-4707-baa0-aa4e9f3e86dd'::uuid, 'Entidad C'),
  ('5735a4c5-e259-4039-b097-dac77c2c66cc'::uuid, 'Entidad D'),
  ('331684e4-20ae-4810-a393-8323952ebb90'::uuid, 'Usuario de Monitoreo'),
  ('02b3c639-cc0e-4783-80db-3aa4ffba2dd2'::uuid, 'Usuario de Administración'),
  ('06528ef6-bbd7-4151-937e-2e3e79e16836'::uuid, 'Usuario Donante'),
  ('88e22f6c-2265-4050-834a-bcbd09a08c38'::uuid, 'Administrador demo')
) v(id, nombre) WHERE usuarios.id = v.id;
UPDATE usuarios SET nombre = 'Cuenta retirada (demo)' WHERE id IN ('eca56cfc-ab91-4ce7-9465-11161e0c64e4','6ebad1a4-dd32-40b9-8b7a-d791f4b2e5cf','2092c6a8-4959-47b2-8042-cabfa1e6efb8','4800769f-2507-402f-9b7a-2f15d9b2c636','c13dd7f1-98c0-424f-888b-2698796b4547');

-- Correos: mel@ → monitoreo@, seco@ → donante@ (la contraseña no cambia)
UPDATE usuarios SET email = 'monitoreo@demo-monitoreo.test' WHERE id = '331684e4-20ae-4810-a393-8323952ebb90';
UPDATE usuarios SET email = 'donante@demo-monitoreo.test'   WHERE id = '06528ef6-bbd7-4151-937e-2e3e79e16836';
UPDATE auth.users SET email = 'monitoreo@demo-monitoreo.test' WHERE id = '331684e4-20ae-4810-a393-8323952ebb90';
UPDATE auth.users SET email = 'donante@demo-monitoreo.test'   WHERE id = '06528ef6-bbd7-4151-937e-2e3e79e16836';
UPDATE auth.identities SET identity_data = identity_data || jsonb_build_object('email', u.email)
  FROM auth.users u WHERE auth.identities.user_id = u.id AND auth.identities.provider = 'email'
   AND u.id IN ('331684e4-20ae-4810-a393-8323952ebb90', '06528ef6-bbd7-4151-937e-2e3e79e16836');

-- Cuentas retiradas: no pueden entrar
UPDATE auth.users SET banned_until = '2999-12-31' WHERE id IN ('eca56cfc-ab91-4ce7-9465-11161e0c64e4','6ebad1a4-dd32-40b9-8b7a-d791f4b2e5cf','2092c6a8-4959-47b2-8042-cabfa1e6efb8','4800769f-2507-402f-9b7a-2f15d9b2c636','c13dd7f1-98c0-424f-888b-2698796b4547');

-- ── 2. Cadenas de visado (configuración) ──────────────────────────────────
-- Informes técnicos: queda activo solo el paso de orden 1, a cargo de Monitoreo.
UPDATE reporte_paso_config SET activo = false
 WHERE tipo_reporte IN ('mensual', 'trimestral', 'semestral', 'anual') AND orden > 1;
UPDATE reporte_paso_config SET perfil_requerido = 'responsable_mel', es_paso_final = true, activo = true
 WHERE tipo_reporte IN ('mensual', 'trimestral', 'semestral', 'anual') AND orden = 1;
-- Financiero: solo Administración (los pasos 91/92 ya estaban apagados)
UPDATE reporte_paso_config SET activo = false
 WHERE tipo_reporte = 'trimestral_financiero' AND perfil_requerido <> 'responsable_administracion';

-- ── 3. Funciones con perfiles fijos ───────────────────────────────────────
DO $$
DECLARE
  v_def text; v_new text; r record;
BEGIN
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public'
              AND p.proname IN ('fn_enviar_reasignacion', 'fn_previsualizar_reasignacion',
                                'fn_tdr_calcular_cadena', 'fn_tdr_calcular_cadena_mec',
                                'fn_tdr_visar_paso', 'fn_mover_etapa_producto')
  LOOP
    v_def := pg_get_functiondef(r.oid);
    v_new := v_def;
    IF r.proname = 'fn_enviar_reasignacion' THEN
      v_new := regexp_replace(v_new,
        'IF v_mec = ''B'' THEN.*?END IF;\s*\n\s*RETURN v_cab;',
        E'-- DEMO: un solo paso, Monitoreo da la no objeción y aplica\n    INSERT INTO reasignacion_paso (reasignacion_id, orden, perfil_requerido, es_paso_final)\n    VALUES (p_id, 1, ''responsable_mel'', true);\n\n    RETURN v_cab;', 's');
    ELSIF r.proname = 'fn_previsualizar_reasignacion' THEN
      v_new := regexp_replace(v_new,
        'IF v_mec = ''B'' THEN\s*v_cadena := jsonb_build_array\(.*?END IF;',
        E'v_cadena := jsonb_build_array(\n                jsonb_build_object(''orden'',1,''perfil_requerido'',''responsable_mel'',''es_paso_final'',true));', 's');
    ELSIF r.proname = 'fn_tdr_calcular_cadena' THEN
      v_new := regexp_replace(v_new,
        'IF v_core OR v_tramo >= 2 THEN.*?END IF;\s*IF v_tramo >= 2 THEN.*?END IF;\s*IF v_tramo >= 3 THEN.*?END IF;',
        E'-- DEMO: todo TDR lo visa solo Monitoreo\n  v_perfiles := ARRAY[''responsable_mel''::public.perfil_usuario];', 's');
    ELSIF r.proname = 'fn_tdr_calcular_cadena_mec' THEN
      v_new := regexp_replace(v_new,
        'IF p_mecanismo = ''B'' THEN.*?END IF;\s*-- Mec A.*?END IF;',
        E'-- DEMO: misma cadena para las dos modalidades (un paso, Monitoreo)\n  RETURN QUERY SELECT * FROM fn_tdr_calcular_cadena(p_monto, p_estrategica);\n  RETURN;', 's');
    ELSIF r.proname = 'fn_tdr_visar_paso' THEN
      v_new := replace(v_new, 'v_paso.perfil_requerido <> ''coordinador_regional''', 'v_paso.perfil_requerido <> ''responsable_mel''');
      v_new := replace(v_new, 'Solo el CORE puede corregir', 'Solo Monitoreo puede corregir');
    ELSIF r.proname = 'fn_mover_etapa_producto' THEN
      v_new := regexp_replace(v_new,
        'v_es_core := \(v_con.mecanismo = ''B'' AND v_perfil = ''coordinador_regional''\)\s*OR \(v_con.mecanismo = ''A'' AND v_perfil = ''asesora_politicas_publicas''\);',
        'v_es_core := v_perfil = ''responsable_mel'';  -- DEMO: Monitoreo da la no objeción', 's');
    END IF;
    IF v_new = v_def AND v_def NOT LIKE '%DEMO%' AND v_def NOT LIKE '%Solo Monitoreo%' THEN
      RAISE EXCEPTION 'No se pudo ajustar %', r.proname;
    END IF;
    IF v_new <> v_def THEN EXECUTE v_new; END IF;
  END LOOP;
END $$;

-- ── 4. Colapsar pasos ya creados ──────────────────────────────────────────
-- Informes técnicos: se queda el paso que decide (observado > primer pendiente > último visado)
-- Todo dentro de un DO para que las tablas auxiliares vivan en una sola sentencia
DO $$
BEGIN
DROP TABLE IF EXISTS _keep; DROP TABLE IF EXISTS _keep_r;
CREATE TEMP TABLE _keep AS
SELECT DISTINCT ON (rp.cabecera_id) rp.cabecera_id, rp.id, rp.orden
  FROM reporte_paso rp JOIN reporte_cabecera rc ON rc.id = rp.cabecera_id
 WHERE rc.tipo_reporte IN ('mensual', 'trimestral', 'semestral', 'anual')
 ORDER BY rp.cabecera_id,
          CASE rp.estado WHEN 'observado' THEN 0 WHEN 'pendiente' THEN 1 ELSE 2 END,
          CASE WHEN rp.estado = 'pendiente' THEN rp.orden ELSE -rp.orden END;

DELETE FROM reporte_evento e USING _keep k
 WHERE e.cabecera_id = k.cabecera_id AND e.orden_paso IS NOT NULL AND e.orden_paso <> k.orden;
UPDATE reporte_evento e SET orden_paso = 1, perfil = 'responsable_mel'
  FROM _keep k WHERE e.cabecera_id = k.cabecera_id AND e.orden_paso = k.orden;
DELETE FROM reporte_paso rp USING _keep k WHERE rp.cabecera_id = k.cabecera_id AND rp.id <> k.id;
UPDATE reporte_paso rp SET orden = 1, perfil_requerido = 'responsable_mel', es_paso_final = true
  FROM _keep k WHERE rp.id = k.id;

-- Reasignaciones: se queda el primer paso pendiente (o el último resuelto)
CREATE TEMP TABLE _keep_r AS
SELECT DISTINCT ON (reasignacion_id) reasignacion_id, id
  FROM reasignacion_paso
 ORDER BY reasignacion_id, CASE estado WHEN 'pendiente' THEN 0 ELSE 1 END,
          CASE WHEN estado = 'pendiente' THEN orden ELSE -orden END;
DELETE FROM reasignacion_paso p USING _keep_r k WHERE p.reasignacion_id = k.reasignacion_id AND p.id <> k.id;
UPDATE reasignacion_paso p SET orden = 1, perfil_requerido = 'responsable_mel', es_paso_final = true
  FROM _keep_r k WHERE p.id = k.id;
DROP TABLE _keep; DROP TABLE _keep_r;
END $$;

-- TDR: ya tenían un solo paso
UPDATE tdr_paso SET perfil_requerido = 'responsable_mel' WHERE perfil_requerido <> 'responsable_mel';
UPDATE tdr_evento SET perfil = 'responsable_mel'
 WHERE perfil IN ('coordinador_regional', 'coordinador_cadenas_valor', 'asesora_politicas_publicas', 'gestor_mecanismo_a', 'direccion_general');

-- ── 5. Nombres en el historial: las cuentas retiradas pasan a Monitoreo ──
DO $$
DECLARE r record; v_mel uuid := '331684e4-20ae-4810-a393-8323952ebb90';
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('avance_cabecera', 'autor'), ('avance_indicador', 'autor'), ('avance_trimestral_producto', 'autor'),
      ('contrato_producto_historial', 'actor'), ('informe_anual', 'autor'), ('observaciones_avance', 'autor'),
      ('reasignacion_paso', 'actor'), ('reasignaciones', 'solicitante'), ('reasignaciones', 'aprobador'),
      ('reporte_cabecera', 'autor'), ('reporte_cabecera', 'aprobador'), ('reporte_evento', 'actor'),
      ('reporte_paso', 'actor'), ('tdr', 'autor'), ('tdr', 'aprobador'), ('tdr_evento', 'actor'),
      ('tdr_paso', 'actor')) v(t, c)
  LOOP
    EXECUTE format('UPDATE public.%I SET %I = $1 WHERE %I = ANY($2)', r.t, r.c || '_id', r.c || '_id') USING v_mel, ARRAY['eca56cfc-ab91-4ce7-9465-11161e0c64e4','6ebad1a4-dd32-40b9-8b7a-d791f4b2e5cf','2092c6a8-4959-47b2-8042-cabfa1e6efb8','4800769f-2507-402f-9b7a-2f15d9b2c636','c13dd7f1-98c0-424f-888b-2698796b4547']::uuid[];
    EXECUTE format('UPDATE public.%I x SET %I = u.nombre FROM public.usuarios u WHERE u.id = x.%I AND x.%I IS DISTINCT FROM u.nombre',
                   r.t, r.c || '_nombre', r.c || '_id', r.c || '_nombre');
  END LOOP;
END $$;
UPDATE contrato_producto_historial SET actor_perfil = 'responsable_mel'
 WHERE actor_perfil IN ('coordinador_regional', 'coordinador_cadenas_valor', 'asesora_politicas_publicas', 'gestor_mecanismo_a', 'direccion_general');

-- ── 6. Regiones neutras ───────────────────────────────────────────────────
UPDATE region SET nombre = 'Región Norte',   codigo = 'NOR' WHERE codigo = 'LLI';
UPDATE region SET nombre = 'Región Centro',  codigo = 'CEN' WHERE codigo = 'PIU';
UPDATE region SET nombre = 'Región Oriente', codigo = 'ORI' WHERE codigo = 'SMA';
UPDATE entidades SET region = CASE region WHEN 'La Libertad' THEN 'Región Norte'
                                          WHEN 'Piura' THEN 'Región Centro'
                                          WHEN 'San Martín' THEN 'Región Oriente' END
 WHERE region IN ('La Libertad', 'Piura', 'San Martín');

-- ── 7. Marco lógico ficticio ──────────────────────────────────────────────
UPDATE area_estrategica_catalogo SET nombre = v.n FROM (VALUES
  (1, 'Productividad e innovación en las organizaciones'),
  (2, 'Entorno favorable y acceso a financiamiento'),
  (3, 'Formación técnica para el empleo')) v(id, n) WHERE area_estrategica_catalogo.id = v.id;

UPDATE indicadores_programa_catalogo c SET denominacion = v.d, unidad_medida = v.u,
       vinculo_seco = NULL, rol_responsable = 'responsable_mel', nota_responsable = NULL
FROM (VALUES
  ('I.I.1', 'VARIACIÓN (%) DE LAS VENTAS TOTALES DE LAS ORGANIZACIONES PARTICIPANTES', '% DE VARIACIÓN DE LAS VENTAS ANUALES EN USD DE LAS ORGANIZACIONES PARTICIPANTES'),
  ('I.I.2', 'Nº DE EMPLEOS GENERADOS O MEJORADOS EN LAS ORGANIZACIONES PARTICIPANTES', 'EMPLEOS NUEVOS' || chr(10) || 'EMPLEOS MEJORADOS'),
  ('I.I.3', 'VARIACIÓN (%) DEL ÍNDICE DE DESARROLLO ECONÓMICO DE LOS TERRITORIOS ATENDIDOS', 'PORCENTAJE (%) DE MEJORA DEL PUNTAJE DEL ÍNDICE'),
  ('I.I.4', 'VARIACIÓN (%) DEL RENDIMIENTO POR HECTÁREA EN LAS ORGANIZACIONES AGRÍCOLAS PARTICIPANTES', 'PRODUCTORES DE LAS ORGANIZACIONES PARTICIPANTES'),
  ('R1.I1', 'MONTO DE FINANCIAMIENTO Y SERVICIOS ESPECIALIZADOS MOVILIZADOS PARA LAS ORGANIZACIONES PARTICIPANTES (EN SOLES)', 'SOLES MOVILIZADOS PARA ORGANIZACIONES Y EMPRENDIMIENTOS'),
  ('R1.I2', 'Nº DE PRODUCTORES Y ORGANIZACIONES QUE ACCEDEN POR PRIMERA VEZ A FINANCIAMIENTO FORMAL', 'PRODUCTORES (POR GÉNERO) Y ORGANIZACIONES'),
  ('R1.P1.I1', 'Nº DE NORMAS O PROCEDIMIENTOS LOCALES PROPUESTOS O ADOPTADOS PARA FACILITAR LA ACTIVIDAD PRODUCTIVA', 'NORMAS O PROCEDIMIENTOS'),
  ('R1.P2.I1', 'Nº DE PROCESOS DE ATENCIÓN SIMPLIFICADOS EN LAS INSTITUCIONES ALIADAS', 'PROCESOS SIMPLIFICADOS'),
  ('R1.P3.I1', 'Nº DE INSTRUMENTOS DE FINANCIAMIENTO O GARANTÍA APOYADOS', 'INSTRUMENTOS PÚBLICOS O PRIVADOS APOYADOS'),
  ('R1.P4.I1', 'Nº DE PROGRAMAS DE FORMACIÓN TÉCNICA ACTUALIZADOS CON LAS EMPRESAS', 'PROGRAMAS ACTUALIZADOS'),
  ('R2.I1', 'Nº DE ORGANIZACIONES QUE CONCRETAN VENTAS CON NUEVOS COMPRADORES', 'ORGANIZACIONES CON AL MENOS UN COMPRADOR NUEVO'),
  ('R2.I2', 'Nº DE ORGANIZACIONES QUE MEJORAN SUS PROCESOS O AMPLÍAN SU OFERTA', 'ORGANIZACIONES PRODUCTIVAS Y EMPRENDIMIENTOS'),
  ('R2.I3', 'VARIACIÓN (%) DEL CONSUMO DE ENERGÍA Y AGUA POR UNIDAD PRODUCIDA', NULL),
  ('R2.I4', 'VARIACIÓN (%) DE LOS INGRESOS DE LOS EMPRENDIMIENTOS DE SERVICIOS DEL TERRITORIO', 'PORCENTAJE (%) DE VARIACIÓN DE LOS INGRESOS EN SOLES'),
  ('R2.I5', 'Nº DE PERSONAS QUE COMPLETAN FORMACIÓN TÉCNICA CON APOYO DEL PROGRAMA', 'PERSONAS (POR GÉNERO) QUE COMPLETAN FORMACIÓN'),
  ('R2.P1.I1', 'Nº DE PRODUCTOS O SERVICIOS NUEVOS O MEJORADOS', 'PRODUCTOS O SERVICIOS LANZADOS'),
  ('R2.P1.I2', 'Nº DE MEJORAS INCORPORADAS A LOS PROCESOS PRODUCTIVOS', 'MEJORAS INCORPORADAS'),
  ('R2.P2.I1', 'Nº DE PRÁCTICAS DE PRODUCCIÓN MÁS LIMPIA ADOPTADAS', 'PRÁCTICAS ADOPTADAS'),
  ('R2.P3.I1', 'Nº DE ORGANIZACIONES QUE COMPLETAN EL ACOMPAÑAMIENTO EN GESTIÓN', 'ORGANIZACIONES ACOMPAÑADAS'),
  ('R2.P4.I1', 'Nº DE ORGANIZACIONES CON PLAN DE GOBERNANZA INTERNA APROBADO', 'ORGANIZACIONES CON PLAN APROBADO'),
  ('R2.P5.I1', 'Nº DE PERFILES TÉCNICOS DE FORMACIÓN DISEÑADOS O ACTUALIZADOS', 'PERFILES TÉCNICOS'),
  ('R2.P5.I2', 'Nº DE PERSONAS EVALUADAS O CERTIFICADAS EN UN OFICIO TÉCNICO', 'PERSONAS EVALUADAS O CERTIFICADAS'),
  ('R3.I1', 'AVANCE (%) DE LA AGENDA TERRITORIAL DE DESARROLLO ECONÓMICO', NULL),
  ('R3.I2', 'AVANCE (%) DE LOS PLANES LOCALES DE DESARROLLO PRODUCTIVO', NULL),
  ('R3.P3.I1', 'Nº DE ESPACIOS DE DIÁLOGO PÚBLICO-PRIVADO QUE SE REÚNEN CON REGULARIDAD', NULL)
) v(cod, d, u) WHERE c.codigo = v.cod;

-- ── 8. Textos de reglas, parámetros y configuración ──────────────────────
UPDATE reglas_reasignacion SET
  fuente_norma = 'Reglas de reasignación del programa (demo)',
  descripcion = btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(descripcion,
      ' \(coordinador cadenas de valor en B / dirección en A\)', ''),
      'SECO queda como nivel nominal externo\.', ''),
      'aprobación del FN', 'no objeción de Monitoreo'),
      'el FN gestiona la No Objeción de SECO', 'Monitoreo gestiona la no objeción del Donante'),
      'el FN', 'Monitoreo', 'g'),
      'la Guía no fija umbral', 'las reglas no fijan umbral'));

UPDATE parametros_seco SET descripcion = v.d FROM (VALUES
  ('corte_reporte', 'Corte del reporte de la vista del Donante: fecha (dato financiero cargado) y período (narrativa) que rotulan el acumulado. Editable sin código.'),
  ('umbral_amarillo', 'Semáforo de ejecución (financiero y físico): amarillo si ejecutado/vigente >= este valor y no supera el verde; rojo por debajo. Editable sin código.'),
  ('umbral_verde', 'Semáforo de ejecución (financiero y físico): verde si ejecutado/vigente > este valor. Semáforo unificado: rojo < 45 %, amarillo 45 a 65 %, verde > 65 %. Editable sin código.'),
  ('tc_chf', 'Sin uso en la demo.')) v(k, d) WHERE clave = v.k;

-- Cifras marco del programa en USD y con claves neutras (la pantalla las lee genéricas)
UPDATE parametros_seco SET valor = jsonb_build_object(
    'fuente', 'Datos ficticios de demostración', 'duracion_meses', 36,
    'vigencia_programa', '01.01.2025 - 31.12.2027',
    'vigencia_convenio_donante', '01.01.2025 - 31.12.2027',
    'contribucion_donante_usd', 4000000, 'contribucion_nacional_usd', 1000000,
    'presupuesto_global_usd', 5000000)
 WHERE clave = 'cifras_marco';

UPDATE system_config SET description = v.d FROM (VALUES
  ('contrapartida.cm_tc_digitado', 'Interruptor. En true la contrapartida monetaria usa solo el TC que digita la entidad. En false, si no lo digita, se toma el TC de la remesa en uso (regla anterior, solo Modalidad Productiva).'),
  ('contratos.no_objecion_producto_desde_soles', 'Total del contrato en soles desde el cual sus productos pasan por no objeción de Monitoreo. En 0 pasan todos.'),
  ('contratos.no_objecion_producto_mec_a', 'Interruptor. En true los productos de contratos de la Modalidad Institucional pasan por no objeción de Monitoreo. En false la entidad los pasa a conforme sola.'),
  ('contratos.puerta_directa_b', 'Interruptor. En true la Modalidad Productiva puede registrar contratos sin TDR.'),
  ('contratos.tdr_core_revisa_todos', 'En true todo TDR pasa por Monitoreo sin importar el monto.'),
  ('contratos.tdr_tope_coordinacion_soles', 'Monto en soles que separa los tramos del TDR (en la demo lo visa siempre Monitoreo).'),
  ('contratos.tdr_tope_core_soles', 'Monto en soles del primer tramo del TDR.'),
  ('contratos.alerta_helvetas_dias_habiles', 'Días hábiles tras la fecha de entrega sin llegar a no objeción o conforme para avisar al equipo del programa.')
) v(k, d) WHERE key = v.k;

UPDATE recursos_ppto SET recurso = 'Recurso del Donante' WHERE recurso = 'Recurso SECO';

COMMIT;
