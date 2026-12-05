-- demo-monitoreo · estructura SIN DATOS · parte 03_funciones
-- Solo para el proyecto Supabase 'demo-monitoreo'.
SET check_function_bodies = off;
SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public._fn_registrar_respuesta(p_encuesta_id uuid, p_entidad_id uuid, p_usuario_id uuid, p_usuario_email text, p_respuestas jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_enc   public.encuesta%ROWTYPE;
  v_preg  public.encuesta_pregunta%ROWTYPE;
  v_item  jsonb;
  v_valor text;
  v_com   text;
  v_resp_id uuid;
  v_snapshot jsonb;
BEGIN
  SELECT * INTO v_enc FROM public.encuesta WHERE id = p_encuesta_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'La encuesta no existe.'; END IF;
  IF v_enc.estado <> 'publicada' THEN RAISE EXCEPTION 'La encuesta no está abierta.'; END IF;
  IF (v_enc.fecha_inicio IS NOT NULL AND v_enc.fecha_inicio > now())
     OR (v_enc.fecha_cierre IS NOT NULL AND v_enc.fecha_cierre <= now()) THEN
    RAISE EXCEPTION 'La encuesta está fuera de su periodo de respuesta.';
  END IF;
  IF NOT public.fn_encuesta_es_destinataria(p_encuesta_id, p_entidad_id) THEN
    RAISE EXCEPTION 'Esta encuesta no está dirigida a su entidad.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.encuesta_respuesta
             WHERE encuesta_id = p_encuesta_id AND entidad_id = p_entidad_id) THEN
    RAISE EXCEPTION 'Su entidad ya respondió esta encuesta.';
  END IF;
  IF jsonb_typeof(p_respuestas) <> 'array' THEN
    RAISE EXCEPTION 'Formato de respuestas inválido.';
  END IF;

  -- Validación pregunta por pregunta
  FOR v_preg IN SELECT * FROM public.encuesta_pregunta
                WHERE encuesta_id = p_encuesta_id ORDER BY orden LOOP
    SELECT x INTO v_item FROM jsonb_array_elements(p_respuestas) x
     WHERE x->>'pregunta_id' = v_preg.id::text LIMIT 1;
    v_valor := NULLIF(btrim(v_item->>'valor'), '');
    v_com   := NULLIF(btrim(v_item->>'comentario'), '');

    IF v_preg.obligatoria AND v_valor IS NULL THEN
      RAISE EXCEPTION 'Falta responder la pregunta %: %', v_preg.orden, v_preg.texto;
    END IF;
    IF v_valor IS NOT NULL AND v_preg.tipo = 'opcion_unica'
       AND NOT (v_preg.opciones ? v_valor) THEN
      RAISE EXCEPTION 'La respuesta "%" no es una opción válida en la pregunta %.', v_valor, v_preg.orden;
    END IF;
    IF v_valor IS NOT NULL AND (v_preg.opciones_con_comentario ? v_valor) AND v_com IS NULL THEN
      RAISE EXCEPTION 'La pregunta % requiere un comentario cuando se responde "%".', v_preg.orden, v_valor;
    END IF;
  END LOOP;

  -- Foto del sistema al momento de responder (solo lo que requiere envío)
  SELECT jsonb_build_object(
           'tomada_at', now(),
           'reportes', COALESCE(jsonb_agg(jsonb_build_object(
                          'tipo', rc.tipo_reporte, 'periodo', rc.periodo,
                          'estado', rc.estado, 'enviado_at', rc.enviado_at)
                        ORDER BY rc.tipo_reporte, rc.periodo), '[]'::jsonb))
    INTO v_snapshot
  FROM public.reporte_cabecera rc
  WHERE rc.entidad_id = p_entidad_id
    AND rc.tipo_reporte IN ('mensual','trimestral','trimestral_financiero');

  INSERT INTO public.encuesta_respuesta (encuesta_id, entidad_id, usuario_id, usuario_email, snapshot_sistema)
  VALUES (p_encuesta_id, p_entidad_id, p_usuario_id, p_usuario_email, v_snapshot)
  RETURNING id INTO v_resp_id;

  INSERT INTO public.encuesta_respuesta_item (respuesta_id, pregunta_id, valor, comentario)
  SELECT v_resp_id, p.id,
         NULLIF(btrim(x->>'valor'), ''), NULLIF(btrim(x->>'comentario'), '')
  FROM public.encuesta_pregunta p
  LEFT JOIN LATERAL (SELECT y FROM jsonb_array_elements(p_respuestas) y
                     WHERE y->>'pregunta_id' = p.id::text LIMIT 1) j(x) ON true
  WHERE p.encuesta_id = p_encuesta_id;

  RETURN v_resp_id;
END $function$
;

CREATE OR REPLACE FUNCTION public.demo_data_exists()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.demo_seed_log);
$function$
;

CREATE OR REPLACE FUNCTION public.entidad_de_actividad(aid uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT r.entidad_id
  FROM resultados r
  JOIN productos p ON p.resultado_id = r.id
  JOIN actividades a ON a.producto_id = p.id
  WHERE a.id = aid;
$function$
;

CREATE OR REPLACE FUNCTION public.entidad_de_producto(pid uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT r.entidad_id
  FROM resultados r
  JOIN productos p ON p.resultado_id = r.id
  WHERE p.id = pid;
$function$
;

CREATE OR REPLACE FUNCTION public.entidad_de_recurso(rid uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT r.entidad_id
  FROM resultados r
  JOIN productos p ON p.resultado_id = r.id
  JOIN actividades a ON a.producto_id = p.id
  JOIN recursos_ppto rp ON rp.actividad_id = a.id
  WHERE rp.id = rid;
$function$
;

CREATE OR REPLACE FUNCTION public.es_rol_mel_o_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE id = _user_id
      AND perfil IN ('responsable_mel'::perfil_usuario, 'admin'::perfil_usuario)
  );
$function$
;

CREATE OR REPLACE FUNCTION public.fn_abp_antes_de_guardar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_mec public.mecanismo_tipo;
BEGIN
  SELECT mecanismo INTO v_mec FROM entidades WHERE id = NEW.entidad_id;
  IF v_mec IS DISTINCT FROM 'B' THEN
    RAISE EXCEPTION 'Las cuentas por pagar y por cobrar se registran solo en entidades del Mecanismo B';
  END IF;
  IF btrim(coalesce(NEW.concepto, '')) = '' THEN
    RAISE EXCEPTION 'Indica el concepto de la operación pendiente';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_abrir_linea(p_actividad_id uuid, p_fuente fuente_tipo, p_tipo_codigo text, p_socio text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ent   uuid;
  v_mec   mecanismo_tipo;
  v_cat   record;
  v_socio text;
  v_id    uuid;
BEGIN
  SELECT r.entidad_id, e.mecanismo INTO v_ent, v_mec
  FROM actividades a
  JOIN productos p  ON p.id = a.producto_id
  JOIN resultados r ON r.id = p.resultado_id
  JOIN entidades e  ON e.id = r.entidad_id
  WHERE a.id = p_actividad_id;

  IF v_ent IS NULL THEN
    RAISE EXCEPTION 'La actividad no existe o no pertenece a tu entidad.';
  END IF;

  SELECT id, codigo, etiqueta, activo INTO v_cat
  FROM tipo_gasto_catalogo
  WHERE mecanismo = v_mec AND codigo = p_tipo_codigo;

  IF NOT FOUND OR NOT v_cat.activo THEN
    RAISE EXCEPTION 'El tipo "%" no está habilitado para el mecanismo %.', p_tipo_codigo, v_mec;
  END IF;

  IF p_fuente = 'SECO'::fuente_tipo THEN
    v_socio := NULL;
  ELSE
    v_socio := NULLIF(btrim(p_socio), '');
    IF v_socio IS NULL THEN
      RAISE EXCEPTION 'En contrapartida hay que indicar el socio de la línea.';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM recursos_ppto rp
      JOIN actividades a ON a.id = rp.actividad_id
      JOIN productos p   ON p.id = a.producto_id
      JOIN resultados r  ON r.id = p.resultado_id
      WHERE r.entidad_id = v_ent AND rp.fuente = p_fuente AND rp.nombre_socio = v_socio
    ) THEN
      RAISE EXCEPTION 'El socio "%" no está en la planificación de % de tu entidad. Un socio nuevo entra por recarga.', v_socio, p_fuente;
    END IF;
  END IF;

  -- Si la línea ya existe, se devuelve (no se duplica)
  SELECT rp.id INTO v_id
  FROM recursos_ppto rp
  WHERE rp.actividad_id = p_actividad_id
    AND rp.fuente = p_fuente
    AND rp.tipo_gasto_cat::text = p_tipo_codigo
    AND rp.nombre_socio IS NOT DISTINCT FROM v_socio
  ORDER BY rp.created_at
  LIMIT 1;

  IF v_id IS NULL THEN
    INSERT INTO recursos_ppto (actividad_id, fuente, nombre_socio, tipo_gasto_cat, tipo_gasto_cat_id,
                               tipo_gasto, desc_recurso, total_ppto_usd)
    VALUES (p_actividad_id, p_fuente, v_socio, p_tipo_codigo::tipo_gasto_categoria, v_cat.id,
            v_cat.etiqueta, 'Línea abierta por reasignación', 0)
    RETURNING id INTO v_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM ejecucion WHERE recurso_ppto_id = v_id AND fuente = p_fuente) THEN
    INSERT INTO ejecucion (recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd,
                           avance_acumulado_usd, saldo_usd, saldo_comprometido, saldo_pendiente)
    VALUES (v_id, p_fuente, 0, 0, 0, 0, 0, 0);
  END IF;

  RETURN v_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_actualizar_tc_contrato(p_contrato_id uuid, p_remesa_id uuid DEFAULT NULL::uuid, p_tc numeric DEFAULT NULL::numeric, p_nota text DEFAULT NULL::text)
 RETURNS contrato
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_con    public.contrato;
  v_tc     numeric;
  v_rem    uuid;
  v_origen text;
  v_nota   text := NULLIF(btrim(COALESCE(p_nota, '')), '');
  r        record;
BEGIN
  SELECT * INTO v_con FROM contrato WHERE id = p_contrato_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El contrato no existe o no tienes acceso.';
  END IF;
  IF v_con.mecanismo <> 'B' OR v_con.moneda <> 'PEN' THEN
    RAISE EXCEPTION 'Solo los contratos del Mecanismo B en soles toman el tipo de cambio de una remesa.';
  END IF;
  IF p_remesa_id IS NOT NULL AND p_tc IS NOT NULL THEN
    RAISE EXCEPTION 'Elige una remesa o un tipo de cambio manual, no los dos.';
  END IF;

  IF p_remesa_id IS NOT NULL THEN
    SELECT d.tipo_cambio INTO v_tc
    FROM desembolsos d
    WHERE d.id = p_remesa_id AND d.entidad_id = v_con.entidad_id;
    IF v_tc IS NULL OR v_tc <= 0 THEN
      RAISE EXCEPTION 'La remesa elegida no es de esta entidad o no tiene tipo de cambio.';
    END IF;
    v_rem := p_remesa_id; v_origen := 'remesa'; v_nota := NULL;
  ELSIF p_tc IS NOT NULL THEN
    IF p_tc <= 0 THEN
      RAISE EXCEPTION 'El tipo de cambio debe ser mayor que 0.';
    END IF;
    IF v_nota IS NULL THEN
      RAISE EXCEPTION 'Para usar un tipo de cambio manual escribe una nota que explique de dónde sale.';
    END IF;
    v_tc := p_tc; v_rem := NULL; v_origen := 'manual';
  ELSE
    SELECT * INTO r FROM fn_tc_remesa_en_uso(v_con.entidad_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'La entidad no tiene remesas registradas.';
    END IF;
    v_tc := r.tc; v_rem := r.desembolso_id; v_origen := 'remesa'; v_nota := NULL;
  END IF;

  UPDATE contrato
     SET tc_referencia = v_tc, tc_remesa_id = v_rem, tc_origen = v_origen,
         tc_nota = v_nota, updated_at = now()
   WHERE id = p_contrato_id
  RETURNING * INTO v_con;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar el tipo de cambio de este contrato.';
  END IF;

  RETURN v_con;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_adjuntar_pdf_firmado(p_entidad_id uuid, p_periodo text, p_url text)
 RETURNS reporte_cabecera
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cab    public.reporte_cabecera;
  v_perfil public.perfil_usuario := get_user_perfil();
  v_uid    uuid := auth.uid();
BEGIN
  -- authz: la entidad dueña o admin (mismo criterio que fn_enviar_reporte)
  IF NOT is_admin() THEN
    IF v_perfil IS DISTINCT FROM 'entidad_implementadora'::perfil_usuario
       OR get_user_entidad_id() IS DISTINCT FROM p_entidad_id THEN
      RAISE EXCEPTION 'Solo la entidad implementadora dueña puede adjuntar su PDF firmado';
    END IF;
  END IF;
  IF p_url IS NULL OR btrim(p_url) = '' THEN
    RAISE EXCEPTION 'Falta la ruta del PDF firmado';
  END IF;
  IF p_periodo IS NULL OR btrim(p_periodo) = '' THEN
    RAISE EXCEPTION 'Falta el periodo del bloque financiero';
  END IF;

  INSERT INTO reporte_cabecera (entidad_id, tipo_reporte, periodo, estado)
  VALUES (p_entidad_id, 'trimestral_financiero', p_periodo, 'no_iniciado')
  ON CONFLICT (entidad_id, tipo_reporte, periodo) DO NOTHING;

  SELECT * INTO v_cab FROM reporte_cabecera
   WHERE entidad_id = p_entidad_id AND tipo_reporte = 'trimestral_financiero' AND periodo = p_periodo
   FOR UPDATE;

  -- mismo candado del bloque: en ruta o validado no se cambia el PDF
  IF v_cab.estado NOT IN ('no_iniciado','en_progreso','observado') THEN
    RAISE EXCEPTION 'El bloque financiero % está % y no admite cambiar el PDF firmado; solo se corrige si Administración lo observa',
      p_periodo, v_cab.estado;
  END IF;

  UPDATE reporte_cabecera
     SET pdf_firmado_url = p_url, pdf_firmado_at = now(), pdf_firmado_por = v_uid
   WHERE id = v_cab.id
   RETURNING * INTO v_cab;

  RETURN v_cab;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_anular_reasignacion(p_id uuid, p_motivo text)
 RETURNS reasignaciones
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_cab reasignaciones; m record;
BEGIN
  SELECT * INTO v_cab FROM reasignaciones WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La solicitud % no existe', p_id;
  END IF;
  IF v_cab.estado <> 'aprobada' THEN
    RAISE EXCEPTION 'Solo se anula una solicitud aprobada (estado actual: %)', v_cab.estado;
  END IF;
  IF p_motivo IS NULL OR length(btrim(p_motivo)) = 0 THEN
    RAISE EXCEPTION 'La anulacion requiere un motivo';
  END IF;

  FOR m IN
    SELECT rp.id AS recurso_ppto_id, rp.fuente, sum(mov.monto_usd) AS delta
    FROM reasignacion_movimiento mov
    JOIN recursos_ppto rp ON rp.id = mov.recurso_ppto_id
    WHERE mov.reasignacion_id = p_id
    GROUP BY rp.id, rp.fuente
  LOOP
    UPDATE ejecucion
       SET ppto_actualizado_usd = ppto_actualizado_usd - m.delta,
           saldo_usd            = saldo_usd            - m.delta
     WHERE recurso_ppto_id = m.recurso_ppto_id AND fuente = m.fuente;
  END LOOP;

  UPDATE reasignaciones SET
    estado               = 'anulada',
    comentarios_decision = COALESCE(comentarios_decision || ' | ', '') || 'ANULADA: ' || p_motivo,
    fecha_decision       = now()
  WHERE id = p_id
  RETURNING * INTO v_cab;

  -- ===== NUEVO (Paso 4): al anular se borra la foto (el dinero se devolvio) =====
  DELETE FROM reasignacion_snapshot WHERE reasignacion_id = p_id;
  -- ===== FIN NUEVO =====

  RETURN v_cab;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_aplicar_reasignacion(p_id uuid, p_aprobador_id uuid DEFAULT NULL::uuid, p_aprobador_nombre text DEFAULT NULL::text, p_comentarios text DEFAULT NULL::text)
 RETURNS reasignaciones
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cab reasignaciones;
    v_cls record;
    m     record;
BEGIN
    SELECT * INTO v_cab FROM reasignaciones WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La solicitud % no existe', p_id;
    END IF;

    -- defensa: re-valida saldo/balance/tope por si algo cambió
    PERFORM fn_validar_reasignacion(p_id);

    -- foto de la clasificación (para congelar)
    SELECT * INTO v_cls FROM v_reasignacion_clasificada WHERE reasignacion_id = p_id;

    -- APPLY: delta por línea a ejecucion
    FOR m IN
        SELECT rp.id AS recurso_ppto_id, rp.fuente, sum(mov.monto_usd) AS delta
        FROM reasignacion_movimiento mov
        JOIN recursos_ppto rp ON rp.id = mov.recurso_ppto_id
        WHERE mov.reasignacion_id = p_id
        GROUP BY rp.id, rp.fuente
    LOOP
        UPDATE ejecucion
           SET ppto_actualizado_usd = ppto_actualizado_usd + m.delta,
               saldo_usd            = saldo_usd            + m.delta
         WHERE recurso_ppto_id = m.recurso_ppto_id AND fuente = m.fuente;
    END LOOP;

    -- congela snapshot + cierra
    UPDATE reasignaciones SET
        estado                = 'aprobada',
        aprobador_id          = p_aprobador_id,
        aprobador_nombre      = p_aprobador_nombre,
        comentarios_decision  = p_comentarios,
        fecha_decision        = now(),
        nivel_final           = v_cls.nivel,
        pct_final             = v_cls.pct,
        procedimiento_final   = v_cls.procedimiento,
        denominador_base      = v_cls.denominador_base,
        denominador_monto_usd = v_cls.denominador_monto_usd,
        monto_movido_usd      = v_cls.monto_movido_usd
    WHERE id = p_id
    RETURNING * INTO v_cab;

    -- ===== NUEVO (Paso 3): foto fisica de toda la planificacion de la entidad =====
    -- Se toma DESPUES de aplicar el delta, asi la foto refleja el presupuesto ya recalculado.
    -- Por si se reaplica, se limpia cualquier foto previa de esta reasignacion.
    DELETE FROM reasignacion_snapshot WHERE reasignacion_id = p_id;

    INSERT INTO reasignacion_snapshot (
        reasignacion_id, entidad_id,
        id, recurso_ppto_id, fuente,
        ppto_original_usd, reasignacion_1, reasignacion_2, ppto_actualizado_usd,
        avance_acumulado_usd, saldo_usd, saldo_comprometido, saldo_pendiente,
        created_at, updated_at, is_demo
    )
    SELECT
        p_id, v_cab.entidad_id,
        ej.id, ej.recurso_ppto_id, ej.fuente,
        ej.ppto_original_usd, ej.reasignacion_1, ej.reasignacion_2, ej.ppto_actualizado_usd,
        ej.avance_acumulado_usd, ej.saldo_usd, ej.saldo_comprometido, ej.saldo_pendiente,
        ej.created_at, ej.updated_at, ej.is_demo
    FROM ejecucion ej
    JOIN recursos_ppto rp ON rp.id = ej.recurso_ppto_id
    JOIN actividades   a  ON a.id  = rp.actividad_id
    JOIN productos     p  ON p.id  = a.producto_id
    JOIN resultados    r  ON r.id  = p.resultado_id
    WHERE r.entidad_id = v_cab.entidad_id;
    -- ===== FIN NUEVO =====

    RETURN v_cab;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_autocerrar_alerta(p_clave text, p_motivo text DEFAULT 'autocierre'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.alertas
     SET estado = 'resuelta',
         fecha_resuelta = now(),
         descripcion = COALESCE(descripcion,'') || E'\n[' || p_motivo || ']'
   WHERE clave_unica = p_clave
     AND estado IN ('activa','en_seguimiento');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_bancos_valida_y_candado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_hoy     date := (now() AT TIME ZONE 'America/Lima')::date;
  v_verbo   text := CASE TG_OP WHEN 'DELETE' THEN 'eliminar' WHEN 'INSERT' THEN 'registrar' ELSE 'editar' END;
  v_cosa    text := CASE TG_TABLE_NAME
                      WHEN 'auxiliar_bancos'          THEN 'este movimiento del auxiliar de bancos'
                      WHEN 'auxiliar_bancos_apertura' THEN 'el saldo de apertura'
                      WHEN 'conciliacion_bancaria'    THEN 'la conciliación bancaria'
                      ELSE 'esta partida de la conciliación' END;
  v_ent_old uuid; v_per_old text;
  v_ent_new uuid; v_per_new text;
  v_estado  text; v_trim text;
BEGIN
  -- ── Validaciones del registro nuevo ────────────────────────────────────
  IF TG_OP IN ('INSERT', 'UPDATE') AND TG_TABLE_NAME <> 'conciliacion_partida' THEN
    IF TG_TABLE_NAME = 'auxiliar_bancos' THEN
      IF NEW.fecha > v_hoy THEN
        RAISE EXCEPTION 'La fecha del movimiento (%) es posterior a hoy.', to_char(NEW.fecha, 'DD/MM/YYYY');
      END IF;
      IF NEW.periodo IS NULL OR btrim(NEW.periodo) = '' THEN
        NEW.periodo := to_char(NEW.fecha, 'YYYY-MM');
      END IF;
      IF NEW.periodo <> to_char(NEW.fecha, 'YYYY-MM') THEN
        RAISE EXCEPTION 'La fecha del movimiento (%) no corresponde al mes %. Corrige la fecha o elige el mes que corresponde.',
          to_char(NEW.fecha, 'DD/MM/YYYY'), NEW.periodo;
      END IF;
    END IF;
    IF NEW.periodo IS NULL OR NEW.periodo !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
      RAISE EXCEPTION 'Mes "%" no válido (formato AAAA-MM).', NEW.periodo;
    END IF;
    IF NEW.periodo > to_char(v_hoy, 'YYYY-MM') THEN
      RAISE EXCEPTION 'El mes % es posterior al mes en curso.', NEW.periodo;
    END IF;
  END IF;

  -- ── Entidad y mes de lo viejo y de lo nuevo ────────────────────────────
  IF TG_TABLE_NAME = 'conciliacion_partida' THEN
    IF TG_OP IN ('DELETE', 'UPDATE') THEN
      SELECT c.entidad_id, c.periodo INTO v_ent_old, v_per_old
        FROM conciliacion_bancaria c WHERE c.id = OLD.conciliacion_id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
      SELECT c.entidad_id, c.periodo INTO v_ent_new, v_per_new
        FROM conciliacion_bancaria c WHERE c.id = NEW.conciliacion_id;
    END IF;
  ELSE
    IF TG_OP IN ('DELETE', 'UPDATE') THEN
      v_ent_old := OLD.entidad_id; v_per_old := OLD.periodo;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
      v_ent_new := NEW.entidad_id; v_per_new := NEW.periodo;
    END IF;
  END IF;

  -- ── Candado: ¿el financiero del trimestre está en la ruta? ─────────────
  SELECT rc.estado::text, rc.periodo INTO v_estado, v_trim
    FROM reporte_cabecera rc
   WHERE rc.tipo_reporte::text = 'trimestral_financiero'
     AND rc.estado::text IN ('enviado', 'en_revision', 'aprobado')
     AND (
          (v_ent_old IS NOT NULL AND v_per_old ~ '^\d{4}-\d{2}$' AND rc.entidad_id = v_ent_old
           AND rc.periodo = left(v_per_old, 4) || '-Q' || ((substr(v_per_old, 6, 2)::int + 2) / 3))
       OR (v_ent_new IS NOT NULL AND v_per_new ~ '^\d{4}-\d{2}$' AND rc.entidad_id = v_ent_new
           AND rc.periodo = left(v_per_new, 4) || '-Q' || ((substr(v_per_new, 6, 2)::int + 2) / 3))
     )
   LIMIT 1;

  IF v_estado IS NOT NULL THEN
    RAISE EXCEPTION 'No se puede % %: el reporte financiero del trimestre % ya está en la ruta de aprobación (estado %). Para corregirlo, la ruta debe observarlo y devolverlo; recién ahí se habilita registrar, editar o eliminar.',
      v_verbo, v_cosa, v_trim, replace(v_estado, '_', ' ');
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_bloquea_borrado_contrato()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF fn_contrato_tiene_comprobantes(OLD.id) THEN
    RAISE EXCEPTION 'No se puede eliminar el contrato: ya tiene comprobantes registrados.';
  END IF;
  DELETE FROM contrato_producto_historial h
    USING contrato_producto cp
   WHERE h.contrato_producto_id = cp.id AND cp.contrato_id = OLD.id;
  RETURN OLD;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_bloquea_edicion_contrato()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('app.adenda_en_curso', true) = 'on' THEN
    RETURN NEW;
  END IF;
  -- [TC-CONTRATO] tc_referencia ya no se bloquea: solo reserva productos pendientes.
  IF (NEW.num_contrato, NEW.mecanismo, NEW.entidad_id, NEW.proveedor_nombre,
      NEW.proveedor_doc, NEW.proveedor_doc_tipo, NEW.objetivo, NEW.fecha_inicio,
      NEW.fecha_fin, NEW.vigencia_fin, NEW.monto_total_soles, NEW.monto_total_usd,
      NEW.moneda, NEW.clase, NEW.tdr_id)
     IS DISTINCT FROM
     (OLD.num_contrato, OLD.mecanismo, OLD.entidad_id, OLD.proveedor_nombre,
      OLD.proveedor_doc, OLD.proveedor_doc_tipo, OLD.objetivo, OLD.fecha_inicio,
      OLD.fecha_fin, OLD.vigencia_fin, OLD.monto_total_soles, OLD.monto_total_usd,
      OLD.moneda, OLD.clase, OLD.tdr_id)
     AND fn_contrato_tiene_comprobantes(OLD.id)
  THEN
    RAISE EXCEPTION 'No se puede editar el contrato: ya tiene comprobantes registrados. Para cambiar montos o datos del contrato con pagos, usa una adenda.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_bloquea_edicion_contrato_producto()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('app.adenda_en_curso', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF (NEW.num_producto, NEW.nombre, NEW.actividad_id, NEW.tipo_gasto_cat_id,
      NEW.fuente, NEW.monto_soles, NEW.monto_usd, NEW.nombre_socio,
      NEW.ejecutado_pre_corte, NEW.plazo_limite_entrega)
     IS DISTINCT FROM
     (OLD.num_producto, OLD.nombre, OLD.actividad_id, OLD.tipo_gasto_cat_id,
      OLD.fuente, OLD.monto_soles, OLD.monto_usd, OLD.nombre_socio,
      OLD.ejecutado_pre_corte, OLD.plazo_limite_entrega)
     AND fn_contrato_tiene_comprobantes(OLD.contrato_id)
  THEN
    RAISE EXCEPTION 'No se puede editar el producto del contrato: ya tiene comprobantes registrados. Para cambios con pagos, usa una adenda.';
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_bloquea_edicion_financiero_en_ruta()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_verbo    text := CASE TG_OP WHEN 'DELETE' THEN 'eliminar'
                                WHEN 'INSERT' THEN 'registrar'
                                ELSE 'editar' END;
  v_cosa     text := CASE WHEN TG_TABLE_NAME = 'valorizaciones_cnm'
                          THEN 'esta valorización CNM' ELSE 'este comprobante' END;
  v_ent_old  uuid; v_per_old text;
  v_ent_new  uuid; v_per_new text;
  v_estado   text; v_per_bloq text;
BEGIN
  -- (entidad, periodo) de OLD: existe en DELETE y en UPDATE
  IF TG_OP IN ('DELETE','UPDATE') THEN
    IF TG_TABLE_NAME = 'valorizaciones_cnm' THEN
      v_ent_old := OLD.entidad_id;
    ELSE
      v_ent_old := entidad_de_actividad(
                     COALESCE(OLD.actividad_id,
                       (SELECT cp.actividad_id FROM contrato_producto cp
                         WHERE cp.id = OLD.contrato_producto_id)));
    END IF;
    v_per_old := OLD.periodo;
  END IF;

  -- (entidad, periodo) de NEW: INSERT y UPDATE (en UPDATE puede cambiar de trimestre/actividad)
  IF TG_OP IN ('INSERT','UPDATE') THEN
    IF TG_TABLE_NAME = 'valorizaciones_cnm' THEN
      v_ent_new := NEW.entidad_id;
    ELSE
      v_ent_new := entidad_de_actividad(
                     COALESCE(NEW.actividad_id,
                       (SELECT cp.actividad_id FROM contrato_producto cp
                         WHERE cp.id = NEW.contrato_producto_id)));
    END IF;
    v_per_new := NEW.periodo;
  END IF;

  -- ¿El bloque financiero de OLD o de NEW está en la ruta de aprobación?
  SELECT rc.estado::text, rc.periodo
    INTO v_estado, v_per_bloq
    FROM reporte_cabecera rc
   WHERE rc.tipo_reporte::text = 'trimestral_financiero'
     AND rc.estado::text IN ('enviado','en_revision','aprobado')
     AND (
          (v_ent_old IS NOT NULL AND rc.entidad_id = v_ent_old AND rc.periodo = v_per_old)
       OR (v_ent_new IS NOT NULL AND rc.entidad_id = v_ent_new AND rc.periodo = v_per_new)
     )
   LIMIT 1;

  IF v_estado IS NOT NULL THEN
    RAISE EXCEPTION
      'No se puede % %: el reporte financiero del trimestre % ya está en la ruta de aprobación (estado %). Para corregirlo, la ruta debe observarlo y devolverlo; recién ahí se habilita registrar, editar o eliminar.',
      v_verbo, v_cosa, v_per_bloq, replace(v_estado, '_', ' ');
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_bloquea_imputacion_en_ruta()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_verbo  text := CASE TG_OP WHEN 'DELETE' THEN 'eliminar'
                              WHEN 'INSERT' THEN 'registrar'
                              ELSE 'editar' END;
  v_comp   uuid[];
  v_estado text; v_per_bloq text;
BEGIN
  v_comp := CASE TG_OP
              WHEN 'INSERT' THEN ARRAY[NEW.comprobante_id]
              WHEN 'DELETE' THEN ARRAY[OLD.comprobante_id]
              ELSE ARRAY[OLD.comprobante_id, NEW.comprobante_id] END;

  SELECT rc.estado::text, rc.periodo
    INTO v_estado, v_per_bloq
    FROM comprobantes c
    LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
    JOIN reporte_cabecera rc
      ON rc.entidad_id = entidad_de_actividad(COALESCE(c.actividad_id, cp.actividad_id))
     AND rc.periodo = c.periodo
   WHERE c.id = ANY (v_comp)
     AND rc.tipo_reporte::text = 'trimestral_financiero'
     AND rc.estado::text IN ('enviado','en_revision','aprobado')
   LIMIT 1;

  IF v_estado IS NOT NULL THEN
    RAISE EXCEPTION
      'No se puede % la imputación a remesa de este comprobante: el reporte financiero del trimestre % ya está en la ruta de aprobación (estado %). Para corregirlo, la ruta debe observarlo y devolverlo; recién ahí se habilita registrar, editar o eliminar.',
      v_verbo, v_per_bloq, replace(v_estado, '_', ' ');
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_buscar_inicio(p_entidad_id uuid, p_texto text)
 RETURNS TABLE(tipo text, titulo text, subtitulo text, ruta text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT 'contrato'::text, c.num_contrato, c.proveedor_nombre, '/dashboard/entidad/contratos'::text
  FROM contrato c
  WHERE c.entidad_id = p_entidad_id AND c.is_demo = false
    AND (c.num_contrato ILIKE '%'||p_texto||'%'
         OR c.proveedor_nombre ILIKE '%'||p_texto||'%'
         OR c.objetivo ILIKE '%'||p_texto||'%')
  UNION ALL
  SELECT DISTINCT 'resultado'::text, v.resultado, v.resultado_desc, '/dashboard/entidad/avance'::text
  FROM v_avance_ejecucion v
  WHERE v.entidad_id = p_entidad_id AND v.nivel = 'resultado'
    AND (v.resultado ILIKE '%'||p_texto||'%' OR v.resultado_desc ILIKE '%'||p_texto||'%')
  UNION ALL
  SELECT DISTINCT 'producto'::text, v.producto, v.producto_desc, '/dashboard/entidad/avance'::text
  FROM v_avance_ejecucion v
  WHERE v.entidad_id = p_entidad_id AND v.nivel = 'producto'
    AND (v.producto ILIKE '%'||p_texto||'%' OR v.producto_desc ILIKE '%'||p_texto||'%')
  UNION ALL
  SELECT DISTINCT 'actividad'::text, v.actividad, v.actividad_desc, '/dashboard/entidad/avance'::text
  FROM v_avance_ejecucion v
  WHERE v.entidad_id = p_entidad_id AND v.nivel = 'actividad'
    AND (v.actividad ILIKE '%'||p_texto||'%' OR v.actividad_desc ILIKE '%'||p_texto||'%')
$function$
;

CREATE OR REPLACE FUNCTION public.fn_cargar_avance_operativo(p_entidad_id uuid, p_payload jsonb, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_corte     text := p_payload->>'corte';
  g           jsonb;
  v_act_id    uuid;
  v_ok        int := 0;
  v_ins       int := 0;
  v_huerf     jsonb := '[]'::jsonb;
  v_resueltos uuid[] := '{}';
  v_detalle   jsonb := '[]'::jsonb;
BEGIN
  IF v_corte !~ '^\d{4}-\d{2}$' THEN
    RETURN jsonb_build_object('error','corte debe ser YYYY-MM','corte',v_corte);
  END IF;

  FOR g IN SELECT * FROM jsonb_array_elements(p_payload->'granos')
  LOOP
    SELECT a.id INTO v_act_id
    FROM actividades a
    JOIN productos  p ON p.id = a.producto_id
    JOIN resultados r ON r.id = p.resultado_id
    WHERE r.entidad_id = p_entidad_id
      AND a.codigo = (g->>'ac')
    LIMIT 1;

    IF v_act_id IS NULL THEN
      v_huerf := v_huerf || jsonb_build_object('ac', g->>'ac');
    ELSE
      v_ok := v_ok + 1;
      v_resueltos := v_resueltos || v_act_id;
      v_detalle := v_detalle || jsonb_build_object(
        'ac', g->>'ac', 'actividad_id', v_act_id,
        'ejec_acum', (g->>'ejec_acum')::numeric);
    END IF;
  END LOOP;

  IF NOT p_dry_run AND v_ok > 0 THEN
    DELETE FROM avance_operativo
      WHERE periodo = v_corte AND actividad_id = ANY(v_resueltos);
    INSERT INTO avance_operativo (actividad_id, periodo, ejecutado)
    SELECT (d->>'actividad_id')::uuid, v_corte, (d->>'ejec_acum')::numeric
    FROM jsonb_array_elements(v_detalle) d;
    GET DIAGNOSTICS v_ins = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'entidad_id', p_entidad_id, 'corte', v_corte, 'dry_run', p_dry_run,
    'granos_ok', v_ok, 'insertados', v_ins,
    'huerfanos', v_huerf, 'detalle', v_detalle);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_cargar_ejecucion(p_entidad_id uuid, p_payload jsonb, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_mec        mecanismo_tipo;
  v_ent_nom    text;
  v_corte      date := coalesce(nullif(p_payload->>'corte_historico','')::date, date '2026-03-31');
  v_corte_anx  date := nullif(p_payload->>'corte_anexo','')::date;
  v_tol        numeric := 0.01;
  rec          jsonb;
  k            text;
  vnum         numeric;
  v_act_id     uuid;
  v_rp_id      uuid;
  v_cat_id     uuid;
  v_tg         tipo_gasto_categoria;
  v_fuente     fuente_tipo;
  v_socio      text;
  v_base       numeric;
  v_det        numeric;
  v_h          numeric;
  v_ppto_g     numeric;
  v_ppto_bd    numeric;
  v_mes        date;
  v_periodo    text;
  v_comp_id    uuid;
  v_ej_rows    int;
  n_ok         int := 0;
  n_base       int := 0;
  n_lin_ins    int := 0;
  n_lin_upd    int := 0;
  sum_base     numeric := 0;
  sum_det      numeric := 0;
  sum_h        numeric := 0;
  huerf        text[] := '{}';
  warns        text[] := '{}';
  errs         text[] := '{}';
  granos       jsonb  := '[]'::jsonb;
begin
  -- 0. entidad y mecanismo
  select mecanismo, nombre into v_mec, v_ent_nom from entidades where id = p_entidad_id;
  if v_mec is null then
    return jsonb_build_object('ok', false, 'errores', jsonb_build_array('Entidad no encontrada: '||p_entidad_id));
  end if;
  -- v2 (2026-09-22, decisión Luva): Mec A y Mec B se cargan igual (importe_usd directo desde el anexo:
  -- Anexo 3 en Mec A, Anexo 8.2 en Mec B). Se levanta el guard de v1.
  if v_mec not in ('A'::mecanismo_tipo, 'B'::mecanismo_tipo) then
    return jsonb_build_object('ok', false, 'errores', jsonb_build_array('Mecanismo no soportado: '||v_mec::text));
  end if;

  -- 1. PASADA DE VALIDACIÓN (no escribe)
  create temp table if not exists t_ej (
    ac text, fuente fuente_tipo, socio text, tg tipo_gasto_categoria, cat_id uuid,
    act_id uuid, rp_id uuid, h numeric, base numeric, det numeric, meses jsonb
  ) on commit drop;
  delete from t_ej;

  for rec in select value from jsonb_array_elements(coalesce(p_payload->'granos','[]'::jsonb)) loop
    v_fuente := (rec->>'fuente')::fuente_tipo;
    v_socio  := coalesce(rec->>'socio','');
    v_h      := coalesce(nullif(rec->>'h_control','')::numeric, 0);
    v_ppto_g := nullif(rec->>'ppto_actualizado','')::numeric;

    if rec->>'tg_cat' is null or rec->>'tg_cat' = 'POR_CLASIFICAR' then
      errs := array_append(errs, format('Grano %s/%s: tg_cat POR_CLASIFICAR (label "%s")', rec->>'ac', v_fuente, rec->>'tg_label'));
      continue;
    end if;
    begin
      v_tg := (rec->>'tg_cat')::tipo_gasto_categoria;
    exception when others then
      errs := array_append(errs, format('Grano %s/%s: tg_cat "%s" no existe en enum', rec->>'ac', v_fuente, rec->>'tg_cat'));
      continue;
    end;
    select id into v_cat_id from tipo_gasto_catalogo where mecanismo = v_mec and codigo = rec->>'tg_cat';

    select a.id into v_act_id
      from actividades a join productos p on p.id = a.producto_id
      join resultados r on r.id = p.resultado_id
     where r.entidad_id = p_entidad_id and a.codigo = rec->>'ac';
    if v_act_id is null then
      huerf := array_append(huerf, format('%s/%s/%s: actividad inexistente', rec->>'ac', v_fuente, rec->>'tg_cat'));
      continue;
    end if;

    select id into v_rp_id from recursos_ppto
     where actividad_id = v_act_id and fuente = v_fuente
       and coalesce(nombre_socio,'') = v_socio and tipo_gasto_cat = v_tg;
    if v_rp_id is null then
      huerf := array_append(huerf, format('%s/%s/%s: sin recursos_ppto (planificación no cargada para este grano)', rec->>'ac', v_fuente, rec->>'tg_cat'));
      continue;
    end if;

    select ppto_actualizado_usd into v_ppto_bd from ejecucion where recurso_ppto_id = v_rp_id and fuente = v_fuente;
    if not found then
      huerf := array_append(huerf, format('%s/%s/%s: sin fila en ejecucion', rec->>'ac', v_fuente, rec->>'tg_cat'));
      continue;
    end if;
    if v_ppto_g is not null and v_ppto_bd is not null and abs(v_ppto_g - v_ppto_bd) > v_tol then
      warns := array_append(warns, format('%s/%s/%s: ppto anexo %s ≠ BD %s (no se toca)', rec->>'ac', v_fuente, rec->>'tg_cat', v_ppto_g, v_ppto_bd));
    end if;

    v_base := 0; v_det := 0;
    for k, vnum in select key, value::numeric from jsonb_each_text(coalesce(rec->'meses','{}'::jsonb)) loop
      v_mes := to_date(k||'-01','YYYY-MM-DD');
      if v_mes <= v_corte then v_base := v_base + vnum; else v_det := v_det + vnum; end if;
    end loop;

    if abs((v_base + v_det) - v_h) > v_tol then
      errs := array_append(errs, format('%s/%s/%s: Σmeses %s ≠ h_control %s', rec->>'ac', v_fuente, rec->>'tg_cat', round(v_base+v_det,2), v_h));
      continue;
    end if;

    insert into t_ej values (rec->>'ac', v_fuente, v_socio, v_tg, v_cat_id, v_act_id, v_rp_id, v_h, v_base, v_det, coalesce(rec->'meses','{}'::jsonb));
    n_ok := n_ok + 1; sum_base := sum_base + v_base; sum_det := sum_det + v_det; sum_h := sum_h + v_h;
    granos := granos || jsonb_build_object('ac', rec->>'ac', 'tg_cat', rec->>'tg_cat',
                'base', round(v_base,2), 'detalle', round(v_det,2), 'h_control', v_h, 'ok', true);
  end loop;

  if (p_payload->'control'->>'suma_h') is not null
     and abs(sum_h - (p_payload->'control'->>'suma_h')::numeric) > v_tol then
    errs := array_append(errs, format('Σ h_control de granos válidos %s ≠ control.suma_h %s (¿granos omitidos?)', round(sum_h,2), p_payload->'control'->>'suma_h'));
  end if;

  -- 2. DECISIÓN: dry-run o errores → reporte sin escribir
  if p_dry_run or array_length(errs,1) > 0 or array_length(huerf,1) > 0 then
    return jsonb_build_object(
      'ok', (array_length(errs,1) is null and array_length(huerf,1) is null),
      'escrito', false, 'dry_run', p_dry_run, 'entidad', v_ent_nom, 'mecanismo', v_mec,
      'corte_historico', v_corte, 'corte_anexo', v_corte_anx,
      'granos_ok', n_ok, 'suma_base', round(sum_base,2), 'suma_detalle', round(sum_det,2),
      'suma_h', round(sum_h,2), 'cuadre', abs((sum_base+sum_det)-sum_h) <= v_tol,
      'huerfanos', to_jsonb(huerf), 'warnings', to_jsonb(warns), 'errores', to_jsonb(errs), 'granos', granos);
  end if;

  -- 3. ESCRITURA (solo si todo válido y p_dry_run=false)
  for rec in select to_jsonb(t) from t_ej t loop
    v_rp_id  := (rec->>'rp_id')::uuid;   v_act_id := (rec->>'act_id')::uuid;
    v_fuente := (rec->>'fuente')::fuente_tipo; v_socio := rec->>'socio';
    v_tg     := (rec->>'tg')::tipo_gasto_categoria; v_cat_id := nullif(rec->>'cat_id','')::uuid;

    update ejecucion set avance_acumulado_usd = round((rec->>'base')::numeric, 2)
     where recurso_ppto_id = v_rp_id and fuente = v_fuente;
    get diagnostics v_ej_rows = row_count; n_base := n_base + v_ej_rows;

    for k, vnum in select key, value::numeric from jsonb_each_text(rec->'meses') loop
      v_mes := to_date(k||'-01','YYYY-MM-DD');
      if v_mes <= v_corte then continue; end if;
      v_periodo := extract(year from v_mes)::text || '-Q' || extract(quarter from v_mes)::text;

      select id into v_comp_id from comprobantes
       where actividad_id = v_act_id and fuente = v_fuente
         and coalesce(socio,'') = v_socio and tipo_gasto = v_tg
         and clase_doc = 'RESUMEN_MENSUAL' and num_doc = k;
      if v_comp_id is null then
        insert into comprobantes (actividad_id, fuente, socio, periodo, fecha, clase_doc, num_doc,
                                  concepto, importe_usd, is_demo, tipo_gasto, tipo_gasto_cat_id)
        values (v_act_id, v_fuente, nullif(v_socio,''), v_periodo,
                (v_mes + interval '1 month - 1 day')::date, 'RESUMEN_MENSUAL', k,
                'Resumen mensual Anexo '||case when v_mec='A'::mecanismo_tipo then '3' else '8.2' end||' · corte '||coalesce(v_corte_anx::text,'?'),
                round(vnum,2), false, v_tg, v_cat_id);
        n_lin_ins := n_lin_ins + 1;
      else
        update comprobantes set importe_usd = round(vnum,2), periodo = v_periodo,
               fecha = (v_mes + interval '1 month - 1 day')::date,
               concepto = 'Resumen mensual Anexo '||case when v_mec='A'::mecanismo_tipo then '3' else '8.2' end||' · corte '||coalesce(v_corte_anx::text,'?'),
               tipo_gasto_cat_id = v_cat_id
         where id = v_comp_id;
        n_lin_upd := n_lin_upd + 1;
      end if;
    end loop;
  end loop;

  -- ── ENGANCHE: refrescar resumen materializado en la misma transacción (solo camino de escritura) ──
  perform fn_refrescar_resumen_avance();

  return jsonb_build_object(
    'ok', true, 'escrito', true, 'dry_run', false, 'entidad', v_ent_nom, 'mecanismo', v_mec,
    'corte_historico', v_corte, 'corte_anexo', v_corte_anx,
    'granos_ok', n_ok, 'baseline_actualizados', n_base,
    'lineas_insertadas', n_lin_ins, 'lineas_actualizadas', n_lin_upd,
    'suma_base', round(sum_base,2), 'suma_detalle', round(sum_det,2), 'suma_h', round(sum_h,2),
    'warnings', to_jsonb(warns), 'granos', granos);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_cargar_planificacion(p_entidad_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_mec       text;
  v_mec_enum  mecanismo_tipo;
  v_is_demo   boolean;
  v_ent_nom   text;
  rec  jsonb;
  v_res_id uuid; v_prod_id uuid; v_act_id uuid; v_rp_id uuid; v_cat_id uuid;
  v_manual boolean;
  k text; vnum numeric; tri jsonb; cr_id uuid; pt_id uuid; per_id uuid;
  c_res int:=0; u_res int:=0; c_prod int:=0; u_prod int:=0; c_act int:=0; u_act int:=0;
  c_rp int:=0; u_rp int:=0; s_rp int:=0; o_rp int:=0;
  c_cr int:=0; u_cr int:=0; c_pt int:=0; u_pt int:=0; c_per int:=0; u_per int:=0;
  c_ej int:=0;
  warn text[] := '{}';
begin
  select mecanismo, mecanismo::text, is_demo, nombre
    into v_mec_enum, v_mec, v_is_demo, v_ent_nom
  from entidades where id = p_entidad_id;
  if v_mec is null then raise exception 'Entidad % no existe', p_entidad_id; end if;

  -- ── A6.1: jerarquía + cronograma ──
  for rec in select value from jsonb_array_elements(coalesce(p_payload->'a6_1','[]'::jsonb)) loop
    select id into v_res_id from resultados where entidad_id=p_entidad_id and codigo=rec->>'rc';
    if v_res_id is null then
      insert into resultados(entidad_id,codigo,descripcion,es_marco_logico,is_demo)
      values (p_entidad_id, rec->>'rc', rec->>'rd', true, v_is_demo) returning id into v_res_id;
      c_res:=c_res+1;
    else
      update resultados set descripcion=rec->>'rd' where id=v_res_id; u_res:=u_res+1;
    end if;

    select id into v_prod_id from productos where resultado_id=v_res_id and codigo=rec->>'pc';
    if v_prod_id is null then
      insert into productos(resultado_id,codigo,descripcion,is_demo)
      values (v_res_id, rec->>'pc', rec->>'pd', v_is_demo) returning id into v_prod_id;
      c_prod:=c_prod+1;
    else
      update productos set descripcion=rec->>'pd' where id=v_prod_id; u_prod:=u_prod+1;
    end if;

    select id into v_act_id from actividades where producto_id=v_prod_id and codigo=rec->>'ac';
    if v_act_id is null then
      insert into actividades(producto_id,codigo,descripcion,medio_verificacion,unidad_medida,
                              meta_total,requiere_reporte_tecnico,is_demo)
      values (v_prod_id, rec->>'ac', rec->>'ad', rec->>'medio', rec->>'unidad',
              nullif(rec->>'meta','')::numeric, true, v_is_demo) returning id into v_act_id;
      c_act:=c_act+1;
    else
      update actividades set descripcion=rec->>'ad', medio_verificacion=rec->>'medio',
             unidad_medida=rec->>'unidad', meta_total=nullif(rec->>'meta','')::numeric
       where id=v_act_id; u_act:=u_act+1;
    end if;

    for k, vnum in select key, value::numeric from jsonb_each_text(coalesce(rec->'cronograma','{}'::jsonb)) loop
      select id into cr_id from cronograma where actividad_id=v_act_id and periodo=k;
      if cr_id is null then
        insert into cronograma(actividad_id,periodo,meta_programada,is_demo)
        values (v_act_id, k, vnum, v_is_demo); c_cr:=c_cr+1;
      else
        update cronograma set meta_programada=vnum where id=cr_id; u_cr:=u_cr+1;
      end if;
    end loop;
  end loop;

  -- ── A6.2/A6.3/A6.4: recursos + presupuesto trimestral ──
  for rec in select value from jsonb_array_elements(
        coalesce(p_payload->'a6_2','[]'::jsonb) ||
        coalesce(p_payload->'a6_3','[]'::jsonb) ||
        coalesce(p_payload->'a6_4','[]'::jsonb)) loop

    if coalesce(nullif(rec->>'total','')::numeric, 0) = 0 then s_rp:=s_rp+1; continue; end if;

    select a.id into v_act_id from actividades a
      join productos p on p.id=a.producto_id
      join resultados r on r.id=p.resultado_id
     where r.entidad_id=p_entidad_id and a.codigo=rec->>'ac';
    if v_act_id is null then
      warn:=array_append(warn,'Actividad '||(rec->>'ac')||' inexistente; recurso omitido'); continue;
    end if;

    select id into v_cat_id from tipo_gasto_catalogo
     where mecanismo=v_mec_enum and codigo=rec->>'tg_cat';

    select id, clasificacion_manual into v_rp_id, v_manual from recursos_ppto
     where actividad_id=v_act_id
       and fuente=(rec->>'fuente')::fuente_tipo
       and coalesce(nombre_socio,'')=coalesce(rec->>'socio','')
       and tipo_gasto_cat=(rec->>'tg_cat')::tipo_gasto_categoria;

    if v_rp_id is not null and v_manual then o_rp:=o_rp+1; continue; end if;

    if v_rp_id is null then
      insert into recursos_ppto(actividad_id,fuente,nombre_socio,tipo_gasto,tipo_gasto_cat,
              tipo_gasto_cat_id,unidad_medida,costo_unitario_usd,cantidad,total_ppto_usd,
              is_demo,clasificacion_manual)
      values (v_act_id,(rec->>'fuente')::fuente_tipo, nullif(rec->>'socio',''), rec->>'tg_label',
              (rec->>'tg_cat')::tipo_gasto_categoria, v_cat_id, nullif(rec->>'unidad',''),
              nullif(rec->>'costo','')::numeric, nullif(rec->>'cant','')::numeric,
              nullif(rec->>'total','')::numeric, v_is_demo, false) returning id into v_rp_id;
      c_rp:=c_rp+1;
    else
      update recursos_ppto set tipo_gasto=rec->>'tg_label', tipo_gasto_cat_id=v_cat_id,
             unidad_medida=nullif(rec->>'unidad',''), costo_unitario_usd=nullif(rec->>'costo','')::numeric,
             cantidad=nullif(rec->>'cant','')::numeric, total_ppto_usd=nullif(rec->>'total','')::numeric
       where id=v_rp_id; u_rp:=u_rp+1;
    end if;

    for k, tri in select key, value from jsonb_each(coalesce(rec->'trimestral','{}'::jsonb)) loop
      select id into pt_id from ppto_trimestral where recurso_ppto_id=v_rp_id and periodo=k;
      if pt_id is null then
        insert into ppto_trimestral(recurso_ppto_id,periodo,cantidad,ppto_usd,is_demo)
        values (v_rp_id, k, nullif(tri->>'cant','')::numeric, nullif(tri->>'ppto','')::numeric, v_is_demo);
        c_pt:=c_pt+1;
      else
        update ppto_trimestral set cantidad=nullif(tri->>'cant','')::numeric,
               ppto_usd=nullif(tri->>'ppto','')::numeric where id=pt_id; u_pt:=u_pt+1;
      end if;
    end loop;
  end loop;

  -- ── Perfiles CNM (upsert por entidad+puesto) ──
  for rec in select value from jsonb_array_elements(coalesce(p_payload->'perfiles','[]'::jsonb)) loop
    select id into per_id from perfiles_cnm where entidad_id=p_entidad_id and puesto=rec->>'puesto';
    if per_id is null then
      insert into perfiles_cnm(entidad_id,entidad_nombre,tipo_puesto,puesto,perfil_academico,
              perfil_profesional,funciones,pct_dedicacion,tipo_contrato,unidad_medida,cantidad,
              costo_unitario_usd,costo_total_usd,is_demo)
      values (p_entidad_id, coalesce(nullif(rec->>'entidad',''),v_ent_nom), nullif(rec->>'tipo_puesto',''),
              rec->>'puesto', nullif(rec->>'perfil_acad',''), nullif(rec->>'perfil_prof',''),
              nullif(rec->>'funciones',''), nullif(rec->>'pct','')::numeric, nullif(rec->>'tipo_contrato',''),
              nullif(rec->>'unidad',''), nullif(rec->>'cant','')::numeric,
              nullif(rec->>'costo','')::numeric, nullif(rec->>'total','')::numeric, v_is_demo);
      c_per:=c_per+1;
    else
      update perfiles_cnm set tipo_puesto=nullif(rec->>'tipo_puesto',''),
             perfil_academico=nullif(rec->>'perfil_acad',''), perfil_profesional=nullif(rec->>'perfil_prof',''),
             funciones=nullif(rec->>'funciones',''), pct_dedicacion=nullif(rec->>'pct','')::numeric,
             tipo_contrato=nullif(rec->>'tipo_contrato',''), unidad_medida=nullif(rec->>'unidad',''),
             cantidad=nullif(rec->>'cant','')::numeric, costo_unitario_usd=nullif(rec->>'costo','')::numeric,
             costo_total_usd=nullif(rec->>'total','')::numeric where id=per_id; u_per:=u_per+1;
    end if;
  end loop;

  -- ── Ejecución: sembrar fila base (punto cero) por recurso sin ejecución ──
  insert into ejecucion (recurso_ppto_id, fuente, ppto_original_usd, reasignacion_1, reasignacion_2,
          ppto_actualizado_usd, avance_acumulado_usd, saldo_usd, saldo_comprometido, saldo_pendiente, is_demo)
  select rp.id, rp.fuente, rp.total_ppto_usd, 0, 0, rp.total_ppto_usd, 0, rp.total_ppto_usd, null, null, v_is_demo
  from recursos_ppto rp
  join actividades a on a.id = rp.actividad_id
  join productos p on p.id = a.producto_id
  join resultados r on r.id = p.resultado_id
  where r.entidad_id = p_entidad_id
    and not exists (select 1 from ejecucion ej where ej.recurso_ppto_id = rp.id);
  get diagnostics c_ej = row_count;

  -- ── ENGANCHE: refrescar resumen materializado en la misma transacción ──
  perform fn_refrescar_resumen_avance();

  return jsonb_build_object(
    'entidad', v_ent_nom,
    'resultados',  jsonb_build_object('ins',c_res,'upd',u_res),
    'productos',   jsonb_build_object('ins',c_prod,'upd',u_prod),
    'actividades', jsonb_build_object('ins',c_act,'upd',u_act),
    'cronograma',  jsonb_build_object('ins',c_cr,'upd',u_cr),
    'recursos',    jsonb_build_object('ins',c_rp,'upd',u_rp,'omit_cero',s_rp,'omit_manual',o_rp),
    'trimestral',  jsonb_build_object('ins',c_pt,'upd',u_pt),
    'perfiles',    jsonb_build_object('ins',c_per,'upd',u_per),
    'ejecucion',   jsonb_build_object('ins',c_ej),
    'advertencias', to_jsonb(warn)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.fn_cerrar_encuesta(p_encuesta_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_admin() THEN RAISE EXCEPTION 'Solo el administrador puede cerrar encuestas.'; END IF;
  UPDATE public.encuesta SET estado = 'cerrada', cerrada_at = now()
   WHERE id = p_encuesta_id AND estado = 'publicada';
  IF NOT FOUND THEN RAISE EXCEPTION 'Solo se cierra una encuesta publicada.'; END IF;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_check_linea_comprobante()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(NEW.is_demo, false) OR NEW.clase_doc = 'RESUMEN_MENSUAL' OR NEW.actividad_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.tipo_gasto IS NULL THEN
    RAISE EXCEPTION 'Indica el tipo de gasto del comprobante.';
  END IF;

  IF NEW.fuente = 'SECO'::fuente_tipo THEN
    IF NOT EXISTS (SELECT 1 FROM recursos_ppto rp
                   WHERE rp.actividad_id = NEW.actividad_id AND rp.fuente = NEW.fuente
                     AND rp.tipo_gasto_cat::text = NEW.tipo_gasto::text) THEN
      RAISE EXCEPTION 'No existe la línea SECO de "%" en esta actividad. Primero reasigna hacia esa línea y después registra el comprobante.', NEW.tipo_gasto;
    END IF;
  ELSE
    IF NULLIF(btrim(NEW.socio), '') IS NULL THEN
      RAISE EXCEPTION 'En contrapartida el comprobante debe indicar a qué socio corresponde.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM recursos_ppto rp
                   WHERE rp.actividad_id = NEW.actividad_id AND rp.fuente = NEW.fuente
                     AND rp.nombre_socio = btrim(NEW.socio)
                     AND rp.tipo_gasto_cat::text = NEW.tipo_gasto::text) THEN
      RAISE EXCEPTION 'No existe la línea de % del socio "%" en "%" para esta actividad. Primero reasigna hacia esa línea y después registra el comprobante.', NEW.fuente, btrim(NEW.socio), NEW.tipo_gasto;
    END IF;
    NEW.socio := btrim(NEW.socio);
  END IF;

  IF NEW.fecha IS NOT NULL AND NEW.fecha < DATE '2026-07-01'
     AND NULLIF(btrim(NEW.nota_regularizacion), '') IS NULL THEN
    RAISE EXCEPTION 'El comprobante es anterior al corte del 30 de junio de 2026: registra una nota de regularización que explique por qué se reporta ahora.';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_check_linea_valorizacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_mec    mecanismo_tipo;
  v_codigo text;
BEGIN
  -- fecha de inicio obligatoria (INSERT) y no se puede vaciar (UPDATE)
  IF NEW.fecha_inicio IS NULL
     AND (TG_OP = 'INSERT' OR OLD.fecha_inicio IS NOT NULL) THEN
    RAISE EXCEPTION 'Indica la fecha de inicio de la valorización';
  END IF;

  -- regularización: gasto anterior al 2026-07-01 exige nota (>= 10 caracteres)
  IF TG_OP = 'INSERT'
     OR NEW.fecha_inicio        IS DISTINCT FROM OLD.fecha_inicio
     OR NEW.fecha_fin           IS DISTINCT FROM OLD.fecha_fin
     OR NEW.nota_regularizacion IS DISTINCT FROM OLD.nota_regularizacion THEN
    IF coalesce(NEW.fecha_fin, NEW.fecha_inicio) < DATE '2026-07-01'
       AND length(btrim(coalesce(NEW.nota_regularizacion, ''))) < 10 THEN
      RAISE EXCEPTION 'Regularización: indica en la nota por qué registras un gasto de otro periodo';
    END IF;
  END IF;

  SELECT e.mecanismo INTO v_mec
  FROM actividades a
  JOIN productos p  ON p.id = a.producto_id
  JOIN resultados r ON r.id = p.resultado_id
  JOIN entidades e  ON e.id = r.entidad_id
  WHERE a.id = NEW.actividad_id;

  -- tipo: código del catálogo (o etiqueta traducida)
  SELECT codigo INTO v_codigo FROM tipo_gasto_catalogo
  WHERE mecanismo = v_mec AND codigo = NEW.tipo_gasto;
  IF v_codigo IS NULL THEN
    SELECT codigo INTO v_codigo FROM tipo_gasto_catalogo
    WHERE mecanismo = v_mec AND lower(etiqueta) = lower(btrim(NEW.tipo_gasto));
  END IF;
  IF v_codigo IS NULL THEN
    RAISE EXCEPTION 'El tipo "%" no está en el catálogo del mecanismo %.', NEW.tipo_gasto, v_mec;
  END IF;
  NEW.tipo_gasto := v_codigo;
  NEW.socio := btrim(NEW.socio);

  IF NOT EXISTS (SELECT 1 FROM recursos_ppto rp
                 WHERE rp.actividad_id = NEW.actividad_id AND rp.fuente = 'CNM'::fuente_tipo
                   AND rp.nombre_socio = NEW.socio AND rp.tipo_gasto_cat::text = v_codigo) THEN
    RAISE EXCEPTION 'No existe la línea CNM del socio "%" en "%" para esta actividad. Primero reasigna hacia esa línea y después registra la valorización.', NEW.socio, v_codigo;
  END IF;

  -- [BD-1 C2] captura en soles con TC digitado (Carmen, 4-nov-2026): si llega el TC,
  -- el soles manda y el USD se deriva; si no llega, se respeta el registro en USD (histórico).
  IF NEW.tipo_cambio IS NOT NULL THEN
    IF NEW.tipo_cambio <= 0 THEN
      RAISE EXCEPTION 'El tipo de cambio debe ser mayor a 0';
    END IF;
    IF coalesce(NEW.costo_unitario_soles, 0) <= 0 OR coalesce(NEW.cantidad, 0) <= 0 THEN
      RAISE EXCEPTION 'Registra la valorización en soles: costo unitario en soles y cantidad mayores a 0';
    END IF;
    NEW.importe_soles      := round(NEW.costo_unitario_soles * NEW.cantidad, 2);
    NEW.costo_unitario_usd := round(NEW.costo_unitario_soles / NEW.tipo_cambio, 4);
    NEW.importe_usd        := round(NEW.importe_soles / NEW.tipo_cambio, 2);
  ELSIF TG_OP = 'INSERT' AND v_mec = 'B'::mecanismo_tipo AND fn_param_bool('contrapartida.cnm_en_soles') THEN
    RAISE EXCEPTION 'Registra la valorización en soles e indica el tipo de cambio con que la valorizas en USD';
  END IF;

  -- importe USD derivado si llega vacío (A y B)
  IF NEW.importe_usd IS NULL AND NEW.costo_unitario_usd IS NOT NULL AND NEW.cantidad IS NOT NULL THEN
    NEW.importe_usd := round(NEW.costo_unitario_usd * NEW.cantidad, 2);
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- nombre de la persona: al menos 2 letras tras btrim (A y B)
    IF length(regexp_replace(btrim(coalesce(NEW.nombre_persona, '')), '[^[:alpha:]]', '', 'g')) < 2 THEN
      RAISE EXCEPTION 'Escribe el nombre de la persona (al menos 2 letras)';
    END IF;
    -- CNM se registra en USD en ambos mecanismos
    IF coalesce(NEW.costo_unitario_usd, 0) <= 0 OR coalesce(NEW.importe_usd, 0) <= 0 THEN
      RAISE EXCEPTION 'Registra la valorización en USD: costo unitario y cantidad mayores a 0';
    END IF;
  ELSIF v_mec = 'A'::mecanismo_tipo AND NEW.importe_usd IS NULL THEN
    -- regla previa de Mec A en UPDATE, conservada
    RAISE EXCEPTION 'Registra la valorización en USD: costo unitario y cantidad mayores a 0';
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_check_producto_cerrado()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_num_contrato text;
  v_num_producto integer;
BEGIN
  IF NEW.contrato_producto_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.contrato_producto_id IS NOT DISTINCT FROM OLD.contrato_producto_id THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM comprobantes x
              WHERE x.contrato_producto_id = NEW.contrato_producto_id
                AND x.cierra_producto
                AND x.id <> NEW.id) THEN
    SELECT c.num_contrato, cp.num_producto
      INTO v_num_contrato, v_num_producto
      FROM contrato_producto cp
      JOIN contrato c ON c.id = cp.contrato_id
     WHERE cp.id = NEW.contrato_producto_id;

    RAISE EXCEPTION
      'El producto % del contrato % ya está cerrado: otro comprobante está marcado como el último de ese producto. Para registrar este comprobante, primero desmarque "cierra producto" en el comprobante que lo cerró.',
      v_num_producto, v_num_contrato;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_check_sobrecompromiso_contrato_producto()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_mecanismo   mecanismo_tipo;
  v_entidad     uuid;
  v_codigo      text;
  v_disponible  numeric;
  v_n_socios    int;
  v_socio       text;
  v_tc          numeric;
  v_monto_eval  numeric;
  v_old_eval    numeric := 0;
  v_misma_linea boolean := false;
BEGIN
  SELECT mecanismo, entidad_id INTO v_mecanismo, v_entidad FROM contrato WHERE id = NEW.contrato_id;
  SELECT codigo INTO v_codigo FROM tipo_gasto_catalogo WHERE id = NEW.tipo_gasto_cat_id;

  -- 1. Contrapartida monetaria: el producto pertenece a un socio (ambos mecanismos)
  IF NEW.fuente = 'CM'::fuente_tipo AND NEW.nombre_socio IS NULL THEN
    SELECT count(DISTINCT rp.nombre_socio), min(rp.nombre_socio)
      INTO v_n_socios, v_socio
    FROM recursos_ppto rp
    WHERE rp.actividad_id = NEW.actividad_id
      AND rp.fuente = NEW.fuente
      AND rp.tipo_gasto_cat::text = v_codigo;

    IF v_n_socios = 1 THEN
      NEW.nombre_socio := v_socio;
    ELSIF v_n_socios > 1 THEN
      RAISE EXCEPTION 'Contrapartida monetaria: la actividad tiene % socios con ese tipo de gasto. Indica a qué socio corresponde el producto.', v_n_socios;
    END IF;
  END IF;

  -- Producto ya ejecutado antes del corte: su monto está en la carga histórica, no controla
  IF NEW.ejecutado_pre_corte THEN
    RETURN NEW;
  END IF;

  -- El monto viejo solo libera saldo si comprometía esta misma línea
  IF TG_OP = 'UPDATE' THEN
    v_misma_linea := NOT OLD.ejecutado_pre_corte
      AND OLD.actividad_id      = NEW.actividad_id
      AND OLD.fuente            = NEW.fuente
      AND OLD.tipo_gasto_cat_id = NEW.tipo_gasto_cat_id
      AND (NEW.fuente = 'SECO'::fuente_tipo OR OLD.nombre_socio IS NOT DISTINCT FROM NEW.nombre_socio);
  END IF;

  -- 2. Monto a evaluar en USD, por mecanismo (e importe viejo en UPDATE de la misma línea)
  IF v_mecanismo = 'A'::mecanismo_tipo THEN
    IF NEW.monto_usd IS NULL THEN
      RAISE EXCEPTION 'Mecanismo A: monto_usd es obligatorio en contrato_producto (valor digitado).';
    END IF;
    v_monto_eval := NEW.monto_usd;
    IF v_misma_linea THEN
      v_old_eval := COALESCE(OLD.monto_usd, 0::numeric);
    END IF;
  ELSE
    -- Mecanismo B: contrato en soles, convertido con el TC del contrato [TC-CONTRATO]
    -- (remesa en uso al registrar, o el elegido por la entidad); respaldo: última remesa.
    -- Debe ser el MISMO TC que usan v_comprometido_linea y v_comprometido_grano.
    IF NEW.monto_soles IS NULL THEN
      RAISE EXCEPTION 'Mecanismo B: monto_soles es obligatorio en contrato_producto.';
    END IF;
    SELECT COALESCE(c.tc_referencia, t.tc_ultima_remesa) INTO v_tc
    FROM contrato c
    LEFT JOIN v_tc_ultima_remesa t ON t.entidad_id = c.entidad_id
    WHERE c.id = NEW.contrato_id;
    IF v_tc IS NULL OR v_tc <= 0::numeric THEN
      RAISE EXCEPTION 'Mecanismo B: registra primero la remesa de la entidad; el monto del contrato se convierte a dólares con el tipo de cambio de esa remesa.';
    END IF;
    v_monto_eval := round(NEW.monto_soles / v_tc, 2);
    IF v_misma_linea THEN
      v_old_eval := round(COALESCE(OLD.monto_soles, 0::numeric) / v_tc, 2);
    END IF;
  END IF;

  -- 3. Disponible real de la línea (ya descuenta ejecutado y comprometido, incluido
  --    el monto viejo de ESTE producto si estaba en la misma línea)
  SELECT sum(ls.saldo_usd) INTO v_disponible
  FROM v_linea_saldo ls
  WHERE ls.actividad_id = NEW.actividad_id
    AND ls.fuente = NEW.fuente
    AND ls.tipo_gasto_cat::text = v_codigo
    AND (NEW.fuente = 'SECO'::fuente_tipo OR ls.nombre_socio IS NOT DISTINCT FROM NEW.nombre_socio);

  -- 4. Sin línea
  IF v_disponible IS NULL THEN
    RAISE EXCEPTION 'No existe la línea de presupuesto para esta actividad, fuente y tipo de gasto%. Primero reasigna hacia esa línea.',
      CASE WHEN NEW.nombre_socio IS NOT NULL THEN ' (socio ' || NEW.nombre_socio || ')' ELSE '' END;
  END IF;

  -- 5. Sobrecompromiso (en UPDATE de la misma línea solo el incremento debe caber)
  IF v_monto_eval > v_disponible + v_old_eval + 0.005 THEN
    RAISE EXCEPTION 'Sobrecompromiso bloqueado: el producto (USD %) supera el disponible de la línea (USD %). Reasigna primero.',
      round(v_monto_eval, 2), round(v_disponible + v_old_eval, 2);
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_check_sobrecompromiso_tc_contrato()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
BEGIN
  IF NEW.mecanismo <> 'B' OR NEW.moneda <> 'PEN'
     OR OLD.tc_referencia IS NULL OR NEW.tc_referencia IS NULL
     OR NEW.tc_referencia = OLD.tc_referencia THEN
    RETURN NULL;
  END IF;

  FOR r IN
    WITH pend AS (
      SELECT es.actividad_id, es.fuente, cat.codigo AS tg,
             CASE WHEN es.fuente = 'SECO' THEN '' ELSE coalesce(cp.nombre_socio, '') END AS socio_llave,
             sum(es.saldo_soles) AS soles
      FROM v_entregable_saldo es
      JOIN contrato_producto cp ON cp.id = es.contrato_producto_id
      JOIN tipo_gasto_catalogo cat ON cat.id = es.tipo_gasto_cat_id
      WHERE es.contrato_id = NEW.id AND es.saldo_moneda > 0
      GROUP BY 1, 2, 3, 4
    )
    SELECT p.fuente, p.tg, p.socio_llave,
           round(p.soles / NEW.tc_referencia - p.soles / OLD.tc_referencia, 2) AS delta,
           l.saldo
    FROM pend p
    LEFT JOIN LATERAL (
      SELECT sum(ls.saldo_usd) AS saldo
      FROM v_linea_saldo ls
      WHERE ls.actividad_id = p.actividad_id AND ls.fuente = p.fuente
        AND ls.tipo_gasto_cat::text = p.tg
        AND (CASE WHEN ls.fuente = 'SECO' THEN '' ELSE coalesce(ls.nombre_socio, '') END) = p.socio_llave
    ) l ON true
  LOOP
    IF r.delta > 0.005 AND coalesce(r.saldo, 0) < -0.005 THEN
      RAISE EXCEPTION 'No se puede cambiar el tipo de cambio a %: los productos pendientes de este contrato pasan a costar USD % más y la línea % de "%"% queda sobrecomprometida en USD %. Reasigna primero.',
        NEW.tc_referencia, r.delta, r.fuente, r.tg,
        CASE WHEN r.socio_llave <> '' THEN ' (socio ' || r.socio_llave || ')' ELSE '' END,
        round(-r.saldo, 2);
    END IF;
  END LOOP;

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_check_sobregiro_entregable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_monto     numeric;
  v_monto_usd numeric;
  v_moneda    text;
  v_marcado   boolean;
  v_otros     numeric;
  v_nuevo     numeric;
BEGIN
  IF NEW.contrato_producto_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT cp.monto_soles, cp.monto_usd, cp.ejecutado_pre_corte, c.moneda
    INTO v_monto, v_monto_usd, v_marcado, v_moneda
  FROM contrato_producto cp
  JOIN contrato c ON c.id = cp.contrato_id
  WHERE cp.id = NEW.contrato_producto_id;

  -- Producto marcado como ejecutado antes del corte: su pago ya esta contado
  -- en la carga historica de acumulados. Registrar un comprobante aqui
  -- duplicaria el ejecutado.
  IF v_marcado THEN
    RAISE EXCEPTION
      'Este entregable esta marcado como ya ejecutado antes del corte: su pago ya fue registrado en la carga historica y no admite comprobantes.';
  END IF;

  -- Contrato en dolares: el saldo del entregable se controla en USD.
  IF v_moneda = 'USD' THEN
    SELECT COALESCE(SUM(COALESCE(importe_usd, 0)), 0) INTO v_otros
    FROM comprobantes
    WHERE contrato_producto_id = NEW.contrato_producto_id
      AND id <> NEW.id;

    v_nuevo := COALESCE(NEW.importe_usd, 0);

    IF v_otros + v_nuevo > v_monto_usd THEN
      RAISE EXCEPTION
        'Sobregiro de entregable: ya pagado US$% + este pago US$% = US$% supera el monto contratado de US$%. Ese entregable ya no tiene saldo para este pago.',
        round(v_otros,2), round(v_nuevo,2), round(v_otros+v_nuevo,2), round(v_monto_usd,2);
    END IF;

    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(
           COALESCE(valor_venta_soles, importe_soles - COALESCE(igv_soles,0))
         ), 0) INTO v_otros
  FROM comprobantes
  WHERE contrato_producto_id = NEW.contrato_producto_id
    AND id <> NEW.id;

  v_nuevo := COALESCE(NEW.valor_venta_soles, NEW.importe_soles - COALESCE(NEW.igv_soles,0));

  IF v_otros + v_nuevo > v_monto THEN
    RAISE EXCEPTION
      'Sobregiro de entregable: ya pagado S/% + este pago S/% = S/% supera el monto contratado de S/%. Ese entregable ya no tiene saldo para este pago.',
      round(v_otros,2), round(v_nuevo,2), round(v_otros+v_nuevo,2), round(v_monto,2);
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_check_tipo_gasto_mecanismo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_mec_contrato mecanismo_tipo;
  v_mec_catalogo mecanismo_tipo;
BEGIN
  SELECT mecanismo INTO v_mec_contrato FROM contrato            WHERE id = NEW.contrato_id;
  SELECT mecanismo INTO v_mec_catalogo FROM tipo_gasto_catalogo WHERE id = NEW.tipo_gasto_cat_id;
  IF v_mec_catalogo IS DISTINCT FROM v_mec_contrato THEN
    RAISE EXCEPTION
      'tipo_gasto (mecanismo %) no corresponde al mecanismo % del contrato',
      v_mec_catalogo, v_mec_contrato;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_contrato_registra_conversion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_nombre text;
  v_perfil public.perfil_usuario;
BEGIN
  IF NEW.tdr_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.tdr_id IS NOT DISTINCT FROM OLD.tdr_id THEN
    RETURN NULL;
  END IF;
  IF v_uid IS NOT NULL THEN
    SELECT nombre, perfil INTO v_nombre, v_perfil FROM usuarios WHERE id = v_uid;
  END IF;
  INSERT INTO tdr_evento (tdr_id, perfil, accion, actor_id, actor_nombre, comentarios, is_demo)
  VALUES (NEW.tdr_id, v_perfil, 'convertido', v_uid, v_nombre,
          'Contrato ' || NEW.num_contrato, NEW.is_demo);
  RETURN NULL;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_contrato_tc_defecto()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
BEGIN
  IF NEW.moneda = 'USD' THEN
    NEW.tc_remesa_id := NULL;
    NEW.tc_origen    := NULL;
    NEW.tc_nota      := NULL;
    RETURN NEW;
  END IF;

  IF NEW.mecanismo = 'B' AND NEW.tc_referencia IS NULL THEN
    IF TG_OP = 'UPDATE' AND OLD.tc_referencia IS NOT NULL AND OLD.entidad_id = NEW.entidad_id THEN
      NEW.tc_referencia := OLD.tc_referencia;
      NEW.tc_remesa_id  := OLD.tc_remesa_id;
      NEW.tc_origen     := OLD.tc_origen;
      NEW.tc_nota       := OLD.tc_nota;
    ELSE
      SELECT * INTO r FROM fn_tc_remesa_en_uso(NEW.entidad_id);
      IF FOUND THEN
        NEW.tc_referencia := r.tc;
        NEW.tc_remesa_id  := r.desembolso_id;
        NEW.tc_origen     := 'remesa';
        NEW.tc_nota       := NULL;
      END IF;
      -- Sin remesa: queda NULL y el control de sobrecompromiso pide registrar la remesa.
    END IF;
    RETURN NEW;
  END IF;

  -- Si cambió el TC pero no vinieron remesa/origen nuevos, se vuelven a deducir.
  IF TG_OP = 'UPDATE' AND NEW.tc_referencia IS DISTINCT FROM OLD.tc_referencia
     AND NEW.tc_origen IS NOT DISTINCT FROM OLD.tc_origen
     AND NEW.tc_remesa_id IS NOT DISTINCT FROM OLD.tc_remesa_id THEN
    NEW.tc_origen    := NULL;
    NEW.tc_remesa_id := NULL;
  END IF;

  IF NEW.tc_referencia IS NOT NULL AND NEW.tc_origen IS NULL THEN
    IF NEW.mecanismo = 'A' THEN
      NEW.tc_origen := 'sunat';
    ELSE
      SELECT d.id INTO NEW.tc_remesa_id
      FROM desembolsos d
      WHERE d.entidad_id = NEW.entidad_id AND d.tipo_cambio = NEW.tc_referencia
      ORDER BY d.fecha ASC
      LIMIT 1;
      NEW.tc_origen := CASE WHEN NEW.tc_remesa_id IS NOT NULL THEN 'remesa' ELSE 'manual' END;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_contrato_tiene_comprobantes(p_contrato_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM comprobantes c
    JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
    WHERE cp.contrato_id = p_contrato_id
  );
$function$
;

CREATE OR REPLACE FUNCTION public.fn_contrato_valida_tdr()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tdr public.tdr;
BEGIN
  IF NEW.tdr_id IS NOT NULL THEN
    IF TG_OP = 'UPDATE' AND NEW.tdr_id IS NOT DISTINCT FROM OLD.tdr_id THEN
      RETURN NEW;
    END IF;
    SELECT * INTO v_tdr FROM tdr WHERE id = NEW.tdr_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'El TDR indicado no existe';
    END IF;
    -- [BD-1 C6] contratos de Mec A y Mec B pueden nacer de un TDR aprobado
    IF v_tdr.entidad_id <> NEW.entidad_id THEN
      RAISE EXCEPTION 'El TDR pertenece a otra entidad';
    END IF;
    IF v_tdr.estado <> 'aprobado' THEN
      RAISE EXCEPTION 'El TDR aun no esta aprobado (estado %)', v_tdr.estado;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.mecanismo = 'B'
     AND auth.uid() IS NOT NULL AND NOT is_admin()
     AND NOT fn_param_bool('contratos.puerta_directa_b') THEN
    RAISE EXCEPTION 'Los contratos del Mecanismo B se registran a partir de un TDR aprobado';
  END IF;
  RETURN NEW;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_crear_entidades_ficticias(p_email_a text DEFAULT 'mecanismoa@secompetitivo.app'::text, p_email_b text DEFAULT 'mecanismob@secompetitivo.app'::text, p_core_usuario_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid_a uuid; v_uid_b uuid;
  v_ea uuid; v_eb uuid;
  v_ent uuid; v_mec mecanismo_tipo;
  v_res uuid[]; v_prod uuid[]; v_act uuid[];
  v_rid uuid; v_pid uuid; v_aid uuid;
  v_r0 uuid; v_p0 uuid; v_a0 uuid;
  v_actdef jsonb; v_ad jsonb;
  v_spec jsonb; v_line jsonb;
  v_cat text; v_cat_id uuid; v_fuente text; v_socio text;
  v_vig numeric; v_pct numeric; v_av numeric; v_rec uuid;
  r int; p int; a int; v_ac int;
  v_old uuid; v_perfil jsonb; v_perfil_a jsonb; v_perfil_b jsonb;
  v_catadm text;
BEGIN
  SELECT id INTO v_uid_a FROM usuarios WHERE email = p_email_a;
  SELECT id INTO v_uid_b FROM usuarios WHERE email = p_email_b;
  IF v_uid_a IS NULL OR v_uid_b IS NULL THEN
    RAISE EXCEPTION 'No encuentro los usuarios % / %. Créalos por el registro antes de correr esto.', p_email_a, p_email_b;
  END IF;

  -- limpieza idempotente de ficticias previas
  FOR v_old IN SELECT id FROM entidades WHERE is_demo AND nombre LIKE 'FICTICIA %' LOOP
    DELETE FROM indicador_resultado WHERE entidad_id = v_old;
    DELETE FROM socios WHERE entidad_id = v_old;
    DELETE FROM core_entidad WHERE entidad_id = v_old;
    UPDATE usuarios SET entidad_id = NULL WHERE entidad_id = v_old;
    DELETE FROM resultados WHERE entidad_id = v_old;
    DELETE FROM entidades WHERE id = v_old;
  END LOOP;

  -- definición de las 8 actividades de marco lógico: unidad + meta + medio coherentes
  --   (índices 1..8, en orden R1P1A1, R1P1A2, R1P2A1, R1P2A2, R2P1A1 ...)
  v_actdef :=
   '[{"desc":"Fortalecer capacidades de actores de la cadena","um":"participantes","meta":120,"mv":"Lista de asistencia y registro de participantes"},
     {"desc":"Asistencia técnica a unidades productivas","um":"participantes","meta":80,"mv":"Fichas de asistencia técnica firmadas"},
     {"desc":"Elaborar propuesta de norma o lineamiento","um":"norma","meta":1,"mv":"Norma o lineamiento publicado"},
     {"desc":"Implementar proceso de mejora de gestión","um":"proceso","meta":2,"mv":"Acta e informe del proceso implementado"},
     {"desc":"Producir estudios y documentos técnicos","um":"documento","meta":3,"mv":"Documento técnico entregado y aprobado"},
     {"desc":"Realizar eventos de difusión y articulación","um":"evento","meta":4,"mv":"Informe del evento y registro fotográfico"},
     {"desc":"Formar y acompañar a beneficiarios","um":"participantes","meta":150,"mv":"Padrón de beneficiarios y lista de asistencia"},
     {"desc":"Validar modelo o herramienta de gestión","um":"documento","meta":1,"mv":"Documento de validación suscrito"}]'::jsonb;

  FOR v_mec IN SELECT unnest(ARRAY['A','B']::mecanismo_tipo[]) LOOP
    INSERT INTO entidades (nombre, mecanismo, estado, is_demo, disena_indicadores_producto,
                           cadena_valor, region, area_estrategica_id, ppto_total_seco)
    VALUES (
      CASE WHEN v_mec='A' THEN 'FICTICIA A (Mecanismo A)' ELSE 'FICTICIA B (Mecanismo B)' END,
      v_mec, 'activo', true, false,
      CASE WHEN v_mec='A' THEN 'cadena ficticia innovacion' ELSE 'cadena ficticia agro' END,
      CASE WHEN v_mec='A' THEN NULL ELSE 'Region Ficticia' END,
      CASE WHEN v_mec='A' THEN 1 ELSE NULL END, 500000)
    RETURNING id INTO v_ent;
    IF v_mec='A' THEN v_ea := v_ent; ELSE v_eb := v_ent; END IF;

    -- socios para la contrapartida (ambos mecanismos)
    INSERT INTO socios (entidad_id, nombre, es_entidad, orden, activo)
    VALUES (v_ent,'Socio Alfa',false,1,true), (v_ent,'Socio Beta',false,2,true);

    -- ===== marco lógico: R1 y R2 =====
    v_res := ARRAY[]::uuid[]; v_prod := ARRAY[]::uuid[]; v_act := ARRAY[]::uuid[];
    FOR r IN 1..2 LOOP
      INSERT INTO resultados (entidad_id, codigo, descripcion, is_demo, es_marco_logico)
      VALUES (v_ent, 'R'||r, 'Resultado ficticio '||r||' (marco lógico)', true, true)
      RETURNING id INTO v_rid;
      v_res := array_append(v_res, v_rid);
      FOR p IN 1..2 LOOP
        INSERT INTO productos (resultado_id, codigo, descripcion, is_demo)
        VALUES (v_rid, 'P'||r||p, 'Producto ficticio '||r||'.'||p, true) RETURNING id INTO v_pid;
        v_prod := array_append(v_prod, v_pid);
        FOR a IN 1..2 LOOP
          v_ad := v_actdef -> (array_length(v_act,1));  -- 0-based: usa el tamaño actual como índice
          IF v_ad IS NULL THEN v_ad := v_actdef -> 0; END IF;
          INSERT INTO actividades (producto_id, codigo, descripcion, medio_verificacion,
                                   unidad_medida, meta_total, fecha_inicio, fecha_fin,
                                   is_demo, requiere_reporte_tecnico)
          VALUES (v_pid, 'A'||r||p||a, v_ad->>'desc', v_ad->>'mv',
                  v_ad->>'um', (v_ad->>'meta')::numeric,
                  DATE '2026-01-01', DATE '2026-12-31', true, true)
          RETURNING id INTO v_aid;
          v_act := array_append(v_act, v_aid);
        END LOOP;
      END LOOP;
    END LOOP;

    -- indicadores: uno intermedio por resultado + uno de producto
    FOR r IN 1..2 LOOP
      INSERT INTO indicador_resultado (entidad_id, nivel, resultado_id, codigo_indicador,
                                       descripcion, unidad_medida, linea_base, meta, medio_verificacion, is_demo)
      VALUES (v_ent, 'intermedio', v_res[r], 'IND-FIC-'||v_mec||'-R'||r,
              'Indicador intermedio ficticio R'||r, '%', '0', '100', 'Reporte de avance', true);
    END LOOP;
    INSERT INTO indicador_resultado (entidad_id, nivel, producto_id, codigo_indicador,
                                     descripcion, unidad_medida, linea_base, meta, medio_verificacion, is_demo)
    VALUES (v_ent, 'producto', v_prod[1], 'IND-FIC-'||v_mec||'-P11',
            'Indicador de producto ficticio', 'unidad', '0', '5', 'Reporte de producto', true);

    -- ===== R0: gastos operativos y administrativos (NO marco lógico) =====
    INSERT INTO resultados (entidad_id, codigo, descripcion, is_demo, es_marco_logico)
    VALUES (v_ent, 'R0', 'Gastos operativos y administrativos', true, false) RETURNING id INTO v_r0;
    INSERT INTO productos (resultado_id, codigo, descripcion, is_demo)
    VALUES (v_r0, 'P0', 'Gestión y operación del proyecto', true) RETURNING id INTO v_p0;
    INSERT INTO actividades (producto_id, codigo, descripcion, medio_verificacion, unidad_medida,
                             meta_total, fecha_inicio, fecha_fin, is_demo, requiere_reporte_tecnico)
    VALUES (v_p0, 'A0', 'Dirección, coordinación y administración del proyecto',
            'Informe de gestión administrativa y planilla', 'meses', 12,
            DATE '2026-01-01', DATE '2026-12-31', true, false) RETURNING id INTO v_a0;
    -- 3 partidas comunes (SECO), las que comparten los mecanismos
    FOREACH v_catadm IN ARRAY (CASE WHEN v_mec='A'
        THEN ARRAY['honorarios','servicios_terceros','materiales']          -- dirección / coordinación / admin
        ELSE ARRAY['remuneracion_equipo','gastos_gestion','bienes_consumo'] END)
    LOOP
      SELECT id INTO v_cat_id FROM tipo_gasto_catalogo WHERE codigo = v_catadm AND mecanismo = v_mec;
      INSERT INTO recursos_ppto (actividad_id, fuente, tipo_gasto_cat, tipo_gasto_cat_id,
                                 recurso, desc_recurso, unidad_medida, costo_unitario_usd, cantidad,
                                 total_ppto_usd, cantidad_total, clasificacion_manual, is_demo)
      VALUES (v_a0, 'SECO', v_catadm::tipo_gasto_categoria, v_cat_id,
              'Gasto operativo', 'Dirección / coordinación / administración', 'mes', 1000, 12,
              12000, 12, true, true) RETURNING id INTO v_rec;
      INSERT INTO ejecucion (recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd,
                             avance_acumulado_usd, saldo_usd, is_demo)
      VALUES (v_rec, 'SECO', 12000, 12000, 4200, 7800, true);  -- ~35 %
    END LOOP;

    -- ===== líneas SECO de marco lógico (perfil de prueba) =====
    v_spec := CASE WHEN v_mec='A' THEN
      '[{"act":1,"cat":"honorarios","vig":12000,"pct":35},
        {"act":2,"cat":"servicios_terceros","vig":10000,"pct":40},
        {"act":3,"cat":"viajes_viaticos","vig":6000,"pct":0},
        {"act":4,"cat":"materiales","vig":8000,"pct":70},
        {"act":5,"cat":"honorarios","vig":15000,"pct":30},
        {"act":6,"cat":"servicios_terceros","vig":9000,"pct":0},
        {"act":7,"cat":"viajes_viaticos","vig":5000,"pct":120},
        {"act":8,"cat":"materiales","vig":7000,"pct":68}]'::jsonb
    ELSE
      '[{"act":1,"cat":"remuneracion_equipo","vig":20000,"pct":35},
        {"act":2,"cat":"servicios_consultoria","vig":15000,"pct":0},
        {"act":3,"cat":"servicios_terceros","vig":10000,"pct":70},
        {"act":4,"cat":"gastos_gestion","vig":6000,"pct":40},
        {"act":5,"cat":"bienes_consumo","vig":8000,"pct":115},
        {"act":6,"cat":"equipos","vig":12000,"pct":30},
        {"act":7,"cat":"servicios_terceros","vig":9000,"pct":68},
        {"act":8,"cat":"gastos_gestion","vig":7000,"pct":0}]'::jsonb
    END;
    FOR v_line IN SELECT * FROM jsonb_array_elements(v_spec) LOOP
      v_ac := (v_line->>'act')::int; v_cat := v_line->>'cat';
      v_vig := (v_line->>'vig')::numeric; v_pct := (v_line->>'pct')::numeric; v_av := round(v_vig*v_pct/100,2);
      SELECT id INTO v_cat_id FROM tipo_gasto_catalogo WHERE codigo = v_cat AND mecanismo = v_mec;
      INSERT INTO recursos_ppto (actividad_id, fuente, tipo_gasto_cat, tipo_gasto_cat_id,
                                 recurso, desc_recurso, unidad_medida, costo_unitario_usd, cantidad,
                                 total_ppto_usd, cantidad_total, clasificacion_manual, is_demo)
      VALUES (v_act[v_ac], 'SECO', v_cat::tipo_gasto_categoria, v_cat_id,
              'Recurso SECO', 'Recurso de cofinanciamiento', 'servicio', v_vig, 1, v_vig, 1, true, true)
      RETURNING id INTO v_rec;
      INSERT INTO ejecucion (recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd,
                             avance_acumulado_usd, saldo_usd, is_demo)
      VALUES (v_rec, 'SECO', v_vig, v_vig, v_av, v_vig - v_av, true);
    END LOOP;

    -- ===== contrapartida inicial (CM y CNM, con socio) en marco lógico =====
    --   cada actividad arranca con algo de contrapartida; algunas líneas en 0.
    v_spec :=
      '[{"act":1,"f":"CM","s":"Socio Alfa","vig":8000,"pct":40},
        {"act":2,"f":"CM","s":"Socio Alfa","vig":5000,"pct":0},
        {"act":3,"f":"CM","s":"Socio Beta","vig":6000,"pct":30},
        {"act":5,"f":"CM","s":"Socio Beta","vig":4000,"pct":68},
        {"act":1,"f":"CNM","s":"Socio Alfa","vig":36000,"pct":35},
        {"act":4,"f":"CNM","s":"Socio Alfa","vig":20000,"pct":40},
        {"act":6,"f":"CNM","s":"Socio Beta","vig":12000,"pct":0},
        {"act":7,"f":"CNM","s":"Socio Beta","vig":9000,"pct":30}]'::jsonb;
    FOR v_line IN SELECT * FROM jsonb_array_elements(v_spec) LOOP
      v_ac := (v_line->>'act')::int; v_fuente := v_line->>'f'; v_socio := v_line->>'s';
      v_vig := (v_line->>'vig')::numeric; v_pct := (v_line->>'pct')::numeric; v_av := round(v_vig*v_pct/100,2);
      -- categoría de contrapartida según mecanismo
      v_cat := CASE WHEN v_mec='A' THEN 'servicios_terceros' ELSE 'servicios_terceros' END;
      SELECT id INTO v_cat_id FROM tipo_gasto_catalogo WHERE codigo = v_cat AND mecanismo = v_mec;
      INSERT INTO recursos_ppto (actividad_id, fuente, nombre_socio, tipo_gasto_cat, tipo_gasto_cat_id,
                                 recurso, desc_recurso, unidad_medida, costo_unitario_usd, cantidad,
                                 total_ppto_usd, cantidad_total, clasificacion_manual, is_demo)
      VALUES (v_act[v_ac], v_fuente::fuente_tipo, v_socio, v_cat::tipo_gasto_categoria, v_cat_id,
              'Aporte de contrapartida', 'Contrapartida del socio', 'servicio', v_vig, 1, v_vig, 1, true, true)
      RETURNING id INTO v_rec;
      INSERT INTO ejecucion (recurso_ppto_id, fuente, ppto_original_usd, ppto_actualizado_usd,
                             avance_acumulado_usd, saldo_usd, is_demo)
      VALUES (v_rec, v_fuente::fuente_tipo, v_vig, v_vig, v_av, v_vig - v_av, true);
    END LOOP;

    -- usuario de entidad + enganche a la cadena
    IF v_mec='A' THEN
      UPDATE usuarios SET entidad_id = v_ent WHERE id = v_uid_a;
    ELSE
      UPDATE usuarios SET entidad_id = v_ent WHERE id = v_uid_b;
      INSERT INTO core_entidad (usuario_id, entidad_id) VALUES (p_core_usuario_id, v_ent);
    END IF;

    -- perfil de líneas SECO de marco lógico (para verificación)
    SELECT jsonb_build_object(
      'total', count(*), 'cero', count(*) FILTER (WHERE pct = 0),
      'mayor65', count(*) FILTER (WHERE pct > 65), 'sobregirada', count(*) FILTER (WHERE saldo_usd < 0),
      'rango30_40', count(*) FILTER (WHERE pct >= 30 AND pct <= 40)
    ) INTO v_perfil
    FROM (
      SELECT CASE WHEN ppto_vigente_usd > 0 THEN round(avance_acumulado_usd/ppto_vigente_usd*100,1) ELSE 0 END AS pct, saldo_usd
      FROM v_linea_saldo WHERE entidad_id = v_ent AND fuente = 'SECO'
    ) s;
    IF v_mec='A' THEN v_perfil_a := v_perfil; ELSE v_perfil_b := v_perfil; END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'entidad_a', v_ea, 'entidad_b', v_eb,
    'usuario_a', v_uid_a, 'usuario_b', v_uid_b, 'core_b', p_core_usuario_id,
    'perfil_a_seco', v_perfil_a, 'perfil_b_seco', v_perfil_b);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_datos_clave_informe(p_entidad_id uuid, p_anio smallint)
 RETURNS TABLE(entidad_id uuid, institucion_nombre text, mecanismo text, cadena_valor text, region text, coordinador_regional text, fecha_inicio_conv date, fecha_fin_conv date, ppto_seco_global numeric, contrapartida_global numeric, ppto_global numeric, ppto_seco_periodo numeric, titulo_sugerido text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT
    e.id,
    e.nombre,
    e.mecanismo::text,
    e.cadena_valor,
    e.region,
    e.coordinador_regional,
    e.fecha_inicio_convenio,
    e.fecha_fin_convenio,
    e.ppto_total_seco,
    e.contrapartida_comprometida,
    e.ppto_total_seco + e.contrapartida_comprometida,
    seco.ppto_anual_seco,
    e.nombre || COALESCE(' — Cadena ' || NULLIF(e.cadena_valor,''), '')
  FROM entidades e
  LEFT JOIN (
    SELECT r.entidad_id, SUM(ea.ppto_anual) AS ppto_anual_seco
    FROM ejec_anual    ea
    JOIN ejecucion     ej ON ej.id = ea.ejecucion_id
    JOIN recursos_ppto rp ON rp.id = ej.recurso_ppto_id
    JOIN actividades   a  ON a.id  = rp.actividad_id
    JOIN productos     p  ON p.id  = a.producto_id
    JOIN resultados    r  ON r.id  = p.resultado_id
    WHERE ej.fuente = 'SECO'
      AND ea.anio   = p_anio
      AND r.entidad_id = p_entidad_id
    GROUP BY r.entidad_id
  ) seco ON seco.entidad_id = e.id
  WHERE e.id = p_entidad_id;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_devolver_reasignacion(p_paso_id uuid, p_actor_id uuid DEFAULT NULL::uuid, p_actor_nombre text DEFAULT NULL::text, p_comentarios text DEFAULT NULL::text)
 RETURNS reasignacion_paso
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_paso     reasignacion_paso;
    v_cab      reasignaciones;
    v_perfil   perfil_usuario;
    v_min_pend smallint;
BEGIN
    SELECT * INTO v_paso FROM reasignacion_paso WHERE id = p_paso_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'El paso % no existe', p_paso_id; END IF;

    SELECT * INTO v_cab FROM reasignaciones WHERE id = v_paso.reasignacion_id FOR UPDATE;
    IF v_cab.estado <> 'enviada' THEN
        RAISE EXCEPTION 'La solicitud no esta en curso (estado: %)', v_cab.estado;
    END IF;
    IF v_paso.estado <> 'pendiente' THEN
        RAISE EXCEPTION 'Este paso ya fue resuelto (estado: %)', v_paso.estado;
    END IF;

    SELECT min(orden) INTO v_min_pend
    FROM reasignacion_paso
    WHERE reasignacion_id = v_paso.reasignacion_id AND estado = 'pendiente';
    IF v_paso.orden <> v_min_pend THEN
        RAISE EXCEPTION 'Hay un peldano anterior sin resolver (orden pendiente: %)', v_min_pend;
    END IF;

    IF p_actor_id IS NOT NULL THEN
        SELECT perfil INTO v_perfil FROM usuarios WHERE id = p_actor_id;
        IF v_perfil IS DISTINCT FROM v_paso.perfil_requerido THEN
            RAISE EXCEPTION 'Este peldano requiere perfil % (perfil del actor: %)', v_paso.perfil_requerido, v_perfil;
        END IF;
    END IF;

    IF p_comentarios IS NULL OR btrim(p_comentarios) = '' THEN
        RAISE EXCEPTION 'La devolucion requiere un comentario que explique el motivo';
    END IF;

    UPDATE reasignacion_paso
       SET estado = 'observado', actor_id = p_actor_id, actor_nombre = p_actor_nombre,
           comentarios = p_comentarios, fecha_decision = now()
     WHERE id = p_paso_id
     RETURNING * INTO v_paso;

    UPDATE reasignaciones
       SET estado = 'observada',
           aprobador_id = p_actor_id,
           aprobador_nombre = p_actor_nombre,
           comentarios_decision = p_comentarios,
           fecha_decision = now()
     WHERE id = v_paso.reasignacion_id;

    RETURN v_paso;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_dias_habiles(p_desde date, p_hasta date)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN p_desde IS NULL OR p_hasta IS NULL OR p_hasta <= p_desde THEN 0
    ELSE (
      SELECT count(*)::integer
      FROM generate_series(p_desde + 1, p_hasta, interval '1 day') AS d
      WHERE extract(isodow FROM d) < 6)
  END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_duplicar_encuesta(p_encuesta_id uuid, p_titulo text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_nueva uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_admin() THEN RAISE EXCEPTION 'Solo el administrador puede duplicar encuestas.'; END IF;
  INSERT INTO public.encuesta (titulo, mensaje, obligatoria, mecanismo, origen_id, created_by)
  SELECT COALESCE(p_titulo, titulo || ' (copia)'), mensaje, obligatoria, mecanismo, id, auth.uid()
  FROM public.encuesta WHERE id = p_encuesta_id
  RETURNING id INTO v_nueva;
  IF v_nueva IS NULL THEN RAISE EXCEPTION 'La encuesta a duplicar no existe.'; END IF;

  INSERT INTO public.encuesta_pregunta (encuesta_id, orden, texto, tipo, opciones, opciones_con_comentario, obligatoria)
  SELECT v_nueva, orden, texto, tipo, opciones, opciones_con_comentario, obligatoria
  FROM public.encuesta_pregunta WHERE encuesta_id = p_encuesta_id;

  INSERT INTO public.encuesta_entidad (encuesta_id, entidad_id)
  SELECT v_nueva, entidad_id FROM public.encuesta_entidad WHERE encuesta_id = p_encuesta_id;
  RETURN v_nueva;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_editar_contrato(p_contrato_id uuid, p_contrato jsonb, p_productos jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  k_claves_contrato constant text[] := ARRAY[
    'entidad_id', 'num_contrato', 'clase', 'proveedor_nombre', 'proveedor_doc',
    'proveedor_doc_tipo', 'objetivo', 'fecha_inicio', 'fecha_fin', 'vigencia_fin',
    'tdr_id', 'moneda', 'tc_referencia', 'fuente', 'nombre_socio',
    'tc_remesa_id', 'tc_nota'];  -- [TC-CONTRATO]
  k_claves_producto constant text[] := ARRAY[
    'id', 'num_producto', 'nombre', 'actividad_id', 'tipo_gasto_cat_id', 'monto',
    'plazo_limite_entrega', 'ejecutado_pre_corte'];
  v_old          contrato%ROWTYPE;
  v_clave        text;
  v_mecanismo    mecanismo_tipo;
  v_num_contrato text;
  v_proveedor    text;
  v_moneda       text;
  v_tc           numeric;
  v_tc_rem       uuid;     -- [TC-CONTRATO]
  v_tc_rem_tc    numeric;  -- [TC-CONTRATO]
  v_tc_origen    text;     -- [TC-CONTRATO]
  v_tc_nota      text;     -- [TC-CONTRATO]
  v_fuente       text;
  v_socio        text;
  v_prod         jsonb;
  v_ord          bigint;
  v_num          integer;
  v_monto        numeric;
  v_tg_mec       mecanismo_tipo;
  v_hay_positivo boolean := false;
  v_tot_soles    numeric;
  v_tot_usd      numeric;
  v_pid          uuid;
  v_ids          uuid[] := '{}';
  v_max_num      integer;
BEGIN
  -- ── Contrato y candado ─────────────────────────────────────────────────
  SELECT * INTO v_old FROM contrato WHERE id = p_contrato_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contrato: no existe o no tienes acceso.';
  END IF;
  IF fn_contrato_tiene_comprobantes(p_contrato_id) THEN
    RAISE EXCEPTION 'No se puede editar el contrato: ya tiene comprobantes registrados. Para cambios con pagos, usa una adenda.';
  END IF;
  v_mecanismo := v_old.mecanismo;

  -- ── Cabecera ───────────────────────────────────────────────────────────
  IF p_contrato IS NULL OR jsonb_typeof(p_contrato) <> 'object' THEN
    RAISE EXCEPTION 'Contrato: se esperaba un objeto JSON.';
  END IF;
  FOR v_clave IN SELECT jsonb_object_keys(p_contrato) LOOP
    IF NOT (v_clave = ANY (k_claves_contrato)) THEN
      RAISE EXCEPTION 'Contrato: campo no reconocido "%".', v_clave;
    END IF;
  END LOOP;

  IF NULLIF(btrim(p_contrato ->> 'entidad_id'), '') IS NOT NULL
     AND (p_contrato ->> 'entidad_id')::uuid <> v_old.entidad_id THEN
    RAISE EXCEPTION 'Contrato: la entidad del contrato no se cambia.';
  END IF;
  IF p_contrato ? 'tdr_id'
     AND NULLIF(btrim(p_contrato ->> 'tdr_id'), '')::uuid IS DISTINCT FROM v_old.tdr_id THEN
    RAISE EXCEPTION 'Contrato: el TDR de origen del contrato no se cambia.';
  END IF;

  v_num_contrato := NULLIF(btrim(p_contrato ->> 'num_contrato'), '');
  v_proveedor    := NULLIF(btrim(p_contrato ->> 'proveedor_nombre'), '');
  IF v_num_contrato IS NULL THEN
    RAISE EXCEPTION 'Contrato: falta el número de contrato.';
  END IF;
  IF v_proveedor IS NULL THEN
    RAISE EXCEPTION 'Contrato: falta el nombre del proveedor.';
  END IF;

  -- Moneda y tipo de cambio de referencia (mismas reglas que fn_registrar_contrato)
  v_moneda := upper(COALESCE(NULLIF(btrim(p_contrato ->> 'moneda'), ''), 'PEN'));
  v_tc     := NULLIF(btrim(p_contrato ->> 'tc_referencia'), '')::numeric;
  IF v_moneda NOT IN ('PEN', 'USD') THEN
    RAISE EXCEPTION 'Contrato: moneda "%" no válida (solo PEN o USD).', v_moneda;
  END IF;
  IF v_mecanismo = 'B' AND v_moneda <> 'PEN' THEN
    RAISE EXCEPTION 'Contrato: en el Mecanismo B los contratos solo se registran en soles (PEN).';
  END IF;
  IF v_moneda = 'USD' AND v_tc IS NOT NULL THEN
    RAISE EXCEPTION 'Contrato: un contrato en dólares no lleva tipo de cambio de referencia.';
  END IF;
  -- [TC-CONTRATO] Mec B: remesa elegida, TC manual con nota, o nada (el trigger
  -- trg_a_contrato_tc_defecto pone la remesa en uso o conserva el TC que ya tenía).
  v_tc_rem  := NULLIF(btrim(p_contrato ->> 'tc_remesa_id'), '')::uuid;
  v_tc_nota := NULLIF(btrim(p_contrato ->> 'tc_nota'), '');
  IF v_mecanismo = 'A' AND v_tc_rem IS NOT NULL THEN
    RAISE EXCEPTION 'Contrato: en el Mecanismo A el tipo de cambio no sale de una remesa (es el TC venta SUNAT de la aprobación del TdR).';
  END IF;
  IF v_mecanismo = 'B' THEN
    IF v_tc_rem IS NOT NULL THEN
      SELECT d.tipo_cambio INTO v_tc_rem_tc
      FROM desembolsos d
      WHERE d.id = v_tc_rem AND d.entidad_id = v_old.entidad_id;
      IF v_tc_rem_tc IS NULL OR v_tc_rem_tc <= 0 THEN
        RAISE EXCEPTION 'Contrato: la remesa elegida no es de esta entidad o no tiene tipo de cambio.';
      END IF;
      IF v_tc IS NOT NULL AND v_tc <> v_tc_rem_tc THEN
        RAISE EXCEPTION 'Contrato: el tipo de cambio (%) no coincide con el de la remesa elegida (%).', v_tc, v_tc_rem_tc;
      END IF;
      v_tc        := v_tc_rem_tc;
      v_tc_origen := 'remesa';
      v_tc_nota   := NULL;
    ELSIF v_tc IS NOT NULL THEN
      IF v_tc <= 0 THEN
        RAISE EXCEPTION 'Contrato: el tipo de cambio debe ser mayor que 0.';
      END IF;
      IF v_tc_nota IS NULL THEN
        RAISE EXCEPTION 'Contrato: para usar un tipo de cambio que no es de una remesa escribe una nota que explique de dónde sale.';
      END IF;
      v_tc_origen := 'manual';
    ELSE
      v_tc_origen := NULL;
      v_tc_nota   := NULL;
    END IF;
  ELSE
    v_tc_origen := CASE WHEN v_moneda = 'PEN' THEN 'sunat' END;
    v_tc_nota   := NULL;
  END IF;
  IF v_mecanismo = 'A' AND v_moneda = 'PEN' AND (v_tc IS NULL OR v_tc <= 0) THEN
    RAISE EXCEPTION 'Contrato: un contrato en soles del Mecanismo A requiere el tipo de cambio de referencia (mayor que 0).';
  END IF;

  -- Una sola fuente por contrato; CM con socio obligatorio
  v_fuente := upper(NULLIF(btrim(p_contrato ->> 'fuente'), ''));
  v_socio  := NULLIF(btrim(p_contrato ->> 'nombre_socio'), '');
  IF v_fuente IS NULL THEN
    RAISE EXCEPTION 'Contrato: falta la fuente (SECO o CM).';
  END IF;
  IF v_fuente NOT IN ('SECO', 'CM') THEN
    RAISE EXCEPTION 'Contrato: fuente "%" no válida; un contrato solo puede ser SECO o CM.', v_fuente;
  END IF;
  IF v_fuente = 'CM' AND v_socio IS NULL THEN
    RAISE EXCEPTION 'Contrato: con fuente CM hay que indicar el socio que aporta la contrapartida.';
  END IF;
  IF v_fuente = 'SECO' AND v_socio IS NOT NULL THEN
    RAISE EXCEPTION 'Contrato: con fuente SECO no se indica socio.';
  END IF;

  -- ── Productos: validación previa ───────────────────────────────────────
  IF p_productos IS NULL OR jsonb_typeof(p_productos) <> 'array'
     OR jsonb_array_length(p_productos) = 0 THEN
    RAISE EXCEPTION 'Contrato: debe tener al menos un producto.';
  END IF;

  FOR v_prod, v_ord IN
    SELECT x.value, x.ordinality FROM jsonb_array_elements(p_productos) WITH ORDINALITY x
  LOOP
    v_num := v_ord;
    BEGIN
      IF jsonb_typeof(v_prod) <> 'object' THEN
        RAISE EXCEPTION 'se esperaba un objeto JSON.';
      END IF;
      v_num := COALESCE(NULLIF(btrim(v_prod ->> 'num_producto'), '')::integer, v_ord);

      FOR v_clave IN SELECT jsonb_object_keys(v_prod) LOOP
        IF NOT (v_clave = ANY (k_claves_producto)) THEN
          RAISE EXCEPTION 'campo no reconocido "%".', v_clave;
        END IF;
      END LOOP;

      v_pid := NULLIF(btrim(v_prod ->> 'id'), '')::uuid;
      IF v_pid IS NOT NULL THEN
        IF v_pid = ANY (v_ids) THEN
          RAISE EXCEPTION 'el producto viene dos veces.';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM contrato_producto
                       WHERE id = v_pid AND contrato_id = p_contrato_id) THEN
          RAISE EXCEPTION 'el producto no pertenece a este contrato.';
        END IF;
        v_ids := v_ids || v_pid;
      END IF;

      v_monto := NULLIF(btrim(v_prod ->> 'monto'), '')::numeric;
      IF v_monto IS NULL THEN
        RAISE EXCEPTION 'falta el monto.';
      END IF;
      IF v_monto < 0 THEN
        RAISE EXCEPTION 'el monto no puede ser negativo.';
      END IF;
      IF NULLIF(btrim(v_prod ->> 'actividad_id'), '') IS NULL THEN
        RAISE EXCEPTION 'falta la actividad.';
      END IF;
      IF NULLIF(btrim(v_prod ->> 'tipo_gasto_cat_id'), '') IS NULL THEN
        RAISE EXCEPTION 'falta el tipo de gasto.';
      END IF;

      SELECT t.mecanismo INTO v_tg_mec
      FROM tipo_gasto_catalogo t
      WHERE t.id = (v_prod ->> 'tipo_gasto_cat_id')::uuid;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'el tipo de gasto no existe.';
      END IF;
      IF v_tg_mec <> v_mecanismo THEN
        RAISE EXCEPTION 'el tipo de gasto no pertenece al catálogo del Mecanismo %.', v_mecanismo;
      END IF;

      IF v_monto > 0 THEN
        v_hay_positivo := true;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Producto %: %', v_num, SQLERRM USING ERRCODE = SQLSTATE;
    END;
  END LOOP;

  IF NOT v_hay_positivo THEN
    RAISE EXCEPTION 'Contrato: al menos un producto debe tener monto mayor que 0 (los productos en 0, como plan de trabajo o diagnóstico, solo van al lado de uno con monto).';
  END IF;

  -- ── Totales (misma regla que el registro) ──────────────────────────────
  SELECT sum(CASE WHEN v_moneda = 'PEN' THEN m END),
         sum(CASE WHEN v_moneda = 'USD' THEN m
                  WHEN v_mecanismo = 'A' THEN round(m / v_tc, 2) END)
    INTO v_tot_soles, v_tot_usd
  FROM (SELECT (x.value ->> 'monto')::numeric AS m
        FROM jsonb_array_elements(p_productos) x) s;

  -- ── Cabecera: misma fila ───────────────────────────────────────────────
  BEGIN
    UPDATE contrato SET
      num_contrato       = v_num_contrato,
      clase              = COALESCE(NULLIF(btrim(p_contrato ->> 'clase'), '')::clase_contrato, 'contrato'::clase_contrato),
      proveedor_nombre   = v_proveedor,
      proveedor_doc      = NULLIF(btrim(p_contrato ->> 'proveedor_doc'), ''),
      proveedor_doc_tipo = NULLIF(btrim(p_contrato ->> 'proveedor_doc_tipo'), ''),
      objetivo           = NULLIF(btrim(p_contrato ->> 'objetivo'), ''),
      fecha_inicio       = NULLIF(btrim(p_contrato ->> 'fecha_inicio'), '')::date,
      fecha_fin          = CASE WHEN p_contrato ? 'fecha_fin'
                                THEN NULLIF(btrim(p_contrato ->> 'fecha_fin'), '')::date
                                ELSE fecha_fin END,
      vigencia_fin       = NULLIF(btrim(p_contrato ->> 'vigencia_fin'), '')::date,
      moneda             = v_moneda,
      tc_referencia      = CASE WHEN v_moneda = 'PEN' THEN v_tc END,  -- [TC-CONTRATO] B sin TC: el trigger conserva el anterior
      tc_remesa_id       = v_tc_rem,
      tc_origen          = v_tc_origen,
      tc_nota            = v_tc_nota,
      monto_total_soles  = v_tot_soles,
      monto_total_usd    = v_tot_usd,
      updated_at         = now()
    WHERE id = p_contrato_id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Contrato: ya existe el contrato N° % en esta entidad.', v_num_contrato
        USING ERRCODE = '23505';
    WHEN OTHERS THEN
      RAISE EXCEPTION 'Contrato: %', SQLERRM USING ERRCODE = SQLSTATE;
  END;

  -- ── Productos que ya no vienen: se borran con su historial ─────────────
  DELETE FROM contrato_producto_historial h
    USING contrato_producto cp
   WHERE h.contrato_producto_id = cp.id
     AND cp.contrato_id = p_contrato_id
     AND NOT (cp.id = ANY (v_ids));
  DELETE FROM contrato_producto
   WHERE contrato_id = p_contrato_id
     AND NOT (id = ANY (v_ids));

  -- ── Los que siguen: liberan su monto antes de reaplicar ────────────────
  UPDATE contrato_producto SET
    monto_soles  = CASE WHEN monto_soles IS NOT NULL THEN 0 END,
    monto_usd    = CASE WHEN monto_usd   IS NOT NULL THEN 0 END
  WHERE contrato_id = p_contrato_id;

  -- ── Reaplicar: actualizar por id o insertar ────────────────────────────
  SELECT COALESCE(max(num_producto), 0) INTO v_max_num
  FROM contrato_producto WHERE contrato_id = p_contrato_id;

  FOR v_prod, v_ord IN
    SELECT x.value, x.ordinality FROM jsonb_array_elements(p_productos) WITH ORDINALITY x
  LOOP
    v_monto := (v_prod ->> 'monto')::numeric;
    v_pid   := NULLIF(btrim(v_prod ->> 'id'), '')::uuid;
    IF v_pid IS NOT NULL THEN
      SELECT num_producto INTO v_num FROM contrato_producto WHERE id = v_pid;
    ELSE
      v_max_num := v_max_num + 1;
      v_num     := v_max_num;
    END IF;
    BEGIN
      IF v_pid IS NOT NULL THEN
        UPDATE contrato_producto SET
          nombre               = NULLIF(btrim(v_prod ->> 'nombre'), ''),
          actividad_id         = (v_prod ->> 'actividad_id')::uuid,
          tipo_gasto_cat_id    = (v_prod ->> 'tipo_gasto_cat_id')::uuid,
          fuente               = v_fuente::fuente_tipo,
          nombre_socio         = v_socio,
          monto_soles          = CASE WHEN v_moneda = 'PEN' THEN v_monto END,
          monto_usd            = CASE WHEN v_moneda = 'USD' THEN v_monto
                                      WHEN v_mecanismo = 'A' THEN round(v_monto / v_tc, 2) END,
          plazo_limite_entrega = NULLIF(btrim(v_prod ->> 'plazo_limite_entrega'), '')::date,
          ejecutado_pre_corte  = COALESCE((v_prod ->> 'ejecutado_pre_corte')::boolean, false),
          updated_at           = now()
        WHERE id = v_pid;
      ELSE
        INSERT INTO contrato_producto (
          contrato_id, num_producto, nombre, actividad_id, tipo_gasto_cat_id,
          fuente, nombre_socio, monto_soles, monto_usd,
          plazo_limite_entrega, ejecutado_pre_corte, is_demo)
        VALUES (
          p_contrato_id, v_num,
          NULLIF(btrim(v_prod ->> 'nombre'), ''),
          (v_prod ->> 'actividad_id')::uuid,
          (v_prod ->> 'tipo_gasto_cat_id')::uuid,
          v_fuente::fuente_tipo,
          v_socio,
          CASE WHEN v_moneda = 'PEN' THEN v_monto END,
          CASE WHEN v_moneda = 'USD' THEN v_monto
               WHEN v_mecanismo = 'A' THEN round(v_monto / v_tc, 2) END,
          NULLIF(btrim(v_prod ->> 'plazo_limite_entrega'), '')::date,
          COALESCE((v_prod ->> 'ejecutado_pre_corte')::boolean, false),
          v_old.is_demo);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Producto %: %', v_num, SQLERRM USING ERRCODE = SQLSTATE;
    END;
  END LOOP;

  RETURN p_contrato_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_eliminar_contrato(p_contrato_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE v_num text;
BEGIN
  SELECT num_contrato INTO v_num FROM contrato WHERE id = p_contrato_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contrato: no existe o no tienes acceso.';
  END IF;
  DELETE FROM contrato WHERE id = p_contrato_id;  -- el trigger valida comprobantes y limpia historial
  RETURN jsonb_build_object('ok', true, 'eliminado', v_num);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_eliminar_remesa(p_remesa_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- autorización: dueño de la entidad de la remesa o rol de gestión
  if not exists (
    select 1 from desembolsos d
    where d.id = p_remesa_id and puede_ver_entidad(d.entidad_id)
  ) then
    raise exception 'No autorizada';
  end if;
  -- guardia "sin uso"
  if exists (select 1 from comprobante_imputacion ci where ci.desembolso_id = p_remesa_id) then
    raise exception 'La remesa está en uso y no puede eliminarse';
  end if;
  delete from desembolsos where id = p_remesa_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_encuesta_conteos(p_encuesta_id uuid, p_corte timestamp with time zone DEFAULT now(), p_incluir_demo boolean DEFAULT false)
 RETURNS TABLE(orden smallint, pregunta text, valor text, n bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_admin() THEN RAISE EXCEPTION 'Solo el administrador ve el reporte.'; END IF;
  RETURN QUERY
  SELECT p.orden, p.texto, i.valor, count(*)
  FROM public.encuesta_respuesta r
  JOIN public.entidades en ON en.id = r.entidad_id
  JOIN public.encuesta_respuesta_item i ON i.respuesta_id = r.id
  JOIN public.encuesta_pregunta p ON p.id = i.pregunta_id
  WHERE r.encuesta_id = p_encuesta_id
    AND r.respondida_at <= p_corte
    AND (p_incluir_demo OR NOT COALESCE(en.is_demo, false))
    AND p.tipo = 'opcion_unica'
  GROUP BY p.orden, p.texto, i.valor
  ORDER BY p.orden, i.valor;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_encuesta_es_destinataria(p_encuesta_id uuid, p_entidad_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.encuesta e
    JOIN public.entidades en ON en.id = p_entidad_id
    WHERE e.id = p_encuesta_id
      AND CASE
            WHEN EXISTS (SELECT 1 FROM public.encuesta_entidad ee WHERE ee.encuesta_id = e.id)
              THEN EXISTS (SELECT 1 FROM public.encuesta_entidad ee
                           WHERE ee.encuesta_id = e.id AND ee.entidad_id = p_entidad_id)
            ELSE (e.mecanismo IS NULL OR e.mecanismo = en.mecanismo)
          END
  );
$function$
;

CREATE OR REPLACE FUNCTION public.fn_encuesta_pendiente()
 RETURNS TABLE(encuesta_id uuid, titulo text, mensaje text, obligatoria boolean, preguntas jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT e.id, e.titulo, e.mensaje, e.obligatoria,
         (SELECT jsonb_agg(jsonb_build_object(
                    'pregunta_id', p.id, 'orden', p.orden, 'texto', p.texto, 'tipo', p.tipo,
                    'opciones', p.opciones, 'opciones_con_comentario', p.opciones_con_comentario,
                    'obligatoria', p.obligatoria) ORDER BY p.orden)
            FROM public.encuesta_pregunta p WHERE p.encuesta_id = e.id)
  FROM public.encuesta e
  WHERE get_user_perfil() = 'entidad_implementadora'
    AND get_user_entidad_id() IS NOT NULL
    AND e.estado = 'publicada'
    AND (e.fecha_inicio IS NULL OR e.fecha_inicio <= now())
    AND (e.fecha_cierre IS NULL OR e.fecha_cierre > now())
    AND public.fn_encuesta_es_destinataria(e.id, get_user_entidad_id())
    AND NOT EXISTS (SELECT 1 FROM public.encuesta_respuesta r
                    WHERE r.encuesta_id = e.id AND r.entidad_id = get_user_entidad_id())
  ORDER BY e.obligatoria DESC, e.publicada_at
  LIMIT 1;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_encuesta_reporte(p_encuesta_id uuid, p_corte timestamp with time zone DEFAULT now(), p_incluir_demo boolean DEFAULT false)
 RETURNS TABLE(entidad_id uuid, entidad text, mecanismo mecanismo_tipo, estado_respuesta text, usuario_email text, respondida_at timestamp with time zone, respuestas jsonb, sistema_al_responder jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_admin() THEN RAISE EXCEPTION 'Solo el administrador ve el reporte.'; END IF;
  RETURN QUERY
  SELECT en.id, en.nombre, en.mecanismo,
         CASE WHEN r.id IS NULL THEN 'pendiente' ELSE 'respondida' END,
         r.usuario_email, r.respondida_at,
         (SELECT jsonb_agg(jsonb_build_object('orden', p.orden, 'pregunta', p.texto,
                                              'valor', i.valor, 'comentario', i.comentario)
                           ORDER BY p.orden)
            FROM public.encuesta_respuesta_item i
            JOIN public.encuesta_pregunta p ON p.id = i.pregunta_id
           WHERE i.respuesta_id = r.id),
         r.snapshot_sistema
  FROM public.entidades en
  LEFT JOIN public.encuesta_respuesta r
         ON r.encuesta_id = p_encuesta_id AND r.entidad_id = en.id AND r.respondida_at <= p_corte
  WHERE public.fn_encuesta_es_destinataria(p_encuesta_id, en.id)
    AND (p_incluir_demo OR NOT COALESCE(en.is_demo, false))
  ORDER BY (r.id IS NULL) DESC, en.nombre;
END $function$
;

CREATE OR REPLACE FUNCTION public.fn_enviar_reasignacion(p_id uuid)
 RETURNS reasignaciones
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cab  reasignaciones;
    v_cls  record;
    v_mec  mecanismo_tipo;
    v_proc procedimiento_reasignacion;
BEGIN
    SELECT * INTO v_cab FROM reasignaciones WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La solicitud % no existe', p_id;
    END IF;
    IF v_cab.estado <> 'borrador' THEN
        RAISE EXCEPTION 'Solo se puede enviar una solicitud en borrador (estado actual: %)', v_cab.estado;
    END IF;

    PERFORM fn_validar_reasignacion(p_id);

    SELECT * INTO v_cls FROM v_reasignacion_clasificada WHERE reasignacion_id = p_id;
    v_mec  := v_cab.mecanismo;
    v_proc := v_cls.procedimiento;

    -- CAMINO 1: monitoreo → sin cadena, aplica directo
    IF v_proc = 'monitoreo' THEN
        RETURN fn_aplicar_reasignacion(
            p_id, v_cab.solicitante_id, v_cab.solicitante_nombre,
            'Aplicación automática (procedimiento monitoreo)'
        );
    END IF;

    -- CAMINO 2: aprobacion_fn (entre_resultados ≥10%) → 2 peldaños, aplica el peldaño 2
    UPDATE reasignaciones
       SET estado = 'enviada', fecha_envio = now()
     WHERE id = p_id
     RETURNING * INTO v_cab;

    IF v_mec = 'B' THEN
        -- coordinador_regional (valida) → coordinador_cadenas_valor (aprueba + APLICA)
        INSERT INTO reasignacion_paso (reasignacion_id, orden, perfil_requerido, es_paso_final) VALUES
            (p_id, 1, 'coordinador_regional',      false),
            (p_id, 2, 'coordinador_cadenas_valor', true);
    ELSE
        -- asesora_politicas_publicas (valida) → direccion_general (aprueba + APLICA)
        INSERT INTO reasignacion_paso (reasignacion_id, orden, perfil_requerido, es_paso_final) VALUES
            (p_id, 1, 'asesora_politicas_publicas', false),
            (p_id, 2, 'direccion_general',          true);
    END IF;

    RETURN v_cab;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_enviar_reporte(p_entidad_id uuid, p_tipo_reporte tipo_reporte_noobjecion, p_periodo text)
 RETURNS reporte_cabecera
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cab    public.reporte_cabecera;
  v_perfil public.perfil_usuario := get_user_perfil();
  v_uid    uuid := auth.uid();
  v_mec    public.mecanismo_tipo;
  v_nombre text;
  v_n      integer;
BEGIN
  -- authz: quien llama es la entidad implementadora DUEÑA del reporte (o admin).
  IF NOT is_admin() THEN
    IF v_perfil IS DISTINCT FROM 'entidad_implementadora'::perfil_usuario
       OR get_user_entidad_id() IS DISTINCT FROM p_entidad_id THEN
      RAISE EXCEPTION 'Solo la entidad implementadora dueña puede enviar su reporte';
    END IF;
  END IF;

  SELECT mecanismo INTO v_mec FROM entidades WHERE id = p_entidad_id;
  IF v_mec IS NULL THEN RAISE EXCEPTION 'La entidad % no existe', p_entidad_id; END IF;

  -- FIX: usuarios NO tiene columna 'cargo'; solo se lee 'nombre'.
  SELECT nombre INTO v_nombre FROM usuarios WHERE id = v_uid;

  INSERT INTO reporte_cabecera (entidad_id, tipo_reporte, periodo, estado)
  VALUES (p_entidad_id, p_tipo_reporte, p_periodo, 'no_iniciado')
  ON CONFLICT (entidad_id, tipo_reporte, periodo) DO NOTHING;

  SELECT * INTO v_cab FROM reporte_cabecera
   WHERE entidad_id = p_entidad_id AND tipo_reporte = p_tipo_reporte AND periodo = p_periodo
   FOR UPDATE;

  IF v_cab.estado NOT IN ('no_iniciado','en_progreso','observado') THEN
    RAISE EXCEPTION 'El reporte no está en un estado enviable (estado: %)', v_cab.estado;
  END IF;

  DELETE FROM reporte_paso WHERE cabecera_id = v_cab.id;
  INSERT INTO reporte_paso (cabecera_id, orden, perfil_requerido, es_paso_final, estado, is_demo)
  SELECT v_cab.id, c.orden, c.perfil_requerido, c.es_paso_final, 'pendiente', v_cab.is_demo
    FROM reporte_paso_config c
   WHERE c.tipo_reporte = p_tipo_reporte AND c.mecanismo = v_mec AND c.activo
   ORDER BY c.orden;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'No hay cadena configurada para % / mecanismo %', p_tipo_reporte, v_mec;
  END IF;

  -- FIX: se retira autor_cargo (no hay fuente de cargo); el resto igual.
  UPDATE reporte_cabecera
     SET estado = 'enviado', enviado_at = now(),
         autor_id = v_uid, autor_nombre = v_nombre,
         aprobador_id = NULL, aprobador_nombre = NULL,
         comentarios_decision = NULL, fecha_decision = NULL
   WHERE id = v_cab.id
   RETURNING * INTO v_cab;

  INSERT INTO reporte_evento (cabecera_id, accion, actor_id, actor_nombre, is_demo)
  VALUES (v_cab.id, 'enviado', v_uid, v_nombre, v_cab.is_demo);

  RETURN v_cab;
END; $function$
;

CREATE OR REPLACE FUNCTION public.fn_financiero_exige_pdf_firmado()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_exige boolean;
BEGIN
  IF NEW.tipo_reporte = 'trimestral_financiero'
     AND NEW.estado = 'enviado'
     AND OLD.estado IS DISTINCT FROM 'enviado' THEN
    SELECT (valor #>> '{}')::boolean INTO v_exige
      FROM public.parametros_seco WHERE clave = 'financiero.exige_pdf_firmado';
    IF COALESCE(v_exige, true) AND NEW.pdf_firmado_url IS NULL THEN
      RAISE EXCEPTION 'Para enviar el bloque financiero a validación hay que adjuntar el PDF firmado del informe conforme con Administración';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_imp_fecha(p text)
 RETURNS date
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  s text := btrim(coalesce(p, ''));
  d date;
BEGIN
  IF s = '' THEN
    RETURN NULL;
  END IF;
  BEGIN
    IF s ~ '^\d{1,2}/\d{1,2}/\d{4}$' THEN
      d := to_date(s, 'DD/MM/YYYY');
      IF to_char(d, 'FMDD/FMMM/YYYY') <> regexp_replace(s, '(^|/)0', '\1', 'g') THEN
        RETURN NULL;                                   -- 31/02 y similares
      END IF;
    ELSIF s ~ '^\d{1,2}-\d{1,2}-\d{4}$' THEN
      d := to_date(s, 'DD-MM-YYYY');
      IF to_char(d, 'FMDD-FMMM-YYYY') <> regexp_replace(s, '(^|-)0', '\1', 'g') THEN
        RETURN NULL;
      END IF;
    ELSIF s ~ '^\d{4}-\d{2}-\d{2}' THEN
      d := substr(s, 1, 10)::date;
    ELSIF s ~ '^\d{5}(\.\d+)?$' THEN
      d := DATE '1899-12-30' + floor(s::numeric)::int;  -- número de fecha de Excel
    ELSE
      RETURN NULL;
    END IF;
  EXCEPTION WHEN others THEN
    RETURN NULL;
  END;
  IF d < DATE '2020-01-01' OR d > DATE '2030-12-31' THEN
    RETURN NULL;
  END IF;
  RETURN d;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_imp_norm(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT NULLIF(
           lower(regexp_replace(
             translate(btrim(coalesce(p, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'),
             '\s+', ' ', 'g')),
           '');
$function$
;

CREATE OR REPLACE FUNCTION public.fn_imp_num(p text)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  s text;
BEGIN
  IF p IS NULL OR btrim(p) = '' THEN
    RETURN NULL;
  END IF;
  s := regexp_replace(upper(p), '(US\$|S/\.?|\$|PEN|USD|\s)', '', 'g');
  IF s ~ '^-?\d+(\.\d+)?$' THEN
    RETURN s::numeric;
  ELSIF s ~ '^-?\d+,\d+$' THEN                        -- 1234,56
    RETURN replace(s, ',', '.')::numeric;
  ELSIF s ~ '^-?\d{1,3}(,\d{3})+(\.\d+)?$' THEN       -- 1,234.56
    RETURN replace(s, ',', '')::numeric;
  ELSIF s ~ '^-?\d{1,3}(\.\d{3})+(,\d+)?$' THEN       -- 1.234,56
    RETURN replace(replace(s, '.', ''), ',', '.')::numeric;
  END IF;
  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_importar_auxiliar_bancos(p_entidad_id uuid, p_movimientos jsonb, p_aperturas jsonb DEFAULT '[]'::jsonb, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c_claves_mov CONSTANT text[] := ARRAY['fecha','num_operacion','razon_social','concepto','ingreso','salida'];
  c_tit_mov    CONSTANT text[] := ARRAY['Fecha','N° de operación','Razón social','Concepto','Ingreso','Salida'];
  c_claves_ap  CONSTANT text[] := ARRAY['mes','saldo_apertura'];
  c_tit_ap     CONSTANT text[] := ARRAY['Mes','Saldo de apertura'];

  v_mec     mecanismo_tipo;
  v_uid     uuid := auth.uid();
  v_hoy     date := (now() AT TIME ZONE 'America/Lima')::date;
  v_aper    jsonb := coalesce(p_aperturas, '[]'::jsonb);
  r         jsonb;
  i         int;
  x         text[];
  v_fila    int;

  v_err     text;
  v_avisos  text[];
  v_estado  text;
  v_motivo  text;
  v_fecha   date;
  v_ing     numeric;
  v_sal     numeric;
  v_tipo    tipo_mov_banco;
  v_monto   numeric;
  v_per     text;
  v_trim    text;
  v_ruta    text;
  v_k_dup   text;
  v_id      uuid;
  v_saldo   numeric;
  v_prev    numeric;
  v_escribe boolean;

  v_vistos  jsonb := '{}'::jsonb;
  v_vis_ap  jsonb := '{}'::jsonb;
  v_meses   text[] := '{}';
  v_out     jsonb := '[]'::jsonb;
  n_total   int := 0;
  n_ok      int := 0;
  n_av      int := 0;
  n_err     int := 0;
  n_carg    int := 0;
BEGIN
  -- ---------- guardas de llamada (iguales a los otros importadores) ----------
  IF v_uid IS NOT NULL THEN
    IF get_user_entidad_id() IS DISTINCT FROM p_entidad_id THEN
      RAISE EXCEPTION 'No puedes importar el auxiliar de bancos de una entidad distinta a la tuya.';
    END IF;
  ELSIF session_user IN ('authenticator','anon','authenticated') THEN
    RAISE EXCEPTION 'Sesión no autenticada.';
  END IF;

  SELECT e.mecanismo INTO v_mec FROM entidades e WHERE e.id = p_entidad_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entidad no encontrada.';
  END IF;
  IF v_mec <> 'B' THEN
    RAISE EXCEPTION 'El auxiliar de bancos aplica solo al Mecanismo B.';
  END IF;

  IF p_movimientos IS NULL OR jsonb_typeof(p_movimientos) <> 'array' THEN
    RAISE EXCEPTION 'El archivo no trae la hoja de movimientos.';
  END IF;
  IF jsonb_typeof(v_aper) <> 'array' THEN
    RAISE EXCEPTION 'La hoja de saldos de apertura no es válida.';
  END IF;
  IF jsonb_array_length(p_movimientos) + jsonb_array_length(v_aper) > 5000 THEN
    RAISE EXCEPTION 'El archivo tiene más de 5000 filas; divídelo en partes.';
  END IF;

  FOR i IN 1 .. array_length(c_claves_mov, 1) LOOP
    IF jsonb_array_length(p_movimientos) > 0 AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_movimientos) e WHERE e ? c_claves_mov[i]) THEN
      RAISE EXCEPTION 'Falta la columna "%" en la hoja Movimientos. No cambies los encabezados de la plantilla.', c_tit_mov[i];
    END IF;
  END LOOP;
  FOR i IN 1 .. array_length(c_claves_ap, 1) LOOP
    IF jsonb_array_length(v_aper) > 0 AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(v_aper) e WHERE e ? c_claves_ap[i]) THEN
      RAISE EXCEPTION 'Falta la columna "%" en la hoja Saldos de apertura. No cambies los encabezados de la plantilla.', c_tit_ap[i];
    END IF;
  END LOOP;

  -- ================= Hoja Saldos de apertura (primero: el saldo corrido parte de aquí) =================
  FOR r IN SELECT e FROM jsonb_array_elements(v_aper) e LOOP
    x := ARRAY[NULLIF(btrim(r ->> 'mes'), ''), NULLIF(btrim(r ->> 'saldo_apertura'), '')];
    IF x[1] IS NULL AND x[2] IS NULL THEN
      CONTINUE;
    END IF;

    n_total  := n_total + 1;
    v_fila   := (r ->> 'fila')::int;
    v_err    := NULL;
    v_avisos := ARRAY[]::text[];
    v_per := NULL; v_saldo := NULL; v_prev := NULL; v_trim := NULL; v_ruta := NULL;
    v_escribe := true; v_id := NULL;

    -- mes
    IF x[1] IS NULL THEN
      v_err := 'Falta el Mes';
    ELSE
      IF x[1] ~ '^\d{4}-\d{1,2}$' THEN
        v_per := split_part(x[1], '-', 1) || '-' || lpad(split_part(x[1], '-', 2), 2, '0');
      ELSIF x[1] ~ '^\d{1,2}[/-]\d{4}$' THEN
        v_per := right(x[1], 4) || '-' || lpad(split_part(replace(x[1], '-', '/'), '/', 1), 2, '0');
      ELSE
        v_fecha := fn_imp_fecha(x[1]);
        IF v_fecha IS NOT NULL THEN
          v_per := to_char(v_fecha, 'YYYY-MM');
        END IF;
      END IF;
      IF v_per IS NULL OR v_per !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
        v_err := format('Mes "%s" no válido. Usa AAAA-MM, por ejemplo 2026-08', x[1]);
      ELSIF v_per > to_char(v_hoy, 'YYYY-MM') THEN
        v_err := format('El mes %s es posterior al mes en curso', v_per);
      END IF;
    END IF;

    -- saldo
    IF v_err IS NULL THEN
      v_saldo := fn_imp_num(x[2]);
      IF v_saldo IS NULL THEN
        v_err := format('Saldo de apertura "%s" debe ser un número', coalesce(x[2], 'vacío'));
      ELSIF v_saldo < 0 THEN
        v_err := 'El saldo de apertura no puede ser negativo';
      ELSE
        v_saldo := round(v_saldo, 2);
      END IF;
    END IF;

    -- trimestre en ruta
    IF v_err IS NULL THEN
      v_trim := left(v_per, 4) || '-Q' || ((substr(v_per, 6, 2)::int + 2) / 3);
      SELECT rc.estado::text INTO v_ruta FROM reporte_cabecera rc
       WHERE rc.entidad_id = p_entidad_id AND rc.tipo_reporte::text = 'trimestral_financiero'
         AND rc.periodo = v_trim AND rc.estado::text IN ('enviado','en_revision','aprobado')
       LIMIT 1;
      IF v_ruta IS NOT NULL THEN
        v_err := format('El reporte financiero de %s ya está en la ruta de aprobación (%s): no se puede registrar',
                        v_trim, replace(v_ruta, '_', ' '));
      END IF;
    END IF;

    -- repetido en el archivo / ya registrado
    IF v_err IS NULL THEN
      IF v_vis_ap ? v_per THEN
        v_err := format('El mes %s ya viene en la fila %s', v_per, v_vis_ap ->> v_per);
      ELSE
        SELECT a.saldo_apertura INTO v_prev FROM auxiliar_bancos_apertura a
         WHERE a.entidad_id = p_entidad_id AND a.fuente = 'SECO' AND a.periodo = v_per;
        IF FOUND AND v_prev = v_saldo THEN
          v_escribe := false;
          v_avisos := v_avisos || format('Ya registrado: el saldo de apertura de %s ya es S/ %s', v_per, v_saldo);
        ELSIF FOUND THEN
          v_avisos := v_avisos || format('Reemplaza el saldo de apertura de %s (antes S/ %s)', v_per, v_prev);
        END IF;
      END IF;
    END IF;

    IF v_err IS NOT NULL THEN
      v_estado := 'error';
      v_motivo := v_err;
    ELSE
      v_estado := CASE WHEN array_length(v_avisos, 1) > 0 THEN 'aviso' ELSE 'ok' END;
      v_motivo := array_to_string(v_avisos, ' · ');
      IF v_escribe THEN
        BEGIN
          INSERT INTO auxiliar_bancos_apertura (entidad_id, fuente, periodo, saldo_apertura)
          VALUES (p_entidad_id, 'SECO', v_per, v_saldo)
          ON CONFLICT (entidad_id, fuente, periodo) DO UPDATE SET saldo_apertura = EXCLUDED.saldo_apertura
          RETURNING id INTO v_id;
          IF p_dry_run THEN
            RAISE EXCEPTION USING ERRCODE = 'ZIMP1', MESSAGE = 'ensayo';
          END IF;
          n_carg := n_carg + 1;
        EXCEPTION
          WHEN SQLSTATE 'ZIMP1' THEN
            v_id := NULL;
          WHEN others THEN
            v_id := NULL;
            v_estado := 'error';
            v_motivo := SQLERRM;
        END;
      END IF;
      IF v_estado <> 'error' THEN
        v_vis_ap := v_vis_ap || jsonb_build_object(v_per, v_fila);
        v_meses  := v_meses || v_per;
      END IF;
    END IF;

    IF v_estado = 'ok' THEN n_ok := n_ok + 1;
    ELSIF v_estado = 'aviso' THEN n_av := n_av + 1;
    ELSE n_err := n_err + 1;
    END IF;

    v_out := v_out || jsonb_build_object(
      'hoja', 'Saldos de apertura', 'fila', v_fila, 'estado', v_estado, 'motivo', NULLIF(v_motivo, ''),
      'id', v_id, 'periodo', v_per, 'monto', v_saldo);
  END LOOP;

  -- ================= Hoja Movimientos =================
  FOR r IN SELECT e FROM jsonb_array_elements(p_movimientos) e LOOP
    x := ARRAY[]::text[];
    FOR i IN 1 .. array_length(c_claves_mov, 1) LOOP
      x := x || NULLIF(btrim(r ->> c_claves_mov[i]), '');
    END LOOP;
    IF (SELECT bool_and(v IS NULL) FROM unnest(x) v) THEN
      CONTINUE;
    END IF;

    n_total  := n_total + 1;
    v_fila   := (r ->> 'fila')::int;
    v_err    := NULL;
    v_avisos := ARRAY[]::text[];
    v_fecha := NULL; v_ing := NULL; v_sal := NULL; v_tipo := NULL; v_monto := NULL;
    v_per := NULL; v_trim := NULL; v_ruta := NULL; v_k_dup := NULL; v_id := NULL;

    -- 1 fecha
    v_fecha := fn_imp_fecha(x[1]);
    IF v_fecha IS NULL THEN
      v_err := format('Fecha "%s" no es una fecha válida (usa dd/mm/aaaa)', coalesce(x[1], 'vacía'));
    ELSIF v_fecha > v_hoy THEN
      v_err := format('La fecha %s es posterior a hoy', to_char(v_fecha, 'DD/MM/YYYY'));
    END IF;

    -- 2 concepto
    IF v_err IS NULL AND x[4] IS NULL THEN
      v_err := 'Falta el Concepto';
    END IF;

    -- 3 ingreso o salida (uno solo, en positivo)
    IF v_err IS NULL THEN
      v_ing := fn_imp_num(x[5]);
      v_sal := fn_imp_num(x[6]);
      IF x[5] IS NOT NULL AND v_ing IS NULL THEN
        v_err := format('Ingreso "%s" debe ser un número', x[5]);
      ELSIF x[6] IS NOT NULL AND v_sal IS NULL THEN
        v_err := format('Salida "%s" debe ser un número', x[6]);
      ELSIF coalesce(v_ing, 0) < 0 OR coalesce(v_sal, 0) < 0 THEN
        v_err := 'Ingreso y Salida van en positivo: la columna ya dice si entra o sale';
      ELSIF coalesce(v_ing, 0) > 0 AND coalesce(v_sal, 0) > 0 THEN
        v_err := 'La fila trae Ingreso y Salida: cada movimiento va en una sola de las dos columnas';
      ELSIF coalesce(v_ing, 0) = 0 AND coalesce(v_sal, 0) = 0 THEN
        v_err := 'Falta el monto: escribe el Ingreso o la Salida';
      ELSE
        v_tipo  := CASE WHEN coalesce(v_ing, 0) > 0 THEN 'ingreso'::tipo_mov_banco ELSE 'egreso'::tipo_mov_banco END;
        v_monto := round(CASE WHEN v_tipo = 'ingreso' THEN v_ing ELSE v_sal END, 2);
      END IF;
    END IF;

    -- 4 mes de la fecha y trimestre en ruta
    IF v_err IS NULL THEN
      v_per  := to_char(v_fecha, 'YYYY-MM');
      v_trim := to_char(v_fecha, 'YYYY-"Q"Q');
      SELECT rc.estado::text INTO v_ruta FROM reporte_cabecera rc
       WHERE rc.entidad_id = p_entidad_id AND rc.tipo_reporte::text = 'trimestral_financiero'
         AND rc.periodo = v_trim AND rc.estado::text IN ('enviado','en_revision','aprobado')
       LIMIT 1;
      IF v_ruta IS NOT NULL THEN
        v_err := format('El reporte financiero de %s ya está en la ruta de aprobación (%s): no se puede registrar',
                        v_trim, replace(v_ruta, '_', ' '));
      END IF;
    END IF;

    -- 5 ya registrado y repetido en el archivo
    IF v_err IS NULL THEN
      v_k_dup := v_fecha::text || '|' || v_tipo::text || '|' || v_monto::text || '|'
                 || coalesce('op:' || fn_imp_norm(x[2]), 'cc:' || coalesce(fn_imp_norm(x[4]), ''));
      IF EXISTS (
           SELECT 1 FROM auxiliar_bancos a
            WHERE a.entidad_id = p_entidad_id AND a.fuente = 'SECO'
              AND a.fecha = v_fecha AND a.tipo_mov = v_tipo AND a.monto_soles = v_monto
              AND CASE WHEN x[2] IS NOT NULL
                       THEN fn_imp_norm(a.num_operacion) IS NOT DISTINCT FROM fn_imp_norm(x[2])
                       ELSE nullif(btrim(coalesce(a.num_operacion, '')), '') IS NULL
                            AND fn_imp_norm(a.concepto) IS NOT DISTINCT FROM fn_imp_norm(x[4]) END) THEN
        v_err := 'Ya registrado: existe un movimiento con la misma fecha, tipo, monto y N° de operación (o concepto)';
      ELSIF v_vistos ? v_k_dup THEN
        v_err := format('Repetido en el archivo con la fila %s', v_vistos ->> v_k_dup);
      END IF;
    END IF;

    -- 6 aviso: sin N° de operación
    IF v_err IS NULL AND x[2] IS NULL THEN
      v_avisos := v_avisos || 'Sin N° de operación: el control de duplicados usa el concepto'::text;
    END IF;

    IF v_err IS NOT NULL THEN
      v_estado := 'error';
      v_motivo := v_err;
    ELSE
      v_estado := CASE WHEN array_length(v_avisos, 1) > 0 THEN 'aviso' ELSE 'ok' END;
      v_motivo := array_to_string(v_avisos, ' · ');
      BEGIN
        INSERT INTO auxiliar_bancos (
          entidad_id, fuente, periodo, fecha, num_operacion, razon_social, concepto,
          tipo_mov, monto_soles, orden)
        VALUES (
          p_entidad_id, 'SECO', v_per, v_fecha, x[2], x[3], x[4],
          v_tipo, v_monto, v_fila)
        RETURNING id INTO v_id;
        IF p_dry_run THEN
          RAISE EXCEPTION USING ERRCODE = 'ZIMP1', MESSAGE = 'ensayo';
        END IF;
        n_carg := n_carg + 1;
      EXCEPTION
        WHEN SQLSTATE 'ZIMP1' THEN
          v_id := NULL;
        WHEN others THEN
          v_id := NULL;
          v_estado := 'error';
          v_motivo := SQLERRM;
      END;
      IF v_estado <> 'error' THEN
        v_vistos := v_vistos || jsonb_build_object(v_k_dup, v_fila);
        v_meses  := v_meses || v_per;
      END IF;
    END IF;

    IF v_estado = 'ok' THEN n_ok := n_ok + 1;
    ELSIF v_estado = 'aviso' THEN n_av := n_av + 1;
    ELSE n_err := n_err + 1;
    END IF;

    v_out := v_out || jsonb_build_object(
      'hoja', 'Movimientos', 'fila', v_fila, 'estado', v_estado, 'motivo', NULLIF(v_motivo, ''),
      'id', v_id, 'periodo', v_per, 'tipo', v_tipo, 'monto', v_monto);
  END LOOP;

  RETURN jsonb_build_object(
    'dry_run', p_dry_run,
    'resumen', jsonb_build_object('total', n_total, 'validas', n_ok, 'con_aviso', n_av,
                                  'rechazadas', n_err, 'cargadas', n_carg),
    'meses', (SELECT coalesce(jsonb_agg(DISTINCT m ORDER BY m), '[]'::jsonb) FROM unnest(v_meses) m),
    'filas', (SELECT coalesce(jsonb_agg(f ORDER BY f ->> 'hoja' DESC, (f ->> 'fila')::int), '[]'::jsonb)
                FROM jsonb_array_elements(v_out) f)
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_importar_auxiliar_bancos_pendiente(p_entidad_id uuid, p_filas jsonb, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c_claves  CONSTANT text[] := ARRAY['tipo','categoria','fecha','num_documento','razon_social','concepto',
                                     'importe_soles','fecha_subsanacion','url_sustento'];
  c_titulos CONSTANT text[] := ARRAY['Tipo','Categoría','Fecha','N.° de documento','Razón social','Concepto',
                                     'Importe S/','Fecha de subsanación','Enlace al sustento'];
  c_cat     CONSTANT text[][] := ARRAY[
    ['por_cobrar','igv_por_recuperar','IGV por recuperar'],
    ['por_cobrar','viaticos_por_rendir','Viáticos por rendir'],
    ['por_cobrar','anticipo_por_depositar','Anticipo por depositar'],
    ['por_cobrar','costo_cuestionado','Costo cuestionado'],
    ['por_cobrar','beneficios_sociales_por_devolver','Beneficios sociales por devolver'],
    ['por_cobrar','otro','Otro'],
    ['por_pagar','impuestos_retenidos_sunat','Impuestos retenidos SUNAT'],
    ['por_pagar','remuneraciones_por_pagar','Remuneraciones o RHP por pagar'],
    ['por_pagar','otro','Otro']];
  v_uid    uuid := auth.uid();
  v_mec    mecanismo_tipo;
  r        jsonb;
  i        int;
  x        text[];
  v_fila   int;
  v_err    text;
  v_tipo   text;
  v_cat    text;
  v_fecha  date;
  v_fsub   date;
  v_imp    numeric;
  v_k      text;
  v_id     uuid;
  v_estado text;
  v_vistos jsonb := '{}'::jsonb;
  v_out    jsonb := '[]'::jsonb;
  n_total int := 0; n_ok int := 0; n_err int := 0; n_carg int := 0;
BEGIN
  -- guardas de llamada (iguales a los otros importadores)
  IF v_uid IS NOT NULL THEN
    IF get_user_entidad_id() IS DISTINCT FROM p_entidad_id THEN
      RAISE EXCEPTION 'No puedes importar cuentas pendientes para una entidad distinta a la tuya.';
    END IF;
  ELSIF session_user IN ('authenticator','anon','authenticated') THEN
    RAISE EXCEPTION 'Sesión no autenticada.';
  END IF;

  SELECT e.mecanismo INTO v_mec FROM entidades e WHERE e.id = p_entidad_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entidad no encontrada.'; END IF;
  IF v_mec IS DISTINCT FROM 'B' THEN
    RAISE EXCEPTION 'Las cuentas por pagar y por cobrar se registran solo en entidades del Mecanismo B.';
  END IF;
  IF p_filas IS NULL OR jsonb_typeof(p_filas) <> 'array' THEN
    RAISE EXCEPTION 'El archivo no trae filas.';
  END IF;
  IF jsonb_array_length(p_filas) > 2000 THEN
    RAISE EXCEPTION 'El archivo tiene más de 2000 filas; divídelo en partes.';
  END IF;
  FOR i IN 1 .. array_length(c_claves, 1) LOOP
    IF jsonb_array_length(p_filas) > 0 AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_filas) e WHERE e ? c_claves[i]) THEN
      RAISE EXCEPTION 'Falta la columna "%" en el archivo. No cambies los encabezados de la plantilla.', c_titulos[i];
    END IF;
  END LOOP;

  FOR r IN SELECT e FROM jsonb_array_elements(p_filas) e LOOP
    x := ARRAY[]::text[];
    FOR i IN 1 .. array_length(c_claves, 1) LOOP
      x := x || NULLIF(btrim(r ->> c_claves[i]), '');
    END LOOP;
    IF (SELECT bool_and(v IS NULL) FROM unnest(x) v) THEN CONTINUE; END IF;

    n_total := n_total + 1;
    v_fila := (r ->> 'fila')::int;
    v_err := NULL; v_tipo := NULL; v_cat := NULL; v_fecha := NULL; v_fsub := NULL; v_imp := NULL; v_id := NULL;

    -- 1 tipo
    IF x[1] IS NULL THEN
      v_err := 'Falta el Tipo (Por cobrar o Por pagar)';
    ELSE
      v_tipo := CASE
        WHEN replace(fn_imp_norm(x[1]), ' ', '_') IN ('por_cobrar','cobrar','x_cobrar') THEN 'por_cobrar'
        WHEN replace(fn_imp_norm(x[1]), ' ', '_') IN ('por_pagar','pagar','x_pagar')   THEN 'por_pagar'
      END;
      IF v_tipo IS NULL THEN
        v_err := format('Tipo "%s" no válido. Usa Por cobrar o Por pagar', x[1]);
      END IF;
    END IF;

    -- 2 categoría (código o etiqueta, y que corresponda al tipo)
    IF v_err IS NULL THEN
      IF x[2] IS NULL THEN
        v_err := 'Falta la Categoría';
      ELSE
        FOR i IN 1 .. array_length(c_cat, 1) LOOP
          IF c_cat[i][1] = v_tipo
             AND (replace(fn_imp_norm(x[2]), ' ', '_') = c_cat[i][2]
                  OR fn_imp_norm(x[2]) = fn_imp_norm(c_cat[i][3])) THEN
            v_cat := c_cat[i][2];
            EXIT;
          END IF;
        END LOOP;
        IF v_cat IS NULL THEN
          v_err := format('Categoría "%s" no corresponde a %s. Usa una de la leyenda de la plantilla',
                          x[2], CASE v_tipo WHEN 'por_cobrar' THEN 'Por cobrar' ELSE 'Por pagar' END);
        END IF;
      END IF;
    END IF;

    -- 3 fecha
    IF v_err IS NULL THEN
      v_fecha := fn_imp_fecha(x[3]);
      IF v_fecha IS NULL THEN
        v_err := format('Fecha "%s" no es una fecha válida (usa dd/mm/aaaa)', coalesce(x[3], 'vacía'));
      END IF;
    END IF;

    -- 4 concepto
    IF v_err IS NULL AND x[6] IS NULL THEN
      v_err := 'Falta el Concepto';
    END IF;

    -- 5 importe
    IF v_err IS NULL THEN
      v_imp := fn_imp_num(x[7]);
      IF v_imp IS NULL OR v_imp <= 0 THEN
        v_err := format('Importe S/ "%s" debe ser un número mayor que 0', coalesce(x[7], 'vacío'));
      ELSE
        v_imp := round(v_imp, 2);
      END IF;
    END IF;

    -- 6 fecha de subsanación (opcional; no anterior a la fecha)
    IF v_err IS NULL AND x[8] IS NOT NULL THEN
      v_fsub := fn_imp_fecha(x[8]);
      IF v_fsub IS NULL THEN
        v_err := format('Fecha de subsanación "%s" no es una fecha válida (usa dd/mm/aaaa)', x[8]);
      ELSIF v_fsub < v_fecha THEN
        v_err := 'La fecha de subsanación es anterior a la fecha de la operación';
      END IF;
    END IF;

    -- 7 ya registrado y repetido en el archivo
    IF v_err IS NULL THEN
      v_k := v_tipo || '|' || v_cat || '|' || v_fecha || '|' || coalesce(fn_imp_norm(x[4]), '') || '|' || v_imp
             || '|' || coalesce(fn_imp_norm(x[6]), '');
      IF EXISTS (SELECT 1 FROM auxiliar_bancos_pendiente a
                  WHERE a.entidad_id = p_entidad_id AND a.tipo = v_tipo AND a.categoria = v_cat
                    AND a.fecha = v_fecha AND a.importe_soles = v_imp
                    AND fn_imp_norm(a.num_documento) IS NOT DISTINCT FROM fn_imp_norm(x[4])
                    AND fn_imp_norm(a.concepto) IS NOT DISTINCT FROM fn_imp_norm(x[6])) THEN
        v_err := 'Ya registrado: existe la misma operación (tipo, categoría, fecha, documento, importe y concepto)';
      ELSIF v_vistos ? v_k THEN
        v_err := format('Repetido en el archivo con la fila %s', v_vistos ->> v_k);
      END IF;
    END IF;

    -- estado y escritura (ensayo con deshacer)
    IF v_err IS NOT NULL THEN
      v_estado := 'error';
    ELSE
      v_estado := 'ok';
      BEGIN
        INSERT INTO auxiliar_bancos_pendiente (entidad_id, tipo, categoria, fecha, num_documento, razon_social,
                                               concepto, importe_soles, fecha_subsanacion, url_sustento)
        VALUES (p_entidad_id, v_tipo, v_cat, v_fecha, x[4], x[5], x[6], v_imp, v_fsub, x[9])
        RETURNING id INTO v_id;
        IF p_dry_run THEN
          RAISE EXCEPTION USING ERRCODE = 'ZIMP1', MESSAGE = 'ensayo';
        END IF;
        n_carg := n_carg + 1;
      EXCEPTION
        WHEN SQLSTATE 'ZIMP1' THEN v_id := NULL;
        WHEN others THEN v_id := NULL; v_estado := 'error'; v_err := SQLERRM;
      END;
      IF v_estado = 'ok' THEN
        v_vistos := v_vistos || jsonb_build_object(v_k, v_fila);
      END IF;
    END IF;

    IF v_estado = 'ok' THEN n_ok := n_ok + 1; ELSE n_err := n_err + 1; END IF;
    v_out := v_out || jsonb_build_object('fila', v_fila, 'estado', v_estado, 'motivo', v_err, 'id', v_id);
  END LOOP;

  RETURN jsonb_build_object(
    'dry_run', p_dry_run,
    'mecanismo', v_mec,
    'resumen', jsonb_build_object('total', n_total, 'validas', n_ok, 'con_aviso', 0,
                                  'rechazadas', n_err, 'cargadas', n_carg),
    'filas', (SELECT coalesce(jsonb_agg(f ORDER BY (f ->> 'fila')::int), '[]'::jsonb)
                FROM jsonb_array_elements(v_out) f));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_importar_comprobantes(p_entidad_id uuid, p_periodo text, p_filas jsonb, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c_corte     CONSTANT date := DATE '2026-07-01';
  c_claves    CONSTANT text[] := ARRAY['fuente','socio','tipo_registro','num_contrato','num_producto',
                'actividad','tipo_gasto','fecha','clase_doc','num_doc','ruc','proveedor','concepto',
                'moneda','num_remesa','tc_pago','valor_venta','igv','exonerado','motivo_exoneracion',
                'total','url_documento','plataforma_doc','regularizacion','url_entregable'];
  c_titulos   CONSTANT text[] := ARRAY['Fuente','Socio','Tipo de registro','N° de contrato','N° de producto',
                'Actividad','Tipo de gasto','Fecha de emisión','Clase de documento','Serie y número','RUC',
                'Proveedor','Concepto','Moneda','N° de remesa','Tipo de cambio de pago','Valor de venta','IGV',
                'Exonerado','Motivo de exoneración','Total','URL del sustento','Plataforma','Regularización',
                'Enlace del entregable'];

  v_mec       mecanismo_tipo;
  v_uid       uuid := auth.uid();
  v_tc_ult    numeric;
  r           jsonb;
  i           int;

  -- crudos de la fila
  v_fila      int;
  x           text[];          -- x[k] = valor de la clave c_claves[k], sin espacios, NULL si vacío

  -- resueltos
  v_err       text;
  v_avisos    text[];
  v_tipo_n    text;
  v_clas      clasificacion_comprobante;
  v_con_ctto  boolean;
  v_fte_fila  fuente_tipo;
  v_fuente    fuente_tipo;
  v_socio_f   text;            -- socio de la fila, resuelto al nombre canónico
  v_socio     text;            -- socio efectivo
  v_ctto      contrato%ROWTYPE;
  v_cp        contrato_producto%ROWTYPE;
  v_nprod     int;
  v_act_id    uuid;
  v_act_cod   text;
  v_act_in    text;
  v_tg        tipo_gasto_categoria;
  v_tg_cod    text;
  v_tg_ord    int;
  v_tg_lab    text;
  v_tgf_cod   text;
  v_tg_txt    text;
  v_fecha     date;
  v_moneda    moneda_comprobante;
  v_mon_n     text;
  v_tc_pago   numeric;
  v_vv        numeric;
  v_igv       numeric;
  v_total     numeric;
  v_exo       boolean;
  v_reg       boolean;
  v_tc_conv   numeric;
  v_vv_soles  numeric;
  v_igv_soles numeric;
  v_rem_id    uuid;
  v_rem_num   text;
  v_rem_tc    numeric;
  v_rem_saldo numeric;
  v_rem_disp  numeric;
  v_rem_usd   numeric;
  v_usd       numeric;
  v_imp_usd   numeric;
  v_tc_cm     numeric;
  v_tc_cm_ref numeric;   -- [BD-1 C2] TC de la CM: el digitado (o la remesa en uso si el interruptor está apagado)
  v_cm_tc_dig boolean := fn_param_bool('contrapartida.cm_tc_digitado');
  v_saldo     numeric;
  v_disp      numeric;
  v_comp      numeric;                   -- [ORDEN-UNO] comprometido de la línea (para el mensaje)
  v_n         int;
  v_pago_prod numeric;
  v_nota      text;
  v_per_fecha text;                      -- [ENSAYO] trimestre de la fecha del documento
  v_est_fecha text;                      -- [ENSAYO] estado del bloque financiero de ese trimestre
  v_per_dest  text;                      -- [ENSAYO] trimestre donde quedó (lo fija el trigger)
  v_k_lin     text;
  v_k_dup     text;
  v_cd        clase_documento%ROWTYPE;   -- [CD] clase de documento resuelta del catálogo
  v_cd_in     text;                      -- [CD] clase escrita (o heredada del tipo viejo)
  v_cd_def    text;                      -- [CD] clase implícita en un tipo de registro viejo
  v_cd_lista  text;                      -- [CD] clases válidas, para el mensaje de error
  v_dup_modo  text;                      -- [CD] serie | numero | contenido
  v_dup_at    timestamptz;
  v_dup_prov  text;
  v_dup_tot   numeric;
  v_ruc_k     text;
  v_doc_k     text;
  v_es_saldo  numeric;
  v_es_mon    text;
  v_cid       uuid;
  v_estado    text;
  v_motivo    text;

  -- consumos dentro del archivo
  v_vistos    jsonb := '{}'::jsonb;
  v_c_rem     jsonb := '{}'::jsonb;
  v_c_lin     jsonb := '{}'::jsonb;
  v_c_prod    jsonb := '{}'::jsonb;

  v_out       jsonb := '[]'::jsonb;
  n_total     int := 0;
  n_ok        int := 0;
  n_av        int := 0;
  n_err       int := 0;
  n_carg      int := 0;
BEGIN
  -- ---------- guardas de llamada ----------
  IF v_uid IS NOT NULL THEN
    IF get_user_entidad_id() IS DISTINCT FROM p_entidad_id THEN
      RAISE EXCEPTION 'No puedes importar comprobantes para una entidad distinta a la tuya.';
    END IF;
  ELSIF session_user IN ('authenticator','anon','authenticated') THEN
    RAISE EXCEPTION 'Sesión no autenticada.';
  END IF;

  SELECT e.mecanismo INTO v_mec FROM entidades e WHERE e.id = p_entidad_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entidad no encontrada.';
  END IF;
  IF v_mec = 'A' THEN
    -- EXT-MEC-A: sin remesa ni imputación; importe_soles, tipo_cambio e importe_usd digitados.
    RAISE EXCEPTION 'Importación disponible solo para Mecanismo B en esta versión.';
  END IF;

  IF p_periodo IS NULL OR p_periodo !~ '^\d{4}-Q[1-4]$' THEN
    RAISE EXCEPTION 'Periodo "%" no válido (formato AAAA-QN).', p_periodo;
  END IF;
  IF p_filas IS NULL OR jsonb_typeof(p_filas) <> 'array' THEN
    RAISE EXCEPTION 'El archivo no trae filas.';
  END IF;
  IF jsonb_array_length(p_filas) > 2000 THEN
    RAISE EXCEPTION 'El archivo tiene más de 2000 filas; divídelo en partes.';
  END IF;

  -- columna ausente en todo el archivo: se rechaza entero
  FOR i IN 1 .. array_length(c_claves, 1) LOOP
    -- [ENT] url_entregable puede faltar como columna (plantilla anterior): las filas con contrato
    --       se rechazan una por una con "Falta el dato", el gasto directo entra normal.
    IF c_claves[i] <> 'url_entregable' AND jsonb_array_length(p_filas) > 0 AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_filas) e WHERE e ? c_claves[i]) THEN
      RAISE EXCEPTION 'Falta la columna "%" en el archivo. No cambies los encabezados de la plantilla.', c_titulos[i];
    END IF;
  END LOOP;

  -- [REM-USO] TC de referencia = remesa en uso (la más antigua con saldo); si ninguna tiene
  -- saldo, la más reciente. Solo afecta filas nuevas sin TC propio (mismo criterio que el formulario).
  SELECT coalesce(
           (SELECT sr.tc_remesa FROM v_saldo_remesa sr
             WHERE sr.entidad_id = p_entidad_id AND sr.saldo_usd > 0 AND sr.tc_remesa IS NOT NULL
             ORDER BY sr.fecha ASC, sr.num_remesa ASC LIMIT 1),
           (SELECT t.tc_ultima_remesa FROM v_tc_ultima_remesa t WHERE t.entidad_id = p_entidad_id))
    INTO v_tc_ult;

  -- [CD] clases de documento válidas para captura
  SELECT string_agg(cd.codigo, ', ' ORDER BY cd.orden) INTO v_cd_lista
    FROM clase_documento cd WHERE cd.activo AND NOT cd.es_sistema;

  -- ---------- filas ----------
  -- [ORDEN-UNO] Toda la pasada va en un bloque: en la prueba en seco se deshace completa al final
  -- (antes se deshacía fila por fila y había que llevar una cuenta propia de consumos, que en la carga
  -- real se sumaba a lo ya grabado y descontaba dos veces). Así la vista previa = la carga real.
  BEGIN
  -- [ORDEN-UNO] Primero los pagos de contrato (no usan saldo de línea y pueden liberar diferencia de TC),
  -- después el resto, cada grupo en el orden del Excel. El reporte sale ordenado por fila al final.
  FOR r IN SELECT e FROM jsonb_array_elements(p_filas) WITH ORDINALITY AS t(e, ord)
           ORDER BY CASE WHEN fn_imp_norm(e ->> 'tipo_registro') IN
                          ('contrato','acuerdo de servicios','acuerdo de servicio','acuerdo_servicios')
                         THEN 0 ELSE 1 END, ord LOOP
    x := ARRAY[]::text[];
    FOR i IN 1 .. array_length(c_claves, 1) LOOP
      x := x || NULLIF(btrim(r ->> c_claves[i]), '');
    END LOOP;

    -- fila totalmente vacía: se ignora
    IF (SELECT bool_and(v IS NULL) FROM unnest(x) v) THEN
      CONTINUE;
    END IF;

    n_total  := n_total + 1;
    v_fila   := (r ->> 'fila')::int;
    v_err    := NULL;
    v_avisos := ARRAY[]::text[];
    v_cid    := NULL;
    v_clas := NULL; v_con_ctto := NULL; v_fte_fila := NULL; v_fuente := NULL;
    v_socio_f := NULL; v_socio := NULL; v_ctto := NULL; v_cp := NULL; v_nprod := NULL;
    v_act_id := NULL; v_act_cod := NULL; v_tg := NULL; v_tg_cod := NULL; v_tg_ord := NULL; v_tg_lab := NULL;
    v_moneda := NULL; v_tc_conv := NULL; v_vv_soles := NULL; v_igv_soles := NULL;
    v_rem_id := NULL; v_rem_num := NULL; v_rem_tc := NULL; v_rem_saldo := NULL; v_rem_usd := NULL;
    v_usd := NULL; v_imp_usd := NULL; v_tc_cm := NULL; v_nota := NULL; v_k_lin := NULL;
    v_per_fecha := NULL; v_est_fecha := NULL; v_per_dest := NULL;   -- [ENSAYO]
    v_cd := NULL; v_cd_in := NULL; v_cd_def := NULL; v_dup_modo := NULL; v_k_dup := NULL;

    -- normalizaciones sin error (los errores se reportan en su turno)
    v_tipo_n := fn_imp_norm(x[3]);
    v_clas := CASE
      WHEN v_tipo_n = 'contrato' THEN 'contrato'
      WHEN v_tipo_n IN ('acuerdo de servicios','acuerdo de servicio','acuerdo_servicios') THEN 'acuerdo_servicios'
      -- [CD] vínculo sin contrato. Los tres tipos viejos se aceptan como sinónimos.
      WHEN v_tipo_n IN ('gasto directo','gasto_directo','gasto de actividad','gasto actividad',
                        'sin contrato','reembolso','declaracion jurada','declaracion_jurada','dj','d/j',
                        'gasto interbancario','gasto_interbancario') THEN 'gasto_directo'
    END::clasificacion_comprobante;
    v_con_ctto := v_clas IN ('contrato','acuerdo_servicios');

    -- [CD] clase de documento: la escrita; si viene vacía y el tipo viejo la implicaba, esa
    v_cd_def := CASE
      WHEN v_tipo_n IN ('declaracion jurada','declaracion_jurada','dj','d/j') THEN 'D/J'
      WHEN v_tipo_n IN ('gasto interbancario','gasto_interbancario') THEN 'GB'
    END;
    v_cd_in := coalesce(x[9], v_cd_def);
    IF v_cd_in IS NOT NULL THEN
      SELECT cd.* INTO v_cd FROM clase_documento cd
       WHERE cd.activo AND NOT cd.es_sistema
         AND (upper(regexp_replace(cd.codigo, '[^A-Za-z0-9]', '', 'g'))
                = upper(regexp_replace(v_cd_in, '[^A-Za-z0-9]', '', 'g'))
              OR fn_imp_norm(cd.etiqueta) = fn_imp_norm(v_cd_in)
              OR (cd.codigo = 'RHP' AND upper(regexp_replace(v_cd_in, '[^A-Za-z0-9]', '', 'g')) IN ('RH','RXH')))
       ORDER BY cd.orden
       LIMIT 1;
    END IF;

    v_mon_n := upper(regexp_replace(coalesce(x[14], ''), '\s', '', 'g'));
    v_moneda := CASE
      WHEN v_mon_n IN ('PEN','S/','S/.','SOLES','SOL','NUEVOSSOLES') THEN 'PEN'
      WHEN v_mon_n IN ('USD','$','US$','DOLARES','DÓLARES','DOLAR','DÓLAR') THEN 'USD'
    END::moneda_comprobante;
    v_fecha   := fn_imp_fecha(x[8]);
    v_tc_pago := round(fn_imp_num(x[16]), 4);
    v_tc_cm_ref := CASE WHEN v_cm_tc_dig THEN v_tc_pago ELSE coalesce(v_tc_pago, v_tc_ult) END;  -- [BD-1 C2]
    v_vv      := round(fn_imp_num(x[17]), 2);
    v_igv     := round(fn_imp_num(x[18]), 2);
    v_total   := round(fn_imp_num(x[21]), 2);
    v_exo := CASE WHEN fn_imp_norm(x[19]) IN ('si','s','x','yes','true','1') THEN true
                  WHEN fn_imp_norm(x[19]) IN ('no','n','false','0') THEN false END;
    v_reg := CASE WHEN fn_imp_norm(x[24]) IN ('si','s','x','yes','true','1') THEN true
                  WHEN fn_imp_norm(x[24]) IN ('no','n','false','0') THEN false END;

    -- #1 columna obligatoria vacía
    FOR i IN 1 .. array_length(c_claves, 1) LOOP
      EXIT WHEN v_err IS NOT NULL;
      IF x[i] IS NULL AND (
           c_claves[i] IN ('fuente','tipo_registro','fecha','proveedor','concepto',
                           'moneda','valor_venta','igv','exonerado','total','url_documento',
                           'plataforma_doc','regularizacion')
        OR (c_claves[i] = 'clase_doc' AND v_cd_def IS NULL)        -- [CD]
        OR (c_claves[i] = 'num_doc'   AND v_cd.exige_serie IS TRUE) -- [CD] según catálogo
        OR (c_claves[i] = 'ruc'       AND v_cd.exige_ruc   IS TRUE) -- [CD] según catálogo
        OR (c_claves[i] IN ('num_contrato','num_producto','url_entregable') AND v_con_ctto IS TRUE)  -- [ENT]
        OR (c_claves[i] IN ('actividad','tipo_gasto') AND v_con_ctto IS FALSE)
      ) THEN
        v_err := format('Falta el dato "%s"', c_titulos[i]);
      END IF;
    END LOOP;

    -- datos con formato inválido (agregado a §4.1)
    IF v_err IS NULL AND v_vv IS NULL THEN
      v_err := format('El dato "Valor de venta" no es un número válido ("%s")', x[17]);
    ELSIF v_err IS NULL AND v_igv IS NULL THEN
      v_err := format('El dato "IGV" no es un número válido ("%s")', x[18]);
    ELSIF v_err IS NULL AND v_total IS NULL THEN
      v_err := format('El dato "Total" no es un número válido ("%s")', x[21]);
    ELSIF v_err IS NULL AND x[16] IS NOT NULL AND (v_tc_pago IS NULL OR v_tc_pago <= 0) THEN
      v_err := format('El dato "Tipo de cambio de pago" no es un número válido ("%s")', x[16]);
    ELSIF v_err IS NULL AND v_exo IS NULL THEN
      v_err := format('Exonerado "%s" no válido. Usa SI o NO', x[19]);
    ELSIF v_err IS NULL AND v_reg IS NULL THEN
      v_err := format('Regularización "%s" no válida. Usa SI o NO', x[24]);
    END IF;

    -- [CD] clase de documento válida
    IF v_err IS NULL AND v_cd.codigo IS NULL THEN
      v_err := format('Clase de documento "%s" no válida. Usa: %s', v_cd_in, v_cd_lista);
    END IF;

    -- [CD] aviso de transición: tipo de registro viejo
    IF v_err IS NULL AND v_tipo_n IN ('reembolso','declaracion jurada','declaracion_jurada','dj','d/j',
                                      'gasto interbancario','gasto_interbancario') THEN
      v_avisos := v_avisos || format('"%s" ya no es tipo de registro: se registra como Gasto directo con clase %s',
                                     x[3], v_cd.codigo);
    END IF;

    -- #28 duplicado en la plataforma (misma entidad).
    -- Adelantado: corre antes que las reglas de contrato/remesa para que un comprobante
    -- ya cargado siempre diga "Ya registrado" al resubir el archivo (criterio 5).
    -- [CD] modo según la clase:
    --   serie     (clase exige serie: FAC, B/V, RHP)  RUC + serie y número, como antes
    --   numero    (sin serie obligatoria pero con número real, ej. REN-014)  clase + RUC + número
    --   contenido (S/N o vacío: D/J, GB, B/P...)  clase + fecha + proveedor + concepto + moneda + total
    v_ruc_k := upper(regexp_replace(coalesce(x[11], ''), '\s', '', 'g'));
    v_doc_k := upper(regexp_replace(coalesce(x[10], ''), '\s', '', 'g'));
    IF v_err IS NULL THEN
      v_dup_modo := CASE
        WHEN v_cd.exige_serie AND NOT v_cd.exige_ruc THEN 'persona'
        WHEN v_cd.exige_serie THEN 'serie'
        WHEN v_doc_k !~ '^(S/?N|S\.N\.?|SINNUMERO|SINNRO|-+|0+)?$' THEN 'numero'
        ELSE 'contenido'
      END;
      v_k_dup := CASE v_dup_modo
        WHEN 'persona' THEN v_cd.codigo || '|' || v_doc_k || '|' || coalesce(fn_imp_norm(x[12]), '') || '|' || coalesce(v_fecha::text, '')
        WHEN 'serie'  THEN v_ruc_k || '|' || v_doc_k
        WHEN 'numero' THEN v_cd.codigo || '|' || v_ruc_k || '|' || v_doc_k
        ELSE v_cd.codigo || '|' || coalesce(v_fecha::text, '') || '|' || coalesce(fn_imp_norm(x[12]), '')
             || '|' || coalesce(fn_imp_norm(x[13]), '') || '|' || coalesce(v_moneda::text, '') || '|' || v_total::text
      END;
    END IF;
    -- [ORDEN-UNO] repetido dentro del archivo primero: las filas anteriores ya están grabadas y si no
    -- el control de la plataforma (#28) las vería como "Ya registrado"
    IF v_err IS NULL AND v_k_dup IS NOT NULL AND v_vistos ? v_k_dup THEN
      v_err := format('Repetido en el archivo con la fila %s', v_vistos ->> v_k_dup);
    END IF;
    IF v_err IS NULL AND v_dup_modo IN ('serie','numero','persona') THEN
      v_dup_at := NULL;
      SELECT c.created_at, c.proveedor, c.importe_soles INTO v_dup_at, v_dup_prov, v_dup_tot
        FROM comprobantes c
        LEFT JOIN actividades a        ON a.id = c.actividad_id
        LEFT JOIN productos p          ON p.id = a.producto_id
        LEFT JOIN resultados rr        ON rr.id = p.resultado_id
        LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
        LEFT JOIN contrato k           ON k.id = cp.contrato_id
        LEFT JOIN comprobante_imputacion ci ON ci.comprobante_id = c.id
        LEFT JOIN desembolsos d        ON d.id = ci.desembolso_id
       WHERE COALESCE(rr.entidad_id, k.entidad_id, d.entidad_id) = p_entidad_id
         AND NOT c.is_demo
         AND upper(regexp_replace(coalesce(c.num_doc, ''), '\s', '', 'g')) = v_doc_k
         AND ((v_dup_modo = 'persona' AND c.fecha = v_fecha
              AND fn_imp_norm(c.proveedor) IS NOT DISTINCT FROM fn_imp_norm(x[12]))
           OR (v_dup_modo <> 'persona' AND upper(regexp_replace(coalesce(c.ruc, ''), '\s', '', 'g')) = v_ruc_k))
         AND (v_dup_modo = 'serie' OR upper(btrim(c.clase_doc)) = v_cd.codigo)   -- [CD]
       ORDER BY c.created_at
       LIMIT 1;
      IF v_dup_at IS NOT NULL THEN
        v_err := format('Ya registrado el %s (comprobante de %s, S/ %s)',
                        to_char(v_dup_at AT TIME ZONE 'America/Lima', 'DD/MM/YYYY'),
                        coalesce(v_dup_prov, 'sin proveedor'), round(coalesce(v_dup_tot, 0), 2));
      END IF;
    ELSIF v_err IS NULL AND v_dup_modo = 'contenido' THEN
      -- [CD] sin número: misma clase, fecha, proveedor, concepto, moneda e importe original
      v_dup_at := NULL;
      SELECT c.created_at, c.proveedor, c.importe_soles INTO v_dup_at, v_dup_prov, v_dup_tot
        FROM comprobantes c
        LEFT JOIN actividades a        ON a.id = c.actividad_id
        LEFT JOIN productos p          ON p.id = a.producto_id
        LEFT JOIN resultados rr        ON rr.id = p.resultado_id
        LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
        LEFT JOIN contrato k           ON k.id = cp.contrato_id
        LEFT JOIN comprobante_imputacion ci ON ci.comprobante_id = c.id
        LEFT JOIN desembolsos d        ON d.id = ci.desembolso_id
       WHERE COALESCE(rr.entidad_id, k.entidad_id, d.entidad_id) = p_entidad_id
         AND NOT c.is_demo
         AND upper(btrim(c.clase_doc)) = v_cd.codigo
         AND c.fecha = v_fecha
         AND fn_imp_norm(c.proveedor) IS NOT DISTINCT FROM fn_imp_norm(x[12])
         AND fn_imp_norm(c.concepto)  IS NOT DISTINCT FROM fn_imp_norm(x[13])
         AND c.moneda = v_moneda
         AND abs(c.importe_soles / CASE WHEN c.moneda = 'USD'
                                        THEN NULLIF(coalesce(ci.tc_pago, c.tipo_cambio), 0)
                                        ELSE 1 END - v_total) <= 0.01
       ORDER BY c.created_at
       LIMIT 1;
      IF v_dup_at IS NOT NULL THEN
        v_err := format('Ya registrado el %s (%s de %s, mismo día, concepto e importe, S/ %s)',
                        to_char(v_dup_at AT TIME ZONE 'America/Lima', 'DD/MM/YYYY'), v_cd.codigo,
                        coalesce(v_dup_prov, 'sin proveedor'), round(coalesce(v_dup_tot, 0), 2));
      END IF;
    END IF;

    -- #2 fuente
    IF v_err IS NULL THEN
      IF upper(x[1]) IN ('SECO','CM') THEN
        v_fte_fila := upper(x[1])::fuente_tipo;
      ELSE
        v_err := format('Fuente "%s" no válida. Usa SECO o CM', x[1]);
      END IF;
    END IF;

    -- #3 / #4 socio (fuente de la fila = CM)
    IF v_err IS NULL AND v_fte_fila = 'CM' THEN
      IF x[2] IS NULL THEN
        v_err := 'Contrapartida monetaria requiere Socio';
      ELSE
        SELECT s.socio INTO v_socio_f FROM v_socios_entidad s
         WHERE s.entidad_id = p_entidad_id AND s.fuente = 'CM'
           AND fn_imp_norm(s.socio) = fn_imp_norm(x[2])
         LIMIT 1;
        IF v_socio_f IS NULL THEN
          v_err := format('Socio "%s" no figura en la planificación de contrapartida monetaria', x[2]);
        END IF;
      END IF;
    END IF;

    -- #5 tipo de registro
    IF v_err IS NULL AND v_clas IS NULL THEN
      v_err := format('Tipo de registro "%s" no válido', x[3]);
    END IF;

    -- remesa (se resuelve aquí, se valida en #21-#23)
    IF x[15] IS NOT NULL THEN
      SELECT sr.desembolso_id, sr.num_remesa, sr.tc_remesa, sr.saldo_usd
        INTO v_rem_id, v_rem_num, v_rem_tc, v_rem_saldo
        FROM v_saldo_remesa sr
       WHERE sr.entidad_id = p_entidad_id
         AND (upper(btrim(sr.num_remesa)) = upper(x[15])
              OR (x[15] ~ '^\d+$' AND btrim(sr.num_remesa) ~ '^\d+$'
                  AND ltrim(btrim(sr.num_remesa), '0') = ltrim(x[15], '0')))
       ORDER BY sr.fecha DESC NULLS LAST
       LIMIT 1;
    END IF;

    IF v_err IS NULL AND v_con_ctto THEN
      -- ================= CON CONTRATO =================
      -- #6 contrato existe
      SELECT k.* INTO v_ctto FROM contrato k
       WHERE k.entidad_id = p_entidad_id
         AND (upper(btrim(k.num_contrato)) = upper(x[4])
              OR (x[4] ~ '^\d+$' AND btrim(k.num_contrato) ~ '^\d+$'
                  AND ltrim(btrim(k.num_contrato), '0') = ltrim(x[4], '0')))
       ORDER BY (k.estado = 'vigente') DESC, k.created_at DESC
       LIMIT 1;
      IF v_ctto.id IS NULL THEN
        v_err := format('Contrato %s no registrado en la plataforma. Regístralo en Contratos antes de importar', x[4]);
      -- #7 vigente
      ELSIF v_ctto.estado IS DISTINCT FROM 'vigente' THEN
        v_err := format('Contrato %s no está vigente', x[4]);
      END IF;

      -- #8 producto existe
      IF v_err IS NULL THEN
        IF x[5] ~ '^\d+(\.0+)?$' THEN
          v_nprod := split_part(x[5], '.', 1)::int;
          SELECT cp.* INTO v_cp FROM contrato_producto cp
           WHERE cp.contrato_id = v_ctto.id AND cp.num_producto = v_nprod;
        END IF;
        IF v_cp.id IS NULL THEN
          v_err := format('Producto %s no existe en el contrato %s', x[5], x[4]);
        END IF;
      END IF;

      -- #9 pre-corte
      IF v_err IS NULL AND v_cp.ejecutado_pre_corte THEN
        v_err := format('Producto %s del contrato %s está marcado como pagado antes del corte; no admite comprobante', x[5], x[4]);
      END IF;

      -- cerrado por otro comprobante (trigger fn_check_producto_cerrado)
      IF v_err IS NULL AND EXISTS (SELECT 1 FROM comprobantes cc
                                    WHERE cc.contrato_producto_id = v_cp.id AND cc.cierra_producto) THEN
        v_err := format('El producto %s del contrato %s ya está cerrado: otro comprobante está marcado como el último de ese producto. Para registrar este comprobante, primero desmarque "cierra producto" en el comprobante que lo cerró.', x[5], x[4]);
      END IF;

      -- fuente, socio, actividad y tipo de gasto efectivos: los del producto
      IF v_err IS NULL THEN
        v_fuente := v_cp.fuente;
        v_act_id := v_cp.actividad_id;
        SELECT a.codigo INTO v_act_cod FROM actividades a WHERE a.id = v_cp.actividad_id;
        SELECT c.codigo, c.orden, c.etiqueta INTO v_tg_cod, v_tg_ord, v_tg_lab
          FROM tipo_gasto_catalogo c WHERE c.id = v_cp.tipo_gasto_cat_id;
        v_tg := v_tg_cod::tipo_gasto_categoria;
        IF v_fuente = 'CM' THEN
          v_socio := v_cp.nombre_socio;
          IF NULLIF(btrim(v_socio), '') IS NULL THEN
            v_err := format('El producto %s del contrato %s es de contrapartida y no tiene socio registrado. Corrígelo en Contratos antes de importar', x[5], x[4]);
          ELSIF x[2] IS NOT NULL AND fn_imp_norm(x[2]) IS DISTINCT FROM fn_imp_norm(v_socio) THEN
            v_avisos := v_avisos || format('El socio se tomó del producto %s (%s)', x[5], v_socio);
          END IF;
        END IF;
      END IF;

      -- montos en soles (el TC depende de la fuente efectiva)
      IF v_err IS NULL THEN
        IF v_moneda = 'PEN' THEN
          v_tc_conv := 1;
        ELSIF v_moneda = 'USD' THEN
          v_tc_conv := CASE WHEN v_fuente = 'SECO' THEN v_tc_pago ELSE v_tc_cm_ref END;
        END IF;
        v_vv_soles  := round(v_vv * v_tc_conv, 2);
        v_igv_soles := round(v_igv * v_tc_conv, 2);
      END IF;

      -- #11 ya pagado / #12 supera saldo (se descuenta lo consumido en el archivo)
      IF v_err IS NULL THEN
        SELECT es.saldo_moneda, es.moneda INTO v_es_saldo, v_es_mon
          FROM v_entregable_saldo es WHERE es.contrato_producto_id = v_cp.id;
        v_disp := coalesce(v_es_saldo, 0);   -- [ORDEN-UNO] la vista ya incluye lo grabado en este archivo
        IF v_disp <= 0.005 THEN
          v_err := format('Producto %s del contrato %s ya está pagado', x[5], x[4]);
        ELSE
          IF v_es_mon = 'USD' THEN
            -- contrato en dólares: el trigger controla con comprobantes.importe_usd
            -- [IGV-CM] en contrapartida monetaria el gasto es el total con IGV (28-oct-2026)
            v_pago_prod := CASE WHEN v_moneda = 'USD' THEN v_vv + CASE WHEN v_fuente = 'CM' THEN v_igv ELSE 0 END
                                WHEN v_rem_tc > 0 THEN round((v_vv_soles + CASE WHEN v_fuente = 'CM' THEN v_igv_soles ELSE 0 END) / v_rem_tc, 2) END;
            v_imp_usd := v_pago_prod;
            IF v_pago_prod IS NOT NULL AND v_pago_prod > v_disp + 0.005 THEN
              v_err := format('El pago (USD %s) supera el saldo pendiente del producto %s (USD %s)',
                              v_pago_prod, x[5], round(v_disp, 2));
            END IF;
          ELSE
            -- "#12": base neta, igual que fn_check_sobregiro_entregable hoy (cambia con C1 del v179)
            v_pago_prod := v_vv_soles + v_igv_soles;  -- C1 (paso 12): base BRUTA, igual que el saldo bruto del producto
            IF v_pago_prod IS NOT NULL AND v_pago_prod > v_disp + 0.005 THEN
              v_err := format('El pago (S/ %s) supera el saldo pendiente del producto %s (S/ %s)',
                              v_pago_prod, x[5], round(v_disp, 2));
            END IF;
          END IF;
        END IF;
      END IF;

      -- #13 fuente distinta a la del contrato -> aviso
      IF v_err IS NULL AND v_fte_fila IS DISTINCT FROM v_fuente THEN
        v_avisos := v_avisos || format('La fuente del contrato %s es %s; se usó esa', x[4], v_fuente);
      END IF;

      -- #14 actividad / tipo de gasto distintos a los del producto -> aviso
      IF v_err IS NULL AND (x[6] IS NOT NULL OR x[7] IS NOT NULL) THEN
        v_act_in := upper(regexp_replace(coalesce(x[6], ''), '\s', '', 'g'));
        IF v_act_in ~ '^A?\d+(\.\d+)+$' THEN
          v_act_in := 'A' || regexp_replace(v_act_in, '[^0-9]', '', 'g');
        END IF;
        SELECT c.codigo INTO v_tgf_cod FROM tipo_gasto_catalogo c
         WHERE c.mecanismo = v_mec AND c.activo
           AND ((fn_imp_norm(x[7]) ~ '^\d+(\.0+)?$' AND c.orden = split_part(fn_imp_norm(x[7]), '.', 1)::int)
                OR fn_imp_norm(c.codigo) = replace(fn_imp_norm(x[7]), ' ', '_')
                OR fn_imp_norm(c.etiqueta) = fn_imp_norm(x[7]))
         LIMIT 1;
        IF (x[6] IS NOT NULL AND v_act_in IS DISTINCT FROM upper(v_act_cod))
           OR (x[7] IS NOT NULL AND v_tgf_cod IS DISTINCT FROM v_tg_cod) THEN
          v_avisos := v_avisos || format('Actividad/Tipo de gasto se tomaron del producto %s (%s, %s %s)',
                                         x[5], v_act_cod, v_tg_ord, v_tg_lab);
        END IF;
        v_tgf_cod := NULL;
      END IF;

    ELSIF v_err IS NULL THEN
      -- ================= SIN CONTRATO =================
      v_fuente := v_fte_fila;
      v_socio  := CASE WHEN v_fuente = 'CM' THEN v_socio_f END;

      -- #15 actividad
      v_act_in := upper(regexp_replace(x[6], '\s', '', 'g'));
      IF v_act_in ~ '^A?\d+(\.\d+)+$' THEN
        v_act_in := 'A' || regexp_replace(v_act_in, '[^0-9]', '', 'g');
      END IF;
      SELECT a.id, a.codigo INTO v_act_id, v_act_cod
        FROM actividades a
        JOIN productos p  ON p.id = a.producto_id
        JOIN resultados rr ON rr.id = p.resultado_id
       WHERE rr.entidad_id = p_entidad_id
         AND upper(btrim(a.codigo)) = v_act_in
       ORDER BY coalesce(a.is_demo, false)   -- [DEMO] prefiere la real; la demo solo si no hay otra
       LIMIT 1;
      IF v_act_id IS NULL THEN
        v_err := format('Actividad "%s" no existe en la planificación', x[6]);
      END IF;

      -- #16 tipo de gasto (número = orden del catálogo, o código, o etiqueta)
      IF v_err IS NULL THEN
        SELECT c.codigo, c.orden, c.etiqueta INTO v_tg_cod, v_tg_ord, v_tg_lab
          FROM tipo_gasto_catalogo c
         WHERE c.mecanismo = v_mec AND c.activo
           AND ((fn_imp_norm(x[7]) ~ '^\d+(\.0+)?$' AND c.orden = split_part(fn_imp_norm(x[7]), '.', 1)::int)
                OR fn_imp_norm(c.codigo) = replace(fn_imp_norm(x[7]), ' ', '_')
                OR fn_imp_norm(c.etiqueta) = fn_imp_norm(x[7]))
         LIMIT 1;
        IF v_tg_cod IS NULL THEN
          v_err := format('Tipo de gasto "%s" no válido. Usa un número del 1 al 6 (ver Instrucciones)', x[7]);
        ELSE
          v_tg := v_tg_cod::tipo_gasto_categoria;
        END IF;
      END IF;

      -- montos en soles
      IF v_err IS NULL THEN
        IF v_moneda = 'PEN' THEN
          v_tc_conv := 1;
        ELSIF v_moneda = 'USD' THEN
          v_tc_conv := CASE WHEN v_fuente = 'SECO' THEN v_tc_pago ELSE v_tc_cm_ref END;
        END IF;
        v_vv_soles  := round(v_vv * v_tc_conv, 2);
        v_igv_soles := round(v_igv * v_tc_conv, 2);
      END IF;

      -- CM: tipo de cambio de referencia (fila o remesa en uso) [REM-USO]
      IF v_err IS NULL AND v_fuente = 'CM' THEN
        v_tc_cm := v_tc_cm_ref;
        IF v_tc_cm IS NULL THEN
          v_err := CASE WHEN v_cm_tc_dig
                     THEN 'Contrapartida monetaria sin tipo de cambio: digita el "Tipo de cambio de pago" (en contrapartida el TC lo indica la entidad)'
                     ELSE 'Contrapartida sin tipo de cambio: llena "Tipo de cambio de pago" (no hay remesa registrada para tomar el TC)' END;
        END IF;
      END IF;

      -- #17 / #18 línea con saldo (se descuenta lo consumido en el archivo)
      IF v_err IS NULL THEN
        SELECT count(*), sum(ls.saldo_usd), sum(ls.comprometido_usd) INTO v_n, v_saldo, v_comp
          FROM v_linea_saldo ls
         WHERE ls.entidad_id = p_entidad_id AND ls.actividad_id = v_act_id
           AND ls.fuente = v_fuente AND ls.tipo_gasto_cat = v_tg
           AND (v_fuente <> 'CM' OR ls.nombre_socio = v_socio);
        v_tg_txt := v_tg_ord || ' ' || v_tg_lab;
        v_k_lin  := v_act_id::text || '|' || v_fuente || '|' || v_tg || '|' || coalesce(v_socio, '');
        v_disp   := greatest(coalesce(v_saldo, 0), 0);   -- [ORDEN-UNO] la vista ya incluye lo grabado
        IF v_n = 0 OR greatest(coalesce(v_saldo, 0), 0) <= 0 THEN
          IF v_n > 0 AND coalesce(v_comp, 0) > 0.005 THEN
            -- [ORDEN-UNO] mensaje claro: la línea está en cero porque la reservan contratos
            v_err := format('La actividad %s no tiene saldo libre en el tipo de gasto %s (%s): USD %s están reservados para pagos de contratos. Reasigna antes de importar',
                            v_act_cod, v_tg_txt, v_fuente || coalesce(' · ' || v_socio, ''), to_char(round(v_comp, 2), 'FM999,999,990.00'));
          ELSE
            v_err := format('La actividad %s no tiene saldo en el tipo de gasto %s (%s). Reasigna antes de importar',
                            v_act_cod, v_tg_txt, v_fuente || coalesce(' · ' || v_socio, ''));
          END IF;
        ELSE
          v_usd := CASE
                     WHEN v_fuente = 'CM' THEN round((v_vv_soles + v_igv_soles) / v_tc_cm, 2)   -- [IGV-CM] total con IGV
                     WHEN v_rem_tc > 0     THEN round(v_vv_soles / v_rem_tc, 2)
                     WHEN v_tc_ult > 0     THEN round(v_vv_soles / v_tc_ult, 2)
                   END;
          IF v_usd IS NOT NULL AND v_usd > v_disp + 0.005 THEN
            v_err := format('El gasto (USD %s) supera el saldo de la línea %s / %s (USD %s)',
                            v_usd, v_act_cod, v_tg_txt, round(greatest(v_disp, 0), 2));
          END IF;
        END IF;
      END IF;
    END IF;

    -- #19 fecha
    IF v_err IS NULL AND v_fecha IS NULL THEN
      v_err := format('Fecha de emisión "%s" no es una fecha válida (usa dd/mm/aaaa)', x[8]);
    END IF;

    -- #20 moneda
    IF v_err IS NULL AND v_moneda IS NULL THEN
      v_err := format('Moneda "%s" no válida. Usa PEN o USD', x[14]);
    END IF;

    -- #21 / #22 / #23 remesa (fuente efectiva SECO)
    IF v_err IS NULL AND v_fuente = 'SECO' THEN
      IF x[15] IS NULL THEN
        v_err := 'Cofinanciamiento SECO requiere N° de remesa';
      ELSIF v_rem_id IS NULL THEN
        v_err := format('Remesa %s no registrada. Regístrala en Remesas antes de importar', x[15]);
      ELSIF v_rem_tc IS NULL OR v_rem_tc <= 0 THEN
        v_err := format('Remesa %s no tiene tipo de cambio registrado. Complétala en Remesas antes de importar', x[15]);
      ELSIF v_vv_soles IS NOT NULL THEN
        v_rem_usd  := round(v_vv_soles / v_rem_tc, 2);
        -- [ORDEN-UNO] saldo de la remesa leído en vivo para esta fila (ya incluye lo grabado en el archivo)
        SELECT sr.saldo_usd INTO v_rem_saldo FROM v_saldo_remesa sr WHERE sr.desembolso_id = v_rem_id;
        v_rem_disp := coalesce(v_rem_saldo, 0);
        IF v_rem_usd > v_rem_disp + 0.005 THEN
          v_err := format('Remesa %s no tiene saldo suficiente (faltan S/ %s). Usa otra remesa o registra este pago a mano partido en dos',
                          x[15], round((v_rem_usd - greatest(v_rem_disp, 0)) * v_rem_tc, 2));
        END IF;
      END IF;
    END IF;

    -- #24 SECO en dólares sin TC de pago
    IF v_err IS NULL AND v_fuente = 'SECO' AND v_moneda = 'USD' AND v_tc_pago IS NULL THEN
      v_err := 'Comprobante en dólares requiere Tipo de cambio de pago';
    END IF;

    -- #25 total
    IF v_err IS NULL AND abs(v_total - (v_vv + v_igv)) > 0.01 THEN
      v_err := format('Total (%s) no coincide con Valor de venta + IGV (%s + %s)', v_total, v_vv, v_igv);
    END IF;

    -- [CD] clase sin IGV
    IF v_err IS NULL AND NOT v_cd.admite_igv AND v_igv <> 0 THEN
      v_err := format('%s (%s) no lleva IGV: pon IGV 0', v_cd.etiqueta, v_cd.codigo);
    END IF;

    -- #26 / #27 exoneración
    IF v_err IS NULL AND v_exo AND v_igv > 0 THEN
      v_err := 'Exonerado con IGV distinto de 0';
    ELSIF v_err IS NULL AND v_exo AND x[20] IS NULL THEN
      v_err := 'Exonerado requiere Motivo de exoneración';
    END IF;

    -- #29 repetido dentro del archivo ([CD] clave según el modo, calculada en #28)
    IF v_err IS NULL AND v_k_dup IS NOT NULL AND v_vistos ? v_k_dup THEN
      v_err := format('Repetido en el archivo con la fila %s', v_vistos ->> v_k_dup);
    END IF;

    -- #30 regularización [ENSAYO]. El trimestre lo fija la fecha (trigger fn_periodo_desde_fecha).
    -- Trimestre de la fecha CERRADO (antes del corte, o financiero enviado / en revisión / aprobado):
    --   la fila queda en p_periodo con nota automática (el trigger la exige) y aviso.
    -- Trimestre de la fecha ABIERTO: la fila va a ese trimestre, sin nota. Si la fila decía
    --   Regularización SI, se avisa que no aplica.
    IF v_err IS NULL THEN
      v_per_fecha := to_char(v_fecha, 'YYYY-"Q"Q');
      SELECT rc.estado::text INTO v_est_fecha
        FROM reporte_cabecera rc
       WHERE rc.entidad_id = p_entidad_id
         AND rc.tipo_reporte::text = 'trimestral_financiero'
         AND rc.periodo = v_per_fecha;
      IF v_fecha < c_corte OR coalesce(v_est_fecha, 'no_iniciado') IN ('enviado', 'en_revision', 'aprobado') THEN
        v_nota := format('Gasto del %s registrado en %s como regularización (importación Excel)', v_per_fecha, p_periodo);
        v_avisos := v_avisos || format('Se registra en %s como regularización del %s (%s)', p_periodo, v_per_fecha,
                      CASE WHEN v_fecha < c_corte THEN 'anterior al corte del 30/06/2026'
                           ELSE 'su financiero está ' || replace(v_est_fecha, '_', ' ') END);
      ELSIF v_reg THEN
        v_avisos := v_avisos || format('Regularización SI no aplica: la fecha es del %s, que está abierto; se registra ahí sin nota', v_per_fecha);
      END IF;
    END IF;

    -- [BD-1 C2] CM de contrato (o de cualquier camino) sin TC digitado
    IF v_err IS NULL AND v_fuente = 'CM' AND v_tc_cm_ref IS NULL THEN
      v_err := 'Contrapartida monetaria sin tipo de cambio: digita el "Tipo de cambio de pago" (en contrapartida el TC lo indica la entidad)';
    END IF;

    -- ---------- estado de la fila ----------
    IF v_err IS NOT NULL THEN
      v_estado := 'error';
      v_motivo := v_err;
    ELSE
      v_estado := CASE WHEN array_length(v_avisos, 1) > 0 THEN 'aviso' ELSE 'ok' END;
      v_motivo := array_to_string(v_avisos, ' · ');

      -- [IGV-CM] contrapartida monetaria: el USD se calcula sobre el total con IGV (28-oct-2026)
      IF v_fuente = 'CM' AND v_imp_usd IS NULL THEN
        v_imp_usd := round((v_vv_soles + v_igv_soles) / v_tc_cm, 4);
        IF v_imp_usd IS NULL AND v_tc_cm_ref > 0 THEN
          v_imp_usd := round((v_vv_soles + v_igv_soles) / v_tc_cm_ref, 4);
        END IF;
      END IF;

      -- ---------- escritura [ENSAYO] ----------
      -- Carga real: inserta y queda. Prueba en seco: inserta igual (pasan los mismos triggers:
      -- periodo, candado, línea, producto, sobregiro, imputación), lee el trimestre que quedó
      -- y deshace con una excepción propia. Así la vista previa dice lo mismo que la carga real.
      BEGIN
          INSERT INTO comprobantes (
            actividad_id, fuente, periodo, socio, fecha, clase_doc, num_doc, ruc, proveedor, concepto,
            importe_soles, igv_soles, tipo_cambio, importe_usd, url_documento, plataforma_doc, is_demo,
            tipo_gasto, exonerado_igv, motivo_exoneracion, moneda, contrato_producto_id, clasificacion,
            nota_regularizacion
          ) VALUES (
            v_act_id, v_fuente, p_periodo,
            CASE WHEN v_fuente = 'CM' THEN v_socio END,
            v_fecha, v_cd.codigo, x[10], x[11], x[12], x[13],   -- [CD] código canónico del catálogo
            v_vv_soles + v_igv_soles, v_igv_soles,
            CASE WHEN v_fuente = 'CM' THEN v_tc_cm_ref END,
            v_imp_usd,
            x[22], x[23], false,
            v_tg, v_exo, x[20], v_moneda,
            CASE WHEN v_con_ctto THEN v_cp.id END,
            v_clas, v_nota
          )
          RETURNING id, periodo INTO v_cid, v_per_dest;

          -- [ENT] enlace del entregable al producto (igual que Mec A)
          IF v_con_ctto THEN
            UPDATE contrato_producto SET url_entregable = x[25]
             WHERE id = v_cp.id AND url_entregable IS DISTINCT FROM x[25];
          END IF;

          IF v_fuente = 'SECO' THEN
            INSERT INTO comprobante_imputacion (comprobante_id, desembolso_id, importe_soles_aplicado, tc_remesa, tc_pago)
            VALUES (v_cid, v_rem_id, v_vv_soles, v_rem_tc,
                    CASE WHEN v_moneda = 'USD' THEN v_tc_pago ELSE v_rem_tc END);
          END IF;
          -- [ORDEN-UNO] la prueba en seco ya no deshace aquí: se deshace todo el archivo al final
          IF p_dry_run THEN
            v_cid := NULL;
          ELSE
            n_carg := n_carg + 1;
          END IF;
        EXCEPTION
          WHEN SQLSTATE 'ZIMP1' THEN
            v_cid := NULL;                 -- ensayo correcto: no queda nada escrito
          WHEN others THEN
            v_cid      := NULL;
            v_per_dest := NULL;
            v_estado   := 'error';
            v_motivo   := SQLERRM;
        END;

      -- consumos del archivo (solo filas que quedan cargables)
      IF v_estado <> 'error' THEN
        IF v_k_dup IS NOT NULL THEN
          v_vistos := v_vistos || jsonb_build_object(v_k_dup, v_fila);
        END IF;
        -- [ORDEN-UNO] sin cuentas propias de remesa, línea ni producto: las vistas ya ven lo grabado
      END IF;
    END IF;

    IF v_estado = 'ok' THEN n_ok := n_ok + 1;
    ELSIF v_estado = 'aviso' THEN n_av := n_av + 1;
    ELSE n_err := n_err + 1;
    END IF;

    v_out := v_out || jsonb_build_object(
      'fila', v_fila, 'estado', v_estado, 'motivo', NULLIF(v_motivo, ''), 'comprobante_id', v_cid,
      'periodo', v_per_dest);   -- [ENSAYO] trimestre donde queda (o quedaría) la fila
  END LOOP;

  -- [ORDEN-UNO] prueba en seco: deshace todo el archivo de una vez (los resultados ya están en v_out)
  IF p_dry_run THEN
    RAISE EXCEPTION USING ERRCODE = 'ZIMP2', MESSAGE = 'ensayo del importador, archivo completo (se deshace)';
  END IF;
  EXCEPTION
    WHEN SQLSTATE 'ZIMP2' THEN NULL;
  END;

  RETURN jsonb_build_object(
    'dry_run', p_dry_run,
    'resumen', jsonb_build_object('total', n_total, 'validas', n_ok, 'con_aviso', n_av,
                                  'rechazadas', n_err, 'cargadas', n_carg),
    'filas', (SELECT coalesce(jsonb_agg(f ORDER BY (f ->> 'fila')::int), '[]'::jsonb)
                FROM jsonb_array_elements(v_out) f)
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_importar_comprobantes_mec_a(p_entidad_id uuid, p_periodo text, p_filas jsonb, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c_corte   CONSTANT date := DATE '2026-07-01';
  c_claves  CONSTANT text[] := ARRAY['fuente','tipo_registro','num_contrato','num_producto','actividad',
              'tipo_recurso','socio','fecha','clase_doc','num_doc','ruc','proveedor','concepto','pen','igv',
              'exonerado','motivo_exoneracion','tc','usd','url_documento','url_entregable','regularizacion'];
  c_titulos CONSTANT text[] := ARRAY['Fuente','Tipo de registro','N° de contrato','N° de producto','Actividad',
              'Tipo de recurso','Socio','Fecha','Tipo de comprobante','Serie y número','RUC','Proveedor','Glosa',
              'PEN (total)','IGV (S/)','Exonerado','Motivo de exoneración','T.C','DÓLARES (USD)','URL del sustento',
              'Enlace del entregable','Regularización'];
  -- índices: 1 fuente 2 tipo_registro 3 num_contrato 4 num_producto 5 actividad 6 tipo_recurso 7 socio
  --          8 fecha 9 clase_doc 10 num_doc 11 ruc 12 proveedor 13 concepto 14 pen 15 igv 16 exonerado
  --          17 motivo 18 tc 19 usd 20 url_documento 21 url_entregable 22 regularizacion

  v_uid      uuid := auth.uid();
  v_mec      mecanismo_tipo;
  v_hoy      date := (now() AT TIME ZONE 'America/Lima')::date;
  v_cd_lista text;

  r jsonb; x text[]; v_fila int; v_err text; v_avisos text[];
  v_tipo_n text; v_clas clasificacion_comprobante; v_con_ctto boolean;
  v_fte_fila fuente_tipo; v_fuente fuente_tipo; v_socio_f text; v_socio text;
  v_ctto contrato%ROWTYPE; v_cp contrato_producto%ROWTYPE; v_nprod int;
  v_k_in text; v_k_bd text;
  v_act_id uuid; v_act_cod text; v_act_in text;
  v_tg tipo_gasto_categoria; v_tg_cod text; v_tg_ord int; v_tg_lab text; v_tgf_cod text;
  v_cd clase_documento%ROWTYPE;
  v_fecha date; v_pen numeric; v_igv numeric; v_tc numeric; v_usd numeric; v_calc numeric;
  v_exo boolean; v_reg boolean;
  -- USD-MECA v3: moneda del comprobante (columna opcional "moneda", fuera de c_claves)
  v_mon_in text; v_igvu_in text; v_igv_usd numeric; v_moneda moneda_comprobante; v_tot_doc numeric; v_pen_calc numeric; v_sim text;
  v_n int; v_vig numeric; v_saldo numeric; v_avance numeric; v_disp numeric; v_k_lin text;
  v_es_saldo numeric; v_es_mon text; v_pago_prod numeric;
  v_tri_f text; v_cerrado boolean; v_nota text;
  v_ruc_k text; v_doc_k text; v_dup_modo text; v_k_dup text;
  v_dup_at timestamptz; v_dup_prov text; v_dup_tot numeric;
  v_cid uuid; v_per text; v_estado text; v_motivo text;

  v_vistos jsonb := '{}'::jsonb;
  v_c_lin  jsonb := '{}'::jsonb;
  v_c_prod jsonb := '{}'::jsonb;
  v_out    jsonb := '[]'::jsonb;
  n_total int := 0; n_ok int := 0; n_av int := 0; n_err int := 0; n_carg int := 0;
BEGIN
  -- ---------- guardas de llamada (D9: sube la entidad, igual que B) ----------
  IF v_uid IS NOT NULL THEN
    IF get_user_entidad_id() IS DISTINCT FROM p_entidad_id THEN
      RAISE EXCEPTION 'No puedes importar comprobantes para una entidad distinta a la tuya.';
    END IF;
  ELSIF session_user IN ('authenticator','anon','authenticated') THEN
    RAISE EXCEPTION 'Sesión no autenticada.';
  END IF;

  SELECT e.mecanismo INTO v_mec FROM entidades e WHERE e.id = p_entidad_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entidad no encontrada.';
  END IF;
  IF v_mec IS DISTINCT FROM 'A' THEN
    RAISE EXCEPTION 'Esta importación es solo para Mecanismo A.';
  END IF;
  IF p_periodo IS NULL OR p_periodo !~ '^\d{4}-Q[1-4]$' THEN
    RAISE EXCEPTION 'Periodo "%" no válido (formato AAAA-QN).', p_periodo;
  END IF;
  IF p_filas IS NULL OR jsonb_typeof(p_filas) <> 'array' THEN
    RAISE EXCEPTION 'El archivo no trae filas.';
  END IF;
  IF jsonb_array_length(p_filas) > 2000 THEN
    RAISE EXCEPTION 'El archivo tiene más de 2000 filas; divídelo en partes.';
  END IF;
  FOR i IN 1 .. array_length(c_claves, 1) LOOP
    IF jsonb_array_length(p_filas) > 0 AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_filas) e WHERE e ? c_claves[i]) THEN
      RAISE EXCEPTION 'Falta la columna "%" en el archivo. No cambies los encabezados de la plantilla.', c_titulos[i];
    END IF;
  END LOOP;

  SELECT string_agg(cd.codigo, ', ' ORDER BY cd.orden) INTO v_cd_lista
    FROM clase_documento cd WHERE cd.activo AND NOT cd.es_sistema;

  -- ---------- filas ----------
  FOR r IN SELECT e FROM jsonb_array_elements(p_filas) e LOOP
    x := ARRAY[]::text[];
    FOR i IN 1 .. array_length(c_claves, 1) LOOP
      x := x || NULLIF(btrim(r ->> c_claves[i]), '');
    END LOOP;
    -- la fuente la pone la hoja: una fila con solo la fuente cuenta como vacía
    IF (SELECT bool_and(v IS NULL) FROM unnest(x[2:22]) v) THEN
      CONTINUE;
    END IF;

    n_total := n_total + 1;
    v_fila := (r ->> 'fila')::int;
    v_err := NULL; v_avisos := ARRAY[]::text[]; v_cid := NULL; v_per := NULL;
    v_clas := NULL; v_con_ctto := NULL; v_fte_fila := NULL; v_fuente := NULL; v_socio_f := NULL; v_socio := NULL;
    v_ctto := NULL; v_cp := NULL; v_nprod := NULL; v_k_in := NULL;
    v_act_id := NULL; v_act_cod := NULL; v_tg := NULL; v_tg_cod := NULL; v_tg_ord := NULL; v_tg_lab := NULL;
    v_cd := NULL; v_k_lin := NULL; v_nota := NULL; v_pago_prod := NULL; v_k_dup := NULL; v_dup_modo := NULL;
    v_moneda := NULL; v_tot_doc := NULL; v_pen_calc := NULL;

    -- USD-MECA: moneda (vacío = PEN; así siguen sirviendo las plantillas sin la columna)
    v_mon_in := NULLIF(btrim(r ->> 'moneda'), '');
    -- USD-MECA v3: IGV en dólares en su propia columna opcional "IGV (USD)" (clave igv_usd)
    v_igvu_in := NULLIF(btrim(r ->> 'igv_usd'), '');
    v_igv_usd := round(fn_imp_num(v_igvu_in), 2);
    v_moneda := CASE
      WHEN v_mon_in IS NULL THEN 'PEN'
      WHEN fn_imp_norm(v_mon_in) IN ('pen','s/','s/.','s','sol','soles') THEN 'PEN'
      WHEN fn_imp_norm(v_mon_in) IN ('usd','us$','$','dolar','dolares','us') THEN 'USD'
    END::moneda_comprobante;
    IF v_moneda IS NULL THEN
      v_err := format('Moneda "%s" no válida. Usa PEN o USD (vacío = PEN)', v_mon_in);
    END IF;
    v_sim := CASE WHEN v_moneda = 'USD' THEN 'USD' ELSE 'S/' END;

    -- normalizaciones
    v_tipo_n := fn_imp_norm(x[2]);
    v_clas := CASE
      WHEN v_tipo_n = 'contrato' THEN 'contrato'
      WHEN v_tipo_n IN ('acuerdo de servicios','acuerdo de servicio','acuerdo_servicios') THEN 'acuerdo_servicios'
      WHEN v_tipo_n IN ('gasto directo','gasto_directo','sin contrato','reembolso','gasto interbancario',
                        'gasto_interbancario','declaracion jurada','declaracion_jurada','dj','d/j') THEN 'gasto_directo'
    END::clasificacion_comprobante;
    v_con_ctto := v_clas IN ('contrato','acuerdo_servicios');

    IF x[9] IS NOT NULL THEN
      SELECT cd.* INTO v_cd FROM clase_documento cd
       WHERE cd.activo AND NOT cd.es_sistema
         AND (upper(regexp_replace(cd.codigo, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(x[9], '[^A-Za-z0-9]', '', 'g'))
              OR fn_imp_norm(cd.etiqueta) = fn_imp_norm(x[9])
              OR (cd.codigo = 'RHP' AND upper(regexp_replace(x[9], '[^A-Za-z0-9]', '', 'g')) IN ('RH','RXH')))
       ORDER BY cd.orden LIMIT 1;
    END IF;

    v_fecha := fn_imp_fecha(x[8]);
    v_pen   := round(fn_imp_num(x[14]), 2);
    v_igv   := round(fn_imp_num(x[15]), 2);
    v_tc    := round(fn_imp_num(x[18]), 4);
    v_usd   := round(fn_imp_num(x[19]), 2);
    v_exo := CASE WHEN x[16] IS NULL THEN false
                  WHEN fn_imp_norm(x[16]) IN ('si','s','x','yes','true','1') THEN true
                  WHEN fn_imp_norm(x[16]) IN ('no','n','false','0') THEN false END;
    v_reg := CASE WHEN x[22] IS NULL THEN false
                  WHEN fn_imp_norm(x[22]) IN ('si','s','x','yes','true','1') THEN true
                  WHEN fn_imp_norm(x[22]) IN ('no','n','false','0') THEN false END;

    -- #1 obligatorios
    FOR i IN 1 .. array_length(c_claves, 1) LOOP
      EXIT WHEN v_err IS NOT NULL;
      IF x[i] IS NULL AND (
           c_claves[i] IN ('fuente','tipo_registro','fecha','clase_doc','concepto','tc','usd')
        OR (c_claves[i] = 'pen' AND v_moneda = 'PEN')
        OR (c_claves[i] = 'num_doc' AND v_cd.exige_serie IS TRUE)
        OR (c_claves[i] = 'ruc'     AND v_cd.exige_ruc   IS TRUE)
        OR (c_claves[i] IN ('num_contrato','num_producto','url_entregable') AND v_con_ctto IS TRUE)
        OR (c_claves[i] IN ('actividad','tipo_recurso') AND v_con_ctto IS FALSE)
        OR (c_claves[i] = 'motivo_exoneracion' AND v_exo IS TRUE)
      ) THEN
        v_err := format('Falta el dato "%s"', c_titulos[i]);
      END IF;
    END LOOP;

    -- #2 formatos
    IF v_err IS NULL AND v_tipo_n IS NOT NULL AND v_clas IS NULL THEN
      v_err := format('Tipo de registro "%s" no válido. Usa Contrato, Acuerdo de servicios o Gasto directo', x[2]);
    ELSIF v_err IS NULL AND v_cd.codigo IS NULL THEN
      v_err := format('Tipo de comprobante "%s" no válido. Usa: %s', x[9], v_cd_lista);
    ELSIF v_err IS NULL AND v_fecha IS NULL THEN
      v_err := format('Fecha "%s" no es una fecha válida (usa dd/mm/aaaa)', x[8]);
    ELSIF v_err IS NULL AND v_fecha > v_hoy THEN
      v_err := format('La fecha %s es posterior a hoy. Solo se registra lo que ya se recibió o se prestó', to_char(v_fecha, 'DD/MM/YYYY'));
    ELSIF v_err IS NULL AND ((v_moneda = 'PEN' AND (v_pen IS NULL OR v_pen <= 0))
                          OR (v_moneda = 'USD' AND x[14] IS NOT NULL AND (v_pen IS NULL OR v_pen <= 0))) THEN
      v_err := format('"PEN (total)" debe ser un número mayor que 0 ("%s")', x[14]);
    ELSIF v_err IS NULL AND (v_tc IS NULL OR v_tc <= 0) THEN
      v_err := format('"T.C" debe ser un número mayor que 0 ("%s")', x[18]);
    ELSIF v_err IS NULL AND (v_usd IS NULL OR v_usd <= 0) THEN
      v_err := format('"DÓLARES (USD)" debe ser un número mayor que 0 ("%s")', x[19]);
    ELSIF v_err IS NULL AND x[15] IS NOT NULL AND v_igv IS NULL THEN
      v_err := format('"IGV" no es un número válido ("%s")', x[15]);
    ELSIF v_err IS NULL AND v_exo IS NULL THEN
      v_err := format('Exonerado "%s" no válido. Usa SI o NO', x[16]);
    ELSIF v_err IS NULL AND v_reg IS NULL THEN
      v_err := format('Regularización "%s" no válida. Usa SI o NO', x[22]);
    END IF;

    -- USD-MECA v3: cada moneda usa sus columnas de IGV
    IF v_err IS NULL THEN
      IF v_moneda = 'PEN' AND v_igvu_in IS NOT NULL THEN
        v_err := 'Comprobante en soles: deja vacío "IGV (USD)"; el IGV va en "IGV (S/)"';
      ELSIF v_moneda = 'USD' AND x[14] IS NOT NULL THEN
        v_err := 'Comprobante en dólares: deja vacío "PEN (total)"; la plataforma lo calcula con el T.C';
      ELSIF v_moneda = 'USD' AND x[15] IS NOT NULL THEN
        v_err := 'Comprobante en dólares: deja vacío "IGV (S/)"; el IGV va en "IGV (USD)"';
      ELSIF v_moneda = 'USD' AND v_igvu_in IS NOT NULL AND v_igv_usd IS NULL THEN
        v_err := format('"IGV (USD)" no es un número válido ("%s")', v_igvu_in);
      ELSIF v_moneda = 'USD' THEN
        v_igv := v_igv_usd;
      END IF;
    END IF;

    -- #3 IGV según exoneración y clase (igual que el formulario Mec A)
    IF v_err IS NULL THEN
      IF v_exo OR NOT v_cd.admite_igv THEN
        IF coalesce(v_igv, 0) <> 0 THEN
          v_err := CASE WHEN v_exo THEN 'Exonerado con IGV distinto de 0: pon el IGV en 0'
                        ELSE format('%s (%s) no lleva IGV: pon IGV 0', v_cd.etiqueta, v_cd.codigo) END;
        END IF;
        v_igv := 0;
      ELSIF v_igv IS NULL THEN
        v_err := CASE WHEN v_moneda = 'USD'
                      THEN 'Falta el dato "IGV (USD)" (pon 0 si el comprobante no tiene IGV)'
                      ELSE 'Falta el dato "IGV (S/)" (pon 0 si el comprobante no tiene IGV)' END;
      ELSE
        v_tot_doc := CASE WHEN v_moneda = 'USD' THEN v_usd ELSE v_pen END;
        IF v_igv < 0 OR v_igv >= v_tot_doc THEN
          v_err := format('IGV (%s %s) debe ser 0 o mayor y menor que el total del comprobante (%s %s)',
                          v_sim, v_igv, v_sim, v_tot_doc);
        END IF;
      END IF;
    END IF;

    -- USD-MECA: comprobante en dólares. DÓLARES e IGV vienen en USD (como la factura);
    -- los soles se calculan con el T.C para que valor_venta_soles cuadre.
    IF v_err IS NULL AND v_moneda = 'USD' THEN
      v_pen_calc := round(v_usd * v_tc, 2);
      v_pen := v_pen_calc;
      v_igv := round(coalesce(v_igv, 0) * v_tc, 2);
    END IF;

    -- #4 aviso de coherencia USD (D3: no corrige, no decide el IGV)
    IF v_err IS NULL AND v_moneda = 'PEN' THEN
      v_calc := round(v_pen / v_tc, 2);
      IF abs(v_usd - v_calc) > greatest(0.01, v_calc * 0.01) THEN
        v_avisos := v_avisos || format('DÓLARES (%s) no coincide con PEN ÷ T.C (%s); revisa el monto', v_usd, v_calc);
      END IF;
    END IF;

    -- #5 duplicado en la plataforma (misma entidad; mismo criterio de modos que B)
    v_ruc_k := upper(regexp_replace(coalesce(x[11], ''), '\s', '', 'g'));
    v_doc_k := upper(regexp_replace(coalesce(x[10], ''), '\s', '', 'g'));
    IF v_err IS NULL THEN
      v_dup_modo := CASE
        WHEN v_cd.exige_serie AND NOT v_cd.exige_ruc THEN 'persona'
        WHEN v_cd.exige_serie THEN 'serie'
        WHEN v_doc_k !~ '^(S/?N|S\.N\.?|SINNUMERO|SINNRO|-+|0+)?$' THEN 'numero'
        ELSE 'contenido' END;
      v_k_dup := CASE v_dup_modo
        WHEN 'persona' THEN v_cd.codigo || '|' || v_doc_k || '|' || coalesce(fn_imp_norm(x[12]), '') || '|' || coalesce(v_fecha::text, '')
        WHEN 'serie'  THEN v_ruc_k || '|' || v_doc_k
        WHEN 'numero' THEN v_cd.codigo || '|' || v_ruc_k || '|' || v_doc_k
        ELSE v_cd.codigo || '|' || v_fecha::text || '|' || coalesce(fn_imp_norm(x[12]), '')
             || '|' || coalesce(fn_imp_norm(x[13]), '') || '|' || v_pen::text END;
      v_dup_at := NULL;
      SELECT c.created_at, c.proveedor, c.importe_soles INTO v_dup_at, v_dup_prov, v_dup_tot
        FROM comprobantes c
        LEFT JOIN contrato_producto cp ON cp.id = c.contrato_producto_id
        LEFT JOIN actividades a ON a.id = coalesce(c.actividad_id, cp.actividad_id)
        LEFT JOIN productos p   ON p.id = a.producto_id
        LEFT JOIN resultados rr ON rr.id = p.resultado_id
       WHERE rr.entidad_id = p_entidad_id
         AND NOT c.is_demo
         AND CASE v_dup_modo
               WHEN 'persona' THEN upper(btrim(c.clase_doc)) = v_cd.codigo
                             AND upper(regexp_replace(coalesce(c.num_doc, ''), '\s', '', 'g')) = v_doc_k
                             AND c.fecha = v_fecha
                             AND fn_imp_norm(c.proveedor) IS NOT DISTINCT FROM fn_imp_norm(x[12])
               WHEN 'serie' THEN upper(regexp_replace(coalesce(c.num_doc, ''), '\s', '', 'g')) = v_doc_k
                             AND upper(regexp_replace(coalesce(c.ruc, ''), '\s', '', 'g')) = v_ruc_k
               WHEN 'numero' THEN upper(btrim(c.clase_doc)) = v_cd.codigo
                             AND upper(regexp_replace(coalesce(c.num_doc, ''), '\s', '', 'g')) = v_doc_k
                             AND upper(regexp_replace(coalesce(c.ruc, ''), '\s', '', 'g')) = v_ruc_k
               ELSE upper(btrim(c.clase_doc)) = v_cd.codigo AND c.fecha = v_fecha
                    AND fn_imp_norm(c.proveedor) IS NOT DISTINCT FROM fn_imp_norm(x[12])
                    AND fn_imp_norm(c.concepto)  IS NOT DISTINCT FROM fn_imp_norm(x[13])
                    AND abs(c.importe_soles - v_pen) <= 0.01
             END
       ORDER BY c.created_at LIMIT 1;
      IF v_dup_at IS NOT NULL THEN
        v_err := format('Ya registrado el %s (comprobante de %s, S/ %s)',
                        to_char(v_dup_at AT TIME ZONE 'America/Lima', 'DD/MM/YYYY'),
                        coalesce(v_dup_prov, 'sin proveedor'), round(coalesce(v_dup_tot, 0), 2));
      END IF;
    END IF;

    -- #6 fuente de la hoja
    IF v_err IS NULL THEN
      IF upper(x[1]) IN ('SECO','CM') THEN
        v_fte_fila := upper(x[1])::fuente_tipo;
      ELSE
        v_err := format('Fuente "%s" no válida. Usa SECO o CM (la CNM se registra en su formulario)', x[1]);
      END IF;
    END IF;

    -- #7 socio escrito (CM)
    IF v_err IS NULL AND v_fte_fila = 'CM' AND x[7] IS NOT NULL THEN
      SELECT s.socio INTO v_socio_f FROM v_socios_entidad s
       WHERE s.entidad_id = p_entidad_id AND s.fuente = 'CM' AND fn_imp_norm(s.socio) = fn_imp_norm(x[7])
       LIMIT 1;
      IF v_socio_f IS NULL THEN
        v_err := format('Socio "%s" no figura en la planificación de contrapartida monetaria', x[7]);
      END IF;
    END IF;

    IF v_err IS NULL AND v_con_ctto THEN
      -- ================= CON CONTRATO =================
      -- #8 contrato (D5): texto normalizado igual, o número + año
      v_k_in := (SELECT ltrim(m[1], '0') || '-' || m[2]
                   FROM regexp_match(translate(x[3], '‐‑‒–—', '-----'), '(\d+)\s*-\s*(\d{4})') m);
      SELECT k.* INTO v_ctto FROM contrato k
       WHERE k.entidad_id = p_entidad_id AND k.mecanismo = 'A'
         AND ( upper(regexp_replace(translate(k.num_contrato, '‐‑‒–—°º', '-----  '), '\s|^N\s*', '', 'g'))
                 = upper(regexp_replace(translate(x[3], '‐‑‒–—°º', '-----  '), '\s|^N\s*', '', 'g'))
            OR (v_k_in IS NOT NULL AND v_k_in = (SELECT ltrim(m[1], '0') || '-' || m[2]
                   FROM regexp_match(translate(k.num_contrato, '‐‑‒–—', '-----'), '(\d+)\s*-\s*(\d{4})') m))
            OR (x[3] ~ '^\d+$' AND btrim(k.num_contrato) ~ '^\d+$' AND ltrim(btrim(k.num_contrato), '0') = ltrim(x[3], '0')) )
       ORDER BY (k.estado = 'vigente') DESC, k.created_at DESC
       LIMIT 1;
      IF v_ctto.id IS NULL THEN
        v_err := format('Contrato %s no registrado en la plataforma. Regístralo en Contratos antes de importar', x[3]);
      ELSIF v_ctto.estado IS DISTINCT FROM 'vigente' THEN
        v_err := format('Contrato %s no está vigente', x[3]);
      END IF;

      -- #9 producto
      IF v_err IS NULL THEN
        IF x[4] ~ '^\d+(\.0+)?$' THEN
          v_nprod := split_part(x[4], '.', 1)::int;
          SELECT cp.* INTO v_cp FROM contrato_producto cp WHERE cp.contrato_id = v_ctto.id AND cp.num_producto = v_nprod;
        END IF;
        IF v_cp.id IS NULL THEN
          v_err := format('Producto %s no existe en el contrato %s', x[4], x[3]);
        ELSIF v_cp.ejecutado_pre_corte THEN
          v_err := format('Producto %s del contrato %s está marcado como pagado antes del corte; no admite comprobante', x[4], x[3]);
        ELSIF v_cp.fuente = 'CNM' THEN
          v_err := format('Producto %s del contrato %s es de contrapartida no monetaria: se registra en su formulario', x[4], x[3]);
        ELSIF EXISTS (SELECT 1 FROM comprobantes cc WHERE cc.contrato_producto_id = v_cp.id AND cc.cierra_producto) THEN
          v_err := format('El producto %s del contrato %s ya está cerrado: otro comprobante está marcado como el último de ese producto', x[4], x[3]);
        END IF;
      END IF;

      -- #10 herencia del producto
      IF v_err IS NULL THEN
        v_fuente := v_cp.fuente;
        v_act_id := v_cp.actividad_id;
        SELECT a.codigo INTO v_act_cod FROM actividades a WHERE a.id = v_cp.actividad_id;
        SELECT c.codigo, c.orden, c.etiqueta INTO v_tg_cod, v_tg_ord, v_tg_lab
          FROM tipo_gasto_catalogo c WHERE c.id = v_cp.tipo_gasto_cat_id;
        IF v_tg_cod IS NULL THEN
          v_err := format('El producto %s del contrato %s no tiene tipo de recurso. Corrígelo en Contratos antes de importar', x[4], x[3]);
        ELSE
          v_tg := v_tg_cod::tipo_gasto_categoria;
        END IF;
      END IF;
      IF v_err IS NULL AND v_fuente = 'CM' THEN
        v_socio := coalesce(NULLIF(btrim(v_cp.nombre_socio), ''), v_socio_f);
        IF v_socio IS NULL THEN
          v_err := format('El producto %s del contrato %s es de contrapartida y no tiene socio: escribe el Socio', x[4], x[3]);
        ELSIF v_socio_f IS NOT NULL AND fn_imp_norm(v_socio_f) IS DISTINCT FROM fn_imp_norm(v_socio) THEN
          v_avisos := v_avisos || format('El socio se tomó del producto %s (%s)', x[4], v_socio);
        END IF;
      END IF;
      IF v_err IS NULL AND v_fte_fila IS DISTINCT FROM v_fuente THEN
        v_avisos := v_avisos || format('La fuente del contrato %s es %s; se usó esa', x[3], v_fuente);
      END IF;
      IF v_err IS NULL AND (x[5] IS NOT NULL OR x[6] IS NOT NULL) THEN
        v_act_in := upper(regexp_replace(coalesce(x[5], ''), '\s', '', 'g'));
        IF v_act_in ~ '^A?\d+(\.\d+)+$' THEN v_act_in := 'A' || regexp_replace(v_act_in, '[^0-9]', '', 'g'); END IF;
        v_tgf_cod := NULL;
        SELECT c.codigo INTO v_tgf_cod FROM tipo_gasto_catalogo c
         WHERE c.mecanismo = 'A' AND c.activo
           AND ((fn_imp_norm(x[6]) ~ '^\d+(\.0+)?$' AND c.orden = split_part(fn_imp_norm(x[6]), '.', 1)::int)
                OR fn_imp_norm(c.codigo) = replace(fn_imp_norm(x[6]), ' ', '_')
                OR fn_imp_norm(c.etiqueta) = fn_imp_norm(x[6]))
         LIMIT 1;
        IF (x[5] IS NOT NULL AND v_act_in IS DISTINCT FROM upper(v_act_cod))
           OR (x[6] IS NOT NULL AND v_tgf_cod IS DISTINCT FROM v_tg_cod) THEN
          v_avisos := v_avisos || format('Actividad y tipo de recurso se tomaron del producto %s (%s, %s %s)', x[4], v_act_cod, v_tg_ord, v_tg_lab);
        END IF;
      END IF;

      -- #11 saldo del producto (se descuenta lo consumido en el archivo)
      IF v_err IS NULL THEN
        SELECT es.saldo_moneda, es.moneda INTO v_es_saldo, v_es_mon
          FROM v_entregable_saldo es WHERE es.contrato_producto_id = v_cp.id;
        v_disp := coalesce(v_es_saldo, 0) - coalesce((v_c_prod ->> v_cp.id::text)::numeric, 0);
        v_pago_prod := CASE WHEN v_es_mon = 'USD' THEN v_usd ELSE v_pen END;
        IF v_disp <= 0.005 THEN
          v_err := format('Producto %s del contrato %s ya está pagado', x[4], x[3]);
        ELSIF v_pago_prod > v_disp + 0.005 THEN
          v_err := format('El pago (%s %s) supera el saldo pendiente del producto %s (%s %s)',
                          CASE WHEN v_es_mon = 'USD' THEN 'USD' ELSE 'S/' END, v_pago_prod, x[4],
                          CASE WHEN v_es_mon = 'USD' THEN 'USD' ELSE 'S/' END, round(v_disp, 2));
        END IF;
      END IF;

    ELSIF v_err IS NULL THEN
      -- ================= GASTO DIRECTO =================
      v_fuente := v_fte_fila;
      IF v_fuente = 'CM' THEN
        IF v_socio_f IS NULL THEN
          v_err := 'Contrapartida monetaria requiere Socio';
        END IF;
        v_socio := v_socio_f;
      END IF;

      -- #12 actividad (prefiere la real; la demo solo si no hay otra)
      IF v_err IS NULL THEN
        v_act_in := upper(regexp_replace(x[5], '\s', '', 'g'));
        IF v_act_in ~ '^A?\d+(\.\d+)+$' THEN v_act_in := 'A' || regexp_replace(v_act_in, '[^0-9]', '', 'g'); END IF;
        SELECT a.id, a.codigo INTO v_act_id, v_act_cod
          FROM actividades a JOIN productos p ON p.id = a.producto_id JOIN resultados rr ON rr.id = p.resultado_id
         WHERE rr.entidad_id = p_entidad_id AND upper(btrim(a.codigo)) = v_act_in
         ORDER BY coalesce(a.is_demo, false)
         LIMIT 1;
        IF v_act_id IS NULL THEN
          v_err := format('Actividad "%s" no existe en la planificación', x[5]);
        END IF;
      END IF;

      -- #13 tipo de recurso (número = orden del catálogo A, o código, o etiqueta)
      IF v_err IS NULL THEN
        SELECT c.codigo, c.orden, c.etiqueta INTO v_tg_cod, v_tg_ord, v_tg_lab
          FROM tipo_gasto_catalogo c
         WHERE c.mecanismo = 'A' AND c.activo
           AND ((fn_imp_norm(x[6]) ~ '^\d+(\.0+)?$' AND c.orden = split_part(fn_imp_norm(x[6]), '.', 1)::int)
                OR fn_imp_norm(c.codigo) = replace(fn_imp_norm(x[6]), ' ', '_')
                OR fn_imp_norm(c.etiqueta) = fn_imp_norm(x[6]))
         LIMIT 1;
        IF v_tg_cod IS NULL THEN
          v_err := format('Tipo de recurso "%s" no válido. Usa un número del 1 al 4 (ver Instrucciones)', x[6]);
        ELSE
          v_tg := v_tg_cod::tipo_gasto_categoria;
        END IF;
      END IF;

      -- #14 línea (D4): inexistente o sin presupuesto = rechazo; sobregiro = aviso
      IF v_err IS NULL THEN
        SELECT count(*),
               sum(coalesce(ls.ppto_vigente_usd, 0)),
               sum(ls.saldo_usd),
               sum(coalesce(ls.avance_acumulado_usd, 0))
          INTO v_n, v_vig, v_saldo, v_avance
          FROM v_linea_saldo ls
         WHERE ls.entidad_id = p_entidad_id AND ls.actividad_id = v_act_id
           AND ls.fuente = v_fuente AND ls.tipo_gasto_cat = v_tg
           AND (v_fuente <> 'CM' OR ls.nombre_socio = v_socio);
        IF v_n = 0 THEN
          v_err := format('No existe la línea %s / %s %s (%s) en esta actividad. Reasigna hacia esa línea antes de importar',
                          v_act_cod, v_tg_ord, v_tg_lab, v_fuente || coalesce(' · ' || v_socio, ''));
        ELSIF coalesce(v_vig, 0) = 0 AND coalesce(v_avance, 0) = 0 THEN   -- igual que el formulario: vigente 0 y avance 0
          v_err := format('La línea %s / %s %s (%s) no tiene presupuesto. Reasigna hacia esa línea antes de importar',
                          v_act_cod, v_tg_ord, v_tg_lab, v_fuente || coalesce(' · ' || v_socio, ''));
        ELSE
          v_k_lin := v_act_id::text || '|' || v_fuente || '|' || v_tg || '|' || coalesce(v_socio, '');
          v_disp := coalesce(v_saldo, 0) - coalesce((v_c_lin ->> v_k_lin)::numeric, 0);
          IF v_usd > v_disp + 0.005 THEN
            v_avisos := v_avisos || format('Sobregira la línea %s / %s %s: gasto USD %s, saldo USD %s. Se registra; la entidad debe reasignar para cubrirlo',
                                           v_act_cod, v_tg_ord, v_tg_lab, v_usd, round(v_disp, 2));
          END IF;
        END IF;
      END IF;
    END IF;

    -- #15 repetido dentro del archivo
    IF v_err IS NULL AND v_k_dup IS NOT NULL AND v_vistos ? v_k_dup THEN
      v_err := format('Repetido en el archivo con la fila %s', v_vistos ->> v_k_dup);
    END IF;

    -- #16 trimestre de la fecha y nota (D6)
    IF v_err IS NULL THEN
      v_tri_f := to_char(v_fecha, 'YYYY') || '-Q' || extract(quarter FROM v_fecha)::int;
      v_cerrado := v_fecha < c_corte OR EXISTS (
        SELECT 1 FROM reporte_cabecera rc
         WHERE rc.entidad_id = p_entidad_id AND rc.tipo_reporte::text = 'trimestral_financiero'
           AND rc.periodo::text = v_tri_f AND rc.estado::text IN ('enviado','en_revision','aprobado'));
      IF v_cerrado THEN
        v_nota := format('Regularización: gasto del %s registrado en %s (importación Excel)', v_tri_f, p_periodo);
        v_avisos := v_avisos || format('Es del %s (cerrado): se registra en %s como regularización', v_tri_f, p_periodo);
      ELSIF v_reg THEN
        v_avisos := v_avisos || format('El %s está abierto: va a ese trimestre sin nota de regularización', v_tri_f);
      END IF;
    END IF;

    -- ---------- estado y escritura (ensayo con deshacer en prueba en seco) ----------
    IF v_err IS NOT NULL THEN
      v_estado := 'error'; v_motivo := v_err;
    ELSE
      v_estado := CASE WHEN array_length(v_avisos, 1) > 0 THEN 'aviso' ELSE 'ok' END;
      v_motivo := array_to_string(v_avisos, ' · ');
      BEGIN
        INSERT INTO comprobantes (
          actividad_id, fuente, periodo, socio, fecha, clase_doc, num_doc, ruc, proveedor, concepto,
          importe_soles, igv_soles, tipo_cambio, importe_usd, url_documento, is_demo,
          tipo_gasto, exonerado_igv, motivo_exoneracion, moneda, contrato_producto_id, clasificacion,
          nota_regularizacion
        ) VALUES (
          v_act_id, v_fuente, p_periodo, CASE WHEN v_fuente = 'CM' THEN v_socio END,
          v_fecha, v_cd.codigo,
          CASE WHEN v_cd.mostrar_serie OR v_cd.exige_serie THEN x[10] END,
          CASE WHEN v_cd.mostrar_ruc   OR v_cd.exige_ruc   THEN x[11] END,
          x[12], x[13],
          v_pen, v_igv, v_tc, v_usd, x[20], false,
          v_tg, v_exo, CASE WHEN v_exo THEN x[17] END, v_moneda,
          CASE WHEN v_con_ctto THEN v_cp.id END, v_clas, v_nota
        )
        RETURNING id, periodo INTO v_cid, v_per;

        IF v_con_ctto THEN
          UPDATE contrato_producto SET url_entregable = x[21]
           WHERE id = v_cp.id AND url_entregable IS DISTINCT FROM x[21];
        END IF;

        IF p_dry_run THEN
          RAISE EXCEPTION USING ERRCODE = 'ZIMP1', MESSAGE = 'ensayo';
        END IF;
        n_carg := n_carg + 1;
      EXCEPTION
        WHEN SQLSTATE 'ZIMP1' THEN
          v_cid := NULL;              -- ensayo deshecho; v_per conserva el trimestre que pondría la BD
        WHEN others THEN
          v_cid := NULL; v_per := NULL;
          v_estado := 'error'; v_motivo := SQLERRM;
      END;

      IF v_estado <> 'error' THEN
        IF v_k_dup IS NOT NULL THEN
          v_vistos := v_vistos || jsonb_build_object(v_k_dup, v_fila);
        END IF;
        IF v_con_ctto THEN
          v_c_prod := v_c_prod || jsonb_build_object(v_cp.id::text,
                        coalesce((v_c_prod ->> v_cp.id::text)::numeric, 0) + coalesce(v_pago_prod, 0));
        ELSIF v_k_lin IS NOT NULL THEN
          v_c_lin := v_c_lin || jsonb_build_object(v_k_lin,
                       coalesce((v_c_lin ->> v_k_lin)::numeric, 0) + v_usd);
        END IF;
      END IF;
    END IF;

    IF v_estado = 'ok' THEN n_ok := n_ok + 1;
    ELSIF v_estado = 'aviso' THEN n_av := n_av + 1;
    ELSE n_err := n_err + 1;
    END IF;

    v_out := v_out || jsonb_build_object('fila', v_fila, 'estado', v_estado, 'motivo', NULLIF(v_motivo, ''),
                                         'comprobante_id', v_cid, 'periodo', v_per);
  END LOOP;

  RETURN jsonb_build_object(
    'dry_run', p_dry_run,
    'resumen', jsonb_build_object('total', n_total, 'validas', n_ok, 'con_aviso', n_av,
                                  'rechazadas', n_err, 'cargadas', n_carg),
    'filas', (SELECT coalesce(jsonb_agg(f ORDER BY (f ->> 'fila')::int), '[]'::jsonb)
                FROM jsonb_array_elements(v_out) f));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_importar_valorizaciones_cnm(p_entidad_id uuid, p_periodo text, p_filas jsonb, p_dry_run boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c_corte    CONSTANT date := DATE '2026-07-01';
  c_claves   text[] := ARRAY['socio','actividad','tipo','fecha_inicio','fecha_fin',
               'nombre_persona','cargo','descripcion','unidad_medida','cantidad','costo_unitario_soles',
               'tipo_cambio','nota_regularizacion','url_documento'];
  c_titulos  text[] := ARRAY['Socio','Actividad','Tipo','Fecha de inicio','Fecha de fin',
               'Nombre de la persona','Cargo','Descripción','Unidad de medida','Cantidad',
               'Costo unitario S/','Tipo de cambio','Nota de regularización','Enlace al sustento'];
  c_unidades CONSTANT text[] := ARRAY['Jornal','Día','Hora','Mes','Global'];

  v_mec      mecanismo_tipo;
  v_uid      uuid := auth.uid();
  v_tipo_lab text;
  r          jsonb;
  i          int;
  x          text[];
  v_fila     int;

  v_err      text;
  v_avisos   text[];
  v_socio    text;
  v_act_in   text;
  v_act_id   uuid;
  v_act_cod  text;
  v_tg_cod   text;
  v_tg_ord   int;
  v_tg_lab   text;
  v_tg_in    text;
  v_f_ini    date;
  v_f_fin    date;
  v_f_ref    date;
  v_per_f    text;
  v_cerrado  boolean;
  v_nota     text;
  v_unidad   text;
  v_cant     numeric;
  v_cu       numeric;
  v_usd      numeric;
  v_tc       numeric;
  v_soles    numeric;
  v_n        int;
  v_vig      numeric;
  v_saldo    numeric;
  v_disp     numeric;
  v_k_lin    text;
  v_k_dup    text;
  v_vid      uuid;
  v_per_real text;
  v_estado   text;
  v_motivo   text;

  v_vistos   jsonb := '{}'::jsonb;
  v_c_lin    jsonb := '{}'::jsonb;
  v_out      jsonb := '[]'::jsonb;
  n_total    int := 0;
  n_ok       int := 0;
  n_av       int := 0;
  n_err      int := 0;
  n_carg     int := 0;
BEGIN
  -- ---------- guardas de llamada (iguales a los importadores de comprobantes) ----------
  IF v_uid IS NOT NULL THEN
    IF get_user_entidad_id() IS DISTINCT FROM p_entidad_id THEN
      RAISE EXCEPTION 'No puedes importar valorizaciones para una entidad distinta a la tuya.';
    END IF;
  ELSIF session_user IN ('authenticator','anon','authenticated') THEN
    RAISE EXCEPTION 'Sesión no autenticada.';
  END IF;

  SELECT e.mecanismo INTO v_mec FROM entidades e WHERE e.id = p_entidad_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entidad no encontrada.';
  END IF;
  v_tipo_lab := CASE WHEN v_mec = 'A' THEN 'Tipo de recurso' ELSE 'Tipo de gasto' END;
  c_titulos[3] := v_tipo_lab;
  -- [P135] Mec A: CNM directo en USD, sin tipo de cambio (Helvetas, 12-nov-2026).
  --   La posición 12 apunta a 'cantidad' (ya exigida) para no pedir "Tipo de cambio"; x[12] no se usa en A.
  IF v_mec = 'A' THEN
    c_claves[11] := 'costo_unitario_usd'; c_titulos[11] := 'Costo unitario USD';
    c_claves[12] := 'cantidad';           c_titulos[12] := 'Cantidad';
  END IF;

  IF p_periodo IS NULL OR p_periodo !~ '^\d{4}-Q[1-4]$' THEN
    RAISE EXCEPTION 'Periodo "%" no válido (formato AAAA-QN).', p_periodo;
  END IF;
  IF p_filas IS NULL OR jsonb_typeof(p_filas) <> 'array' THEN
    RAISE EXCEPTION 'El archivo no trae filas.';
  END IF;
  IF jsonb_array_length(p_filas) > 2000 THEN
    RAISE EXCEPTION 'El archivo tiene más de 2000 filas; divídelo en partes.';
  END IF;

  FOR i IN 1 .. array_length(c_claves, 1) LOOP
    IF jsonb_array_length(p_filas) > 0 AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(p_filas) e WHERE e ? c_claves[i]) THEN
      RAISE EXCEPTION 'Falta la columna "%" en el archivo. No cambies los encabezados de la plantilla.', c_titulos[i];
    END IF;
  END LOOP;

  -- ---------- filas ----------
  FOR r IN SELECT e FROM jsonb_array_elements(p_filas) e LOOP
    x := ARRAY[]::text[];
    FOR i IN 1 .. array_length(c_claves, 1) LOOP
      x := x || NULLIF(btrim(r ->> c_claves[i]), '');
    END LOOP;
    IF (SELECT bool_and(v IS NULL) FROM unnest(x) v) THEN
      CONTINUE;
    END IF;

    n_total  := n_total + 1;
    v_fila   := (r ->> 'fila')::int;
    v_err    := NULL;
    v_avisos := ARRAY[]::text[];
    v_socio := NULL; v_act_id := NULL; v_act_cod := NULL; v_tg_cod := NULL; v_tg_ord := NULL;
    v_tg_lab := NULL; v_f_ini := NULL; v_f_fin := NULL; v_f_ref := NULL; v_per_f := NULL;
    v_cerrado := false; v_nota := NULL; v_unidad := NULL; v_cant := NULL; v_cu := NULL; v_usd := NULL; v_tc := NULL; v_soles := NULL;
    v_k_lin := NULL; v_k_dup := NULL; v_vid := NULL; v_per_real := NULL;

    -- 1 socio (planificado en CNM de esta entidad)
    IF x[1] IS NULL THEN
      v_err := 'Falta el Socio';
    ELSE
      SELECT s.socio INTO v_socio FROM v_socios_entidad s
       WHERE s.entidad_id = p_entidad_id AND s.fuente = 'CNM'
         AND fn_imp_norm(s.socio) = fn_imp_norm(x[1])
       LIMIT 1;
      IF v_socio IS NULL THEN
        v_err := format('Socio "%s" no figura en la planificación de contrapartida no monetaria', x[1]);
      END IF;
    END IF;

    -- 2 actividad (código de la entidad; acepta 1.1.1; prefiere la real, la demo solo si no hay otra)
    IF v_err IS NULL THEN
      IF x[2] IS NULL THEN
        v_err := 'Falta la Actividad';
      ELSE
        v_act_in := upper(regexp_replace(x[2], '\s', '', 'g'));
        IF v_act_in ~ '^A?\d+(\.\d+)+$' THEN
          v_act_in := 'A' || regexp_replace(v_act_in, '[^0-9]', '', 'g');
        END IF;
        SELECT a.id, a.codigo INTO v_act_id, v_act_cod
          FROM actividades a
          JOIN productos p   ON p.id = a.producto_id
          JOIN resultados rr ON rr.id = p.resultado_id
         WHERE rr.entidad_id = p_entidad_id
           AND upper(btrim(a.codigo)) = v_act_in
         ORDER BY coalesce(a.is_demo, false)
         LIMIT 1;
        IF v_act_id IS NULL THEN
          v_err := format('Actividad "%s" no existe en la planificación', x[2]);
        END IF;
      END IF;
    END IF;

    -- 3 tipo (número = orden del catálogo del mecanismo, o código, o etiqueta)
    IF v_err IS NULL THEN
      IF x[3] IS NULL THEN
        v_err := format('Falta el %s', v_tipo_lab);
      ELSE
        v_tg_in := fn_imp_norm(x[3]);
        SELECT c.codigo, c.orden, c.etiqueta INTO v_tg_cod, v_tg_ord, v_tg_lab
          FROM tipo_gasto_catalogo c
         WHERE c.mecanismo = v_mec AND c.activo
           AND ((v_tg_in ~ '^\d+(\.0+)?$' AND c.orden = split_part(v_tg_in, '.', 1)::int)
                OR fn_imp_norm(c.codigo) = replace(v_tg_in, ' ', '_')
                OR fn_imp_norm(c.etiqueta) = v_tg_in)
         LIMIT 1;
        IF v_tg_cod IS NULL THEN
          v_err := format('%s "%s" no está en el catálogo. Usa el número de la leyenda', v_tipo_lab, x[3]);
        END IF;
      END IF;
    END IF;

    -- 4 línea CNM: existe, tiene presupuesto; sobregiro = aviso (se descuenta lo consumido en el archivo)
    IF v_err IS NULL THEN
      SELECT count(*),
             sum(coalesce((to_jsonb(ls) ->> 'ppto_vigente_usd')::numeric, 0)),
             sum(ls.saldo_usd)
        INTO v_n, v_vig, v_saldo
        FROM v_linea_saldo ls
       WHERE ls.entidad_id = p_entidad_id AND ls.actividad_id = v_act_id
         AND ls.fuente = 'CNM' AND ls.tipo_gasto_cat::text = v_tg_cod
         AND ls.nombre_socio = v_socio;
      IF v_n = 0 THEN
        v_err := format('No existe la línea CNM de %s en %s / %s %s. Reasigna hacia esa línea antes de importar',
                        v_socio, v_act_cod, v_tg_ord, v_tg_lab);
      ELSIF coalesce(v_vig, 0) = 0 AND coalesce(v_vig, 0) - coalesce(v_saldo, 0) = 0 THEN
        v_err := format('La línea CNM de %s en %s / %s %s no tiene presupuesto. Reasigna antes de importar',
                        v_socio, v_act_cod, v_tg_ord, v_tg_lab);
      END IF;
      v_k_lin := v_act_id::text || '|' || v_tg_cod || '|' || v_socio;
    END IF;

    -- 5 fechas (las dos obligatorias; fin >= inicio y no futura los revisa el trigger)
    IF v_err IS NULL THEN
      v_f_ini := fn_imp_fecha(x[4]);
      v_f_fin := fn_imp_fecha(x[5]);
      IF v_f_ini IS NULL THEN
        v_err := format('Fecha de inicio "%s" no es una fecha válida (usa dd/mm/aaaa)', coalesce(x[4], 'vacía'));
      ELSIF v_f_fin IS NULL THEN
        v_err := format('Fecha de fin "%s" no es una fecha válida (usa dd/mm/aaaa). Si es un solo día, repite la fecha de inicio', coalesce(x[5], 'vacía'));
      ELSIF v_f_fin < v_f_ini THEN
        v_err := 'La fecha de fin es anterior a la fecha de inicio';
      END IF;
    END IF;

    -- 6 persona
    IF v_err IS NULL AND length(regexp_replace(coalesce(x[6], ''), '[^[:alpha:]]', '', 'g')) < 2 THEN
      v_err := 'Escribe el nombre de la persona (al menos 2 letras)';
    END IF;

    -- 7 unidad de medida (vacía = Hora)
    IF v_err IS NULL THEN
      IF x[9] IS NULL THEN
        v_unidad := 'Hora';
      ELSE
        SELECT u INTO v_unidad FROM unnest(c_unidades) u WHERE fn_imp_norm(u) = fn_imp_norm(x[9]) LIMIT 1;
        IF v_unidad IS NULL THEN
          v_err := format('Unidad de medida "%s" no válida. Usa Jornal, Día, Hora, Mes o Global', x[9]);
        END IF;
      END IF;
    END IF;

    -- 8 [BD-1 C2] cantidad, costo unitario en soles y TC > 0; importe S/ = costo × cantidad; USD = S/ ÷ TC
    --   (misma fórmula que fn_check_linea_valorizacion, para que el duplicado y el saldo calcen)
    IF v_err IS NULL THEN
      v_cant := fn_imp_num(x[10]);
      v_cu   := fn_imp_num(x[11]);
      v_tc   := CASE WHEN v_mec = 'A' THEN 1 ELSE fn_imp_num(x[12]) END;  -- [P135] A: USD directo
      IF v_cant IS NULL OR v_cant <= 0 THEN
        v_err := format('Cantidad "%s" debe ser un número mayor que 0', coalesce(x[10], 'vacía'));
      ELSIF v_cu IS NULL OR v_cu <= 0 THEN
        v_err := format(c_titulos[11] || ' "%s" debe ser un número mayor que 0', coalesce(x[11], 'vacío'));
      ELSIF v_tc IS NULL OR v_tc <= 0 THEN
        v_err := format('Tipo de cambio "%s" debe ser un número mayor que 0', coalesce(x[12], 'vacío'));
      ELSE
        v_cant  := round(v_cant, 4);
        v_cu    := round(v_cu, 4);
        v_tc    := round(v_tc, 4);
        v_soles := round(v_cu * v_cant, 2);
        v_usd   := round(v_soles / v_tc, 2);
        v_disp := coalesce(v_saldo, 0) - coalesce((v_c_lin ->> v_k_lin)::numeric, 0);
        IF v_usd > v_disp + 0.005 THEN
          v_avisos := v_avisos || format('Sobregira la línea %s / %s %s (%s): USD %s con saldo USD %s',
                                         v_act_cod, v_tg_ord, v_tg_lab, v_socio, v_usd, round(v_disp, 2));
        END IF;
      END IF;
    END IF;

    -- 9 ya registrado (BD) y repetido en el archivo
    IF v_err IS NULL THEN
      v_k_dup := v_act_id::text || '|' || v_socio || '|' || v_tg_cod || '|' || v_f_ini || '|' || v_f_fin
                 || '|' || coalesce(fn_imp_norm(x[6]), '') || '|' || v_usd::text;
      IF EXISTS (SELECT 1 FROM valorizaciones_cnm v
                  WHERE v.entidad_id = p_entidad_id AND v.actividad_id = v_act_id
                    AND v.socio = v_socio AND v.tipo_gasto = v_tg_cod
                    AND v.fecha_inicio = v_f_ini AND coalesce(v.fecha_fin, v.fecha_inicio) = v_f_fin
                    AND fn_imp_norm(v.nombre_persona) IS NOT DISTINCT FROM fn_imp_norm(x[6])
                    AND v.importe_usd = v_usd) THEN
        v_err := 'Ya registrado: existe una valorización con la misma actividad, socio, tipo, fechas, persona e importe';
      ELSIF v_vistos ? v_k_dup THEN
        v_err := format('Repetido en el archivo con la fila %s', v_vistos ->> v_k_dup);
      END IF;
    END IF;

    -- 10 trimestre de la fecha de fin y nota de regularización
    IF v_err IS NULL THEN
      v_f_ref := v_f_fin;
      v_per_f := extract(year FROM v_f_ref)::int || '-Q' || extract(quarter FROM v_f_ref)::int;
      v_cerrado := v_f_ref < c_corte OR EXISTS (
        SELECT 1 FROM reporte_cabecera rc
         WHERE rc.entidad_id = p_entidad_id AND rc.periodo = v_per_f
           AND rc.tipo_reporte::text = 'trimestral_financiero'
           AND rc.estado::text IN ('enviado','en_revision','aprobado'));
      IF v_cerrado THEN
        IF x[13] IS NULL THEN
          v_nota := format('Regularización de periodo anterior registrada en %s (importación Excel)', p_periodo);
          v_avisos := v_avisos || format('El trimestre %s está cerrado: se registra en %s con nota de regularización automática', v_per_f, p_periodo);
        ELSIF length(x[13]) < 10 THEN
          v_err := 'La nota de regularización debe tener al menos 10 caracteres';
        ELSE
          v_nota := x[13];
          v_avisos := v_avisos || format('El trimestre %s está cerrado: se registra en %s como regularización', v_per_f, p_periodo);
        END IF;
      ELSIF x[13] IS NOT NULL THEN
        v_avisos := v_avisos || format('La nota de regularización no aplica (el trimestre %s está abierto) y no se guarda', v_per_f);
      END IF;
    END IF;

    -- ---------- estado de la fila; ensayo o carga ----------
    IF v_err IS NOT NULL THEN
      v_estado := 'error';
      v_motivo := v_err;
    ELSE
      v_estado := CASE WHEN array_length(v_avisos, 1) > 0 THEN 'aviso' ELSE 'ok' END;
      v_motivo := array_to_string(v_avisos, ' · ');
      BEGIN
        INSERT INTO valorizaciones_cnm (
          entidad_id, actividad_id, periodo, fecha_inicio, fecha_fin, tipo_gasto, cargo, descripcion,
          socio, unidad_medida, cantidad, costo_unitario_soles, tipo_cambio, costo_unitario_usd, nombre_persona,
          nota_regularizacion, url_documento
        ) VALUES (
          p_entidad_id, v_act_id, p_periodo, v_f_ini, v_f_fin, v_tg_cod, x[7], x[8],
          v_socio, v_unidad, v_cant,
          CASE WHEN v_mec = 'A' THEN NULL ELSE v_cu END,
          CASE WHEN v_mec = 'A' THEN NULL ELSE v_tc END,
          CASE WHEN v_mec = 'A' THEN v_cu END,
          x[6],
          v_nota, x[14]
        )
        RETURNING id, periodo INTO v_vid, v_per_real;

        IF p_dry_run THEN
          RAISE EXCEPTION USING ERRCODE = 'ZIMP1', MESSAGE = 'ensayo';
        END IF;
        n_carg := n_carg + 1;
      EXCEPTION
        WHEN SQLSTATE 'ZIMP1' THEN
          v_vid := NULL;            -- ensayo: se deshizo, v_per_real conserva el trimestre real
        WHEN others THEN
          v_vid := NULL; v_per_real := NULL;
          v_estado := 'error';
          v_motivo := SQLERRM;
      END;

      IF v_estado <> 'error' THEN
        v_vistos := v_vistos || jsonb_build_object(v_k_dup, v_fila);
        v_c_lin  := v_c_lin || jsonb_build_object(v_k_lin,
                      coalesce((v_c_lin ->> v_k_lin)::numeric, 0) + v_usd);
        IF v_per_real IS DISTINCT FROM p_periodo AND v_per_real IS NOT NULL THEN
          v_motivo := concat_ws(' · ', NULLIF(v_motivo, ''), format('Queda en %s', v_per_real));
          v_estado := 'aviso';
        END IF;
      END IF;
    END IF;

    IF v_estado = 'ok' THEN n_ok := n_ok + 1;
    ELSIF v_estado = 'aviso' THEN n_av := n_av + 1;
    ELSE n_err := n_err + 1;
    END IF;

    v_out := v_out || jsonb_build_object(
      'fila', v_fila, 'estado', v_estado, 'motivo', NULLIF(v_motivo, ''),
      'valorizacion_id', v_vid, 'periodo', v_per_real, 'importe_usd', v_usd,
      'importe_soles', CASE WHEN v_mec = 'A' THEN NULL ELSE v_soles END,
      'tipo_cambio', CASE WHEN v_mec = 'A' THEN NULL ELSE v_tc END);
  END LOOP;

  RETURN jsonb_build_object(
    'dry_run', p_dry_run,
    'mecanismo', v_mec,
    'resumen', jsonb_build_object('total', n_total, 'validas', n_ok, 'con_aviso', n_av,
                                  'rechazadas', n_err, 'cargadas', n_carg),
    'filas', (SELECT coalesce(jsonb_agg(f ORDER BY (f ->> 'fila')::int), '[]'::jsonb)
                FROM jsonb_array_elements(v_out) f)
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_listar_usuarios_asignables()
 RETURNS TABLE(id uuid, nombre text, perfil perfil_usuario, entidad_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT u.id, u.nombre, u.perfil, u.entidad_id
  FROM public.usuarios u
  WHERE get_user_perfil() IN (
    'admin','direccion_general','responsable_mel','responsable_administracion',
    'coordinador_regional','coordinador_cadenas_valor',
    'gestor_mecanismo_a','asesora_politicas_publicas'
  )
  ORDER BY u.nombre;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_marcar_no_objecion_seco(p_id uuid, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS reasignaciones
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_cab     reasignaciones;
    v_perfil  perfil_usuario;
    v_proc    procedimiento_reasignacion;
BEGIN
    SELECT * INTO v_cab FROM reasignaciones WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La solicitud % no existe', p_id;
    END IF;

    -- lee el procedimiento VIVO (la cabecera está NULL hasta aplicar)
    SELECT procedimiento INTO v_proc
    FROM v_reasignacion_clasificada
    WHERE reasignacion_id = p_id;

    IF v_proc IS DISTINCT FROM 'no_objecion_seco' THEN
        RAISE EXCEPTION 'Esta solicitud no requiere No Objeción SECO (procedimiento: %)', v_proc;
    END IF;

    IF p_actor_id IS NOT NULL THEN
        SELECT perfil INTO v_perfil FROM usuarios WHERE id = p_actor_id;
        IF v_perfil IS DISTINCT FROM 'responsable_administracion' THEN
            RAISE EXCEPTION 'Solo responsable_administracion puede marcar la No Objeción SECO (perfil actual: %)', v_perfil;
        END IF;
    END IF;

    UPDATE reasignaciones
       SET no_objecion_seco_recibida = true
     WHERE id = p_id
     RETURNING * INTO v_cab;

    RETURN v_cab;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_marcar_producto_recibido(p_producto_id uuid, p_recibido boolean DEFAULT true, p_fecha date DEFAULT NULL::date)
 RETURNS contrato_producto
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_prod  public.contrato_producto;
  v_con   public.contrato;
  v_hoy   date := (now() AT TIME ZONE 'America/Lima')::date;
  v_fecha date := COALESCE(p_fecha, (now() AT TIME ZONE 'America/Lima')::date);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sesion no identificada';
  END IF;

  SELECT * INTO v_prod FROM contrato_producto WHERE id = p_producto_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El producto no existe';
  END IF;
  SELECT * INTO v_con FROM contrato WHERE id = v_prod.contrato_id;

  IF NOT is_admin()
     AND NOT (get_user_perfil() = 'entidad_implementadora' AND v_con.entidad_id = get_user_entidad_id()) THEN
    RAISE EXCEPTION 'Solo la entidad del contrato puede marcar la recepcion del producto';
  END IF;
  IF v_prod.ejecutado_pre_corte THEN
    RAISE EXCEPTION 'Este producto esta marcado como ejecutado antes del corte';
  END IF;
  IF v_prod.estado_producto = 'reportado' THEN
    RAISE EXCEPTION 'Este producto ya tiene comprobante registrado';
  END IF;

  IF p_recibido THEN
    IF v_fecha > v_hoy THEN
      RAISE EXCEPTION 'La fecha de recepcion no puede ser futura';
    END IF;
    IF v_prod.estado_producto IN ('planificado', 'en_ejecucion') THEN
      RETURN fn_mover_etapa_producto(p_producto_id, 'en_revision_entidad', NULL, NULL, v_fecha);
    END IF;
    UPDATE contrato_producto SET fecha_recepcion = v_fecha
     WHERE id = p_producto_id
    RETURNING * INTO v_prod;
    RETURN v_prod;
  END IF;

  IF v_prod.estado_producto <> 'en_revision_entidad' THEN
    RAISE EXCEPTION 'Solo se desmarca un producto en revision por la entidad; si ya se envio a no objecion o esta conforme, primero hay que devolverlo';
  END IF;
  RETURN fn_mover_etapa_producto(p_producto_id, 'en_ejecucion', NULL, NULL, NULL);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_maximo_remesa(p_desembolso_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'desembolso_id',  sr.desembolso_id,
    'num_remesa',     sr.num_remesa,
    'tc_remesa',      sr.tc_remesa,
    'saldo_usd',      round(sr.saldo_usd, 2),
    'max_neto_soles', round(greatest(sr.saldo_usd, 0::numeric) * sr.tc_remesa, 2)
  )
  FROM v_saldo_remesa sr
  WHERE sr.desembolso_id = p_desembolso_id;
$function$
;

CREATE OR REPLACE FUNCTION public.fn_mover_etapa_producto(p_producto_id uuid, p_destino text, p_comentario text DEFAULT NULL::text, p_url_entregable text DEFAULT NULL::text, p_fecha_recepcion date DEFAULT NULL::date)
 RETURNS contrato_producto
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_prod     public.contrato_producto;
  v_con      public.contrato;
  v_uid      uuid := auth.uid();
  v_perfil   public.perfil_usuario := get_user_perfil();
  v_admin    boolean := is_admin();
  v_nombre   text;
  v_origen   text;
  v_total    numeric;
  v_requiere boolean;
  v_es_duena boolean;
  v_es_core  boolean;
  v_ok       boolean := false;
  v_hoy      date := (now() AT TIME ZONE 'America/Lima')::date;
  v_coment   text := NULLIF(btrim(COALESCE(p_comentario, '')), '');
  v_url      text := NULLIF(btrim(COALESCE(p_url_entregable, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesion no identificada';
  END IF;
  IF p_destino NOT IN ('planificado', 'en_ejecucion', 'en_revision_entidad',
                       'espera_no_objecion', 'conforme', 'reportado') THEN
    RAISE EXCEPTION 'Etapa de destino no valida (%)', p_destino;
  END IF;
  IF p_destino = 'reportado' THEN
    RAISE EXCEPTION 'La etapa Reportado la asigna el sistema al registrar el comprobante';
  END IF;

  SELECT * INTO v_prod FROM contrato_producto WHERE id = p_producto_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El producto % no existe', p_producto_id;
  END IF;
  SELECT * INTO v_con FROM contrato WHERE id = v_prod.contrato_id;

  IF NOT v_admin AND NOT puede_ver_entidad(v_con.entidad_id) THEN
    RAISE EXCEPTION 'No tiene alcance sobre los contratos de esta entidad';
  END IF;
  IF v_prod.ejecutado_pre_corte THEN
    RAISE EXCEPTION 'Este producto esta marcado como ejecutado antes del corte y no se mueve en el tablero';
  END IF;

  v_origen := v_prod.estado_producto;
  IF v_origen = 'reportado' THEN
    RAISE EXCEPTION 'Este producto ya tiene comprobante registrado y no se mueve a mano';
  END IF;
  IF v_origen = p_destino THEN
    RAISE EXCEPTION 'El producto ya esta en la etapa %', p_destino;
  END IF;

  v_total := COALESCE(
    v_con.monto_total_soles,
    (SELECT sum(monto_soles) FROM contrato_producto WHERE contrato_id = v_con.id),
    0);
  -- [BD-1 C6] Mec A también pasa por no objeción (la da la asesora), con interruptor
  v_requiere := (v_con.mecanismo = 'B'
                 OR (v_con.mecanismo = 'A' AND fn_param_bool('contratos.no_objecion_producto_mec_a')))
    AND v_total >= fn_param_num('contratos.no_objecion_producto_desde_soles');

  v_es_duena := v_perfil = 'entidad_implementadora'
    AND v_con.entidad_id = get_user_entidad_id();
  -- [BD-1 C6] revisor del producto: CORE en Mec B, asesora en Mec A
  v_es_core := (v_con.mecanismo = 'B' AND v_perfil = 'coordinador_regional')
            OR (v_con.mecanismo = 'A' AND v_perfil = 'asesora_politicas_publicas');

  IF v_admin THEN
    v_ok := true;
  ELSIF v_es_duena THEN
    IF v_origen IN ('planificado', 'en_ejecucion', 'en_revision_entidad')
       AND p_destino IN ('planificado', 'en_ejecucion', 'en_revision_entidad') THEN
      v_ok := true;
    ELSIF v_origen = 'en_revision_entidad' AND p_destino = 'espera_no_objecion' AND v_requiere THEN
      v_ok := true;
    ELSIF v_origen = 'en_revision_entidad' AND p_destino = 'conforme' AND NOT v_requiere THEN
      v_ok := true;
    ELSIF v_origen = 'conforme' AND p_destino = 'en_revision_entidad' AND NOT v_requiere THEN
      v_ok := true;
    END IF;
  ELSIF v_es_core THEN
    IF v_origen = 'espera_no_objecion'
       AND p_destino IN ('conforme', 'en_revision_entidad') THEN
      v_ok := true;
    END IF;
  END IF;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'Su perfil no puede mover este producto de % a %', v_origen, p_destino;
  END IF;

  IF p_destino = 'espera_no_objecion' AND COALESCE(v_url, v_prod.url_entregable) IS NULL THEN
    RAISE EXCEPTION 'Para enviar a no objecion hay que adjuntar el enlace del entregable';
  END IF;
  IF v_origen = 'espera_no_objecion' AND p_destino = 'en_revision_entidad' AND v_coment IS NULL THEN
    RAISE EXCEPTION 'Para devolver el producto a la entidad el comentario es obligatorio';
  END IF;

  -- [RECIBIDO] fecha de recepción: al entrar a "En revisión por la entidad" desde 1 o 2
  IF p_fecha_recepcion IS NOT NULL AND p_fecha_recepcion > v_hoy THEN
    RAISE EXCEPTION 'La fecha de recepcion no puede ser futura';
  END IF;

  SELECT nombre INTO v_nombre FROM usuarios WHERE id = v_uid;

  UPDATE contrato_producto SET
    estado_producto = p_destino,
    url_entregable = COALESCE(v_url, url_entregable),
    fecha_presentacion = CASE
      WHEN p_destino = 'espera_no_objecion' THEN v_hoy
      WHEN p_destino = 'conforme' AND v_origen = 'en_revision_entidad' THEN v_hoy
      ELSE fecha_presentacion END,
    fecha_no_objecion = CASE
      WHEN p_destino = 'conforme' AND v_origen = 'espera_no_objecion' THEN v_hoy
      WHEN v_origen = 'conforme' THEN NULL
      ELSE fecha_no_objecion END,
    medidas_correctivas = CASE
      WHEN v_origen = 'espera_no_objecion' AND p_destino = 'en_revision_entidad' THEN v_coment
      ELSE medidas_correctivas END,
    fecha_recepcion = CASE  -- [RECIBIDO]
      WHEN p_destino = 'en_revision_entidad' AND v_origen IN ('planificado', 'en_ejecucion')
        THEN COALESCE(p_fecha_recepcion, v_hoy)
      WHEN p_destino IN ('planificado', 'en_ejecucion') THEN NULL
      ELSE fecha_recepcion END
  WHERE id = p_producto_id
  RETURNING * INTO v_prod;

  INSERT INTO contrato_producto_historial
    (contrato_producto_id, contrato_id, entidad_id, num_contrato, num_producto,
     etapa_origen, etapa_destino, origen_movimiento,
     actor_id, actor_nombre, actor_perfil, comentario, is_demo)
  VALUES
    (v_prod.id, v_con.id, v_con.entidad_id, v_con.num_contrato, v_prod.num_producto,
     v_origen, p_destino, 'usuario',
     v_uid, v_nombre, v_perfil, v_coment, v_prod.is_demo);

  RETURN v_prod;
END $function$
;
